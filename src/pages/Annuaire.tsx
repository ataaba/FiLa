import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { rechercher } from '../api/client';
import ChoixZone from '../components/ChoixZone';
import Etat from '../components/Etat';
import FicheCard from '../components/FicheCard';
import Message from '../components/Message';
import Pagination from '../components/Pagination';
import { useReferentiels } from '../lib/referentiels';
import { useCharge } from '../lib/requetes';

const PAR_PAGE = 10;
const nombre = (v: string | null) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);

export default function Annuaire() {
  const [params, setParams] = useSearchParams();
  const { categories } = useReferentiels();
  const [position, setPosition] = useState<string | null>(null);
  const actives = categories.filter((c) => c.actif);
  const lire = (cle: string) => params.get(cle) ?? '';
  const coche = (cle: string) => params.get(cle) === '1';
  const lat = nombre(params.get('lat'));
  const lng = nombre(params.get('lng'));

  const res = useCharge(() => rechercher({
    q: lire('q'), categorieId: lire('categorie'), zoneId: lire('zone'), service: lire('service'), noteMin: nombre(params.get('note')),
    ouvert: coche('ouvert'), verifiee: coche('verifiee'), disponible: coche('disponible'), domicile: coche('domicile'),
    lat, lng, rayonKm: lat === undefined ? undefined : nombre(params.get('rayon')) ?? 10, page: nombre(params.get('page')) ?? 1, parPage: PAR_PAGE,
  }), [params.toString()]);

  // Met à jour l'adresse. La page revient à 1 à chaque changement de filtre.
  const maj = (valeurs: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    if (!('page' in valeurs)) next.delete('page');
    for (const [cle, v] of Object.entries(valeurs)) if (v) next.set(cle, v); else next.delete(cle);
    setParams(next);
  };
  const Case = (cle: string, libelle: string) => (
    <label className="case">
      <input type="checkbox" checked={coche(cle)} onChange={(e) => maj({ [cle]: e.target.checked ? '1' : null })} />
      {libelle}
    </label>
  );

  const autourDeMoi = () => {
    if (!navigator.geolocation) return setPosition('La localisation n’est pas disponible sur cet appareil.');
    setPosition('Recherche de la position…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setPosition(null); maj({ lat: coords.latitude.toFixed(4), lng: coords.longitude.toFixed(4) }); },
      () => setPosition('Position introuvable. Choisissez plutôt une zone.'),
      { timeout: 15_000 },
    );
  };

  return (
    <section>
      <h1>Annuaire</h1>
      <form className="recherche" role="search" key={lire('q')}
        onSubmit={(e) => { e.preventDefault(); maj({ q: String(new FormData(e.currentTarget).get('q') ?? '').trim() || null }); }}>
        <label className="sr-only" htmlFor="q">Mot-clé</label>
        <input id="q" name="q" type="search" maxLength={100} defaultValue={lire('q')} placeholder="Activité, nom, quartier" />
        <button className="btn-principal" type="submit">Chercher</button>
      </form>

      <div className="filtres">
        <label>Catégorie
          <select value={lire('categorie')} onChange={(e) => maj({ categorie: e.target.value || null })}>
            <option value="">Toutes</option>
            {actives.filter((c) => !c.parentId).map((s) => (
              <optgroup key={s.id} label={s.nom}>
                <option value={s.id}>{s.nom} (tout)</option>
                {actives.filter((c) => c.parentId === s.id).map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <label>Zone
          <ChoixZone vide="Toutes" valeur={lire('zone')} onChange={(id) => maj({ zone: id || null })} />
        </label>
        {Case('ouvert', 'Ouvert maintenant')}
        {Case('verifiee', 'Fiche vérifiée')}
        <details open={['disponible', 'domicile', 'note', 'service', 'lat'].some((c) => params.has(c)) || undefined}>
          <summary>Plus de filtres</summary>
          <div className="grille-champs">
            {Case('disponible', 'Disponible')}
            {Case('domicile', 'Se déplace à domicile')}
            <label>Note minimale
              <select value={lire('note')} onChange={(e) => maj({ note: e.target.value || null })}>
                <option value="">Toutes</option>
                {[4, 3, 2].map((n) => <option key={n} value={n}>{n} sur 5 et plus</option>)}
              </select>
            </label>
            <label>Service ou produit
              <input key={lire('service')} defaultValue={lire('service')} maxLength={60} placeholder="Ex. gâteau"
                onBlur={(e) => { if (e.target.value.trim() !== lire('service')) maj({ service: e.target.value.trim() || null }); }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            </label>
          </div>
          {lat === undefined ? <button type="button" className="btn-secondaire" onClick={autourDeMoi}>Autour de moi</button> : (
            <div className="ligne-ajout">
              <select aria-label="Distance" value={lire('rayon') || '10'} onChange={(e) => maj({ rayon: e.target.value })}>
                {[1, 5, 10, 25, 50].map((n) => <option key={n} value={n}>À moins de {n} km</option>)}
              </select>
              <button type="button" className="btn-discret" onClick={() => maj({ lat: null, lng: null, rayon: null })}>Retirer ma position</button>
            </div>
          )}
          {position && <p className="petit" role="status">{position}</p>}
        </details>
      </div>

      <Etat charge={res}>
        {(r) => (
          <>
            {r.sponsorises.length > 0 && (
              <section aria-label="Résultats sponsorisés" className="section">
                <div className="liste">{r.sponsorises.map((f) => <FicheCard key={f.id} fiche={f} />)}</div>
              </section>
            )}
            <p className="compte" aria-live="polite">{r.total} résultat{r.total > 1 ? 's' : ''}</p>
            {r.total === 0 && <Message>Aucun résultat. Essayez un autre mot-clé ou retirez un filtre.</Message>}
            {r.suggestions.length > 0 && (
              <div className="puces">
                {r.suggestions.map((s) => <button key={s} type="button" className="puce" onClick={() => maj({ q: s })}>{s}</button>)}
              </div>
            )}
            <div className="liste">{r.items.map((f, i) => <FicheCard key={f.id} fiche={f} index={i} />)}</div>
            <Pagination page={r.page} parPage={r.parPage} total={r.total}
              onChange={(p) => { maj({ page: String(p) }); window.scrollTo(0, 0); }} />
          </>
        )}
      </Etat>
    </section>
  );
}
