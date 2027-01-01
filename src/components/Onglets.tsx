import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

export interface Onglet<T extends string> { id: T; libelle: string }

/** Onglet courant, gardé dans l'adresse : le retour arrière et le partage du lien fonctionnent. */
export function useOnglet<T extends string>(onglets: Onglet<T>[], cle = 'onglet') {
  const [params, setParams] = useSearchParams();
  const actif = onglets.find((o) => o.id === params.get(cle))?.id ?? onglets[0]?.id;
  const choisir = (id: T) => setParams(cle === 'onglet' ? { onglet: id } : { onglet: params.get('onglet') ?? '', [cle]: id });
  return [actif, choisir] as const;
}

export default function Onglets<T extends string>({ onglets, actif, onChange, libelle }: {
  onglets: Onglet<T>[]; actif: T; onChange: (id: T) => void; libelle: string;
}) {
  const barre = useRef<HTMLElement>(null);
  // Sur mobile la barre défile : l'onglet ouvert reste visible.
  useEffect(() => {
    const nav = barre.current;
    const bouton = nav?.querySelector<HTMLElement>('.actif');
    if (nav && bouton) nav.scrollLeft = bouton.offsetLeft - nav.offsetLeft - (nav.clientWidth - bouton.offsetWidth) / 2;
  }, [actif]);
  return (
    <nav ref={barre} className="onglets" aria-label={libelle}>
      {onglets.map((o) => (
        <button key={o.id} type="button" aria-current={actif === o.id ? 'page' : undefined}
          className={actif === o.id ? 'onglet actif' : 'onglet'} onClick={() => onChange(o.id)}>{o.libelle}</button>
      ))}
    </nav>
  );
}
