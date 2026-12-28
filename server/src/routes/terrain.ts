import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { permettre } from '../auth.js';
import { journaliser, transaction, type Requeteur } from '../db.js';
import { conflit, interdit, introuvable, invalide } from '../errors.js';
import { creerFiche, lireFiches, modifierFiche, normaliser } from '../fiches.js';
import { notifier } from '../notifications.js';
import { ficheSaisie, id, paramsId, securise, texte } from '../schemas.js';
import { descendants } from './annuaire.js';

/** L'agent ne collecte que dans ses zones affectées (ou leurs sous-zones). */
async function exigerZone(c: Requeteur, zoneId: string, agentId: string) {
  const affectee = await c.query(
    `WITH RECURSIVE a AS (SELECT id, parent_id FROM zones WHERE id = $1
       UNION SELECT z.id, z.parent_id FROM zones z JOIN a ON z.id = a.parent_id)
     SELECT 1 FROM a JOIN utilisateur_zones uz ON uz.zone_id = a.id WHERE uz.utilisateur_id = $2`, [zoneId, agentId]);
  if (!affectee.rowCount) throw interdit('Cette zone ne vous est pas affectée.');
}

/** Doublons probables : même numéro, nom proche dans la zone ou à moins de 100 m. */
export async function doublonsProbables(c: Requeteur, f: { nom: string; zoneId: string; contacts: { type: string; valeur: string }[]; gps?: { lat: number; lng: number } }) {
  const numeros = f.contacts.filter((x) => x.type === 'telephone' || x.type === 'whatsapp').map((x) => normaliser(x.type, x.valeur));
  return (await c.query(
    `SELECT id, nom FROM fiches f WHERE statut <> 'archivee' AND (
       EXISTS (SELECT 1 FROM contacts WHERE fiche_id = f.id AND normalise = ANY($1))
       OR (similarity(unaccent(lower(nom)), unaccent(lower($3))) > 0.5 AND (zone_id = $2
         OR ST_DWithin(gps, ST_SetSRID(ST_MakePoint($4::float8, $5::float8), 4326)::geography, 100)))) LIMIT 5`,
    [numeros, f.zoneId, f.nom, f.gps?.lng ?? null, f.gps?.lat ?? null])).rows as { id: string; nom: string }[];
}

const terrain: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {
  const schema = { tags: ['collecte'], security: securise };
  const agent = (req: Parameters<typeof permettre>[2]) => permettre(db, config, req, 'collecter');
  const superviseur = (req: Parameters<typeof permettre>[2]) => permettre(db, config, req, 'superviserTerrain');

  app.post('/collections', {
    schema: { ...schema, body: z.object({ cleClient: z.string().min(8).max(80), consentementDate: z.iso.date(), fiche: ficheSaisie }) },
  }, async (req, reply) => {
    const s = await agent(req);
    const { cleClient, consentementDate, fiche } = req.body;
    if (consentementDate > new Date().toISOString().slice(0, 10)) throw invalide('La date du consentement est dans le futur.');
    const resultat = await transaction(db, async (c) => {
      // Sérialise les envois d'un même brouillon (nouvel essai après coupure réseau).
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${s.id}:${cleClient}`]);
      const deja = (await c.query('SELECT id, fiche_id FROM collectes WHERE agent_id = $1 AND cle_client = $2', [s.id, cleClient])).rows[0];
      if (deja) return { nouvelle: false, id: deja.id, ficheId: deja.fiche_id, doublonsPossibles: [] };
      await exigerZone(c, fiche.zoneId, s.id);
      // La décision sur un doublon reste humaine.
      const doublons = await doublonsProbables(c, fiche);
      const ficheId = await creerFiche(c, fiche, { statut: 'soumise', agentId: s.id, source: 'terrain' });
      const r = await c.query('INSERT INTO collectes (agent_id, cle_client, fiche_id, consentement_le) VALUES ($1,$2,$3,$4) RETURNING id',
        [s.id, cleClient, ficheId, consentementDate]);
      return { nouvelle: true, id: r.rows[0].id, ficheId, doublonsPossibles: doublons };
    });
    const { nouvelle, ...corps } = resultat;
    return reply.status(nouvelle ? 201 : 200).send({ ...corps, statut: 'recu' });
  });

  // Correction demandée : l'agent auteur renvoie la fiche. `version` détecte une modification concurrente.
  app.put('/collections/:id', { schema: { ...schema, params: paramsId, body: z.object({ fiche: ficheSaisie, version: z.number().int().optional() }) } },
    async (req) => {
      const s = await agent(req);
      return transaction(db, async (c) => {
        const f = (await c.query(
          `SELECT f.id, f.statut, f.responsable_id, f.version FROM collectes c JOIN fiches f ON f.id = c.fiche_id
           WHERE c.id = $1 AND c.agent_id = $2 FOR UPDATE OF f`, [req.params.id, s.id])).rows[0];
        if (!f) throw introuvable('Collecte');
        if (f.statut !== 'a_corriger' || f.responsable_id) throw conflit('Cette fiche n’attend pas de correction de votre part.');
        if (req.body.version !== undefined && req.body.version !== f.version) {
          throw conflit(`La fiche a changé sur le serveur (version ${f.version}). Relisez-la avant de renvoyer.`);
        }
        await exigerZone(c, req.body.fiche.zoneId, s.id);
        await modifierFiche(c, f.id, req.body.fiche, 'soumise', false);
        return (await lireFiches(c, [f.id], true))[0];
      });
    });

  app.get('/collections', { schema }, async (req) => {
    const s = await agent(req);
    return (await db.query(
      `SELECT c.id, c.cle_client AS "cleClient", c.fiche_id AS "ficheId", f.nom, f.zone_id AS "zoneId", f.statut AS "statutFiche",
         f.motif_decision AS "motifDecision", f.version, c.recue_le AS "dateSync"
       FROM collectes c JOIN fiches f ON f.id = c.fiche_id WHERE c.agent_id = $1 ORDER BY c.recue_le DESC`, [s.id])).rows;
  });

  // Fiches déjà présentes dans la zone, sans contacts privés.
  app.get('/collections/existing', { schema: { ...schema, querystring: z.object({ zoneId: id }) } }, async (req) => {
    const s = await permettre(db, config, req, 'collecter').catch(() => superviseur(req));
    if (s.role === 'agent') await exigerZone(db, req.query.zoneId, s.id);
    return (await db.query(
      `SELECT id, nom, CASE WHEN adresse_privee THEN '' ELSE repere END AS repere, statut FROM fiches WHERE zone_id IN (${descendants('zones', 1)}) AND statut <> 'archivee' ORDER BY nom LIMIT 200`,
      [req.query.zoneId])).rows;
  });

  /* ---------- Supervision ---------- */

  app.put('/field/agents/:id/zones', { schema: { ...schema, tags: ['terrain'], params: paramsId, body: z.object({ zonesIds: z.array(id).max(100) }) } },
    async (req) => {
      const s = await superviseur(req);
      const zones = [...new Set(req.body.zonesIds)];
      await transaction(db, async (c) => {
        if (!(await c.query(`SELECT 1 FROM utilisateurs WHERE id = $1 AND role = 'agent'`, [req.params.id])).rowCount) throw introuvable('Agent');
        if ((await c.query('SELECT 1 FROM zones WHERE id = ANY($1)', [zones])).rowCount !== zones.length) throw invalide('Zone inconnue.');
        await c.query('DELETE FROM utilisateur_zones WHERE utilisateur_id = $1', [req.params.id]);
        await c.query('INSERT INTO utilisateur_zones SELECT $1, unnest($2::uuid[])', [req.params.id, zones]);
        await journaliser(c, s.id, 'affecter_zones', `utilisateurs:${req.params.id}`);
      });
      return { ok: true };
    });

  app.post('/field/missions', {
    schema: { ...schema, tags: ['terrain'], body: z.object({ agentId: id, zoneId: id, titre: texte(200), echeance: z.iso.date().optional() }) },
  }, async (req, reply) => {
    const s = await superviseur(req);
    const m = req.body;
    await exigerZone(db, m.zoneId, m.agentId);
    const r = await db.query('INSERT INTO missions (agent_id, zone_id, superviseur_id, titre, echeance) VALUES ($1,$2,$3,$4,$5) RETURNING id, statut',
      [m.agentId, m.zoneId, s.id, m.titre, m.echeance ?? null]);
    await notifier(db, m.agentId, 'mission');
    return reply.status(201).send(r.rows[0]);
  });

  app.get('/field/missions', { schema: { ...schema, tags: ['terrain'] } }, async (req) => {
    const s = await permettre(db, config, req, 'collecter').catch(() => superviseur(req));
    return (await db.query(
      `SELECT id, agent_id AS "agentId", zone_id AS "zoneId", titre, echeance::text, statut FROM missions
       WHERE $2 OR agent_id = $1 ORDER BY cree_le DESC LIMIT 500`, [s.id, s.role !== 'agent'])).rows;
  });

  app.patch('/field/missions/:id', { schema: { ...schema, tags: ['terrain'], params: paramsId, body: z.object({ statut: z.enum(['ouverte', 'terminee', 'annulee']) }) } },
    async (req) => {
      await superviseur(req);
      const r = await db.query('UPDATE missions SET statut = $2 WHERE id = $1', [req.params.id, req.body.statut]);
      if (!r.rowCount) throw introuvable('Mission');
      return { ok: true };
    });

  // Contrôle qualité par agent : complétude, rejets, corrections, validations.
  app.get('/field/indicators', { schema: { ...schema, tags: ['terrain'], querystring: z.object({ zoneId: id.optional() }) } }, async (req) => {
    await superviseur(req);
    return (await db.query(
      `SELECT u.id AS "agentId", u.nom, count(*)::int AS collectes,
         count(*) FILTER (WHERE f.statut = 'publiee')::int AS validees,
         count(*) FILTER (WHERE f.statut = 'archivee')::int AS rejetees,
         count(*) FILTER (WHERE f.statut = 'a_corriger')::int AS "aCorriger",
         round(avg(((f.description <> '')::int + (f.gps IS NOT NULL)::int + (jsonb_array_length(f.horaires) > 0)::int
           + EXISTS (SELECT 1 FROM contacts WHERE fiche_id = f.id)::int
           + EXISTS (SELECT 1 FROM medias WHERE fiche_id = f.id)::int) / 5.0) * 100)::int AS "completudePct",
         (SELECT array_agg(d.motif) FROM decisions d JOIN collectes k ON k.fiche_id = d.fiche_id
            WHERE k.agent_id = u.id AND d.decision IN ('corriger','refuser')) AS motifs
       FROM collectes c JOIN utilisateurs u ON u.id = c.agent_id JOIN fiches f ON f.id = c.fiche_id
       WHERE $1::uuid IS NULL OR f.zone_id IN (${descendants('zones', 1)})
       GROUP BY u.id, u.nom ORDER BY u.nom`, [req.query.zoneId ?? null])).rows;
  });
};
export default terrain;
