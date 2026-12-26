import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import Message from '../components/Message';
import {
  decider, historiqueFiche, listerCategories, listerSignalements, listerSoumises, sauverCategorie,
  tousLesUtilisateurs, traiterSignalement, getFiche,
} from '../api/client';
import { dateFr, libelleStatut, messageErreur, nomCategorie, nomZone } from '../lib/format';
import type { Categorie, DecisionValidation, Fiche, Signalement, Utilisateur } from '../types';

type Onglet = 'validation' | 'signalements' | 'referentiels' | 'comptes';
const ONGLETS: { id: Onglet; libelle: string }[] = [
  { id: 'validation', libelle: 'Fiches à valider' },
  { id: 'signalements', libelle: 'Signalements' },
  { id: 'referentiels', libelle: 'Référentiels' },
  { id: 'comptes', libelle: 'Comptes' },
];

export default function Admin() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  if (!user) return <Navigate to="/connexion" replace state={{ de: '/admin' }} />;
  if (user.role !== 'admin') return <section className="carte"><h1>Accès refusé</h1><p>Réservé aux administrateurs.</p></section>;

  const onglet = (ONGLETS.find((o) => o.id === params.get('onglet'))?.id ?? 'validation') as Onglet;

  return (
    <section>
      <h1>Administration</h1>
      <nav className="onglets" role="tablist" aria-label="Sections d’administration">
        {ONGLETS.map((o) => (
          <button key={o.id} role="tab" aria-selected={onglet === o.id}
            className={onglet === o.id ? 'onglet actif' : 'onglet'}
            onClick={() => setParams({ onglet: o.id })}>{o.libelle}</button>
        ))}
      </nav>
      {onglet === 'validation' && <Validation adminId={user.id} />}
      {onglet === 'signalements' && <Signalements />}
      {onglet === 'referentiels' && <Referentiels />}
      {onglet === 'comptes' && <Comptes />}
    </section>
  );
}

/* ---------- File de validation ---------- */

function Validation({ adminId }: { adminId: string }) {
  const [liste, setListe] = useState<Fiche[] | null>(null);
  const [ouverte, setOuverte] = useState<Fiche | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = () => listerSoumises().then(setListe).catch((e) => setErreur(messageErreur(e)));
  useEffect(() => { charger(); }, []);

  if (ouverte) {
    return <DetailValidation fiche={ouverte} adminId={adminId}
      onFerme={() => { setOuverte(null); charger(); }} />;
  }

  return (
    <>
      <p className="petit">Triées par date. Chaque décision est historisée.</p>
      {erreur && <Message type="erreur">{erreur}</Message>}
      {liste?.length === 0 && <Message>Aucune fiche en attente.</Message>}
      <ul className="liste-simple">
        {liste?.map((f) => (
          <li key={f.id} className="fiche-carte">
            <button className="lien-bouton" onClick={() => setOuverte(f)}><strong>{f.nom}</strong></button>
            <p className="meta">{f.categorieIds.map(nomCategorie).join(' · ')} — {nomZone(f.zoneId)} — mise à jour le {dateFr(f.dateMaj)}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

function DetailValidation({ fiche, adminId, onFerme }: { fiche: Fiche; adminId: string; onFerme: () => void }) {
  const [motif, setMotif] = useState('');
  const [historique, setHistorique] = useState<DecisionValidation[]>([]);
  const [info, setInfo] = useState<{ type: 'succes' | 'erreur'; texte: string } | null>(null);

  useEffect(() => { historiqueFiche(fiche.id).then(setHistorique); }, [fiche.id]);

  const trancher = async (decision: DecisionValidation['decision']) => {
    try {
      await decider(adminId, fiche.id, decision, motif);
      setInfo({ type: 'succes', texte: 'Décision enregistrée.' });
      setTimeout(onFerme, 600);
    } catch (e) {
      setInfo({ type: 'erreur', texte: messageErreur(e) });
    }
  };

  return (
    <article>
      <button className="btn-discret" onClick={onFerme}>← Retour à la file</button>
      <h2>{fiche.nom}</h2>
      <p className="badges"><span className="badge">{libelleStatut[fiche.statut]}</span></p>
      <p>{fiche.description}</p>
      <p>{nomZone(fiche.zoneId)} — {fiche.repere}</p>
      <p className="petit"><Link to={`/fiche/${fiche.id}`}>Voir la fiche publique</Link></p>

      <label>Motif (obligatoire pour corriger ou refuser)
        <textarea rows={3} value={motif} onChange={(e) => setMotif(e.target.value)} />
      </label>
      {info && <Message type={info.type}>{info.texte}</Message>}
      <div className="actions-formulaire">
        <button className="btn-principal" onClick={() => trancher('publier')}>Publier</button>
        <button className="btn-secondaire" onClick={() => trancher('corriger')}>Demander une correction</button>
        <button className="btn-discret" onClick={() => trancher('refuser')}>Refuser</button>
      </div>

      <h3>Historique</h3>
      {historique.length === 0 && <p className="petit">Aucune décision précédente.</p>}
      <ul className="liste-simple">
        {historique.map((d) => (
          <li key={d.id}>{dateFr(d.date)} — {d.decision}{d.motif ? ` : ${d.motif}` : ''}</li>
        ))}
      </ul>
    </article>
  );
}

/* ---------- Signalements ---------- */

function Signalements() {
  const [liste, setListe] = useState<Signalement[]>([]);
  const [noms, setNoms] = useState<Record<string, string>>({});

  const charger = () => listerSignalements().then(async (s) => {
    setListe(s);
    const entrees = await Promise.all(s.map(async (x) => [x.ficheId, (await getFiche(x.ficheId))?.nom ?? x.ficheId] as const));
    setNoms(Object.fromEntries(entrees));
  });
  useEffect(() => { charger(); }, []);

  const traiter = async (id: string) => { await traiterSignalement(id); charger(); };

  return (
    <>
      {liste.length === 0 && <Message>Aucun signalement.</Message>}
      <ul className="liste-simple">
        {liste.map((s) => (
          <li key={s.id} className="fiche-carte">
            <strong>{noms[s.ficheId] ?? s.ficheId}</strong> — {dateFr(s.date)}
            <p>{s.motif}</p>
            <p className="badges"><span className="badge">{s.statut === 'ouvert' ? 'Ouvert' : 'Traité'}</span></p>
            {s.statut === 'ouvert' && <button className="btn-secondaire" onClick={() => traiter(s.id)}>Marquer comme traité</button>}
          </li>
        ))}
      </ul>
    </>
  );
}

/* ---------- Référentiels : catégories administrables sans modifier le code ---------- */

function Referentiels() {
  const [cats, setCats] = useState<Categorie[]>([]);
  const [nouveau, setNouveau] = useState('');
  const charger = () => listerCategories().then((c) => setCats([...c].sort((a, b) => a.ordre - b.ordre)));
  useEffect(() => { charger(); }, []);

  const ajouter = async () => {
    if (!nouveau.trim()) return;
    await sauverCategorie({ nom: nouveau.trim() });
    setNouveau('');
    charger();
  };

  // Une catégorie utilisée n'est jamais supprimée : on la désactive (cahier des charges, 6.1).
  const basculer = async (c: Categorie) => { await sauverCategorie({ id: c.id, nom: c.nom, actif: !c.actif }); charger(); };

  return (
    <>
      <p className="petit">Une catégorie utilisée n’est jamais supprimée, seulement désactivée.</p>
      <table className="tableau">
        <thead><tr><th>Catégorie</th><th>Parent</th><th>Statut</th><th /></tr></thead>
        <tbody>
          {cats.map((c) => (
            <tr key={c.id}>
              <td>{c.nom}</td>
              <td>{c.parentId ? nomCategorie(c.parentId) : '—'}</td>
              <td>{c.actif ? 'Active' : 'Désactivée'}</td>
              <td><button className="btn-discret" onClick={() => basculer(c)}>{c.actif ? 'Désactiver' : 'Activer'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ligne-ajout">
        <label className="sr-only" htmlFor="nouvelle-cat">Nouvelle catégorie</label>
        <input id="nouvelle-cat" value={nouveau} onChange={(e) => setNouveau(e.target.value)} placeholder="Nom de la nouvelle catégorie" />
        <button className="btn-secondaire" onClick={ajouter}>Ajouter</button>
      </div>
    </>
  );
}

/* ---------- Comptes et rôles ---------- */

function Comptes() {
  const [liste, setListe] = useState<Utilisateur[]>([]);
  useEffect(() => { tousLesUtilisateurs().then(setListe); }, []);
  const libelles: Record<Utilisateur['role'], string> = { visiteur: 'Visiteur', prestataire: 'Prestataire', agent: 'Agent de recensement', admin: 'Administrateur' };
  return (
    <table className="tableau">
      <thead><tr><th>Nom</th><th>Contact</th><th>Rôle</th></tr></thead>
      <tbody>
        {liste.map((u) => (
          <tr key={u.id}><td>{u.nom}</td><td>{u.contact || '—'}</td><td>{libelles[u.role]}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

