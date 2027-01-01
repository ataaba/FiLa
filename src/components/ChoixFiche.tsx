import { useState } from 'react';
import { rechercher } from '../api/client';
import { useReferentiels } from '../lib/referentiels';
import { useCharge } from '../lib/requetes';
import Etat from './Etat';

export interface FicheChoisie { id: string; nom: string }

/** Recherche d'une fiche publiée par son nom. */
export default function ChoixFiche({ valeur, onChange }: { valeur: FicheChoisie | null; onChange: (f: FicheChoisie | null) => void }) {
  const { nomZone } = useReferentiels();
  const [q, setQ] = useState('');
  const [cherche, setCherche] = useState('');
  const charge = useCharge(() => (cherche ? rechercher({ q: cherche, parPage: 8 }) : Promise.resolve(null)), [cherche]);
  if (valeur) return <p>Fiche : <strong>{valeur.nom}</strong> <button type="button" className="btn-discret" onClick={() => onChange(null)}>Changer</button></p>;
  return (
    <div className="champ">
      <label>Fiche publiée
        <span className="ligne-ajout">
          <input value={q} placeholder="Nom de la fiche" onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setCherche(q.trim()); } }} />
          <button type="button" className="btn-secondaire" onClick={() => setCherche(q.trim())}>Chercher</button>
        </span>
      </label>
      {cherche && (
        <Etat charge={charge}>
          {(r) => (r?.items.length ? (
            <div className="puces">{r.items.map((f) => <button key={f.id} type="button" className="puce" onClick={() => onChange({ id: f.id, nom: f.nom })}>{f.nom}, {nomZone(f.zoneId)}</button>)}</div>
          ) : <p className="petit">Aucune fiche publiée à ce nom.</p>)}
        </Etat>
      )}
    </div>
  );
}
