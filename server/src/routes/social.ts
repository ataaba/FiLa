import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { accesFiche, exiger, exigerGestion } from '../auth.js';
import { conflit, interdit, introuvable } from '../errors.js';
import { lireFiches } from '../fiches.js';
import { lireParametre } from '../parametres.js';
import { id, pagination, paramsId, securise, texte } from '../schemas.js';

const social: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {
  const s_ = (tag: string) => ({ tags: [tag], security: securise });

  /* ---------- Favoris : privés, liés au compte ---------- */

  app.get('/favorites', { schema: s_('favoris') }, async (req) => {
    const s = await exiger(db, req);
    const { rows } = await db.query(
      `SELECT f.id FROM favoris v JOIN fiches f ON f.id = v.fiche_id WHERE v.utilisateur_id = $1 AND f.statut = 'publiee' ORDER BY v.date DESC`, [s.id]);
    return lireFiches(db, rows.map((r) => r.id), false, config.confirmationJours);
  });
  app.put('/favorites/:id', { schema: { ...s_('favoris'), params: paramsId } }, async (req) => {
    const s = await exiger(db, req);
    if (!(await db.query(`SELECT 1 FROM fiches WHERE id = $1 AND statut = 'publiee'`, [req.params.id])).rowCount) throw introuvable('Fiche');
    await db.query('INSERT INTO favoris (utilisateur_id, fiche_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [s.id, req.params.id]);
    return { ok: true };
  });
  app.delete('/favorites/:id', { schema: { ...s_('favoris'), params: paramsId } }, async (req) => {
    const s = await exiger(db, req);
    await db.query('DELETE FROM favoris WHERE utilisateur_id = $1 AND fiche_id = $2', [s.id, req.params.id]);
    return { ok: true };
  });

  /* ---------- Avis : publiés après modération ---------- */

  app.get('/listings/:id/reviews', { schema: { tags: ['avis'], params: paramsId, querystring: z.object(pagination) } }, async (req) => {
    const { page, parPage } = req.query;
    const { rows } = await db.query(
      `SELECT a.id, a.note, a.commentaire, a.reponse, a.cree_le AS date,
         split_part(u.nom, ' ', 1) AS auteur,
         -- « échange confirmé » : une demande clôturée existe entre l'auteur et la fiche.
         EXISTS (SELECT 1 FROM demandes d WHERE d.demandeur_id = a.auteur_id AND d.fiche_id = a.fiche_id AND d.statut = 'cloturee') AS "echangeConfirme"
       FROM avis a JOIN utilisateurs u ON u.id = a.auteur_id JOIN fiches f ON f.id = a.fiche_id
       WHERE a.fiche_id = $1 AND a.statut = 'publie' AND f.statut = 'publiee' ORDER BY a.cree_le DESC LIMIT $2 OFFSET $3`,
      [req.params.id, parPage, (page - 1) * parPage]);
    return rows;
  });

  app.post('/reviews', {
    config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
    schema: { ...s_('avis'), body: z.object({ ficheId: id, note: z.number().int().min(1).max(5), commentaire: texte(1000) }) },
  }, async (req, reply) => {
    const s = await exiger(db, req);
    const { ficheId, note, commentaire } = req.body;
    if (!(await db.query(`SELECT 1 FROM fiches WHERE id = $1 AND statut = 'publiee'`, [ficheId])).rowCount) throw introuvable('Fiche');
    if (await accesFiche(db, s.id, ficheId)) throw interdit('Vous ne pouvez pas noter votre propre établissement.');
    const statut = await lireParametre(db, 'moderation.avis_a_priori', true) ? 'en_attente' : 'publie';
    const r = await db.query(
      `INSERT INTO avis (fiche_id, auteur_id, note, commentaire, statut) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id, statut`,
      [ficheId, s.id, note, commentaire, statut]);
    if (!r.rowCount) throw conflit('Vous avez déjà donné un avis sur cette fiche.');
    return reply.status(201).send(r.rows[0]);
  });

  app.delete('/reviews/:id', { schema: { ...s_('avis'), params: paramsId } }, async (req) => {
    const s = await exiger(db, req);
    const r = await db.query('DELETE FROM avis WHERE id = $1 AND auteur_id = $2 AND NOT EXISTS (SELECT 1 FROM signalements WHERE avis_id = $1)', [req.params.id, s.id]);
    if (!r.rowCount) throw introuvable('Avis supprimable');
    return { ok: true };
  });

  // Droit de réponse du professionnel.
  app.put('/reviews/:id/response', { schema: { ...s_('avis'), params: paramsId, body: z.object({ reponse: texte(1000) }) } }, async (req) => {
    const s = await exiger(db, req);
    const a = (await db.query(`SELECT fiche_id FROM avis WHERE id = $1 AND statut = 'publie'`, [req.params.id])).rows[0];
    if (!a) throw introuvable('Avis');
    await exigerGestion(db, s.id, a.fiche_id, true);
    await db.query('UPDATE avis SET reponse = $2, reponse_le = now() WHERE id = $1', [req.params.id, req.body.reponse]);
    return { ok: true };
  });

  /* ---------- Recours contre une décision ---------- */

  app.post('/appeals', {
    schema: { ...s_('moderation'), body: z.object({ cibleType: z.enum(['fiche', 'avis', 'contenu', 'media']), cibleId: id, message: texte(1000) }) },
  }, async (req, reply) => {
    const s = await exiger(db, req);
    const { cibleType, cibleId, message } = req.body;
    const requetes = {
      fiche: `SELECT id AS fiche_id FROM fiches WHERE id = $1 AND statut IN ('a_corriger','suspendue','archivee')`,
      avis: `SELECT fiche_id, auteur_id FROM avis WHERE id = $1 AND statut = 'refuse'`,
      contenu: `SELECT fiche_id FROM contenus WHERE id = $1 AND statut = 'refuse'`,
      media: `SELECT fiche_id, proprietaire_id AS auteur_id FROM medias WHERE id = $1 AND statut = 'refuse'`,
    };
    const cible = (await db.query(requetes[cibleType], [cibleId])).rows[0];
    if (!cible || (cible.auteur_id !== s.id && !(cible.fiche_id && await accesFiche(db, s.id, cible.fiche_id)))) {
      throw introuvable('Décision contestable');
    }
    const ouvert = await db.query(`SELECT 1 FROM recours WHERE cible_id = $1 AND auteur_id = $2 AND statut = 'ouvert'`, [cibleId, s.id]);
    if (ouvert.rowCount) throw conflit('Un recours est déjà en cours.');
    const r = await db.query('INSERT INTO recours (auteur_id, cible_type, cible_id, message) VALUES ($1,$2,$3,$4) RETURNING id',
      [s.id, cibleType, cibleId, message]);
    return reply.status(201).send(r.rows[0]);
  });

  /* ---------- Notifications internes ---------- */

  app.get('/notifications', { schema: s_('notifications') }, async (req) => {
    const s = await exiger(db, req);
    return (await db.query(
      `SELECT id, titre, corps, categorie, lue_le AS "lueLe", cree_le AS date FROM notifications
       WHERE utilisateur_id = $1 AND canal = 'interne' ORDER BY cree_le DESC LIMIT 100`, [s.id])).rows;
  });
  app.post('/notifications/:id/read', { schema: { ...s_('notifications'), params: paramsId } }, async (req) => {
    const s = await exiger(db, req);
    await db.query('UPDATE notifications SET lue_le = now() WHERE id = $1 AND utilisateur_id = $2', [req.params.id, s.id]);
    return { ok: true };
  });
};
export default social;
