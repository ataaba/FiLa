import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { exiger, gestionnaires, permettre } from '../auth.js';
import { journaliser, transaction } from '../db.js';
import type { Permission } from '../droits.js';
import { conflit, introuvable, invalide } from '../errors.js';
import { notifier } from '../notifications.js';
import { droitsFiche, offreInsuffisante } from '../offres.js';
import { id, paramsId, securise, texte } from '../schemas.js';

const droits = z.object({
  medias: z.number().int().min(0).max(100), catalogue: z.number().int().min(0).max(1000), etablissements: z.number().int().min(1).max(1000),
  statistiques: z.boolean(), rendezVous: z.boolean(), sponsorise: z.boolean(),
});
const offre = z.object({
  code: z.string().regex(/^[a-z0-9_-]{2,40}$/), nom: texte(120), prixFcfa: z.number().int().min(0), dureeJours: z.number().int().min(1).max(3660),
  droits, actif: z.boolean().default(true),
});
const OFFRE = 'id, code, nom, prix_fcfa AS "prixFcfa", duree_jours AS "dureeJours", droits, actif';

const offres: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {
  const schema = (tag = 'offres') => ({ tags: [tag], security: securise });
  const droit = (req: FastifyRequest, p: Permission) => permettre(db, config, req, p);

  app.get('/offers', { schema: { tags: ['offres'] } }, async () => (await db.query(`SELECT ${OFFRE} FROM offres WHERE actif ORDER BY prix_fcfa`)).rows);

  app.put('/admin/offers', { schema: { ...schema(), body: offre } }, async (req) => {
    const s = await droit(req, 'offres');
    const o = req.body;
    if (o.code === 'gratuit' && (o.prixFcfa !== 0 || !o.actif)) throw conflit('L’offre de base reste gratuite et active.');
    const r = await db.query(
      `INSERT INTO offres (code, nom, prix_fcfa, duree_jours, droits, actif) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (code) DO UPDATE SET nom=$2, prix_fcfa=$3, duree_jours=$4, droits=$5, actif=$6 RETURNING ${OFFRE}`,
      [o.code, o.nom, o.prixFcfa, o.dureeJours, JSON.stringify(o.droits), o.actif]);
    await journaliser(db, s.id, 'enregistrer', `offres:${r.rows[0].id}`);
    return r.rows[0];
  });

  // Activation après accord commercial. Le paiement en ligne n'est pas géré.
  app.post('/admin/subscriptions', { schema: { ...schema(), body: z.object({ ficheId: id, offreId: id }) } }, async (req, reply) => {
    const s = await droit(req, 'offres');
    const { ficheId, offreId } = req.body;
    const creee = await transaction(db, async (c) => {
      const f = (await c.query('SELECT nom FROM fiches WHERE id = $1 FOR UPDATE', [ficheId])).rows[0];
      const o = (await c.query('SELECT duree_jours FROM offres WHERE id = $1 AND actif', [offreId])).rows[0];
      if (!f || !o) throw introuvable('Fiche ou offre');
      await c.query(`UPDATE abonnements SET statut = 'expire' WHERE fiche_id = $1 AND statut <> 'expire'`, [ficheId]);
      const a = (await c.query(
        `INSERT INTO abonnements (fiche_id, offre_id, fin) VALUES ($1,$2, current_date + $3::int) RETURNING id, statut, debut::text, fin::text`,
        [ficheId, offreId, o.duree_jours])).rows[0];
      await notifier(c, await gestionnaires(c, ficheId), 'abonnement', { nom: f.nom, etat: 'il est actif' });
      await journaliser(c, s.id, 'abonner', `fiches:${ficheId}`);
      return a;
    });
    return reply.status(201).send(creee);
  });

  app.patch('/admin/subscriptions/:id', {
    schema: { ...schema(), params: paramsId, body: z.object({ statut: z.enum(['actif', 'suspendu', 'expire']).optional(), renouveler: z.boolean().optional() }) },
  }, async (req) => {
    const s = await droit(req, 'offres');
    const r = await db.query(
      `UPDATE abonnements a SET statut = coalesce($2, CASE WHEN $3 THEN 'actif' ELSE a.statut END),
         fin = CASE WHEN $3 THEN greatest(a.fin, current_date) + o.duree_jours ELSE a.fin END,
         rappel_le = CASE WHEN $3 THEN NULL ELSE a.rappel_le END
       FROM offres o WHERE o.id = a.offre_id AND a.id = $1 RETURNING a.id, a.statut, a.fin::text`,
      [req.params.id, req.body.statut ?? null, req.body.renouveler ?? false]);
    if (!r.rowCount) throw introuvable('Abonnement');
    await journaliser(db, s.id, 'modifier', `abonnements:${req.params.id}`);
    return r.rows[0];
  });

  app.get('/me/subscriptions', { schema: schema() }, async (req) => {
    const s = await exiger(db, req);
    return (await db.query(
      `SELECT a.id, a.fiche_id AS "ficheId", f.nom AS "ficheNom", o.nom AS offre, o.droits, a.statut, a.debut::text, a.fin::text
       FROM abonnements a JOIN fiches f ON f.id = a.fiche_id JOIN offres o ON o.id = a.offre_id
       WHERE f.responsable_id = $1 OR f.organisation_id IN (SELECT organisation_id FROM membres WHERE utilisateur_id = $1)
       ORDER BY a.debut DESC`, [s.id])).rows;
  });

  app.post('/admin/promotions', {
    schema: { ...schema(), body: z.object({ ficheId: id, zoneId: id.optional(), categorieId: id.optional(), debut: z.iso.date(), fin: z.iso.date() }) },
  }, async (req, reply) => {
    const s = await droit(req, 'offres');
    const p = req.body;
    if (!p.zoneId && !p.categorieId) throw invalide('Une mise en avant vise une zone ou une catégorie.');
    if (p.fin < p.debut) throw invalide('La date de fin précède le début.');
    if (!(await db.query(`SELECT 1 FROM fiches WHERE id = $1 AND statut = 'publiee'`, [p.ficheId])).rowCount) throw introuvable('Fiche publiée');
    if (!(await droitsFiche(db, p.ficheId)).sponsorise) throw offreInsuffisante('Mise en avant');
    const r = await db.query('INSERT INTO promotions (fiche_id, zone_id, categorie_id, debut, fin) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [p.ficheId, p.zoneId ?? null, p.categorieId ?? null, p.debut, p.fin]);
    await journaliser(db, s.id, 'promouvoir', `fiches:${p.ficheId}`);
    return reply.status(201).send(r.rows[0]);
  });

  /* ---------- Suivi commercial ---------- */

  const prospect = z.object({
    nom: texte(120), contact: texte(200), statut: z.enum(['nouveau', 'contacte', 'interesse', 'converti', 'perdu']).default('nouveau'),
    notes: z.string().trim().max(2000).default(''), ficheId: id.optional(),
  });
  const PROSPECT = 'id, nom, contact, statut, notes, fiche_id AS "ficheId", maj_le AS "majLe"';

  app.get('/sales/prospects', { schema: schema('commercial') }, async (req) => {
    const s = await droit(req, 'prospecter');
    return (await db.query(`SELECT ${PROSPECT} FROM prospects WHERE $2 OR commercial_id = $1 ORDER BY maj_le DESC LIMIT 500`,
      [s.id, s.role !== 'commercial'])).rows;
  });
  app.post('/sales/prospects', { schema: { ...schema('commercial'), body: prospect } }, async (req, reply) => {
    const s = await droit(req, 'prospecter');
    const p = req.body;
    const r = await db.query(`INSERT INTO prospects (commercial_id, nom, contact, statut, notes, fiche_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${PROSPECT}`,
      [s.id, p.nom, p.contact, p.statut, p.notes, p.ficheId ?? null]);
    return reply.status(201).send(r.rows[0]);
  });
  app.put('/sales/prospects/:id', { schema: { ...schema('commercial'), params: paramsId, body: prospect } }, async (req) => {
    const s = await droit(req, 'prospecter');
    const p = req.body;
    const r = await db.query(
      `UPDATE prospects SET nom=$3, contact=$4, statut=$5, notes=$6, fiche_id=$7, maj_le=now() WHERE id=$1 AND ($8 OR commercial_id=$2) RETURNING ${PROSPECT}`,
      [req.params.id, s.id, p.nom, p.contact, p.statut, p.notes, p.ficheId ?? null, s.role !== 'commercial']);
    if (!r.rowCount) throw introuvable('Prospect');
    return r.rows[0];
  });
};
export default offres;
