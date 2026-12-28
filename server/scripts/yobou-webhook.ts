/* Déclare l'adresse de FiLa chez Yobou Colis et affiche la clé de signature : npm run yobou:webhook -- https://…/api/v1/webhooks/yobou */
import { chargerConfig } from '../src/config.js';
import { appelerYobou } from '../src/integrations/yobou.js';

const config = chargerConfig();
const url = process.argv[2];
if (!config.yobou || !url) throw new Error('Définissez les variables YOBOU_* et indiquez l’adresse publique du webhook.');
const r = await appelerYobou(config.yobou, 'PUT', '/portal/merchant/webhook', { url });
if (r.statut >= 300) throw new Error(`Refusé (${r.statut}) : ${String(r.corps.message ?? '')}`);
console.log(`Webhook enregistré. Placez cette valeur dans YOBOU_WEBHOOK_SECRET :\n${String(r.corps.secret)}`);
