import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { analyser } from '../antivirus.js';
import { accesFiche, aPermission, exiger, sessionDe } from '../auth.js';
import { transaction } from '../db.js';
import { conflit, interdit, introuvable, invalide } from '../errors.js';
import { indexer } from '../fiches.js';
import { droitsFiche, offreInsuffisante } from '../offres.js';
import { paramsId, securise } from '../schemas.js';
import { effacer, enregistrer, lireFlux, preparer } from '../stockage.js';

async function fichierRecu(req: FastifyRequest, config: Contexte['config']) {
  const partie = await req.file();
  if (!partie) throw invalide('Aucun fichier reçu.');
  const contenu = await partie.toBuffer();
  await analyser(config, contenu);
  return contenu;
}

const medias: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {
  const schema = { tags: ['medias'], security: securise, consumes: ['multipart/form-data'] };
  const envoi = { rateLimit: { max: 60, timeWindow: '10 minutes' } };

  app.post('/listings/:id/media', {
    config: envoi,
    schema: { ...schema, params: paramsId, querystring: z.object({
      usage: z.enum(['logo', 'galerie', 'preuve']).default('galerie'),
      droitsConfirmes: z.literal('1', 'Confirmez détenir les droits de publication.'),
    }) },
  }, async (req, reply) => {
    const s = await exiger(db, req);
    const { usage } = req.query;
    const fiche = (await db.query('SELECT statut, creee_par_agent_id FROM fiches WHERE id = $1', [req.params.id])).rows[0];
    if (!fiche) throw introuvable('Fiche');
    // L'agent ajoute photos et preuves à sa collecte tant qu'elle n'est pas publiée.
    const agent = s.role === 'agent' && fiche.creee_par_agent_id === s.id && fiche.statut !== 'publiee';
    const acces = await accesFiche(db, s.id, req.params.id);
    // Une preuve accompagne aussi une revendication en cours.
    const revendique = usage === 'preuve' && !!(await db.query(
      `SELECT 1 FROM revendications WHERE fiche_id = $1 AND demandeur_id = $2 AND statut = 'ouverte'`, [req.params.id, s.id])).rowCount;
    if (!agent && !acces && !revendique) throw interdit('Vous ne gérez pas cette fiche.');
    const prepare = await preparer(await fichierRecu(req, config), usage === 'preuve' ? ['image', 'pdf'] : usage === 'logo' ? ['image'] : ['image', 'video']);
    const fichier = await enregistrer(config.dossierMedias, prepare.contenu, prepare.extension);
    try {
      const cree = await transaction(db, async (c) => {
        await c.query('SELECT 1 FROM fiches WHERE id = $1 FOR UPDATE', [req.params.id]);
        const n = (await c.query('SELECT count(*)::int AS n FROM medias WHERE fiche_id = $1 AND usage = $2', [req.params.id, usage])).rows[0].n;
        if (usage === 'galerie' && n >= (await droitsFiche(c, req.params.id)).medias) throw offreInsuffisante('Nombre de médias atteint');
        if (usage !== 'galerie' && n >= 5) throw conflit('Supprimez un fichier avant d’en ajouter un autre.');
        return (await c.query(
          `INSERT INTO medias (proprietaire_id, fiche_id, usage, mime, taille, fichier, statut) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, statut`,
          [s.id, req.params.id, usage, prepare.mime, prepare.contenu.length, fichier, usage === 'preuve' ? 'publie' : 'en_attente'])).rows[0];
      });
      return reply.status(201).send({ ...cree, url: `/api/v1/media/${cree.id}` });
    } catch (e) {
      await effacer(config.dossierMedias, fichier);
      throw e;
    }
  });

  app.post('/requests/:id/attachments', { config: envoi, schema: { ...schema, params: paramsId } }, async (req, reply) => {
    const s = await exiger(db, req);
    const d = (await db.query('SELECT 1 FROM demandes WHERE id = $1 AND demandeur_id = $2 AND statut IN (\'envoyee\',\'consultee\',\'proposition\')',
      [req.params.id, s.id])).rows[0];
    if (!d) throw introuvable('Demande ouverte');
    const n = (await db.query('SELECT count(*)::int AS n FROM medias WHERE demande_id = $1', [req.params.id])).rows[0].n;
    if (n >= 3) throw conflit('Trois pièces jointes au maximum.');
    const prepare = await preparer(await fichierRecu(req, config), ['image', 'pdf']);
    const fichier = await enregistrer(config.dossierMedias, prepare.contenu, prepare.extension);
    const r = await db.query(
      `INSERT INTO medias (proprietaire_id, demande_id, usage, mime, taille, fichier, statut) VALUES ($1,$2,'piece_jointe',$3,$4,$5,'publie') RETURNING id`,
      [s.id, req.params.id, prepare.mime, prepare.contenu.length, fichier]);
    return reply.status(201).send({ id: r.rows[0].id, url: `/api/v1/media/${r.rows[0].id}` });
  });

  app.get('/me/listings/:id/media', { schema: { tags: ['medias'], security: securise, params: paramsId } }, async (req) => {
    const s = await exiger(db, req);
    if (!(await accesFiche(db, s.id, req.params.id)) && !aPermission(config, s, 'validerFiches')) throw interdit();
    return (await db.query(`SELECT id, usage, mime, statut, motif, '/api/v1/media/' || id AS url FROM medias WHERE fiche_id = $1 ORDER BY cree_le`,
      [req.params.id])).rows;
  });

  app.get('/media/:id', { schema: { tags: ['medias'], params: paramsId } }, async (req, reply) => {
    const m = (await db.query(
      `SELECT m.*, f.statut AS statut_fiche, d.demandeur_id, d.fiche_id AS fiche_demande FROM medias m
       LEFT JOIN fiches f ON f.id = m.fiche_id LEFT JOIN demandes d ON d.id = m.demande_id WHERE m.id = $1`, [req.params.id])).rows[0];
    if (!m) throw introuvable('Fichier');
    const publique = (m.usage === 'galerie' || m.usage === 'logo') && m.statut === 'publie' && m.statut_fiche === 'publiee';
    if (!publique) {
      const s = await sessionDe(db, req);
      const gere = async (fiche: string | null) => !!(s && fiche && await accesFiche(db, s.id, fiche));
      // Justificatifs : auteur et vérificateurs. Pièces jointes : les deux parties de la demande.
      const autorise = !!s && (
        m.usage === 'preuve' ? m.proprietaire_id === s.id || aPermission(config, s, 'validerFiches')
        : m.usage === 'piece_jointe' ? m.demandeur_id === s.id || await gere(m.fiche_demande)
        : m.proprietaire_id === s.id || await gere(m.fiche_id) || aPermission(config, s, 'moderer'));
      if (!autorise) throw introuvable('Fichier');
    }
    reply.header('content-type', m.mime).header('cache-control', publique ? 'public, max-age=86400' : 'private, no-store');
    if (m.mime === 'application/pdf') reply.header('content-disposition', `attachment; filename="${m.id}.pdf"`);
    return reply.send(lireFlux(config.dossierMedias, m.fichier));
  });

  app.delete('/media/:id', { schema: { tags: ['medias'], security: securise, params: paramsId } }, async (req) => {
    const s = await exiger(db, req);
    const m = (await db.query('SELECT fiche_id, proprietaire_id, fichier, usage FROM medias WHERE id = $1', [req.params.id])).rows[0];
    const autorise = m && (m.proprietaire_id === s.id || (m.fiche_id && m.usage !== 'preuve' && await accesFiche(db, s.id, m.fiche_id)));
    if (!autorise) throw introuvable('Fichier');
    await db.query('DELETE FROM medias WHERE id = $1', [req.params.id]);
    if (m.fiche_id) await indexer(db, [m.fiche_id]);
    await effacer(config.dossierMedias, m.fichier);
    return { ok: true };
  });
};
export default medias;
