import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Config } from '../config.js';

/*
 * Connecteur Yobou Colis (6.3), calé sur son API réelle (dépôt yoboucolis, apps/api) :
 * FiLa y possède un compte MARCHAND relié à une fiche client.
 *   POST /auth/login          { tenantSlug, email, password } → { accessToken }
 *   POST /portal/shipments    l'expéditeur est toujours la fiche du marchand ; 409 + `shipment` si la commande existe
 *   PUT  /portal/merchant/webhook { url } → { secret }
 * Webhook : `x-yobou-signature: t=<secondes>,v1=<HMAC-SHA256 de "t.corps">`.
 */
type Acces = NonNullable<Config['yobou']>;

export interface Expedition {
  orderReference: string;
  recipient: { name: string; phone: string; address: string; commune?: string; landmark?: string };
  instructions: string;
  parcels: { description: string; weightKg?: number }[];
}

const jetons = new Map<string, string>();
const delai = () => AbortSignal.timeout(10_000);

async function connexion(a: Acces): Promise<string> {
  const r = await fetch(`${a.url}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tenantSlug: a.entreprise, email: a.courriel, password: a.motDePasse }), signal: delai(),
  });
  if (!r.ok) throw new Error(`Connexion Yobou Colis refusée (${r.status}).`);
  const jeton = ((await r.json()) as { accessToken: string }).accessToken;
  jetons.set(a.url + a.courriel, jeton);
  return jeton;
}

/** Appel authentifié ; le jeton (15 minutes) est renouvelé une fois s'il a expiré. */
export async function appelerYobou(a: Acces, methode: 'POST' | 'PUT', chemin: string, corps: object) {
  const envoyer = (jeton: string) => fetch(`${a.url}${chemin}`, {
    method: methode, headers: { 'content-type': 'application/json', authorization: `Bearer ${jeton}` },
    body: JSON.stringify(corps), signal: delai(),
  });
  let r = await envoyer(jetons.get(a.url + a.courriel) ?? await connexion(a));
  if (r.status === 401) r = await envoyer(await connexion(a));
  return { statut: r.status, corps: (await r.json().catch(() => ({}))) as Record<string, unknown> };
}

interface Cree { reference?: string; parcels?: { trackingNumber?: string; publicToken?: string; status?: string }[] }

export async function transmettre(a: Acces, expedition: Expedition) {
  const r = await appelerYobou(a, 'POST', '/portal/shipments', {
    serviceType: 'HOME_DELIVERY', ...(a.agenceDepart && { originAgencyId: a.agenceDepart }), ...expedition,
  });
  // 409 avec l'expédition existante : un essai précédent avait abouti sans que la réponse nous parvienne.
  const creee = (r.statut === 409 ? r.corps.shipment : r.statut < 300 ? r.corps : undefined) as Cree | undefined;
  if (!creee?.reference) throw new Error(`Yobou Colis a répondu ${r.statut} : ${String(r.corps.message ?? '')}`.slice(0, 250));
  const colis = creee.parcels?.[0];
  return {
    reference: creee.reference,
    numeroSuivi: colis?.trackingNumber ?? null,
    etat: colis?.status ?? null,
    urlSuivi: a.urlSuivi && colis?.publicToken ? `${a.urlSuivi}/${encodeURIComponent(colis.publicToken)}` : null,
  };
}

export function signatureValide(secret: string, entete: string, corps: string): boolean {
  const m = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(entete);
  if (!m || Math.abs(Date.now() / 1000 - Number(m[1])) > 300) return false;
  const attendue = createHmac('sha256', secret).update(`${m[1]}.${corps}`).digest();
  return timingSafeEqual(Buffer.from(m[2], 'hex'), attendue);
}
