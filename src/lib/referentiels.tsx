import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { listerCategories, listerZones } from '../api/client';
import type { Categorie, Zone } from '../types';

/* Catégories et zones : lues une fois, puis gardées sur l'appareil pour la collecte hors ligne. */

interface Donnees { categories: Categorie[]; zones: Zone[] }
interface Valeur extends Donnees {
  pret: boolean;
  recharger: () => Promise<void>;
  nomZone: (id: string | null | undefined) => string;
  nomCategorie: (id: string) => string;
  /** « Médina (Plateau) » : lève l'ambiguïté entre deux lieux du même nom. */
  zoneComplete: (z: Zone) => string;
  /** Secteur (catégorie de premier niveau) d'une catégorie. */
  secteurDe: (id: string | undefined) => Categorie | undefined;
}

const CLE = 'fila.referentiels';
const Contexte = createContext<Valeur | null>(null);

function lireCache(): Donnees {
  try {
    const d = JSON.parse(localStorage.getItem(CLE) ?? '') as Donnees;
    if (Array.isArray(d.categories) && Array.isArray(d.zones)) return d;
  } catch { /* cache absent ou illisible */ }
  return { categories: [], zones: [] };
}

export function ReferentielsProvider({ children }: { children: ReactNode }) {
  const [d, setD] = useState<Donnees>(lireCache);

  const valeur = useMemo<Valeur>(() => {
    const cats = new Map(d.categories.map((c) => [c.id, c]));
    const zones = new Map(d.zones.map((z) => [z.id, z]));
    return {
      ...d,
      pret: d.zones.length > 0 || d.categories.length > 0,
      recharger: () => charger().then(setD),
      nomZone: (id) => zones.get(id ?? '')?.nom ?? '—',
      nomCategorie: (id) => cats.get(id)?.nom ?? '—',
      zoneComplete: (z) => {
        const parent = zones.get(z.parentId ?? '');
        return parent && parent.type !== 'pays' ? `${z.nom} (${parent.nom})` : z.nom;
      },
      secteurDe: (id) => {
        let c = cats.get(id ?? '');
        for (let i = 0; c?.parentId && i < 5; i++) c = cats.get(c.parentId) ?? undefined;
        return c;
      },
    };
  }, [d]);

  // Hors ligne au démarrage : nouvel essai au retour du réseau.
  useEffect(() => {
    const essayer = () => { charger().then(setD).catch(() => undefined); };
    essayer();
    window.addEventListener('online', essayer);
    return () => window.removeEventListener('online', essayer);
  }, []);

  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

async function charger(): Promise<Donnees> {
  const [categories, zones] = await Promise.all([listerCategories(), listerZones()]);
  try { localStorage.setItem(CLE, JSON.stringify({ categories, zones })); } catch { /* stockage plein */ }
  return { categories, zones };
}

export function useReferentiels(): Valeur {
  const v = useContext(Contexte);
  if (!v) throw new Error('useReferentiels doit être utilisé dans ReferentielsProvider');
  return v;
}
