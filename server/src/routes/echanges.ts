import { parse } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { analyser } from '../antivirus.js';
import { exiger, permettre } from '../auth.js';
import { journaliser, transaction } from '../db.js';
import type { Permission } from '../droits.js';
import { conflit, introuvable, invalide } from '../errors.js';
import { creerFiche } from '../fiches.js';
import { ficheSaisie, paramsId, securise, type FicheSaisie } from '../schemas.js';
import { descendants } from './annuaire.js';
import { doublonsProbables } from './terrain.js';

export const COLONNES_IMPORT = ['nom', 'categorie', 'zone', 'repere', 'telephone', 'description', 'lat', 'lng'];
const LIGNES_MAX = 2000;

async function lireTableur(nom: string, contenu: Buffer): Promise<Record<string, string>[]> {
  if (/\.xlsx$/i.test(nom)) {
    const classeur = new ExcelJS.Workbook();
    await classeur.xlsx.load(contenu as unknown as ExcelJS.Buffer);
    const feuille = classeur.worksheets[0];
    if (!feuille || feuille.rowCount > LIGNES_MAX + 1) throw invalide(`Feuille vide ou de plus de ${LIGNES_MAX} lignes.`);
    const entetes: string[] = [];
    feuille.getRow(1).eachCell((c, i) => { entetes[i] = c.text.trim().toLowerCase(); });
    const lignes: Record<string, string>[] = [];
    feuille.eachRow((r, n) => {
      if (n > 1) lignes.push(Object.fromEntries(entetes.map((e, i) => [e, r.getCell(i).text.trim()]).filter(Boolean)));
    });
    return lignes;
  }
  const lignes = parse(contenu, {
    bom: true, trim: true, skip_empty_lines: true, delimiter: [';', ','], relax_column_count: true,
    columns: (e: string[]) => e.map((x) => x.trim().toLowerCase()),
  }) as Record<string, string>[];
  if (lignes.length > LIGNES_MAX) throw invalide(`${LIGNES_MAX} lignes au maximum.`);
  return lignes;
}

/** Une cellule commençant par = + - @ serait exécutée comme formule par un tableur. */
export const cellule = (v: unknown) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** CSV par défaut ; classeur Excel avec ?format=xlsx (les valeurs y restent du texte, jamais des formules). */
async function tableau(reply: FastifyReply, format: 'csv' | 'xlsx', nom: string, lignes: Record<string, unknown>[], colonnes: string[]) {
  if (format === 'xlsx') {
    const classeur = new ExcelJS.Workbook();
    const feuille = classeur.addWorksheet('FiLa');
    feuille.addRow(colonnes);
    for (const l of lignes) feuille.addRow(colonnes.map((c) => l[c] ?? ''));
    return reply.header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('content-disposition', `attachment; filename="${nom}.xlsx"`).send(Buffer.from(await classeur.xlsx.writeBuffer()));
  }
  const corps = [colonnes.join(';'), ...lignes.map((l) => colonnes.map((c) => cellule(l[c])).join(';'))].join('\r\n');
  return reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${nom}.csv"`).send(`\uFEFF${corps}`);
}

interface Ligne { numero: number; fiche?: FicheSaisie; erreurs: string[]; doublons: string[] }

const format = z.enum(['csv', 'xlsx']).default('csv');

const echanges: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {
  const schema = { tags: ['import-export'], security: securise };
  const droit = (req: FastifyRequest, p: Permission) => permettre(db, config, req, p);

  app.post('/admin/imports', { schema: { ...schema, consumes: ['multipart/form-data'] } }, async (req, reply) => {
    const s = await droit(req, 'echanges');
    const fichier = await req.file();
    if (!fichier || !/\.(csv|xlsx)$/i.test(fichier.filename)) throw invalide('Fichier .csv ou .xlsx attendu.');
    const contenu = await fichier.toBuffer();
    await analyser(config, contenu);
    let brutes: Record<string, string>[];
    try {
      brutes = await lireTableur(fichier.filename, contenu);
    } catch (e) {
      if ((e as { statusCode?: number }).statusCode) throw e;
      throw invalide('Fichier illisible.');
    }
    // Résolution des noms de catégorie et de zone, sans accents ni casse.
    const index = async (sql: string) => new Map((await db.query(sql)).rows.map((r) => [r.cle as string, r.id as string]));
    const categories = await index(`SELECT lower(unaccent(nom)) AS cle, id FROM categories WHERE actif`);
    const zones = await index(`SELECT lower(unaccent(v)) AS cle, id FROM zones, unnest(array_prepend(nom, variantes)) v
      WHERE type IN ('commune','quartier','village')`);
    const sansAccent = (t = '') => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

    const lignes: Ligne[] = [];
    const vus = new Set<string>();
    for (const [i, l] of brutes.entries()) {
      const erreurs: string[] = [];
      const categorie = categories.get(sansAccent(l.categorie));
      const zone = zones.get(sansAccent(l.zone));
      if (!categorie) erreurs.push('Catégorie inconnue.');
      if (!zone) erreurs.push('Zone inconnue.');
      const r = ficheSaisie.safeParse({
        nom: l.nom, description: l.description ?? '', repere: l.repere,
        categorieIds: [categorie ?? '00000000-0000-4000-8000-000000000000'], zoneId: zone ?? '00000000-0000-4000-8000-000000000000',
        contacts: l.telephone ? [{ type: 'telephone', valeur: l.telephone, public: true }] : [],
        ...(l.lat && l.lng && { gps: { lat: Number(l.lat.replace(',', '.')), lng: Number(l.lng.replace(',', '.')) } }),
      });
      if (!r.success) erreurs.push(...r.error.issues.map((x) => `${x.path.join('.')} : ${x.message}`));
      const fiche = r.success && !erreurs.length ? r.data : undefined;
      let doublons: string[] = [];
      if (fiche) {
        const cle = `${sansAccent(fiche.nom)}|${fiche.zoneId}`;
        if (vus.has(cle)) doublons.push('Ligne répétée dans le fichier');
        vus.add(cle);
        doublons.push(...(await doublonsProbables(db, fiche)).map((d) => d.nom));
      }
      lignes.push({ numero: i + 2, fiche, erreurs, doublons });
    }
    const r = await db.query('INSERT INTO imports (auteur_id, nom_fichier, lignes) VALUES ($1,$2,$3) RETURNING id',
      [s.id, fichier.filename.slice(0, 200), JSON.stringify(lignes)]);
    return reply.status(201).send({
      id: r.rows[0].id, total: lignes.length,
      valides: lignes.filter((l) => l.fiche && !l.doublons.length).length,
      erreurs: lignes.filter((l) => l.erreurs.length).map(({ numero, erreurs }) => ({ numero, erreurs })),
      doublons: lignes.filter((l) => l.doublons.length).map(({ numero, doublons }) => ({ numero, doublons })),
    });
  });

  // Les fiches importées passent par la validation, comme toutes les autres.
  app.post('/admin/imports/:id/apply', { schema: { ...schema, params: paramsId, body: z.object({ inclureDoublons: z.boolean().default(false) }) } },
    async (req) => {
      const s = await droit(req, 'echanges');
      return transaction(db, async (c) => {
        const i = (await c.query(`SELECT lignes FROM imports WHERE id = $1 AND statut = 'apercu' FOR UPDATE`, [req.params.id])).rows[0];
        if (!i) throw introuvable('Aperçu d’import');
        const creees: string[] = [];
        for (const l of i.lignes as Ligne[]) {
          if (!l.fiche || (l.doublons.length && !req.body.inclureDoublons)) continue;
          creees.push(await creerFiche(c, l.fiche, { statut: 'soumise', source: `import:${req.params.id}` }));
        }
        await c.query(`UPDATE imports SET statut = 'applique', creees = $2 WHERE id = $1`, [req.params.id, JSON.stringify(creees)]);
        await journaliser(c, s.id, 'importer', `imports:${req.params.id}`);
        return { creees: creees.length };
      });
    });

  // Annulation contrôlée : seules les fiches jamais modifiées depuis l'import sont retirées.
  app.post('/admin/imports/:id/cancel', { schema: { ...schema, params: paramsId } }, async (req) => {
    const s = await droit(req, 'echanges');
    return transaction(db, async (c) => {
      const i = (await c.query(`SELECT creees FROM imports WHERE id = $1 AND statut = 'applique' FOR UPDATE`, [req.params.id])).rows[0];
      if (!i) throw conflit('Seul un import appliqué peut être annulé.');
      const r = await c.query(`UPDATE fiches SET statut = 'archivee', maj_le = now() WHERE id = ANY($1) AND statut = 'soumise'
        AND version = 1 AND responsable_id IS NULL`, [i.creees]);
      await c.query(`UPDATE imports SET statut = 'annule' WHERE id = $1`, [req.params.id]);
      await journaliser(c, s.id, 'annuler_import', `imports:${req.params.id}`);
      return { retirees: r.rowCount, conservees: (i.creees as string[]).length - (r.rowCount ?? 0) };
    });
  });

  app.get('/admin/export/listings.csv', { schema: { ...schema, querystring: z.object({ zoneId: z.uuid().optional(), format }) } }, async (req, reply) => {
    const s = await droit(req, 'echanges');
    // Contacts publics seulement : aucun export de contacts privés ni de justificatifs.
    const { rows } = await db.query(
      `SELECT f.id, f.nom, f.statut, z.nom AS zone, CASE WHEN f.adresse_privee THEN '' ELSE f.repere END AS repere,
         (SELECT string_agg(c.nom, ', ') FROM fiche_categories fc JOIN categories c ON c.id = fc.categorie_id WHERE fc.fiche_id = f.id) AS categories,
         (SELECT string_agg(valeur, ', ') FROM contacts WHERE fiche_id = f.id AND public AND type IN ('telephone','whatsapp')) AS telephone,
         f.verifiee, f.maj_le::date::text AS maj
       FROM fiches f JOIN zones z ON z.id = f.zone_id
       WHERE $1::uuid IS NULL OR f.zone_id IN (${descendants('zones', 1)}) ORDER BY f.nom LIMIT 50000`, [req.query.zoneId ?? null]);
    await journaliser(db, s.id, 'exporter', 'fiches');
    return tableau(reply, req.query.format, 'fiches', rows, ['id', 'nom', 'statut', 'categories', 'zone', 'repere', 'telephone', 'verifiee', 'maj']);
  });

  // Le professionnel récupère ses propres fiches.
  app.get('/me/export/listings.csv', { schema: { ...schema, querystring: z.object({ format }) } }, async (req, reply) => {
    const s = await exiger(db, req);
    const { rows } = await db.query(
      `SELECT f.nom, f.statut, f.description, f.repere,
         (SELECT string_agg(valeur, ', ') FROM contacts WHERE fiche_id = f.id) AS contacts
       FROM fiches f WHERE responsable_id = $1 OR organisation_id IN (SELECT organisation_id FROM membres WHERE utilisateur_id = $1 AND droit <> 'collaborateur')
       ORDER BY f.nom`, [s.id]);
    return tableau(reply, req.query.format, 'mes-fiches', rows, ['nom', 'statut', 'description', 'repere', 'contacts']);
  });

  /* ---------- Rapports ---------- */

  const rapports = async (jours: number) => {
    const q = async (sql: string) => (await db.query(sql, sql.includes('$1') ? [jours] : [])).rows;
    const depuis = (col: string) => `${col} > now() - make_interval(days => $1)`;
    return {
      fichesParZone: await q(`SELECT z.nom AS zone, count(*)::int AS total FROM fiches f JOIN zones z ON z.id = f.zone_id WHERE f.statut = 'publiee' GROUP BY z.nom ORDER BY total DESC`),
      fichesParCategorie: await q(`SELECT c.nom AS categorie, count(*)::int AS total FROM fiche_categories fc JOIN categories c ON c.id = fc.categorie_id
        JOIN fiches f ON f.id = fc.fiche_id WHERE f.statut = 'publiee' GROUP BY c.nom ORDER BY total DESC`),
      inscriptions: await q(`SELECT role, count(*)::int AS total FROM utilisateurs WHERE supprime_le IS NULL AND ${depuis('cree_le')} GROUP BY role ORDER BY role`),
      fichesActualisees: (await q(`SELECT count(*)::int AS total FROM fiches WHERE ${depuis('maj_le')}`))[0].total,
      demandes: await q(`SELECT type, statut, count(*)::int AS total FROM demandes WHERE ${depuis('cree_le')} GROUP BY type, statut ORDER BY type, statut`),
      avis: await q(`SELECT statut, count(*)::int AS total FROM avis WHERE ${depuis('cree_le')} GROUP BY statut ORDER BY statut`),
      recherchesSansResultat: await q(`SELECT q, count(*)::int AS total FROM recherches_vides WHERE ${depuis('date')} AND q IS NOT NULL GROUP BY q ORDER BY total DESC LIMIT 50`),
      agents: await q(`SELECT u.nom, count(*)::int AS collectes, count(*) FILTER (WHERE f.statut = 'publiee')::int AS validees
        FROM collectes c JOIN utilisateurs u ON u.id = c.agent_id JOIN fiches f ON f.id = c.fiche_id WHERE ${depuis('c.recue_le')} GROUP BY u.nom ORDER BY collectes DESC`),
    };
  };
  const periode = z.object({ jours: z.coerce.number().int().min(1).max(365).default(30) });

  app.get('/admin/statistics', { schema: { ...schema, tags: ['rapports'], querystring: periode } }, async (req) => {
    await droit(req, 'rapports');
    return rapports(req.query.jours);
  });

  app.get('/admin/statistics.csv', { schema: { ...schema, tags: ['rapports'], querystring: periode.extend({ format }) } }, async (req, reply) => {
    await droit(req, 'rapports');
    const r = await rapports(req.query.jours);
    const lignes = Object.entries(r).flatMap(([rapport, v]) =>
      (Array.isArray(v) ? v : [{ total: v }]).map((l: Record<string, unknown>) => {
        const { total, collectes, ...reste } = l;
        return { rapport, libelle: Object.values(reste).join(' / '), total: total ?? collectes };
      }));
    return tableau(reply, req.query.format, 'rapports', lignes, ['rapport', 'libelle', 'total']);
  });
};
export default echanges;
