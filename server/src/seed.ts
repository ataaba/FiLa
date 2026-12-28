import { chargerConfig } from './config.js';
import { creerPool, transaction } from './db.js';
import { semer } from './donnees-demo.js';
import { semerCategories } from './referentiel.js';

// `npm run seed` : données de démonstration. `-- --referentiel` : secteurs seuls (utilisable en production).
const config = chargerConfig();
const referentielSeul = process.argv.includes('--referentiel');
if (config.production && !referentielSeul) throw new Error('Les données de démonstration sont interdites en production.');
const db = creerPool(config.databaseUrl);
if (referentielSeul) {
  console.log((await transaction(db, semerCategories)) ? 'Secteurs créés.' : 'Des catégories existent déjà.');
} else {
  console.log((await semer(db)) ? 'Données de démonstration créées.' : 'La base contient déjà des zones : rien à faire.');
}
await db.end();
