import { envoyerCollecte } from '../api/client';
import { HorsLigneError } from '../api/http';
import type { FicheDraft } from '../types';
import { messageErreur, nouvelleCle } from './format';

/*
 * Collectes gardées sur l'appareil (cahier des charges, 6.5).
 * - brouillon : l'agent n'a pas fini ; jamais envoyé sans son accord ;
 * - a_envoyer : soumise sans réseau ; part à la reconnexion ;
 * - refusee : le serveur a répondu non ; à corriger par l'agent.
 */
const CLE = 'fila.collectes.v2';

export type StatutLocal = 'brouillon' | 'a_envoyer' | 'refusee';
export interface CollecteLocale {
  /** Sert aussi de clé d'envoi : un nouvel essai ne crée pas de doublon. */
  id: string;
  agentId: string;
  fiche: FicheDraft;
  consentementDate: string;
  statut: StatutLocal;
  erreur?: string;
  maj: string;
}

function toutes(): CollecteLocale[] {
  try {
    return JSON.parse(localStorage.getItem(CLE) ?? '[]') as CollecteLocale[];
  } catch {
    return [];
  }
}
const ecrire = (liste: CollecteLocale[]) => localStorage.setItem(CLE, JSON.stringify(liste));

export const lireLocales = (agentId: string) => toutes().filter((c) => c.agentId === agentId);
export const lireLocale = (agentId: string, id: string) => lireLocales(agentId).find((c) => c.id === id);
export const supprimerLocale = (id: string) => ecrire(toutes().filter((c) => c.id !== id));
export const nouvelIdLocal = () => `loc-${nouvelleCle()}`;

export function enregistrerLocale(c: Omit<CollecteLocale, 'maj'>) {
  ecrire([...toutes().filter((x) => x.id !== c.id), { ...c, maj: new Date().toISOString() }]);
}

let enCours: Promise<{ envoyees: number; refusees: number; reste: number }> | null = null;

/** Envoie les collectes soumises. Les brouillons ne partent pas. Un seul envoi à la fois. */
export function synchroniser(agentId: string) {
  enCours ??= (async () => {
    let envoyees = 0;
    let refusees = 0;
    for (const c of lireLocales(agentId).filter((x) => x.statut === 'a_envoyer')) {
      try {
        await envoyerCollecte({ cleClient: c.id, consentementDate: c.consentementDate, fiche: c.fiche });
        supprimerLocale(c.id);
        envoyees++;
      } catch (e) {
        if (e instanceof HorsLigneError) break;
        // Une panne passagère ou une session expirée ne doit pas demander de correction.
        const statut = (e as { statut?: number }).statut ?? 500;
        if (statut >= 500 || statut === 401 || statut === 429) break;
        enregistrerLocale({ ...c, statut: 'refusee', erreur: messageErreur(e) });
        refusees++;
      }
    }
    return { envoyees, refusees, reste: lireLocales(agentId).filter((x) => x.statut === 'a_envoyer').length };
  })().finally(() => { enCours = null; });
  return enCours;
}
