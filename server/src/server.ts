import { creerApp, type Contexte } from './app.js';
import { chargerConfig } from './config.js';
import { creerPool } from './db.js';
import { creerExpediteur } from './integrations/expediteur.js';
import { creerSurveillance, entretien, envoyerNotifications } from './taches.js';

const config = chargerConfig();
if (config.production && !config.smtpUrl && !config.sms) {
  throw new Error('Aucun canal d’envoi des codes : définissez SMTP_URL ou SMS_URL.');
}

const db = creerPool(config.databaseUrl);
const contexte: Contexte = { db, config, expedier: creerExpediteur(config) };
const app = await creerApp(contexte, { logger: true });

const lancer = (tache: () => Promise<unknown>) => tache().catch((e) => app.log.error(e));
const surveiller = creerSurveillance(contexte, (texte) => app.log.error(texte));
lancer(() => entretien(contexte));
const minuteries = [
  setInterval(() => lancer(surveiller), 5 * 60_000),
  setInterval(() => lancer(() => envoyerNotifications(contexte)), 15_000),
  setInterval(() => lancer(() => entretien(contexte)), 24 * 3600_000),
];

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    minuteries.forEach(clearInterval);
    await app.close();
    await db.end();
  });
}
await app.listen({ port: config.port, host: config.hote });
