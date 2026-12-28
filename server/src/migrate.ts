import { chargerConfig } from './config.js';
import { creerPool } from './db.js';
import { migrer } from './migrations.js';

const db = creerPool(chargerConfig().databaseUrl);
const faites = await migrer(db);
console.log(faites.length ? `Migrations appliquées : ${faites.join(', ')}` : 'Base à jour.');
await db.end();
