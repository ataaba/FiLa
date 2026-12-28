import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { aPermission, sessionDe } from '../auth.js';
import { introuvable, invalide } from '../errors.js';
import { lireFiches, voitEnPrive } from '../fiches.js';
import { lireParametre } from '../parametres.js';
import { drapeau, erreurReponse, fichePublique, id, pagination, paramsId, texte } from '../schemas.js';

const coordonnees = {
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  rayonKm: z.coerce.number().positive().max(200).optional(),
};
const recherche = z.object({
  q: z.string().trim().max(100).optional(),
  categorieId: id.optional(),
  zoneId: id.optional(),
  ouvert: drapeau,
  verifiee: drapeau,
  disponible: drapeau,
  domicile: drapeau,
  service: z.string().trim().max(60).optional(),
  noteMin: z.coerce.number().min(1).max(5).optional(),
  ...coordonnees,
  ...pagination,
});

export const descendants = (table: string, n: number) =>
  `WITH RECURSIVE d AS (SELECT id FROM ${table} WHERE id = $${n}
     UNION SELECT t.id FROM ${table} t JOIN d ON t.parent_id = d.id) SELECT id FROM d`;

/** Heure de Dakar. Une fermeture antérieure à l'ouverture signifie « après minuit ». */
export const OUVERT = `f.fermeture = 'aucune' AND EXISTS (
  SELECT 1 FROM jsonb_to_recordset(f.horaires) AS h(jour int, ferme bool, ouverture text, fermeture text),
    LATERAL (SELECT now() AT TIME ZONE 'Africa/Dakar' AS t) m
  WHERE NOT h.ferme AND (
    (h.jour = extract(isodow FROM m.t) - 1 AND to_char(m.t, 'HH24:MI') >= h.ouverture
       AND (to_char(m.t, 'HH24:MI') < h.fermeture OR h.fermeture < h.ouverture))
    OR (h.jour = extract(isodow FROM m.t - interval '1 day') - 1 AND h.fermeture < h.ouverture
       AND to_char(m.t, 'HH24:MI') < h.fermeture)))`;

const annuaire: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {
  app.get('/search', {
    schema: {
      tags: ['annuaire'], querystring: recherche,
      response: {
        200: z.object({
          items: z.array(fichePublique), sponsorises: z.array(fichePublique), total: z.number(), page: z.number(),
          parPage: z.number(), suggestions: z.array(z.string()),
        }),
        400: erreurReponse,
      },
    },
  }, async (req) => {
    const p = req.query;
    const valeurs: unknown[] = [];
    const v = (x: unknown) => valeurs.push(x);
    const filtres = [`f.statut = 'publiee'`, `f.fermeture <> 'definitive'`];
    const pertinence: string[] = [];

    // Chaque mot doit apparaître, sans accents ; une faute de frappe légère est tolérée.
    for (const mot of (p.q ?? '').split(/\s+/).filter(Boolean).slice(0, 8)) {
      const motif = v(`%${mot.replace(/[\\%_]/g, '\\$&')}%`);
      const exact = `f.texte_recherche LIKE lower(unaccent($${motif}))`;
      // `<%` (similarité d'un mot) utilise l'index trigramme, contrairement à l'appel de fonction.
      filtres.push(mot.length >= 4 ? `(${exact} OR lower(unaccent($${v(mot)})) <% f.texte_recherche)` : exact);
      pertinence.push(`(f.nom_recherche LIKE lower(unaccent($${motif})))::int`);
    }
    if (p.categorieId) {
      filtres.push(`EXISTS (SELECT 1 FROM fiche_categories fc WHERE fc.fiche_id = f.id
        AND fc.categorie_id IN (${descendants('categories', v(p.categorieId))}))`);
    }
    if (p.zoneId) {
      const n = v(p.zoneId);
      filtres.push(`(f.zone_id IN (${descendants('zones', n)}) OR EXISTS (SELECT 1 FROM fiche_zones z
        WHERE z.fiche_id = f.id AND z.zone_id IN (${descendants('zones', n)})))`);
    }
    if (p.verifiee) filtres.push('f.verifiee');
    if (p.disponible) filtres.push(`f.disponibilite = 'disponible'`);
    if (p.domicile) filtres.push('f.intervention_domicile');
    if (p.service) {
      const n = v(`%${p.service.replace(/[\\%_]/g, '\\$&')}%`);
      filtres.push(`EXISTS (SELECT 1 FROM contenus k WHERE k.fiche_id = f.id AND k.statut = 'publie' AND k.type IN ('service','produit')
        AND unaccent(k.titre) ILIKE unaccent($${n}))`);
    }
    if (p.noteMin) filtres.push(`(SELECT avg(note) FROM avis WHERE fiche_id = f.id AND statut = 'publie') >= $${v(p.noteMin)}`);
    if (p.ouvert) filtres.push(OUVERT);
    const masquer = await lireParametre(db, 'annuaire.masquer_apres_jours', 0);
    if (masquer) filtres.push(`coalesce(f.date_confirmation, f.maj_le) >= now() - make_interval(days => $${v(masquer)})`);

    let distance = 'NULL::float8';
    if ((p.lat === undefined) !== (p.lng === undefined)) throw invalide('lat et lng vont ensemble.');
    if (p.lat !== undefined) {
      // La position d'un intervenant à adresse privée n'est jamais utilisée.
      const point = `ST_SetSRID(ST_MakePoint($${v(p.lng)}::float8, $${v(p.lat)}::float8), 4326)::geography`;
      distance = `CASE WHEN f.adresse_privee THEN NULL ELSE ST_Distance(f.gps, ${point}) END`;
      // ST_DWithin utilise l'index géographique.
      if (p.rayonKm) filtres.push(`NOT f.adresse_privee AND ST_DWithin(f.gps, ${point}, $${v(p.rayonKm * 1000)})`);
    }

    const conditions = filtres.join(' AND ');
    const nbFiltres = valeurs.length;
    const limite = v(p.parPage);
    const decalage = v((p.page - 1) * p.parPage);
    const { rows } = await db.query(
      `WITH r AS (SELECT f.id, f.nom, f.verifiee, ${distance} AS distance, ${pertinence.join(' + ') || '0'} AS pertinence,
           f.qualite FROM fiches f WHERE ${conditions})
       SELECT (SELECT count(*)::int FROM r) AS total, page.id, page.distance FROM (SELECT 1) t
       LEFT JOIN LATERAL (SELECT * FROM r ORDER BY pertinence DESC, distance NULLS LAST, verifiee DESC, qualite DESC, nom, id
         LIMIT $${limite} OFFSET $${decalage}) page ON true`,
      valeurs);
    const total: number = rows[0].total;
    const trouves = rows.filter((r) => r.id);
    const distances = new Map(trouves.map((r) => [r.id, r.distance]));
    const enrichir = async (ids: string[]) => (await lireFiches(db, ids, false, config.confirmationJours))
      .map((f) => ({ ...f, distanceM: distances.get(f.id) == null ? undefined : Math.round(distances.get(f.id)) }));

    // Résultats sponsorisés : séparés du classement organique, pour la zone ou la catégorie demandée.
    let sponsorises: Awaited<ReturnType<typeof enrichir>> = [];
    if (p.page === 1 && (p.zoneId || p.categorieId)) {
      const n = valeurs.length - 2;
      const s = await db.query(
        `SELECT f.id FROM fiches f WHERE ${conditions} AND EXISTS (SELECT 1 FROM abonnements a JOIN offres o ON o.id = a.offre_id
             WHERE a.fiche_id = f.id AND a.statut = 'actif' AND current_date BETWEEN a.debut AND a.fin AND (o.droits->>'sponsorise')::boolean)
           AND EXISTS (SELECT 1 FROM promotions pr WHERE pr.fiche_id = f.id
           AND current_date BETWEEN pr.debut AND pr.fin
           AND (pr.zone_id IS NULL OR pr.zone_id = $${n + 1}) AND (pr.categorie_id IS NULL OR pr.categorie_id = $${n + 2}))
         ORDER BY random() LIMIT 3`,
        [...valeurs.slice(0, nbFiltres), p.zoneId ?? null, p.categorieId ?? null]);
      sponsorises = (await enrichir(s.rows.map((r) => r.id))).map((f) => ({ ...f, sponsorise: true }));
    }

    const items = await enrichir(trouves.map((r) => r.id));
    let suggestions: string[] = [];
    if (!total) {
      if (p.page === 1) await db.query('INSERT INTO recherches_vides (q, zone_id, categorie_id) VALUES ($1,$2,$3)',
        [p.q || null, p.zoneId ?? null, p.categorieId ?? null]);
      if (p.q) suggestions = await suggerer(p.q);
    } else {
      const vues = [...items, ...sponsorises].map((f) => f.id);
      await db.query(`INSERT INTO evenements (fiche_id, type) SELECT unnest($1::uuid[]), 'recherche'`, [vues]);
    }
    return { items, sponsorises, total, page: p.page, parPage: p.parPage, suggestions };
  });

  async function suggerer(q: string): Promise<string[]> {
    const { rows } = await db.query(
      `SELECT nom FROM (
         SELECT nom FROM categories WHERE actif
         UNION SELECT nom FROM zones WHERE type <> 'pays'
         UNION SELECT nom FROM fiches WHERE statut = 'publiee'
       ) t WHERE word_similarity(lower(unaccent($1)), lower(unaccent(nom))) > 0.3
       ORDER BY word_similarity(lower(unaccent($1)), lower(unaccent(nom))) DESC, nom LIMIT 8`, [q]);
    return rows.map((r) => r.nom);
  }

  app.get('/search/suggest', { schema: { tags: ['annuaire'], querystring: z.object({ q: texte(60) }) } },
    async (req) => ({ suggestions: await suggerer(req.query.q) }));

  // Lien partageable et stable. Public : fiches publiées seulement.
  app.get('/listings/:id', { schema: { tags: ['annuaire'], params: paramsId, response: { 200: fichePublique, 404: erreurReponse } } }, async (req) => {
    const session = await sessionDe(db, req);
    let cible = req.params.id;
    let r = (await db.query('SELECT statut, fusionnee_dans FROM fiches WHERE id = $1', [cible])).rows[0];
    for (let i = 0; r?.fusionnee_dans && i < 5; i++) {
      cible = r.fusionnee_dans;
      r = (await db.query('SELECT statut, fusionnee_dans FROM fiches WHERE id = $1', [cible])).rows[0];
    }
    if (!r) throw introuvable('Fiche');
    const prive = await voitEnPrive(db, session, cible, aPermission(config, session, 'validerFiches'));
    if (!prive && r.statut !== 'publiee') throw introuvable('Fiche');
    if (!prive) await db.query(`INSERT INTO evenements (fiche_id, type) VALUES ($1, 'vue')`, [cible]);
    return (await lireFiches(db, [cible], prive, config.confirmationJours))[0];
  });

  app.get('/listings/:id/content', { schema: { tags: ['annuaire'], params: paramsId } }, async (req) =>
    (await db.query(
      `SELECT k.id, k.type, k.titre, k.description, k.prix_fcfa AS "prixFcfa", k.debut::text, k.fin::text
       FROM contenus k JOIN fiches f ON f.id = k.fiche_id
       WHERE k.fiche_id = $1 AND f.statut = 'publiee' AND k.statut = 'publie'
         AND (k.debut IS NULL OR k.debut <= current_date) AND (k.fin IS NULL OR k.fin >= current_date)
       ORDER BY k.type, k.cree_le DESC`, [req.params.id])).rows);

  // Mesure des clics de contact, sans identifier le visiteur.
  app.post('/listings/:id/events', {
    config: { rateLimit: { max: 60, timeWindow: '10 minutes' } },
    schema: { tags: ['annuaire'], params: paramsId, body: z.object({ type: z.enum(['clic_appel', 'clic_whatsapp', 'clic_itineraire', 'clic_partage']) }) },
  }, async (req, reply) => {
    await db.query(`INSERT INTO evenements (fiche_id, type) SELECT id, $2 FROM fiches WHERE id = $1 AND statut = 'publiee'`,
      [req.params.id, req.body.type]);
    return reply.status(204).send();
  });

  app.post('/listings/:id/reports', {
    config: { rateLimit: { max: 5, timeWindow: '10 minutes' } },
    schema: { tags: ['annuaire'], params: paramsId, body: z.object({ motif: texte(500), avisId: id.optional() }) },
  }, async (req, reply) => {
    const session = await sessionDe(db, req);
    const r = await db.query(
      `INSERT INTO signalements (fiche_id, auteur_id, motif, avis_id, priorite)
       SELECT id, $2, $3, $4::uuid, CASE WHEN $4::uuid IS NULL THEN 2 ELSE 1 END FROM fiches
       WHERE id = $1 AND statut = 'publiee' AND ($4::uuid IS NULL OR EXISTS (SELECT 1 FROM avis WHERE id = $4 AND fiche_id = $1))
       RETURNING id`,
      [req.params.id, session?.id ?? null, req.body.motif, req.body.avisId ?? null]);
    if (!r.rowCount) throw introuvable('Fiche');
    return reply.status(201).send({ id: r.rows[0].id });
  });
};
export default annuaire;
