import { useState } from 'react';
import { creneauxLibres } from '../api/client';
import { aujourdhui, heureFr } from '../lib/format';
import { useCharge } from '../lib/requetes';
import Etat from './Etat';

export default function ChoixCreneau({ ficheId, valeur, onChange }: { ficheId: string; valeur: string; onChange: (debut: string) => void }) {
  const [date, setDate] = useState(aujourdhui);
  const charge = useCharge(() => (date ? creneauxLibres(ficheId, date) : Promise.resolve([])), [ficheId, date]);
  return (
    <div className="champ">
      <label>Jour
        <input type="date" min={aujourdhui()} value={date} onChange={(e) => { setDate(e.target.value); onChange(''); }} />
      </label>
      <Etat charge={charge}>
        {(liste) => (liste.length ? (
          <div className="puces" role="group" aria-label="Heure, à Dakar">
            {liste.map((c) => (
              <button key={c.debut} type="button" className="puce" aria-pressed={valeur === c.debut} onClick={() => onChange(c.debut)}>{heureFr(c.debut)}</button>
            ))}
          </div>
        ) : <p className="petit">Aucun créneau libre ce jour-là. Essayez un autre jour ou appelez le professionnel.</p>)}
      </Etat>
    </div>
  );
}
