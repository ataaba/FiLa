import { hacherCode, normaliserContact, nouveauCode } from './auth.js';
import { chargerConfig } from './config.js';
import { creerPool, journaliser } from './db.js';

// Crée ou promeut le premier super administrateur : npm run super-admin -- courriel@domaine
const contact = normaliserContact(process.argv[2] ?? '');
if (!contact) throw new Error('Indiquez un courriel ou un numéro (+221…).');
const config = chargerConfig();
const db = creerPool(config.databaseUrl);
const { rows } = await db.query(
  `INSERT INTO utilisateurs (nom, contact, role) VALUES ('Super administrateur', $1, 'super_admin')
   ON CONFLICT (contact) DO UPDATE SET role = 'super_admin', statut = 'actif' RETURNING id`, [contact]);
await journaliser(db, rows[0].id, 'amorcage_super_admin', `utilisateurs:${rows[0].id}`);
// Code de première connexion, affiché ici : aucun fournisseur d'envoi n'est nécessaire.
const code = nouveauCode();
await db.query(
  `INSERT INTO codes_confirmation (contact, code_hash, expire_le) VALUES ($1, $2, now() + interval '24 hours')
   ON CONFLICT (contact) DO UPDATE SET code_hash = $2, expire_le = now() + interval '24 hours', essais = 0, envoye_le = now()`,
  [contact, hacherCode(config.authSecret, contact, code)]);
console.log(`Super administrateur prêt. Code de première connexion (24 h) : ${code}
Utilisez-le avec POST /api/v1/auth/verify et choisissez un mot de passe (champ motDePasse).`);
await db.end();
