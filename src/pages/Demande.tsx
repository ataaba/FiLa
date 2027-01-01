import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { agirSurDemande, getDemande } from '../api/client';
import ChoixCreneau from '../components/ChoixCreneau';
import Etat from '../components/Etat';
import { MediaPrive } from '../components/Media';
import Message, { Retour } from '../components/Message';
import { dateFr, dateHeureFr, fcfa, libelleDemande, libelleStatutDemande } from '../lib/format';
import { useReferentiels } from '../lib/referentiels';
import { useAction, useCharge } from '../lib/requetes';
import type { ActionDemande, DemandeDetail, StatutDemande } from '../types';

export default function Demande() {
  const { id = '' } = useParams();
  const charge = useCharge(() => getDemande(id), [id]);
  const message = (useLocation().state as { message?: string } | null)?.message;
  return (
    <section>
      <p><Link to="/demandes">← Mes demandes</Link></p>
      {message && <Message type="succes">{message}</Message>}
      <Etat charge={charge}>{(d) => <Detail d={d} recharger={charge.recharger} />}</Etat>
    </section>
  );
}

const OUVERTES: StatutDemande[] = ['envoyee', 'consultee'];
/** Actions admises par le serveur selon le côté et le statut. */
function actionsDe(d: DemandeDetail): ActionDemande[] {
  const ouverte = OUVERTES.includes(d.statut);
  if (d.role === 'demandeur') {
    return [
      ...(d.statut === 'proposition' ? ['accepter', 'refuser'] as const : []),
      ...(d.type === 'rendez_vous' && (ouverte || d.statut === 'proposition' || d.statut === 'acceptee') ? ['reporter'] as const : []),
      ...(d.statut === 'acceptee' ? ['cloturer'] as const : []),
      ...(ouverte || d.statut === 'proposition' || d.statut === 'acceptee' ? ['annuler'] as const : []),
    ];
  }
  return [
    ...(ouverte ? ['accepter', 'proposer'] as const : []),
    ...(ouverte || d.statut === 'proposition' ? ['refuser'] as const : []),
    ...(d.statut === 'acceptee' ? ['cloturer'] as const : []),
  ];
}
const LIBELLES: Record<ActionDemande, string> = {
  accepter: 'Accepter', refuser: 'Refuser', proposer: 'Faire une proposition', annuler: 'Annuler la demande', cloturer: 'Marquer comme terminée', reporter: 'Changer de créneau',
};

function Detail({ d, recharger }: { d: DemandeDetail; recharger: () => void }) {
  const { nomZone, categories } = useReferentiels();
  const action = useAction();
  const [choix, setChoix] = useState<ActionDemande | null>(null);
  const [message, setMessage] = useState('');
  const [montant, setMontant] = useState('');
  const [debut, setDebut] = useState('');

  const confirmer = () => {
    if (!choix) return;
    const erreur = (texte: string) => action.setInfo({ type: 'erreur', texte });
    if (choix === 'reporter' && !debut) return erreur('Choisissez un nouveau créneau.');
    if (choix === 'proposer' && !message.trim() && !montant && !debut) return erreur('Décrivez votre proposition ou indiquez un montant.');
    void action.lancer(() => agirSurDemande(d.id, {
      action: choix, message: message.trim() || undefined, debut: debut || undefined,
      montantFcfa: choix === 'proposer' && d.type === 'devis' && montant ? Math.round(Number(montant)) : undefined,
    }), 'C’est enregistré. L’autre partie est prévenue.', () => { setChoix(null); setMessage(''); setMontant(''); setDebut(''); recharger(); });
  };

  const c = d.contenu as Record<string, any>; // eslint-disable-line typescript/no-explicit-any -- contenu propre à chaque type
  const lieu = (l?: { adresse?: string; zoneId?: string; repere?: string }) => l && [l.adresse, l.zoneId && nomZone(l.zoneId), l.repere].filter(Boolean).join(', ');
  const libelleChamp = (cle: string) => categories.flatMap((x) => x.champsDevis).find((x) => x.cle === cle)?.libelle ?? cle;
  const lignes: [string, string | undefined | null | false][] = [
    ['Rendez-vous', d.debut && dateHeureFr(d.debut)],
    ['Montant proposé', d.montantFcfa !== null && fcfa(d.montantFcfa)],
    ['Description', c.description], ['Date souhaitée', c.dateSouhaitee && dateFr(c.dateSouhaitee)],
    ...Object.entries((c.reponses ?? {}) as Record<string, string>).map(([k, v]) => [libelleChamp(k), v] as [string, string]),
    ['Message', c.message], ['Collecte', lieu(c.collecte)], ['Livraison', lieu(c.destination)],
    ['Destinataire', c.destinataire && `${c.destinataire.nom}, ${c.destinataire.telephone}`],
    ['Colis', c.colis && [c.colis.type, c.colis.poidsKg && `${c.colis.poidsKg} kg`, c.colis.dimensions].filter(Boolean).join(', ')],
    ['Moment souhaité', c.creneau], ['Instructions', c.instructions], ['Contact', c.moyenContact],
  ];

  return (
    <>
      <h1>{libelleDemande[d.type]}</h1>
      <p><Link to={`/fiche/${d.ficheId}`}>{d.ficheNom}</Link> <span className={d.statut === 'acceptee' ? 'badge badge-ok' : 'badge'}>{libelleStatutDemande[d.statut]}</span></p>
      <div className="element">
        {c.efface ? <p>Le contenu de cette demande a été effacé.</p> : (
          <dl className="details">
            {lignes.filter(([, v]) => v).map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        )}
        {d.pieces.length > 0 && <div className="galerie">{d.pieces.map((p, i) => <MediaPrive key={p.url} url={p.url} mime={p.mime} alt={`Pièce jointe ${i + 1}`} />)}</div>}
      </div>

      {!choix ? (
        <div className="actions-formulaire">
          {actionsDe(d).map((a, i) => (
            <button key={a} type="button" className={i === 0 && a !== 'annuler' ? 'btn-principal' : 'btn-secondaire'} onClick={() => { setChoix(a); action.setInfo(null); }}>{LIBELLES[a]}</button>
          ))}
        </div>
      ) : (
        <div className="element">
          <h2>{LIBELLES[choix]}</h2>
          {choix === 'proposer' && d.type === 'devis' && (
            <label>Montant (FCFA)<input type="number" min={0} inputMode="numeric" value={montant} onChange={(e) => setMontant(e.target.value)} /></label>
          )}
          {d.type === 'rendez_vous' && (choix === 'reporter' || choix === 'proposer') && <ChoixCreneau ficheId={d.ficheId} valeur={debut} onChange={setDebut} />}
          <label>Message{choix === 'proposer' ? '' : ' (facultatif)'}<textarea rows={3} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} /></label>
          <div className="actions-formulaire">
            <button type="button" className="btn-secondaire" onClick={() => setChoix(null)}>Retour</button>
            <button type="button" className="btn-principal" disabled={action.occupe} onClick={confirmer}>Confirmer</button>
          </div>
        </div>
      )}
      <Retour info={action.info} />
      {d.role === 'demandeur' && d.statut === 'cloturee' && <p><Link to={`/fiche/${d.ficheId}`}>Donner mon avis sur ce professionnel</Link></p>}

      <h2>Suivi</h2>
      <ul className="liste-simple element">
        {d.historique.map((h, i) => (
          <li key={i}><strong>{libelleStatutDemande[h.statut]}</strong>, {dateHeureFr(h.date)}{h.message && <p>{h.message}</p>}</li>
        ))}
      </ul>
    </>
  );
}
