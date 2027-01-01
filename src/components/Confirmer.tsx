import { useState } from 'react';

/** Action difficile à annuler : un second appui la confirme. */
export default function Confirmer({ libelle, question, onConfirmer, disabled }: {
  libelle: string; question: string; onConfirmer: () => void; disabled?: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  if (!ouvert) return <button type="button" className="btn-discret btn-danger" disabled={disabled} onClick={() => setOuvert(true)}>{libelle}</button>;
  return (
    <div className="confirmer" role="alertdialog" aria-label={libelle}>
      <p>{question}</p>
      <div className="actions-formulaire">
        <button type="button" className="btn-secondaire" autoFocus onClick={() => setOuvert(false)}>Annuler</button>
        <button type="button" className="btn-danger-plein" disabled={disabled} onClick={() => { setOuvert(false); onConfirmer(); }}>{libelle}</button>
      </div>
    </div>
  );
}
