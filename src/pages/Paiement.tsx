import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { lirePaiement } from '../api/client';
import Etat from '../components/Etat';
import Message from '../components/Message';
import { fcfa } from '../lib/format';
import { useCharge } from '../lib/requetes';
import type { Paiement as TPaiement } from '../types';

const ESSAIS = 15;

/** Retour de Dexpay. Le résultat vient du serveur, jamais du paramètre « status » de l'adresse. */
export default function Paiement() {
  const reference = useSearchParams()[0].get('reference') ?? '';
  if (!reference) return <Message>Aucun paiement à afficher. <Link to="/offres">Voir les offres</Link></Message>;
  return <Suivi key={reference} reference={reference} />;
}

function Suivi({ reference }: { reference: string }) {
  const charge = useCharge(() => lirePaiement(reference), [reference]);
  const [essais, setEssais] = useState(0);
  const attente = charge.data?.statut === 'en_attente' && !charge.data.anomalie;
  const { recharger } = charge;

  // La confirmation peut arriver quelques secondes après le retour.
  useEffect(() => {
    if (!attente || essais >= ESSAIS) return;
    const t = setTimeout(() => { setEssais((n) => n + 1); recharger(); }, 4000);
    return () => clearTimeout(t);
  }, [attente, essais, recharger]);

  return (
    <section className="carte">
      <h1>Paiement</h1>
      <Etat charge={charge}>
        {(p) => (
          <>
            <Resultat p={p} enCours={attente && essais < ESSAIS} />
            <dl className="details">
              <dt>Fiche</dt><dd>{p.ficheNom}</dd>
              <dt>Offre</dt><dd>{p.offre}</dd>
              <dt>Montant</dt><dd>{fcfa(p.montantFcfa)}</dd>
              <dt>Référence</dt><dd>{p.reference}</dd>
            </dl>
            {p.sandbox && <p className="petit">Paiement d’essai : aucun argent n’a été débité.</p>}
            <div className="actions-formulaire">
              {attente && essais >= ESSAIS && <button type="button" className="btn-secondaire" onClick={recharger}>Vérifier à nouveau</button>}
              {p.statut === 'paye' ? <Link className="btn-principal" to={`/espace/fiches/${p.ficheId}/gerer`}>Gérer ma fiche</Link>
                : p.statut !== 'en_attente' && <Link className="btn-principal" to={`/offres?fiche=${p.ficheId}`}>Réessayer</Link>}
            </div>
          </>
        )}
      </Etat>
    </section>
  );
}

function Resultat({ p, enCours }: { p: TPaiement; enCours: boolean }) {
  if (p.statut === 'paye') return <Message type="succes">Paiement reçu. Votre offre est active.</Message>;
  if (p.anomalie) return <Message type="erreur">Ce paiement doit être vérifié par l’équipe FiLa. Gardez la référence ci-dessous.</Message>;
  if (p.statut === 'en_attente') {
    return <Message>{enCours ? 'Confirmation du paiement en cours…' : 'Le paiement n’est pas encore confirmé. S’il a été débité, votre offre s’activera dès la confirmation.'}</Message>;
  }
  return <Message type="erreur">{p.statut === 'annule' ? 'Le paiement a été annulé.' : p.statut === 'expire' ? 'Le lien de paiement a expiré.' : 'Le paiement a échoué.'}</Message>;
}
