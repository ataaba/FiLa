import { normaliserContact } from './auth.js';
import { chargerConfig } from './config.js';
import { creerPool, journaliser } from './db.js';

// Crée ou promeut le premier super administrateur : npm run super-admin -- courriel@domaine
const contact = normaliserContact(process.argv[2] ?? '');
if (!contact) throw new Error('Indiquez un courriel ou un numéro (+221…).');
const db = creerPool(chargerConfig().databaseUrl);
const { rows } = await db.query(
  `INSERT INTO utilisateurs (nom, contact, role) VALUES ('Super administrateur', $1, 'super_admin')
   ON CONFLICT (contact) DO UPDATE SET role = 'super_admin', statut = 'actif' RETURNING id`, [contact]);
await journaliser(db, rows[0].id, 'amorcage_super_admin', `utilisateurs:${rows[0].id}`);
console.log('Super administrateur prêt.');
await db.end();
