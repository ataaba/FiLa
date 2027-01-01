import { useState, type FormEvent } from 'react';
import { creerCategorie, creerZone, fusionnerCategories, majCategorie, majZone } from '../../api/admin';
import Confirmer from '../../components/Confirmer';
import { Retour } from '../../components/Message';
import { libelleZone } from '../../lib/format';
import { useReferentiels } from '../../lib/referentiels';
import { useAction } from '../../lib/requetes';
import type { Categorie, ChampDevis, TypeZone, Zone } from '../../types';

const cleDe = (libelle: string, prises: string[]) => {
  const base = `c_${libelle.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`.slice(0, 26);
  let cle = base;
  for (let i = 2; prises.includes(cle); i++) cle = `${base}_${i}`;
  return cle;
};

export function Categories() {
  const { categories } = useReferentiels();
  const [edition, setEdition] = useState<string | null>(null);
  const secteurs = categories.filter((c) => !c.parentId);
  const ligne = (c: Categorie) => (
    <li key={c.id}>
      {edition === c.id ? <FormCategorie c={c} fermer={() => setEdition(null)} /> : (
        <>
          <button type="button" className="lien-bouton" onClick={() => setEdition(c.id)}>{c.nom}</button>
          {!c.actif && <> <span className="badge">Désactivée</span></>}
          {c.champsDevis.length > 0 && <> <span className="badge badge-info">{c.champsDevis.length} question(s) de devis</span></>}
        </>
      )}
    </li>
  );
  return (
    <>
      <p className="petit">Une catégorie n’est jamais supprimée : elle se désactive ou se fusionne.</p>
      {edition === 'nouvelle' ? <FormCategorie fermer={() => setEdition(null)} /> : <button type="button" className="btn-principal" onClick={() => setEdition('nouvelle')}>Nouvelle catégorie</button>}
      {secteurs.map((s) => (
        <details key={s.id} className="element" open={edition === s.id || undefined}>
          <summary>{s.nom} ({categories.filter((c) => c.parentId === s.id).length})</summary>
          <ul className="liste-simple">{[s, ...categories.filter((c) => c.parentId === s.id)].map(ligne)}</ul>
        </details>
      ))}
    </>
  );
}

function FormCategorie({ c, fermer }: { c?: Categorie; fermer: () => void }) {
  const { categories, recharger } = useReferentiels();
  const action = useAction();
  const [v, setV] = useState({ nom: c?.nom ?? '', parentId: c?.parentId ?? '', ordre: c?.ordre ?? 0, actif: c?.actif ?? true });
  const [champs, setChamps] = useState<ChampDevis[]>(c?.champsDevis ?? []);
  const [cible, setCible] = useState('');
  const fin = () => { void recharger().catch(() => undefined); fermer(); };
  const enregistrer = (e: FormEvent) => {
    e.preventDefault();
    const champsDevis: ChampDevis[] = [];
    for (const x of champs.filter((y) => y.libelle.trim())) {
      champsDevis.push({ ...x, libelle: x.libelle.trim(), cle: x.cle || cleDe(x.libelle, [...champs, ...champsDevis].map((y) => y.cle)) });
    }
    const corps = { ...v, nom: v.nom.trim(), parentId: v.parentId || null, champsDevis };
    void action.lancer(() => (c ? majCategorie(c.id, corps) : creerCategorie(corps)), undefined, fin);
  };
  return (
    <form className="formulaire element" onSubmit={enregistrer}>
      <div className="grille-champs">
        <label>Nom<input required maxLength={120} value={v.nom} onChange={(e) => setV({ ...v, nom: e.target.value })} /></label>
        <label>Secteur
          <select value={v.parentId} onChange={(e) => setV({ ...v, parentId: e.target.value })}>
            <option value="">Aucun : c’est un secteur</option>
            {categories.filter((x) => !x.parentId && x.id !== c?.id).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
          </select>
        </label>
        <label>Ordre<input type="number" min={0} max={1000} value={v.ordre} onChange={(e) => setV({ ...v, ordre: Number(e.target.value) })} /></label>
      </div>
      <label className="case"><input type="checkbox" checked={v.actif} onChange={(e) => setV({ ...v, actif: e.target.checked })} />Active</label>
      <fieldset>
        <legend>Questions posées dans un devis</legend>
        {champs.map((x, i) => (
          <div key={i} className="ligne-ajout">
            <input aria-label="Question" maxLength={120} value={x.libelle} onChange={(e) => setChamps(champs.map((y, n) => (n === i ? { ...y, libelle: e.target.value } : y)))} />
            <label className="case"><input type="checkbox" checked={x.obligatoire} onChange={(e) => setChamps(champs.map((y, n) => (n === i ? { ...y, obligatoire: e.target.checked } : y)))} />Obligatoire</label>
            <button type="button" className="btn-discret" onClick={() => setChamps(champs.filter((_, n) => n !== i))}>Retirer</button>
          </div>
        ))}
        {champs.length < 15 && <button type="button" className="btn-secondaire" onClick={() => setChamps([...champs, { cle: '', libelle: '', obligatoire: false }])}>Ajouter une question</button>}
      </fieldset>
      <Retour info={action.info} />
      <div className="actions-formulaire">
        <button type="button" className="btn-secondaire" onClick={fermer}>Annuler</button>
        <button className="btn-principal" disabled={action.occupe}>Enregistrer</button>
      </div>
      {c && (
        <details>
          <summary>Fusionner avec une autre catégorie</summary>
          <label>Catégorie conservée
            <select value={cible} onChange={(e) => setCible(e.target.value)}>
              <option value="">Choisir</option>
              {categories.filter((x) => x.id !== c.id && x.actif).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
            </select>
          </label>
          {cible && <Confirmer libelle="Fusionner" question={`Toutes les fiches de « ${c.nom} » passent dans la catégorie choisie. Cette action ne peut pas être annulée.`} disabled={action.occupe}
            onConfirmer={() => action.lancer(() => fusionnerCategories(c.id, cible), undefined, fin)} />}
        </details>
      )}
    </form>
  );
}

export function Zones() {
  const { zones, zoneComplete } = useReferentiels();
  const [filtre, setFiltre] = useState('');
  const [edition, setEdition] = useState<string | null>(null);
  const visibles = zones.filter((z) => [z.nom, ...z.variantes].some((n) => n.toLowerCase().includes(filtre.toLowerCase())));
  return (
    <>
      {edition === 'nouvelle' ? <FormZone fermer={() => setEdition(null)} /> : <button type="button" className="btn-principal" onClick={() => setEdition('nouvelle')}>Nouvelle zone</button>}
      <label>Filtrer<input type="search" value={filtre} onChange={(e) => setFiltre(e.target.value)} /></label>
      <ul className="liste-simple element">
        {visibles.slice(0, 200).map((z) => (
          <li key={z.id}>
            {edition === z.id ? <FormZone z={z} fermer={() => setEdition(null)} />
              : <><button type="button" className="lien-bouton" onClick={() => setEdition(z.id)}>{zoneComplete(z)}</button> <span className="badge">{libelleZone[z.type]}</span>{z.variantes.length > 0 && <span className="petit"> aussi : {z.variantes.join(', ')}</span>}</>}
          </li>
        ))}
      </ul>
      {visibles.length > 200 && <p className="petit">200 zones affichées sur {visibles.length}. Précisez le filtre.</p>}
    </>
  );
}

function FormZone({ z, fermer }: { z?: Zone; fermer: () => void }) {
  const { zones, zoneComplete, recharger } = useReferentiels();
  const action = useAction();
  const [v, setV] = useState({ nom: z?.nom ?? '', type: z?.type ?? ('quartier' as TypeZone), parentId: z?.parentId ?? '', variantes: z?.variantes.join(', ') ?? '', repere: z?.repere ?? '' });
  const enregistrer = (e: FormEvent) => {
    e.preventDefault();
    const corps = { nom: v.nom.trim(), type: v.type, parentId: v.parentId || null, repere: v.repere.trim() || null, variantes: [...new Set(v.variantes.split(',').map((x) => x.trim()).filter(Boolean))] };
    void action.lancer(() => (z ? majZone(z.id, corps) : creerZone(corps)), undefined, () => { void recharger().catch(() => undefined); fermer(); });
  };
  return (
    <form className="formulaire element" onSubmit={enregistrer}>
      <div className="grille-champs">
        <label>Nom<input required maxLength={120} value={v.nom} onChange={(e) => setV({ ...v, nom: e.target.value })} /></label>
        <label>Type<select value={v.type} onChange={(e) => setV({ ...v, type: e.target.value as TypeZone })}>{Object.entries(libelleZone).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>Située dans
          <select value={v.parentId} onChange={(e) => setV({ ...v, parentId: e.target.value })}>
            <option value="">Aucune</option>
            {zones.filter((x) => x.id !== z?.id).map((x) => <option key={x.id} value={x.id}>{zoneComplete(x)}</option>)}
          </select>
        </label>
        <label>Autres noms, séparés par des virgules<input value={v.variantes} onChange={(e) => setV({ ...v, variantes: e.target.value })} /></label>
        <label>Repère<input maxLength={200} value={v.repere} onChange={(e) => setV({ ...v, repere: e.target.value })} /></label>
      </div>
      <Retour info={action.info} />
      <div className="actions-formulaire">
        <button type="button" className="btn-secondaire" onClick={fermer}>Annuler</button>
        <button className="btn-principal" disabled={action.occupe}>Enregistrer</button>
      </div>
    </form>
  );
}
