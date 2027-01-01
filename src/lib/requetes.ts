import { useCallback, useEffect, useRef, useState } from 'react';

interface Etat<T> { base: string; data?: T; erreur?: unknown }

/** Charge une donnée au montage et à chaque changement de `cles`. Une réponse dépassée est ignorée. */
export function useCharge<T>(charger: () => Promise<T>, cles: unknown[]) {
  const base = JSON.stringify(cles);
  const [tour, setTour] = useState(0);
  const [etat, setEtat] = useState<Etat<T> | null>(null);
  const fonction = useRef(charger);
  useEffect(() => { fonction.current = charger; });

  useEffect(() => {
    let actif = true;
    fonction.current().then(
      (data) => { if (actif) setEtat({ base, data }); },
      // Un rechargement en échec garde les données déjà affichées.
      (erreur: unknown) => { if (actif) setEtat((p) => ({ base, erreur, data: p?.base === base ? p.data : undefined })); },
    );
    return () => { actif = false; };
  }, [base, tour]);

  const recharger = useCallback(() => setTour((t) => t + 1), []);
  const courant = etat?.base === base ? etat : null;
  return { data: courant?.data, erreur: courant?.erreur, chargement: !courant, recharger };
}

export interface Info { type: 'succes' | 'erreur' | 'info'; texte?: string; erreur?: unknown }

/** Exécute une action (enregistrement, envoi…) et garde son résultat à afficher. */
export function useAction() {
  const [occupe, setOccupe] = useState(false);
  const [info, setInfo] = useState<Info | null>(null);
  const lancer = async <T,>(action: () => Promise<T>, succes?: string, ensuite?: (r: T) => void): Promise<boolean> => {
    setOccupe(true);
    setInfo(null);
    try {
      const r = await action();
      if (succes) setInfo({ type: 'succes', texte: succes });
      ensuite?.(r);
      return true;
    } catch (erreur) {
      setInfo({ type: 'erreur', erreur });
      return false;
    } finally {
      setOccupe(false);
    }
  };
  return { occupe, info, setInfo, lancer };
}
