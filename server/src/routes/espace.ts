import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { exiger, exigerGestion } from '../auth.js';
import { journaliser, transaction, type Requeteur } from '../db.js';
import { conflit, interdit, introuvable, invalide } from '../errors.js';
import { creerFiche, indexer, lireFiches, modifierFiche, normaliser } from '../fiches.js';
import { droitsFiche, offreInsuffisante } from '../offres.js';
import { contactCompte, ficheSaisie, id, paramsId, securise, texte, type FicheSaisie } from '../schemas.js';

/** Modification sensible : nom ou numéros de contact. */
const empreinte = (f: Pick<FicheSaisie, 'nom' | 'contacts'>) =>
  JSON.stringify([f.nom.trim(), f.contacts.filter((c) => c.type === 'telephone' || c.type === 'whatsapp')
    .map((c) => `${c.type}:${normaliser(c.type, c.valeur)}`).sort()]);

const jour = z.iso.date();
const contenu = z.object({
  type: z.enum(['service', 'produit', 'realisation', 'actualite', 'promotion']),
  titre: texte(120),
  description: z.string().trim().max(1000).default(''),
  prixFcfa: z.number().int().min(0).max(1_000_000_000).optional(),
  debut: jour.optional(),
  fin: jour.optional(),
}).refine((c) => !c.debut || !c.fin || c.fin >= c.debut, 'La date de fin précède le début.')
  .refine((c) => (c.type !== 'promotion' && c.type !== 'actualite') || c.fin, 'Une actualité ou une promotion a une date de fin.');

const espace: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {
  const schema = { tags: ['espace'], security: securise };
  const lire = async (c: Requeteur, ficheId: string) => (await lireFiches(c, [ficheId], true, config.confirmationJours))[0];

  app.get('/me/listings', { schema }, async (req) => {
    const s = await exiger(db, req);
    const { rows } = await db.query(
      `SELECT id FROM fiches f WHERE responsable_id = $1
         OR organisation_id IN (SELECT organisation_id FROM membres WHERE utilisateur_id = $1) ORDER BY maj_le DESC`, [s.id]);
    return lireFiches(db, rows.map((r) => r.id), true, config.confirmationJours);
  });

  app.post('/listings', { schema: { ...schema, body: ficheSaisie.extend({ soumettre: z.boolean(), organisationId: id.optional() }) } },
    async (req, reply) => {
      const s = await exiger(db, req);
      const { soumettre, organisationId } = req.body;
      const fiche = await transaction(db, async (c) => {
        await c.query('SELECT 1 FROM utilisateurs WHERE id = $1 FOR UPDATE', [s.id]);
        if (organisationId) {
          const m = await c.query(`SELECT 1 FROM membres WHERE organisation_id = $1 AND utilisateur_id = $2 AND droit <> 'collaborateur'`,
            [organisationId, s.id]);
          if (!m.rowCount) throw interdit('Vous ne gérez pas cette organisation.');
        }
        // Multi-établissements : au-delà de la limite gratuite, un abonnement actif est nécessaire.
        const siennes = (await c.query(
          `SELECT id FROM fiches WHERE statut <> 'archivee' AND (responsable_id = $1 OR organisation_id = $2)`,
          [s.id, organisationId ?? null])).rows;
        let limite = (await droitsFiche(c, null)).etablissements;
        for (const f of siennes) limite = Math.max(limite, (await droitsFiche(c, f.id)).etablissements);
        if (siennes.length >= limite) throw offreInsuffisante('Nombre d’établissements atteint');
        const nouvelle = await creerFiche(c, req.body, {
          statut: soumettre ? 'soumise' : 'brouillon', responsableId: s.id, organisationId, source: 'prestataire',
        });
        await c.query(`UPDATE utilisateurs SET role = 'prestataire' WHERE id = $1 AND role = 'utilisateur'`, [s.id]);
        return lire(c, nouvelle);
      });
      return reply.status(201).send(fiche);
    });

  app.put('/listings/:id', {
    schema: { ...schema, params: paramsId, body: ficheSaisie.extend({ soumettre: z.boolean(), version: z.number().int().optional() }) },
  }, async (req) => {
    const s = await exiger(db, req);
    return transaction(db, async (c) => {
      if (!(await c.query('SELECT 1 FROM fiches WHERE id = $1 FOR UPDATE', [req.params.id])).rowCount) throw introuvable('Fiche');
      await exigerGestion(c, s.id, req.params.id);
      const avant = await lire(c, req.params.id);
      if (avant.statut === 'suspendue' || avant.statut === 'archivee') throw conflit('Cette fiche ne peut plus être modifiée.');
      if (req.body.version !== undefined && req.body.version !== avant.version) {
        throw conflit(`La fiche a changé depuis votre lecture (version ${avant.version}).`);
      }
      const sensible = empreinte(avant) !== empreinte(req.body);
      let statut = req.body.soumettre ? 'soumise' : 'brouillon';
      let verifiee = false;
      if (avant.statut === 'publiee') {
        // Une fiche publiée reste en ligne, sauf modification sensible soumise à validation.
        if (sensible && !req.body.soumettre) throw conflit('Changer le nom ou le téléphone exige de soumettre la fiche à validation.');
        statut = sensible ? 'soumise' : 'publiee';
        verifiee = !sensible && avant.verifiee;
      }
      await modifierFiche(c, req.params.id, req.body, statut, verifiee);
      return lire(c, req.params.id);
    });
  });

  /* ---------- Confirmation, fermeture, disponibilité ---------- */

  app.post('/listings/:id/confirm', { schema: { ...schema, params: paramsId } }, async (req) => {
    const s = await exiger(db, req);
    await exigerGestion(db, s.id, req.params.id);
    await db.query(`UPDATE fiches SET date_confirmation = now(), relance_le = NULL WHERE id = $1 AND statut = 'publiee'`, [req.params.id]);
    return lire(db, req.params.id);
  });

  app.patch('/listings/:id/state', {
    schema: { ...schema, params: paramsId, body: z.object({
      disponibilite: z.enum(['disponible', 'occupe', 'indisponible', 'non_renseigne']).optional(),
      fermeture: z.enum(['aucune', 'temporaire', 'definitive']).optional(),
    }) },
  }, async (req) => {
    const s = await exiger(db, req);
    await exigerGestion(db, s.id, req.params.id, true);
    const { disponibilite, fermeture } = req.body;
    await db.query(
      `UPDATE fiches SET disponibilite = coalesce($2, disponibilite), fermeture = coalesce($3, fermeture),
         disponibilite_maj = CASE WHEN $2::text IS NULL THEN disponibilite_maj ELSE now() END, maj_le = now() WHERE id = $1`,
      [req.params.id, disponibilite ?? null, fermeture ?? null]);
    return lire(db, req.params.id);
  });

  // Suppression à la demande du responsable : la fiche sort de l'annuaire et ses contacts sont effacés.
  app.delete('/listings/:id', { schema: { ...schema, params: paramsId } }, async (req) => {
    const s = await exiger(db, req);
    await transaction(db, async (c) => {
      if (await exigerGestion(c, s.id, req.params.id) !== 'proprietaire') throw interdit('Réservé au propriétaire.');
      await c.query('DELETE FROM contacts WHERE fiche_id = $1', [req.params.id]);
      await c.query(`UPDATE fiches SET statut = 'archivee', adresse = NULL, gps = NULL, maj_le = now() WHERE id = $1`, [req.params.id]);
      await journaliser(c, s.id, 'archiver', `fiches:${req.params.id}`);
    });
    return { ok: true };
  });

  // La revendication ne change rien à la fiche tant qu'elle n'a pas été acceptée.
  app.post('/listings/:id/claim', { schema: { ...schema, params: paramsId, body: z.object({ message: z.string().trim().min(5).max(500) }) } },
    async (req, reply) => {
      const s = await exiger(db, req);
      if (!(await db.query('SELECT 1 FROM utilisateurs WHERE id = $1 AND contact_confirme', [s.id])).rowCount) {
        throw interdit('Faites d’abord confirmer votre contact auprès de l’équipe FiLa.');
      }
      const fiche = (await db.query(`SELECT responsable_id FROM fiches WHERE id = $1 AND statut = 'publiee'`, [req.params.id])).rows[0];
      if (!fiche) throw introuvable('Fiche');
      if (fiche.responsable_id) throw conflit('Cette fiche a déjà un responsable.');
      const r = await db.query(
        `INSERT INTO revendications (fiche_id, demandeur_id, message) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id`,
        [req.params.id, s.id, req.body.message]);
      if (!r.rowCount) throw conflit('Votre demande est déjà en cours d’examen.');
      return reply.status(201).send({ id: r.rows[0].id });
    });

  /* ---------- Organisations : plusieurs fiches, plusieurs utilisateurs ---------- */

  app.post('/organisations', { schema: { ...schema, body: z.object({ nom: texte(120) }) } }, async (req, reply) => {
    const s = await exiger(db, req);
    const creee = await transaction(db, async (c) => {
      const o = (await c.query('INSERT INTO organisations (nom) VALUES ($1) RETURNING id, nom', [req.body.nom])).rows[0];
      await c.query(`INSERT INTO membres VALUES ($1, $2, 'proprietaire')`, [o.id, s.id]);
      return o;
    });
    return reply.status(201).send(creee);
  });

  app.get('/me/organisations', { schema }, async (req) => {
    const s = await exiger(db, req);
    return (await db.query(
      `SELECT o.id, o.nom, m.droit, (SELECT json_agg(json_build_object('id', u.id, 'nom', u.nom, 'droit', x.droit))
         FROM membres x JOIN utilisateurs u ON u.id = x.utilisateur_id WHERE x.organisation_id = o.id) AS membres
       FROM organisations o JOIN membres m ON m.organisation_id = o.id WHERE m.utilisateur_id = $1 ORDER BY o.nom`, [s.id])).rows;
  });

  async function proprietaire(c: Requeteur, organisationId: string, userId: string) {
    const r = await c.query(`SELECT 1 FROM membres WHERE organisation_id = $1 AND utilisateur_id = $2 AND droit = 'proprietaire'`,
      [organisationId, userId]);
    if (!r.rowCount) throw interdit('Réservé au propriétaire de l’organisation.');
  }

  app.put('/organisations/:id/members', {
    schema: { ...schema, params: paramsId, body: z.object({ contact: contactCompte, droit: z.enum(['proprietaire', 'gestionnaire', 'collaborateur']) }) },
  }, async (req) => {
    const s = await exiger(db, req);
    await proprietaire(db, req.params.id, s.id);
    const u = (await db.query(`SELECT id FROM utilisateurs WHERE contact = $1 AND statut = 'actif' AND contact_confirme`, [req.body.contact])).rows[0];
    if (!u) throw invalide('Cette personne doit d’abord créer son compte et le faire confirmer.');
    if (u.id === s.id) throw conflit('Vous ne pouvez pas modifier votre propre droit.');
    await db.query(
      `INSERT INTO membres VALUES ($1,$2,$3) ON CONFLICT (organisation_id, utilisateur_id) DO UPDATE SET droit = $3`,
      [req.params.id, u.id, req.body.droit]);
    return { ok: true };
  });

  app.delete('/organisations/:id/members/:userId', { schema: { ...schema, params: z.object({ id, userId: id }) } }, async (req) => {
    const s = await exiger(db, req);
    await proprietaire(db, req.params.id, s.id);
    if (req.params.userId === s.id) throw conflit('Un propriétaire ne peut pas se retirer lui-même.');
    await db.query('DELETE FROM membres WHERE organisation_id = $1 AND utilisateur_id = $2', [req.params.id, req.params.userId]);
    return { ok: true };
  });

  /* ---------- Services, produits, réalisations, actualités, promotions ---------- */

  app.get('/me/listings/:id/content', { schema: { ...schema, params: paramsId } }, async (req) => {
    const s = await exiger(db, req);
    await exigerGestion(db, s.id, req.params.id, true);
    return (await db.query(
      `SELECT id, type, titre, description, prix_fcfa AS "prixFcfa", debut::text, fin::text, statut, motif
       FROM contenus WHERE fiche_id = $1 ORDER BY cree_le DESC`, [req.params.id])).rows;
  });

  app.post('/listings/:id/content', { schema: { ...schema, params: paramsId, body: contenu } }, async (req, reply) => {
    const s = await exiger(db, req);
    const k = req.body;
    const cree = await transaction(db, async (c) => {
      await c.query('SELECT 1 FROM fiches WHERE id = $1 FOR UPDATE', [req.params.id]);
      await exigerGestion(c, s.id, req.params.id, true);
      const n = (await c.query('SELECT count(*)::int AS n FROM contenus WHERE fiche_id = $1', [req.params.id])).rows[0].n;
      if (n >= (await droitsFiche(c, req.params.id)).catalogue) throw offreInsuffisante('Taille du catalogue atteinte');
      return (await c.query(
        `INSERT INTO contenus (fiche_id, type, titre, description, prix_fcfa, debut, fin) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, statut`,
        [req.params.id, k.type, k.titre, k.description, k.prixFcfa ?? null, k.debut ?? null, k.fin ?? null])).rows[0];
    });
    return reply.status(201).send(cree);
  });

  app.delete('/content/:id', { schema: { ...schema, params: paramsId } }, async (req) => {
    const s = await exiger(db, req);
    const k = (await db.query('SELECT fiche_id FROM contenus WHERE id = $1', [req.params.id])).rows[0];
    if (!k) throw introuvable('Contenu');
    await exigerGestion(db, s.id, k.fiche_id, true);
    await db.query('DELETE FROM contenus WHERE id = $1', [req.params.id]);
    await indexer(db, [k.fiche_id]);
    return { ok: true };
  });

  /* ---------- Statistiques de la fiche ---------- */

  app.get('/listings/:id/stats', {
    schema: { ...schema, params: paramsId, querystring: z.object({ jours: z.coerce.number().int().min(1).max(365).default(30) }) },
  }, async (req) => {
    const s = await exiger(db, req);
    await exigerGestion(db, s.id, req.params.id, true);
    if (!(await droitsFiche(db, req.params.id)).statistiques) throw offreInsuffisante('Statistiques');
    const p = [req.params.id, req.query.jours];
    const depuis = `date > now() - make_interval(days => $2)`;
    return {
      jours: req.query.jours,
      evenements: (await db.query(
        `SELECT type, date::date::text AS jour, count(*)::int AS total FROM evenements WHERE fiche_id = $1 AND ${depuis}
         GROUP BY type, date::date ORDER BY date::date, type`, p)).rows,
      demandes: (await db.query(
        `SELECT type, statut, count(*)::int AS total FROM demandes WHERE fiche_id = $1 AND cree_le > now() - make_interval(days => $2)
         GROUP BY type, statut ORDER BY type, statut`, p)).rows,
    };
  });
};
export default espace;
