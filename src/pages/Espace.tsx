import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { exporterMesFiches, listerMissions, mesCollectes, mesFiches } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import Confirmer from '../components/Confirmer';
import Etat from '../components/Etat';
import Message, { Retour } from '../components/Message';
import { dateFr, libelleDisponibilite, libelleStatut, motifActuel } from '../lib/format';
import { lireLocales, supprimerLocale, synchroniser, type StatutLocal } from '../lib/offline';
import { useReferentiels } from '../lib/referentiels';
import { useAction, useCharge } from '../lib/requetes';
import { useEnLigne } from '../lib/useEnLigne';

export default function Espace() {
  const { user } = useAuth();
  return user?.role === 'agent' ? <Recensements agentId={user.id} /> : <MesFiches />;
}

/* ---------- Professionnel : ses fiches ---------- */

function MesFiches() {
  const { nomZone } = useReferentiels();
  const fiches = useCharge(mesFiches, []);
  const action = useAction();
  return (
    <section>
      <h1>Mes fiches</h1>
      <div className="actions-formulaire">
        <Link className="btn-principal" to="/espace/fiches/nouvelle">Créer une fiche</Link>
        <Link className="btn-secondaire" to="/demandes?onglet=recues">Demandes reçues</Link>
        <Link className="btn-secondaire" to="/espace/organisations">Mon équipe</Link>
      </div>
      <Etat charge={fiches}>
        {(liste) => (
          <>
            {!liste.length && <Message>Vous n’avez pas encore de fiche. Créez-la, ou cherchez-la dans l’annuaire pour la revendiquer.</Message>}
            <ul className="espace-liste">
              {liste.map((f) => (
                <li key={f.id} className="element">
                  <strong className="element-titre">{f.nom}</strong>, {nomZone(f.zoneId)}
                  <p className="badges">
                    <span className={f.statut === 'publiee' ? 'badge badge-ok' : 'badge'}>{libelleStatut[f.statut]}</span>
                    {f.disponibilite !== 'non_renseigne' && <span className="badge">{libelleDisponibilite[f.disponibilite]}</span>}
                    {f.statut === 'publiee' && f.aConfirmer && <span className="badge badge-or">À confirmer</span>}
                  </p>
                  {motifActuel(f.statut, f.motifDecision) && <p className="petit">Motif : {f.motifDecision}</p>}
                  <div className="actions-formulaire">
                    <Link className="btn-principal" to={`/espace/fiches/${f.id}/gerer`}>Gérer</Link>
                    {f.statut !== 'suspendue' && f.statut !== 'archivee' && <Link className="btn-secondaire" to={`/espace/fiches/${f.id}`}>Modifier</Link>}
                    <Link className="btn-discret" to={`/fiche/${f.id}`}>Voir</Link>
                  </div>
                </li>
              ))}
            </ul>
            {liste.length > 0 && (
              <p className="petit">Exporter mes fiches :{' '}
                <button type="button" className="btn-discret" disabled={action.occupe} onClick={() => action.lancer(() => exporterMesFiches('xlsx'))}>Excel</button>
                <button type="button" className="btn-discret" disabled={action.occupe} onClick={() => action.lancer(() => exporterMesFiches('csv'))}>CSV</button>
              </p>
            )}
            <Retour info={action.info} />
          </>
        )}
      </Etat>
    </section>
  );
}

/* ---------- Agent : collecte terrain ---------- */

const libelleLocal: Record<StatutLocal, string> = {
  brouillon: 'Brouillon sur l’appareil', a_envoyer: 'En attente d’envoi', refusee: 'Refusée, à corriger',
};

function Recensements({ agentId }: { agentId: string }) {
  const { nomZone } = useReferentiels();
  const enLigne = useEnLigne();
  const collectes = useCharge(mesCollectes, []);
  const missions = useCharge(listerMissions, []);
  const [locales, setLocales] = useState(() => lireLocales(agentId));
  const action = useAction();
  const enAttente = locales.filter((c) => c.statut === 'a_envoyer').length;
  const { recharger } = collectes;
  const { lancer, setInfo } = action;

  const envoyer = () => lancer(() => synchroniser(agentId), undefined, (r) => {
    setLocales(lireLocales(agentId));
    recharger();
    if (r.envoyees + r.refusees > 0) {
      setInfo({ type: r.refusees ? 'erreur' : 'succes', texte: `${r.envoyees} collecte(s) envoyée(s)${r.refusees ? `, ${r.refusees} refusée(s) à corriger` : ''}.` });
    } else if (r.reste) setInfo({ type: 'info', texte: 'Le serveur ne répond pas. Nouvel essai à la prochaine connexion.' });
  });

  // Les collectes soumises partent au retour du réseau. Les brouillons attendent l'agent.
  useEffect(() => {
    if (enLigne && lireLocales(agentId).some((c) => c.statut === 'a_envoyer')) void envoyer();
  }, [enLigne, agentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const ouvertes = missions.data?.filter((m) => m.statut === 'ouverte') ?? [];

  return (
    <section>
      <h1>Mes recensements</h1>
      <div className="actions-formulaire">
        <Link className="btn-principal" to="/espace/recensement/nouveau">Nouveau recensement</Link>
        {enAttente > 0 && (
          <button type="button" className="btn-secondaire" disabled={!enLigne || action.occupe} onClick={envoyer}>
            {action.occupe ? 'Envoi…' : `Envoyer maintenant (${enAttente})`}
          </button>
        )}
      </div>
      <Retour info={action.info} />

      {ouvertes.length > 0 && (
        <>
          <h2>Mes missions</h2>
          <ul className="espace-liste">
            {ouvertes.map((m) => (
              <li key={m.id} className="element"><strong>{m.titre}</strong>, {nomZone(m.zoneId)}{m.echeance && <p className="petit">Avant le {dateFr(m.echeance)}</p>}</li>
            ))}
          </ul>
        </>
      )}

      {locales.length > 0 && (
        <>
          <h2>Sur cet appareil</h2>
          <ul className="espace-liste">
            {locales.map((c) => (
              <li key={c.id} className="element">
                <strong className="element-titre">{c.fiche.nom || '(sans nom)'}</strong>, {nomZone(c.fiche.zoneId)}
                <p className="badges"><span className={c.statut === 'refusee' ? 'badge badge-alerte' : 'badge badge-or'}>{libelleLocal[c.statut]}</span></p>
                {c.erreur && <p className="petit">{c.erreur}</p>}
                <div className="actions-formulaire">
                  <Link className="btn-secondaire" to={`/espace/recensement/local/${c.id}`}>Reprendre</Link>
                  <Confirmer libelle="Supprimer" question="Cette collecte n’existe que sur cet appareil. La supprimer ?"
                    onConfirmer={() => { supprimerLocale(c.id); setLocales(lireLocales(agentId)); }} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>Envoyées</h2>
      <Etat charge={collectes}>
        {(liste) => (
          <>
            {!liste.length && <Message>Aucun recensement envoyé pour le moment.</Message>}
            <ul className="espace-liste">
              {liste.map((c) => (
                <li key={c.id} className="element">
                  <strong className="element-titre">{c.nom}</strong>, {nomZone(c.zoneId)}
                  <p className="badges"><span className={c.statutFiche === 'publiee' ? 'badge badge-ok' : 'badge'}>{libelleStatut[c.statutFiche]}</span></p>
                  {motifActuel(c.statutFiche, c.motifDecision) && <p className="petit">Motif : {c.motifDecision}</p>}
                  {(c.statutFiche === 'a_corriger' || c.statutFiche === 'soumise') && (
                    <Link className="btn-secondaire" to={`/espace/recensement/${c.id}`}>{c.statutFiche === 'a_corriger' ? 'Corriger' : 'Ajouter des photos'}</Link>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </Etat>
    </section>
  );
}
