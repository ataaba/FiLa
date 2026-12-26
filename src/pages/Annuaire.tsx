import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import FicheCard from '../components/FicheCard';
import Pagination from '../components/Pagination';
import Message from '../components/Message';
import { listerCategories, listerZones, rechercher, type ResultatRecherche } from '../api/client';
import { messageErreur } from '../lib/format';
import type { Categorie, Zone } from '../types';

const PAR_PAGE = 10;

export default function Annuaire() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const categorie = params.get('categorie') ?? '';
  const zone = params.get('zone') ?? '';
  const ouvert = params.get('ouvert') === '1';
  const verifiee = params.get('verifiee') === '1';
  const page = Number(params.get('page') ?? '1');

  const [cats, setCats] = useState<Categorie[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [res, setRes] = useState<ResultatRecherche | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(true);

  useEffect(() => {
    listerCategories().then((c) => setCats(c.filter((x) => x.actif && !x.parentId)));
    listerZones().then(setZones);
  }, []);

  useEffect(() => {
    setChargement(true);
    setErreur(null);
    rechercher({ q, categorieId: categorie || undefined, zoneId: zone || undefined, ouvert, verifiee, page, parPage: PAR_PAGE })
      .then(setRes)
      .catch((e) => setErreur(messageErreur(e)))
      .finally(() => setChargement(false));
  }, [q, categorie, zone, ouvert, verifiee, page]);

  // Met à jour un paramètre d'URL (la page revient à 1 à chaque changement de filtre).
  const majFiltre = (cle: string, valeur: string | null) => {
    const next = new URLSearchParams(params);
    if (valeur) next.set(cle, valeur); else next.delete(cle);
    next.delete('page');
    setParams(next);
  };

  return (
    <section>
      <h1>Annuaire</h1>
      <form className="recherche" role="search" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); majFiltre('q', String(f.get('q') ?? '').trim() || null); }}>
        <label className="sr-only" htmlFor="q">Mot-clé</label>
        <input id="q" name="q" type="search" defaultValue={q} placeholder="Activité, nom, quartier" />
        <button className="btn-principal" type="submit">Chercher</button>
      </form>

      <div className="filtres">
        <label>Catégorie
          <select value={categorie} onChange={(e) => majFiltre('categorie', e.target.value || null)}>
            <option value="">Toutes</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
        </label>
        <label>Zone
          <select value={zone} onChange={(e) => majFiltre('zone', e.target.value || null)}>
            <option value="">Toutes</option>
            {zones.filter((z) => z.type !== 'pays').map((z) => <option key={z.id} value={z.id}>{z.nom}</option>)}
          </select>
        </label>
        <label className="case">
          <input type="checkbox" checked={ouvert} onChange={(e) => majFiltre('ouvert', e.target.checked ? '1' : null)} />
          Ouvert maintenant
        </label>
        <label className="case">
          <input type="checkbox" checked={verifiee} onChange={(e) => majFiltre('verifiee', e.target.checked ? '1' : null)} />
          Fiche vérifiée
        </label>
      </div>

      {erreur && <Message type="erreur">{erreur}</Message>}
      {chargement && <p aria-live="polite">Chargement…</p>}

      {res && !chargement && (
        <>
          <p className="compte" aria-live="polite">{res.total} résultat{res.total > 1 ? 's' : ''}</p>
          {res.total === 0 && (
            <Message>Aucun résultat. Essayez un autre mot-clé ou retirez un filtre.</Message>
          )}
          <div className="liste">
            {res.items.map((f) => <FicheCard key={f.id} fiche={f} />)}
          </div>
          <Pagination page={res.page} parPage={res.parPage} total={res.total}
            onChange={(p) => { const next = new URLSearchParams(params); next.set('page', String(p)); setParams(next); window.scrollTo(0, 0); }} />
        </>
      )}
    </section>
  );
}
