import type { ReactNode } from 'react';
import { Erreur } from './Message';

interface Charge<T> { data?: T; erreur?: unknown; chargement: boolean; recharger: () => void }

/** Chargement, erreur avec nouvel essai, puis contenu. */
export default function Etat<T>({ charge, children }: { charge: Charge<T>; children: (data: T) => ReactNode }) {
  return (
    <>
      {charge.erreur !== undefined && (
        <>
          <Erreur erreur={charge.erreur} />
          <button type="button" className="btn-secondaire" onClick={charge.recharger}>Réessayer</button>
        </>
      )}
      {charge.chargement && <p className="chargement" role="status">Chargement…</p>}
      {charge.data !== undefined && children(charge.data)}
    </>
  );
}
