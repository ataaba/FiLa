/* Essai de charge de la recherche sur une base jetable : npm run charge [nombre de fiches] */
import { indexer } from '../src/fiches.js';
import { preparer } from '../test/outils.js';

const N = Number(process.argv[2] ?? 20_000);
const m = await preparer('fila_charge');
await m.db.query(
  `WITH z AS (SELECT array_agg(id) AS ids FROM zones WHERE type IN ('commune','quartier')),
        c AS (SELECT array_agg(id) AS ids FROM categories WHERE parent_id IS NOT NULL)
   INSERT INTO fiches (nom, description, statut, zone_id, repere, gps, texte_recherche)
   SELECT 'Atelier ' || i, 'Service numero ' || i, 'publiee', z.ids[1 + i % array_length(z.ids,1)], 'Rue ' || i,
     ST_SetSRID(ST_MakePoint(-17.5 + random() / 5, 14.65 + random() / 10), 4326)::geography,
     'atelier ' || i || ' service ' || (ARRAY['couture','menuiserie','coiffure','plomberie','restaurant'])[1 + i % 5]
   FROM z, c, generate_series(1, $1::int) i`, [N]);
await m.db.query(`INSERT INTO fiche_categories (fiche_id, categorie_id)
  SELECT f.id, (SELECT id FROM categories WHERE parent_id IS NOT NULL ORDER BY md5(f.id::text || id::text) LIMIT 1) FROM fiches f
  WHERE NOT EXISTS (SELECT 1 FROM fiche_categories WHERE fiche_id = f.id)`);
await indexer(m.db);
await m.db.query('VACUUM ANALYZE');

const requetes = {
  'mot-clé': '/search?q=couture',
  'mot-clé + zone': `/search?q=menuiserie&zoneId=${m.ref.plateau}`,
  'proximité 2 km': '/search?lat=14.69&lng=-17.45&rayonKm=2',
  'ouvert': '/search?ouvert=1',
  'sans filtre': '/search',
};
console.log(`${N} fiches, 10 requêtes simultanées, 50 par scénario (ms)`);
for (const [nom, chemin] of Object.entries(requetes)) {
  const temps: number[] = [];
  for (let lot = 0; lot < 5; lot++) {
    await Promise.all(Array.from({ length: 10 }, async () => {
      const t = performance.now();
      const r = await m.appeler('GET', chemin);
      if (r.statut !== 200) throw new Error(r.texte);
      temps.push(performance.now() - t);
    }));
  }
  temps.sort((a, b) => a - b);
  console.log(`${nom.padEnd(18)} médiane ${Math.round(temps[25])}  p95 ${Math.round(temps[47])}`);
}
await m.fermer();
