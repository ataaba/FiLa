/*
 * API Dexpay, selon le contrat déjà employé par ATAABA dans Yobou Colis. Les clés ne figurent ni dans un
 * journal ni dans un message d'erreur.
 *   POST /checkout-sessions               → { data: session }
 *   GET  /checkout-sessions/{reference}   → session
 *   Notification : `x-webhook-signature` = HMAC-SHA256 hexadécimal du corps brut avec la clé secrète.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Config } from '../config.js';

type Acces = NonNullable<Config['dexpay']>;

export interface Session {
  reference: string;
  amount: number;
  currency: string;
  status: string;
  payment_url: string;
  isSandbox?: boolean;
}

export const sandbox = (a: Acces) => !a.secret.startsWith('sk_live_');

async function appeler(a: Acces, methode: 'GET' | 'POST', chemin: string, corps?: object): Promise<unknown> {
  const r = await fetch(a.url + chemin, {
    method: methode, body: corps && JSON.stringify(corps), signal: AbortSignal.timeout(15_000),
    headers: { 'x-api-key': a.cle, 'x-api-secret': a.secret, 'content-type': 'application/json', accept: 'application/json' },
  });
  if (r.status === 404 && methode === 'GET') return null;
  if (!r.ok) {
    // Le motif du refus sert au diagnostic ; il ne contient pas les clés, qui voyagent dans les en-têtes.
    const motif = (await r.text().catch(() => '')).slice(0, 300);
    throw new Error(`Dexpay : ${r.status} ${motif}`);
  }
  return r.json();
}

export async function creerSession(a: Acces, s: { reference: string; libelle: string; montant: number; expireLe: Date }): Promise<Session> {
  const retour = (statut: string) => `${a.urlRetour}?reference=${encodeURIComponent(s.reference)}&status=${statut}`;
  const r = await appeler(a, 'POST', '/checkout-sessions', {
    reference: s.reference, item_name: s.libelle.slice(0, 120), amount: s.montant, currency: 'XOF',
    success_url: retour('success'), failure_url: retour('failure'), webhook_url: a.urlWebhook,
    is_one_shot_payment: true, client_support_fee: a.fraisAuClient, expires_at: s.expireLe.toISOString(), metadata: {},
  });
  return (r as { data: Session }).data;
}

export const lireSession = async (a: Acces, reference: string) =>
  (await appeler(a, 'GET', `/checkout-sessions/${encodeURIComponent(reference)}`)) as Session | null;

export function signatureDexpayValide(a: Acces, corps: string, signature: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
  return timingSafeEqual(createHmac('sha256', a.secret).update(corps).digest(), Buffer.from(signature, 'hex'));
}
