import type { Collecte, FicheDraft } from '../types';

/*
 * Brouillons de collecte stockés sur l'appareil (cahier des charges, 6.5).
 * Un brouillon créé sans réseau reste ici jusqu'à sa synchronisation.
 */

const CLE = 'fila.collectes.locales';

export interface BrouillonLocal {
  id: string;
  agentId: string;
  brouillon: FicheDraft;
  consentement: { date: string; agentId: string };
  statut: 'local' | 'envoye' | 'erreur';
  cree: string;
}

export function lireBrouillons(agentId: string): BrouillonLocal[] {
  try {
    const tous: BrouillonLocal[] = JSON.parse(localStorage.getItem(CLE) ?? '[]');
    return tous.filter((b) => b.agentId === agentId);
  } catch {
    return [];
  }
}

function tousBrouillons(): BrouillonLocal[] {
  try {
    return JSON.parse(localStorage.getItem(CLE) ?? '[]');
  } catch {
    return [];
  }
}

function ecrire(liste: BrouillonLocal[]) {
  localStorage.setItem(CLE, JSON.stringify(liste));
}

export function enregistrerLocal(agentId: string, brouillon: FicheDraft, consentement: BrouillonLocal['consentement']): BrouillonLocal {
  const nouveau: BrouillonLocal = {
    id: `loc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    agentId, brouillon, consentement, statut: 'local', cree: new Date().toISOString(),
  };
  ecrire([...tousBrouillons(), nouveau]);
  return nouveau;
}

export function supprimerLocal(id: string) {
  ecrire(tousBrouillons().filter((b) => b.id !== id));
}

/** Envoie les brouillons en attente. `envoyer` renvoie la collecte créée côté serveur. */
export async function synchroniser(
  agentId: string,
  envoyer: (b: BrouillonLocal) => Promise<Collecte>,
): Promise<{ envoyes: number; echecs: number }> {
  let envoyes = 0;
  let echecs = 0;
  for (const b of tousBrouillons().filter((x) => x.agentId === agentId && x.statut === 'local')) {
    try {
      await envoyer(b);
      supprimerLocal(b.id);
      envoyes++;
    } catch {
      echecs++;
    }
  }
  return { envoyes, echecs };
}
