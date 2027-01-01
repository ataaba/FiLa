import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { avisPublics, confirmerFiche, contester, getFichePrivee, majEtat, repondreAvis, retirerFiche, statsFiche } from '../../api/client';
import Confirmer from '../../components/Confirmer';
import Etat from '../../components/Etat';
import Etoiles from '../../components/Etoiles';
import Message, { Retour } from '../../components/Message';
import Onglets, { useOnglet, type Onglet } from '../../components/Onglets';
import { dateFr, libelleDemande, libelleDisponibilite, libelleFermeture, libelleStatut, libelleStatutDemande, motifActuel } from '../../lib/format';
import { useAction, useCharge } from '../../lib/requetes';
import type { Disponibilite, Fermeture, Fiche } from '../../types';
import Catalogue from './Catalogue';
import Medias from './Medias';
import { Livraison, RendezVous } from './Services';

type Vue = 'etat' | 'medias' | 'catalogue' | 'rdv' | 'livraison' | 'avis' | 'stats';
const ONGLETS: Onglet<Vue>[] = [
  { id: 'etat', libelle: 'État' }, { id: 'medias', libelle: 'Photos et vidéos' }, { id: 'catalogue', libelle: 'Services et produits' },
  { id: 'rdv', libelle: 'Rendez-vous' }, { id: 'livraison', libelle: 'Livraison' }, { id: 'avis', libelle: 'Avis' }, { id: 'stats', libelle: 'Statistiques' },
];

export default function Gestion() {
  const { id = '' } = useParams();
  const charge = useCharge(() => getFichePrivee(id), [id]);
  const [vue, choisir] = useOnglet(ONGLETS);
  const message = (useLocation().state as { message?: string } | null)?.message;
  return (
    <section>
      <p><Link to="/espace">← Mes fiches</Link></p>
      {message && <Message type="succes">{message}</Message>}
      <Etat charge={charge}>
        {(f) => (
          <>
            <h1>{f.nom}</h1>
            <Onglets libelle="Gestion de la fiche" onglets={ONGLETS} actif={vue} onChange={choisir} />
            {vue === 'etat' && <EtatFiche f={f} recharger={charge.recharger} />}
            {vue === 'medias' && <Medias ficheId={f.id} />}
            {vue === 'catalogue' && <Catalogue ficheId={f.id} />}
            {vue === 'rdv' && <RendezVous ficheId={f.id} />}
            {vue === 'livraison' && <Livraison fiche={f} />}
            {vue === 'avis' && <Avis f={f} />}
            {vue === 'stats' && <Stats ficheId={f.id} />}
          </>
        )}
      </Etat>
    </section>
  );
}

function EtatFiche({ f, recharger }: { f: Fiche; recharger: () => void }) {
  const action = useAction();
  const navigate = useNavigate();
  const modifiable = f.statut !== 'suspendue' && f.statut !== 'archivee';
  return (
    <>
      <div className="element">
        <p className="badges"><span className={f.statut === 'publiee' ? 'badge badge-ok' : 'badge'}>{libelleStatut[f.statut]}</span></p>
        {motifActuel(f.statut, f.motifDecision) && <p>Motif : {f.motifDecision}</p>}
        <div className="actions-formulaire">
          {modifiable && <Link className="btn-principal" to={`/espace/fiches/${f.id}`}>Modifier les informations</Link>}
          <Link className="btn-secondaire" to={`/fiche/${f.id}`}>Voir la fiche</Link>
          {f.statut === 'publiee' && <Link className="btn-secondaire" to={`/offres?fiche=${f.id}`}>Changer d’offre</Link>}
        </div>
      </div>

      {f.statut === 'publiee' && (
        <div className="element">
          <h2>Informations à jour ?</h2>
          <p>{f.aConfirmer ? 'Vos clients voient que ces informations n’ont pas été confirmées récemment.' : `Confirmées le ${dateFr(f.dateConfirmation)}.`}</p>
          <button type="button" className="btn-secondaire" disabled={action.occupe}
            onClick={() => action.lancer(() => confirmerFiche(f.id), 'Merci, vos informations sont confirmées.', recharger)}>Tout est à jour</button>
        </div>
      )}

      <div className="element">
        <h2>Disponibilité</h2>
        <div className="grille-champs">
          <label>En ce moment
            <select value={f.disponibilite} disabled={action.occupe}
              onChange={(e) => action.lancer(() => majEtat(f.id, { disponibilite: e.target.value as Disponibilite }), 'Disponibilité mise à jour.', recharger)}>
              {Object.entries(libelleDisponibilite).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label>Activité
            <select value={f.fermeture} disabled={action.occupe}
              onChange={(e) => action.lancer(() => majEtat(f.id, { fermeture: e.target.value as Fermeture }), 'Activité mise à jour.', recharger)}>
              {Object.entries(libelleFermeture).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
        </div>
      </div>
      <Retour info={action.info} />

      {['a_corriger', 'suspendue', 'archivee'].includes(f.statut) && <Recours type="fiche" id={f.id} />}
      {f.statut !== 'archivee' && (
        <Confirmer libelle="Retirer ma fiche de l’annuaire" disabled={action.occupe}
          question="La fiche sort de l’annuaire et ses contacts sont effacés. Cette action ne peut pas être annulée."
          onConfirmer={() => action.lancer(() => retirerFiche(f.id), undefined, () => navigate('/espace'))} />
      )}
    </>
  );
}

/** Demande de réexamen d'une décision de l'équipe. */
export function Recours({ type, id }: { type: 'fiche' | 'contenu' | 'media'; id: string }) {
  const action = useAction();
  const [ouvert, setOuvert] = useState(false);
  const [message, setMessage] = useState('');
  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return action.setInfo({ type: 'erreur', texte: 'Expliquez votre désaccord.' });
    void action.lancer(() => contester(type, id, message.trim()), 'Recours envoyé. Vous serez prévenu de la réponse.', () => setOuvert(false));
  };
  return (
    <>
      {!ouvert ? <button type="button" className="btn-discret" onClick={() => setOuvert(true)}>Contester cette décision</button> : (
        <form className="formulaire" onSubmit={envoyer}>
          <label>Pourquoi contestez-vous ?<textarea rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} /></label>
          <button className="btn-secondaire" disabled={action.occupe}>Envoyer le recours</button>
        </form>
      )}
      <Retour info={action.info} />
    </>
  );
}

function Avis({ f }: { f: Fiche }) {
  const [page, setPage] = useState(1);
  const charge = useCharge(() => avisPublics(f.id, page), [f.id, page]);
  if (f.statut !== 'publiee') return <Message>Les avis s’affichent quand la fiche est publiée.</Message>;
  return (
    <Etat charge={charge}>
      {(l) => (
        <>
          {!l.length && <Message>Aucun avis publié.</Message>}
          <ul className="espace-liste">
            {l.map((a) => (
              <li key={a.id} className="element">
                <Etoiles note={a.note} /> <strong>{a.auteur}</strong>, {dateFr(a.date)}
                <p>{a.commentaire}</p>
                <Reponse id={a.id} actuelle={a.reponse} recharger={charge.recharger} />
              </li>
            ))}
          </ul>
          {(page > 1 || l.length === 10) && (
            <div className="pagination">
              <button type="button" className="btn-secondaire" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédents</button>
              <button type="button" className="btn-secondaire" disabled={l.length < 10} onClick={() => setPage(page + 1)}>Suivants</button>
            </div>
          )}
        </>
      )}
    </Etat>
  );
}
function Reponse({ id, actuelle, recharger }: { id: string; actuelle: string | null; recharger: () => void }) {
  const [texte, setTexte] = useState(actuelle ?? '');
  const action = useAction();
  return (
    <>
      <label>Votre réponse publique<textarea rows={2} maxLength={1000} value={texte} onChange={(e) => setTexte(e.target.value)} /></label>
      <button type="button" className="btn-secondaire" disabled={action.occupe || !texte.trim() || texte === actuelle}
        onClick={() => action.lancer(() => repondreAvis(id, texte.trim()), 'Réponse publiée.', recharger)}>{actuelle ? 'Modifier la réponse' : 'Répondre'}</button>
      <Retour info={action.info} />
    </>
  );
}

const EVENEMENTS: Record<string, string> = {
  vue: 'Consultations', recherche: 'Apparitions dans les recherches', clic_appel: 'Appels', clic_whatsapp: 'Clics WhatsApp',
  clic_itineraire: 'Itinéraires', clic_partage: 'Partages',
};
function Stats({ ficheId }: { ficheId: string }) {
  const [jours, setJours] = useState(30);
  const charge = useCharge(() => statsFiche(ficheId, jours), [ficheId, jours]);
  return (
    <>
      <label>Période
        <select value={jours} onChange={(e) => setJours(Number(e.target.value))}>
          {[7, 30, 90, 365].map((n) => <option key={n} value={n}>{n} derniers jours</option>)}
        </select>
      </label>
      <Etat charge={charge}>
        {(s) => (
          <>
            <div className="tuiles-chiffres">
              {Object.entries(EVENEMENTS).map(([type, libelle]) => (
                <div key={type} className="chiffre"><strong>{s.evenements.filter((e) => e.type === type).reduce((n, e) => n + e.total, 0).toLocaleString('fr-FR')}</strong>{libelle}</div>
              ))}
            </div>
            <h2>Demandes reçues</h2>
            {!s.demandes.length ? <p className="petit">Aucune demande sur la période.</p> : (
              <table className="tableau">
                <thead><tr><th>Type</th><th>Statut</th><th>Nombre</th></tr></thead>
                <tbody>{s.demandes.map((d) => <tr key={d.type + d.statut}><td>{libelleDemande[d.type]}</td><td>{libelleStatutDemande[d.statut]}</td><td>{d.total}</td></tr>)}</tbody>
              </table>
            )}
          </>
        )}
      </Etat>
    </>
  );
}
