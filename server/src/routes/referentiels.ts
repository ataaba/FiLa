import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { permettre } from '../auth.js';
import { journaliser, transaction } from '../db.js';
import { conflit, introuvable, invalide } from '../errors.js';
import { indexer } from '../fiches.js';
import { id, paramsId, securise, texte } from '../schemas.js';

const CAT = 'id, nom, parent_id AS "parentId", actif, ordre, champs_devis AS "champsDevis"';
const ZONE = 'id, nom, type, parent_id AS "parentId", variantes, repere, lat, lng';
const nom = texte(120);
const zone = z.object({
  nom,
  type: z.enum(['pays', 'region', 'departement', 'commune', 'quartier', 'village']),
  parentId: id.nullable(),
  variantes: z.array(nom).max(20),
  repere: z.string().trim().max(200).nullable(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
});
const categorie = z.object({
  nom, parentId: id.nullable(), actif: z.boolean(), ordre: z.number().int().min(0).max(1000),
  champsDevis: z.array(z.object({ cle: z.string().regex(/^[a-z][a-z0-9_]{0,30}$/), libelle: texte(120), obligatoire: z.boolean() })).max(15),
});
const COLONNES: Record<string, string> = { parentId: 'parent_id', champsDevis: 'champs_devis' };

const referentiels: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {
  const schema = { security: securise, tags: ['referentiels'] };

  app.get('/categories', { schema: { tags: ['referentiels'] } },
    async () => (await db.query(`SELECT ${CAT} FROM categories WHERE fusionnee_dans IS NULL ORDER BY ordre, nom`)).rows);
  app.get('/locations', { schema: { tags: ['referentiels'] } },
    async () => (await db.query(`SELECT ${ZONE} FROM zones ORDER BY nom`)).rows);

  /** Crée ou modifie une entrée de référentiel. Aucune suppression : une catégorie se désactive. */
  async function ecrire(table: 'categories' | 'zones', acteur: string, champs: Record<string, unknown>, cible?: string) {
    const cles = Object.keys(champs);
    if (!cles.length) throw invalide('Aucune modification demandée.');
    const colonnes = cles.map((k) => COLONNES[k] ?? k);
    const valeurs = cles.map((k) => (k === 'champsDevis' ? JSON.stringify(champs[k]) : champs[k]));
    return transaction(db, async (c) => {
      const parent = champs.parentId as string | null | undefined;
      if (parent) {
        if (!(await c.query(`SELECT 1 FROM ${table} WHERE id = $1`, [parent])).rowCount) throw invalide('Parent inconnu.');
        if (cible) {
          const boucle = await c.query(
            `WITH RECURSIVE a AS (SELECT id, parent_id FROM ${table} WHERE id = $1
               UNION SELECT t.id, t.parent_id FROM ${table} t JOIN a ON t.id = a.parent_id)
             SELECT 1 FROM a WHERE id = $2`, [parent, cible]);
          if (boucle.rowCount) throw conflit('Cette hiérarchie formerait une boucle.');
        }
      }
      const sql = cible
        ? `UPDATE ${table} SET ${colonnes.map((col, i) => `${col} = $${i + 2}`).join(', ')} WHERE id = $1`
        : `INSERT INTO ${table} (${colonnes.join(', ')}) VALUES (${colonnes.map((_, i) => `$${i + 1}`).join(', ')})`;
      const r = await c.query(`${sql} RETURNING ${table === 'zones' ? ZONE : CAT}`, cible ? [cible, ...valeurs] : valeurs);
      if (!r.rowCount) throw introuvable();
      // Un changement de nom ou de variante doit se refléter dans la recherche.
      if (cible) await indexer(c);
      await journaliser(c, acteur, cible ? 'modifier' : 'creer', `${table}:${r.rows[0].id}`);
      return r.rows[0];
    });
  }

  const gerant = async (req: Parameters<typeof permettre>[2]) => (await permettre(db, config, req, 'referentiels')).id;

  app.post('/categories', { schema: { ...schema, body: categorie.partial().required({ nom: true }) } },
    async (req) => ecrire('categories', await gerant(req), req.body));
  app.patch('/categories/:id', { schema: { ...schema, params: paramsId, body: categorie.partial() } },
    async (req) => ecrire('categories', await gerant(req), req.body, req.params.id));
  app.post('/locations', { schema: { ...schema, body: zone.partial().required({ nom: true, type: true }) } },
    async (req) => ecrire('zones', await gerant(req), req.body));
  app.patch('/locations/:id', { schema: { ...schema, params: paramsId, body: zone.partial() } },
    async (req) => ecrire('zones', await gerant(req), req.body, req.params.id));

  // Fusion : les fiches et sous-catégories passent à la cible ; la source reste, désactivée.
  app.post('/categories/:id/merge', { schema: { ...schema, params: paramsId, body: z.object({ cibleId: id }) } }, async (req) => {
    const acteur = await gerant(req);
    const source = req.params.id;
    const cible = req.body.cibleId;
    await transaction(db, async (c) => {
      if (source === cible) throw invalide('Choisissez deux catégories différentes.');
      if ((await c.query('SELECT 1 FROM categories WHERE id = ANY($1) AND fusionnee_dans IS NULL', [[source, cible]])).rowCount !== 2) {
        throw introuvable('Catégorie');
      }
      const descendant = await c.query(
        `WITH RECURSIVE d AS (SELECT id FROM categories WHERE parent_id = $1
           UNION SELECT t.id FROM categories t JOIN d ON t.parent_id = d.id) SELECT 1 FROM d WHERE id = $2`, [source, cible]);
      if (descendant.rowCount) throw conflit('La cible est une sous-catégorie de la source.');
      await c.query(
        `INSERT INTO fiche_categories (fiche_id, categorie_id, ordre) SELECT fiche_id, $2, ordre FROM fiche_categories
         WHERE categorie_id = $1 ON CONFLICT DO NOTHING`, [source, cible]);
      await c.query('DELETE FROM fiche_categories WHERE categorie_id = $1', [source]);
      await c.query('UPDATE categories SET parent_id = $2 WHERE parent_id = $1', [source, cible]);
      await c.query('UPDATE promotions SET categorie_id = $2 WHERE categorie_id = $1', [source, cible]);
      await c.query('UPDATE categories SET actif = false, fusionnee_dans = $2 WHERE id = $1', [source, cible]);
      await indexer(c);
      await journaliser(c, acteur, 'fusionner', `categories:${source}>${cible}`);
    });
    return { ok: true };
  });
};
export default referentiels;
