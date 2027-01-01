import { useReferentiels } from '../lib/referentiels';
import type { TypeZone } from '../types';

/** L'établissement se situe dans une commune, un quartier ou un village. */
export const LIEUX: TypeZone[] = ['commune', 'quartier', 'village'];

export default function ChoixZone({ id, valeur, onChange, vide = 'Choisir une zone', types, exclure }: {
  id?: string; valeur: string; onChange: (id: string) => void; vide?: string; types?: TypeZone[]; exclure?: string[];
}) {
  const { zones, zoneComplete } = useReferentiels();
  return (
    <select id={id} value={valeur} onChange={(e) => onChange(e.target.value)}>
      <option value="">{vide}</option>
      {zones.filter((z) => (types ? types.includes(z.type) : z.type !== 'pays') && (!exclure?.includes(z.id) || z.id === valeur))
        .map((z) => <option key={z.id} value={z.id}>{zoneComplete(z)}</option>)}
    </select>
  );
}

/** Sélection de plusieurs zones. */
export function ChoixZones({ libelle, valeurs, onChange }: { libelle: string; valeurs: string[]; onChange: (ids: string[]) => void }) {
  const { nomZone } = useReferentiels();
  return (
    <div className="champ">
      <label>{libelle}
        <ChoixZone valeur="" vide="Ajouter une zone" exclure={valeurs} onChange={(id) => { if (id) onChange([...valeurs, id]); }} />
      </label>
      {valeurs.length > 0 && (
        <ul className="puces">
          {valeurs.map((id) => (
            <li key={id}>
              <button type="button" className="puce" onClick={() => onChange(valeurs.filter((x) => x !== id))} aria-label={`Retirer ${nomZone(id)}`}>
                {nomZone(id)} <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
