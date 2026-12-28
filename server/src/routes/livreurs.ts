import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { exiger, exigerGestion } from '../auth.js';
import { transaction, type Requeteur } from '../db.js';
import { introuvable, invalide } from '../errors.js';
import { lireFiches, protegerPosition } from '../fiches.js';
import { drapeau, id, pagination, paramsId, securise, texte } from '../schemas.js';

export const VEHICULES = ['a_pied', 'velo', 'moto', 'tricycle', 'voiture', 'utilitaire'] as const;
const SERVICES = ['courses', 'repas', 'documents', 'colis', 'e_commerce', 'collecte', 'programmee', 'retour'] as const;
const PORTEES = ['locale', 'interurbaine', 'interregionale'] as const;

const saisie = z.object({
  typePrestataire: z.enum(['independant', 'societe']),
  experience: z.string().trim().max(300).optional(),
  vehicules: z.array(z.enum(VEHICULES)).min(1),
  capaciteKg: z.number().int().min(1).max(100_000).optional(),
  colis: z.array(texte(60)).max(20).default([]),
  services: z.array(z.enum(SERVICES)).default([]),
  portees: z.array(z.enum(PORTEES)).default([]),
  zones: z.array(z.object({ zoneId: id, sens: z.enum(['depart', 'arrivee', 'les_deux']) })).min(1).max(60),
});

async function profils(c: Requeteur, ids: string[]) {
  const { rows } = await c.query(
    `SELECT p.fiche_id, p.type_prestataire AS "typePrestataire", p.experience, p.vehicules, p.capacite_kg AS "capaciteKg",
       p.colis, p.services, p.portees,
       (SELECT coalesce(json_agg(json_build_object('zoneId', zone_id, 'sens', sens)), '[]') FROM livreur_zones WHERE fiche_id = p.fiche_id) AS zones
     FROM profils_livreur p WHERE p.fiche_id = ANY($1)`, [ids]);
  return new Map(rows.map(({ fiche_id, ...profil }) => [fiche_id as string, profil]));
}

/** La zone couvre la demande si elle la contient ou est contenue par elle. */
const couvre = (n: number, sens: string) => `EXISTS (SELECT 1 FROM livreur_zones z WHERE z.fiche_id = f.id AND z.sens IN ('${sens}', 'les_deux')
  AND z.zone_id IN (
    WITH RECURSIVE haut AS (SELECT id, parent_id FROM zones WHERE id = $${n}
      UNION SELECT y.id, y.parent_id FROM zones y JOIN haut ON y.id = haut.parent_id),
    bas AS (SELECT id FROM zones WHERE id = $${n} UNION SELECT y.id FROM zones y JOIN bas ON y.parent_id = bas.id)
    SELECT id FROM haut UNION SELECT id FROM bas))`;

const livreurs: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {
  app.put('/listings/:id/courier', { schema: { tags: ['livreurs'], security: securise, params: paramsId, body: saisie } }, async (req) => {
    const s = await exiger(db, req);
    const p = req.body;
    await transaction(db, async (c) => {
      await exigerGestion(c, s.id, req.params.id);
      const zones = [...new Set(p.zones.map((z) => z.zoneId))];
      if (zones.length !== p.zones.length || (await c.query('SELECT 1 FROM zones WHERE id = ANY($1)', [zones])).rowCount !== zones.length) {
        throw invalide('Zone inconnue ou en double.');
      }
      await c.query(
        `INSERT INTO profils_livreur (fiche_id, type_prestataire, experience, vehicules, capacite_kg, colis, services, portees)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (fiche_id) DO UPDATE SET type_prestataire=$2, experience=$3, vehicules=$4,
           capacite_kg=$5, colis=$6, services=$7, portees=$8`,
        [req.params.id, p.typePrestataire, p.experience ?? null, p.vehicules, p.capaciteKg ?? null, p.colis, p.services, p.portees]);
      await c.query('DELETE FROM livreur_zones WHERE fiche_id = $1', [req.params.id]);
      for (const z of p.zones) await c.query('INSERT INTO livreur_zones VALUES ($1,$2,$3)', [req.params.id, z.zoneId, z.sens]);
      await protegerPosition(c, req.params.id);
      await c.query(`UPDATE utilisateurs SET role = 'livreur' WHERE id = $1 AND role IN ('utilisateur','prestataire')`, [s.id]);
    });
    return (await profils(db, [req.params.id])).get(req.params.id);
  });

  app.get('/couriers', {
    schema: { tags: ['livreurs'], querystring: z.object({
      zoneDepartId: id.optional(), zoneArriveeId: id.optional(), vehicule: z.enum(VEHICULES).optional(),
      capaciteMinKg: z.coerce.number().int().min(1).optional(), service: z.enum(SERVICES).optional(),
      portee: z.enum(PORTEES).optional(), disponible: drapeau, verifie: drapeau,
      noteMin: z.coerce.number().min(1).max(5).optional(), ...pagination,
    }) },
  }, async (req) => {
    const p = req.query;
    const valeurs: unknown[] = [];
    const v = (x: unknown) => valeurs.push(x);
    const filtres = [`f.statut = 'publiee'`, `f.fermeture = 'aucune'`];
    if (p.zoneDepartId) filtres.push(couvre(v(p.zoneDepartId), 'depart'));
    if (p.zoneArriveeId) filtres.push(couvre(v(p.zoneArriveeId), 'arrivee'));
    if (p.vehicule) filtres.push(`$${v(p.vehicule)} = ANY(l.vehicules)`);
    if (p.capaciteMinKg) filtres.push(`l.capacite_kg >= $${v(p.capaciteMinKg)}`);
    if (p.service) filtres.push(`$${v(p.service)} = ANY(l.services)`);
    if (p.portee) filtres.push(`$${v(p.portee)} = ANY(l.portees)`);
    if (p.disponible) filtres.push(`f.disponibilite = 'disponible'`);
    if (p.verifie) filtres.push('f.verifiee');
    if (p.noteMin) filtres.push(`(SELECT avg(note) FROM avis WHERE fiche_id = f.id AND statut = 'publie') >= $${v(p.noteMin)}`);
    const depuis = `FROM fiches f JOIN profils_livreur l ON l.fiche_id = f.id WHERE ${filtres.join(' AND ')}`;
    const total = (await db.query(`SELECT count(*)::int AS n ${depuis}`, valeurs)).rows[0].n;
    const { rows } = await db.query(
      `SELECT f.id ${depuis} ORDER BY (f.disponibilite = 'disponible') DESC, f.verifiee DESC, f.nom, f.id
       LIMIT $${v(p.parPage)} OFFSET $${v((p.page - 1) * p.parPage)}`, valeurs);
    const ids = rows.map((r) => r.id);
    const [fiches, detail] = [await lireFiches(db, ids, false, config.confirmationJours), await profils(db, ids)];
    return { items: fiches.map((f) => ({ ...f, livreur: detail.get(f.id) })), total, page: p.page, parPage: p.parPage };
  });

  app.get('/listings/:id/courier', { schema: { tags: ['livreurs'], params: paramsId } }, async (req) => {
    const publiee = await db.query(`SELECT 1 FROM fiches WHERE id = $1 AND statut = 'publiee'`, [req.params.id]);
    const profil = publiee.rowCount ? (await profils(db, [req.params.id])).get(req.params.id) : undefined;
    if (!profil) throw introuvable('Profil livreur');
    return profil;
  });
};
export default livreurs;
