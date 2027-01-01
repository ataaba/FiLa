import { useState } from 'react';

export interface Choix { libelle: string; motif: 'aucun' | 'requis'; principal?: boolean; agir: (motif?: string) => void }

/** Boutons de décision. Un refus demande un motif, transmis à la personne concernée. */
export default function AvecMotif({ choix, disabled, libelleMotif = 'Motif' }: { choix: Choix[]; disabled?: boolean; libelleMotif?: string }) {
  const [ouvert, setOuvert] = useState<Choix['libelle'] | null>(null);
  const [motif, setMotif] = useState('');
  const courant = choix.find((c) => c.libelle === ouvert);
  if (courant) {
    return (
      <form className="formulaire" onSubmit={(e) => { e.preventDefault(); courant.agir(motif.trim()); setOuvert(null); setMotif(''); }}>
        <label>{libelleMotif}<textarea rows={2} maxLength={500} autoFocus value={motif} onChange={(e) => setMotif(e.target.value)} /></label>
        <div className="actions-formulaire">
          <button type="button" className="btn-secondaire" onClick={() => setOuvert(null)}>Annuler</button>
          <button className="btn-principal" disabled={disabled || !motif.trim()}>{courant.libelle}</button>
        </div>
      </form>
    );
  }
  return (
    <div className="actions-formulaire">
      {choix.map((c) => (
        <button key={c.libelle} type="button" disabled={disabled} className={c.principal ? 'btn-principal' : 'btn-secondaire'}
          onClick={() => (c.motif === 'requis' ? setOuvert(c.libelle) : c.agir())}>{c.libelle}</button>
      ))}
    </div>
  );
}
