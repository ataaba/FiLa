import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { exiger, exigerGestion, permettre } from '../auth.js';
import { conflit, ErreurApi, indisponible, interdit, introuvable } from '../errors.js';
import { creerSession, sandbox, signatureDexpayValide } from '../integrations/dexpay.js';
import { synchroniser } from '../paiements.js';
import { id, pagination, securise } from '../schemas.js';

const PAIEMENT = `p.reference, p.fiche_id AS "ficheId", f.nom AS "ficheNom", o.nom AS offre, p.montant_fcfa AS "montantFcfa",
  p.statut, p.sandbox, p.anomalie, p.cree_le AS "creeLe", p.paye_le AS "payeLe"`;
const JOINTURES = 'FROM paiements p JOIN fiches f ON f.id = p.fiche_id JOIN offres o ON o.id = p.offre_id';
/** Durée de validité d'un lien de paiement. */
const MINUTES = 60;

const paiements: FastifyPluginAsyncZod<Contexte> = async (app, ctx) => {
  const { db, config } = ctx;
  const schema = { tags: ['paiements'], security: securise };

  app.post('/me/subscriptions/checkout', {
    config: { rateLimit: { max: 20, timeWindow: '10 minutes' } },
    schema: { ...schema, body: z.object({ ficheId: id, offreId: id }) },
  }, async (req, reply) => {
    const s = await exiger(db, req);
    const { ficheId, offreId } = req.body;
    if (!config.dexpay) throw indisponible('Le paiement en ligne n’est pas activé. Contactez l’équipe FiLa.');
    await exigerGestion(db, s.id, ficheId);
    if (!(await db.query('SELECT 1 FROM utilisateurs WHERE id = $1 AND contact_confirme', [s.id])).rowCount) {
      throw interdit('Faites d’abord confirmer votre contact auprès de l’équipe FiLa.');
    }
    const f = (await db.query(`SELECT nom FROM fiches WHERE id = $1 AND statut = 'publiee'`, [ficheId])).rows[0];
    const o = (await db.query('SELECT nom, prix_fcfa FROM offres WHERE id = $1 AND actif', [offreId])).rows[0];
    if (!f || !o) throw introuvable('Fiche publiée ou offre');
    if (!o.prix_fcfa) throw conflit('Cette offre est gratuite.');

    // Un lien encore valable, au bon prix, est rendu tel quel après relecture.
    const ouvert = () => db.query(`SELECT reference, url, montant_fcfa, expire_le FROM paiements
      WHERE fiche_id = $1 AND offre_id = $2 AND statut = 'en_attente'`, [ficheId, offreId]);
    const ancien = (await ouvert()).rows[0];
    if (ancien) {
      await synchroniser(ctx, ancien.reference).catch(() => undefined);
      const encore = (await ouvert()).rows[0];
      if (encore && encore.montant_fcfa === o.prix_fcfa && encore.expire_le > new Date()) return { reference: encore.reference, url: encore.url };
      if (encore) await db.query(`UPDATE paiements SET statut = 'annule' WHERE reference = $1 AND statut = 'en_attente'`, [encore.reference]);
    }

    const reference = `FILA-${randomBytes(9).toString('hex').toUpperCase()}`;
    const expireLe = new Date(Date.now() + MINUTES * 60_000);
    let session;
    try {
      session = await creerSession(config.dexpay, { reference, libelle: `FiLa ${o.nom} : ${f.nom}`, montant: o.prix_fcfa, expireLe });
    } catch (e) {
      req.log.warn(e);
      throw indisponible('Le service de paiement ne répond pas. Réessayez plus tard.');
    }
    await db.query(
      `INSERT INTO paiements (reference, fiche_id, offre_id, utilisateur_id, montant_fcfa, sandbox, url, expire_le)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [reference, ficheId, offreId, s.id, o.prix_fcfa, session.isSandbox ?? sandbox(config.dexpay), session.payment_url, expireLe]);
    return reply.status(201).send({ reference, url: session.payment_url });
  });

  // Page de retour après paiement : le statut est relu tant que le paiement est ouvert.
  app.get('/me/payments/:reference', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: { ...schema, params: z.object({ reference: z.string().max(60) }) },
  }, async (req) => {
    const s = await exiger(db, req);
    const lire = async () => (await db.query(`SELECT ${PAIEMENT} ${JOINTURES} WHERE p.reference = $1 AND p.utilisateur_id = $2`,
      [req.params.reference, s.id])).rows[0];
    const p = await lire();
    if (!p) throw introuvable('Paiement');
    if (p.statut !== 'en_attente') return p;
    await synchroniser(ctx, req.params.reference).catch((e) => req.log.warn(e));
    return lire();
  });

  app.get('/admin/payments', { schema: { ...schema, querystring: z.object(pagination) } }, async (req) => {
    await permettre(db, config, req, 'offres');
    const { page, parPage } = req.query;
    return (await db.query(`SELECT ${PAIEMENT} ${JOINTURES} ORDER BY p.cree_le DESC LIMIT $1 OFFSET $2`, [parPage, (page - 1) * parPage])).rows;
  });

  // Notification de Dexpay : signature vérifiée sur le corps brut, propre à ce sous-module.
  await app.register(async (brut) => {
    brut.removeContentTypeParser('application/json');
    brut.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, corps, fait) => fait(null, corps));
    brut.post('/webhooks/dexpay', { schema: { tags: ['paiements'] } }, async (req) => {
      const corps = String(req.body ?? '');
      if (!config.dexpay || !signatureDexpayValide(config.dexpay, corps, String(req.headers['x-webhook-signature'] ?? ''))) {
        throw new ErreurApi(401, 'signature_invalide', 'Signature invalide.');
      }
      let reference: unknown;
      try {
        const j = JSON.parse(corps) as { reference?: unknown; data?: { reference?: unknown } };
        reference = j.data?.reference ?? j.reference;
      } catch { /* corps illisible : rien à relire */ }
      if (typeof reference === 'string') await synchroniser(ctx, reference);
      return { ok: true };
    });
  });
};
export default paiements;
