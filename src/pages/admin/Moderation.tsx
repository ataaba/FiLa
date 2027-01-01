import { useState } from 'react';
import { Link } from 'react-router-dom';
import { aModerer, listerRecours, listerSignalements, majSignalement, moderer, repondreRecours, type TypeModere } from '../../api/admin';
import AvecMotif from '../../components/AvecMotif';
import Etat from '../../components/Etat';
import Etoiles from '../../components/Etoiles';
import { MediaPrive } from '../../components/Media';
import Message, { Retour } from '../../components/Message';
import { dateFr, libelleContenu } from '../../lib/format';
import { useAction, useCharge } from '../../lib/requetes';

const PRIORITES: Record<number, string> = { 1: 'Haute', 2: 'Normale', 3: 'Basse' };

export function Signalements() {
  const charge = useCharge(listerSignalements, []);
  const action = useAction();
  return (
    <>
      <Retour info={action.info} />
      <Etat charge={charge}>
        {(l) => (l.length ? (
          <ul className="espace-liste">
            {l.map((s) => (
              <li key={s.id} className="element">
                <Link className="element-titre" to={`/fiche/${s.ficheId}`}>{s.ficheNom}</Link>, {dateFr(s.date)}
                <p>{s.motif}</p>
                <p className="badges">
                  <span className={s.statut === 'ouvert' ? 'badge badge-or' : 'badge badge-ok'}>{s.statut === 'ouvert' ? 'Ouvert' : 'Traité'}</span>
                  {s.avisId && <span className="badge">Concerne un avis</span>}
                </p>
                {s.decision && <p className="petit">Décision : {s.decision}</p>}
                {s.statut === 'ouvert' && (
                  <>
                    <label>Priorité
                      <select value={s.priorite} disabled={action.occupe} onChange={(e) => action.lancer(() => majSignalement(s.id, { priorite: Number(e.target.value) }), undefined, charge.recharger)}>
                        {Object.entries(PRIORITES).map(([k, p]) => <option key={k} value={k}>{p}</option>)}
                      </select>
                    </label>
                    <div className="actions-formulaire">
                      {s.avisId && (
                        <AvecMotif disabled={action.occupe} libelleMotif="Motif du retrait" choix={[{
                          libelle: 'Retirer l’avis', motif: 'requis',
                          agir: (m) => action.lancer(async () => { await moderer('avis', s.avisId!, false, m); await majSignalement(s.id, { statut: 'traite', decision: m }); }, 'Avis retiré.', charge.recharger),
                        }]} />
                      )}
                      <AvecMotif disabled={action.occupe} libelleMotif="Décision prise" choix={[{
                        libelle: 'Marquer comme traité', motif: 'requis', agir: (m) => action.lancer(() => majSignalement(s.id, { statut: 'traite', decision: m }), 'Signalement traité.', charge.recharger),
                      }]} />
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : <Message>Aucun signalement.</Message>)}
      </Etat>
    </>
  );
}

const TYPES: Record<TypeModere, string> = { avis: 'Avis', content: 'Services, produits et annonces', media: 'Photos et vidéos' };

export function Contenus() {
  const [type, setType] = useState<TypeModere>('avis');
  const charge = useCharge(() => aModerer(type), [type]);
  const action = useAction();
  return (
    <>
      <div className="puces" role="group" aria-label="Type de contenu">
        {Object.entries(TYPES).map(([k, l]) => <button key={k} type="button" className="puce" aria-pressed={type === k} onClick={() => setType(k as TypeModere)}>{l}</button>)}
      </div>
      <Retour info={action.info} />
      <Etat charge={charge}>
        {(l) => (l.length ? (
          <ul className="espace-liste">
            {l.map((x) => (
              <li key={x.id} className="element">
                <Link className="element-titre" to={`/fiche/${x.ficheId}`}>{x.ficheNom}</Link>
                {x.note !== undefined && <p><Etoiles note={x.note} /></p>}
                {x.commentaire && <p>{x.commentaire}</p>}
                {x.titre && <p><strong>{x.titre}</strong> {x.type && <span className="badge">{libelleContenu[x.type]}</span>}</p>}
                {x.description && <p>{x.description}</p>}
                {x.url && <MediaPrive url={x.url} mime={x.mime} alt={`Média de ${x.ficheNom}`} />}
                <AvecMotif disabled={action.occupe} choix={[
                  { libelle: 'Publier', motif: 'aucun', principal: true, agir: () => action.lancer(() => moderer(type, x.id, true), 'Publié.', charge.recharger) },
                  { libelle: 'Refuser', motif: 'requis', agir: (m) => action.lancer(() => moderer(type, x.id, false, m), 'Refusé.', charge.recharger) },
                ]} />
              </li>
            ))}
          </ul>
        ) : <Message>Rien à relire.</Message>)}
      </Etat>
    </>
  );
}

const CIBLES = { fiche: 'Fiche', avis: 'Avis', contenu: 'Contenu', media: 'Photo ou vidéo' };

export function Recours() {
  const charge = useCharge(listerRecours, []);
  const action = useAction();
  const repondre = (id: string, accepter: boolean, m = '') => action.lancer(() => repondreRecours(id, accepter, m), accepter ? 'Recours accepté. Une fiche revient en validation ; un avis ou un contenu est republié.' : 'Recours rejeté.', charge.recharger);
  return (
    <>
      <Retour info={action.info} />
      <Etat charge={charge}>
        {(l) => (l.length ? (
          <ul className="espace-liste">
            {l.map((r) => (
              <li key={r.id} className="element">
                <strong>{CIBLES[r.cibleType]}</strong>, {dateFr(r.date)}
                {r.cibleType === 'fiche' && <> <Link to={`/fiche/${r.cibleId}`}>Voir la fiche</Link></>}
                {r.cibleType === 'media' && <MediaPrive url={`/api/v1/media/${r.cibleId}`} alt="Média contesté" />}
                <p>{r.message}</p>
                <AvecMotif disabled={action.occupe} libelleMotif="Réponse à la personne" choix={[
                  { libelle: 'Accepter le recours', motif: 'requis', principal: true, agir: (m) => repondre(r.id, true, m) },
                  { libelle: 'Rejeter le recours', motif: 'requis', agir: (m) => repondre(r.id, false, m) },
                ]} />
              </li>
            ))}
          </ul>
        ) : <Message>Aucun recours ouvert.</Message>)}
      </Etat>
    </>
  );
}
