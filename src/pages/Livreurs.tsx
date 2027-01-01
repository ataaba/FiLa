import { useSearchParams } from 'react-router-dom';
import { rechercherLivreurs } from '../api/client';
import ChoixZone from '../components/ChoixZone';
import Etat from '../components/Etat';
import FicheCard from '../components/FicheCard';
import Message from '../components/Message';
import Pagination from '../components/Pagination';
import { libellePortee, libelleService, libelleVehicule } from '../lib/format';
import { useCharge } from '../lib/requetes';

export default function Livreurs() {
  const [params, setParams] = useSearchParams();
  const lire = (cle: string) => params.get(cle) ?? '';
  const maj = (cle: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (cle !== 'page') next.delete('page');
    if (v) next.set(cle, v); else next.delete(cle);
    setParams(next);
  };
  const res = useCharge(() => rechercherLivreurs({
    zoneDepartId: lire('depart'), zoneArriveeId: lire('arrivee'), vehicule: lire('vehicule'), service: lire('service'), portee: lire('portee'),
    capaciteMinKg: Math.floor(Number(lire('poids'))) || undefined, noteMin: Number(lire('note')) || undefined,
    disponible: lire('disponible') === '1', verifie: lire('verifie') === '1', page: Number(lire('page')) || 1, parPage: 10,
  }), [params.toString()]);

  const choix = (cle: string, libelle: string, options: Record<string, string>) => (
    <label>{libelle}
      <select value={lire(cle)} onChange={(e) => maj(cle, e.target.value || null)}>
        <option value="">Tous</option>
        {Object.entries(options).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </label>
  );

  return (
    <section>
      <h1>Trouver un livreur</h1>
      <div className="filtres">
        <label>Départ<ChoixZone vide="Partout" valeur={lire('depart')} onChange={(id) => maj('depart', id || null)} /></label>
        <label>Arrivée<ChoixZone vide="Partout" valeur={lire('arrivee')} onChange={(id) => maj('arrivee', id || null)} /></label>
        <label className="case">
          <input type="checkbox" checked={lire('disponible') === '1'} onChange={(e) => maj('disponible', e.target.checked ? '1' : null)} />
          Disponible
        </label>
        <label className="case">
          <input type="checkbox" checked={lire('verifie') === '1'} onChange={(e) => maj('verifie', e.target.checked ? '1' : null)} />
          Vérifié
        </label>
        <details open={['vehicule', 'service', 'portee', 'poids', 'note'].some((c) => params.has(c)) || undefined}>
          <summary>Plus de filtres</summary>
          <div className="grille-champs">
            {choix('vehicule', 'Véhicule', libelleVehicule)}
            {choix('service', 'Service', libelleService)}
            {choix('portee', 'Distance', libellePortee)}
            {choix('note', 'Note minimale', { 4: '4 sur 5 et plus', 3: '3 sur 5 et plus' })}
            <label>Poids à transporter (kg)
              <input key={lire('poids')} type="number" min={1} inputMode="numeric" defaultValue={lire('poids')}
                onBlur={(e) => { if (e.target.value !== lire('poids')) maj('poids', e.target.value || null); }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            </label>
          </div>
        </details>
      </div>
      <Etat charge={res}>
        {(r) => (
          <>
            <p className="compte" aria-live="polite">{r.total} livreur{r.total > 1 ? 's' : ''}</p>
            {r.total === 0 && <Message>Aucun livreur pour ces critères. Élargissez la zone ou retirez un filtre.</Message>}
            <div className="liste">{r.items.map((f, i) => <FicheCard key={f.id} fiche={f} livreur={f.livreur} index={i} />)}</div>
            <Pagination page={r.page} parPage={r.parPage} total={r.total} onChange={(p) => { maj('page', String(p)); window.scrollTo(0, 0); }} />
          </>
        )}
      </Etat>
    </section>
  );
}
