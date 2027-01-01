import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { listerOffres, mesAbonnements, mesFiches, payerOffre } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import Etat from '../components/Etat';
import Message, { Retour } from '../components/Message';
import { dateFr, fcfa } from '../lib/format';
import { useAction, useCharge } from '../lib/requetes';
import type { Offre } from '../types';

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const contenu = (o: Offre) => [
  `${pluriel(o.droits.etablissements, 'établissement')}`,
  `${pluriel(o.droits.medias, 'photo')} ou vidéos`,
  `${pluriel(o.droits.catalogue, 'élément')} au catalogue`,
  o.droits.rendezVous && 'Prise de rendez-vous en ligne',
  o.droits.statistiques && 'Statistiques de la fiche',
  o.droits.sponsorise && 'Mise en avant possible',
].filter(Boolean) as string[];

export default function Offres() {
  const { user } = useAuth();
  const offres = useCharge(listerOffres, []);
  return (
    <section>
      <h1>Offres pour les professionnels</h1>
      <p>Le référencement de base est gratuit. Une offre payante dure le temps indiqué, sans renouvellement automatique.</p>
      {user && <Abonnements />}
      <Etat charge={offres}>
        {(liste) => (
          <>
            <div className="offres">
              {liste.map((o) => (
                <article key={o.id} className="element">
                  <h2>{o.nom}</h2>
                  <p className="prix">{o.prixFcfa ? fcfa(o.prixFcfa) : 'Gratuit'}</p>
                  {o.prixFcfa > 0 && <p className="petit">pour {pluriel(o.dureeJours, 'jour')}</p>}
                  <ul>{contenu(o).map((x) => <li key={x}>{x}</li>)}</ul>
                </article>
              ))}
            </div>
            {liste.some((o) => o.prixFcfa > 0)
              ? user ? <Souscrire offres={liste.filter((o) => o.prixFcfa > 0)} /> : <p><Link to="/connexion" state={{ de: '/offres' }}>Connectez-vous pour choisir une offre</Link></p>
              : <Message>Les offres payantes arrivent bientôt.</Message>}
          </>
        )}
      </Etat>
    </section>
  );
}

function Abonnements() {
  const charge = useCharge(mesAbonnements, []);
  if (!charge.data?.length) return null;
  return (
    <div className="element">
      <h2>Mes abonnements</h2>
      <ul className="liste-simple">
        {charge.data.map((a) => (
          <li key={a.id}>
            <strong>{a.ficheNom}</strong> : {a.offre}, {a.statut === 'actif' ? `jusqu’au ${dateFr(a.fin)}` : a.statut === 'suspendu' ? 'suspendu' : `terminé le ${dateFr(a.fin)}`}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Souscrire({ offres }: { offres: Offre[] }) {
  const [params] = useSearchParams();
  const fiches = useCharge(mesFiches, []);
  const abonnements = useCharge(mesAbonnements, []);
  const publiees = fiches.data?.filter((f) => f.statut === 'publiee') ?? [];
  const [choixFiche, setFiche] = useState(params.get('fiche') ?? '');
  const [offreId, setOffre] = useState(offres[0].id);
  const action = useAction();
  // Une seule fiche publiée : rien à choisir.
  const ficheId = publiees.find((f) => f.id === choixFiche)?.id ?? (publiees.length === 1 ? publiees[0].id : '');
  const offre = offres.find((o) => o.id === offreId);
  const enCours = abonnements.data?.find((a) => a.ficheId === ficheId && a.statut === 'actif');

  const payer = () => {
    if (!ficheId) return action.setInfo({ type: 'erreur', texte: 'Choisissez une fiche.' });
    void action.lancer(() => payerOffre(ficheId, offreId), undefined, ({ url }) => {
      if (/^https:\/\//i.test(url) || (import.meta.env.DEV && /^http:\/\//i.test(url))) window.location.assign(url);
      else action.setInfo({ type: 'erreur', texte: 'Le lien de paiement reçu n’est pas valable. Contactez l’équipe FiLa.' });
    });
  };

  return (
    <div className="carte">
      <h2>Choisir une offre</h2>
      <Etat charge={fiches}>
        {() => (!publiees.length ? <Message>Une offre s’applique à une fiche publiée. <Link to="/espace">Voir mes fiches</Link></Message> : (
          <>
            <label>Fiche
              <select value={ficheId} onChange={(e) => setFiche(e.target.value)}>
                <option value="">Choisir une fiche</option>
                {publiees.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
              </select>
            </label>
            <label>Offre
              <select value={offreId} onChange={(e) => setOffre(e.target.value)}>
                {offres.map((o) => <option key={o.id} value={o.id}>{o.nom}, {fcfa(o.prixFcfa)}</option>)}
              </select>
            </label>
            {enCours && offre && (
              <Message>{enCours.offre === offre.nom ? `Cette offre court jusqu’au ${dateFr(enCours.fin)} : la durée s’ajoutera.` : `L’offre ${enCours.offre} sera remplacée dès le paiement.`}</Message>
            )}
            <p className="petit">Le paiement se fait sur la page sécurisée de Dexpay. FiLa ne voit pas vos moyens de paiement. Des frais peuvent s’ajouter.</p>
            <Retour info={action.info} />
            <button type="button" className="btn-principal" disabled={action.occupe} onClick={payer}>{action.occupe ? 'Ouverture…' : 'Continuer vers le paiement'}</button>
          </>
        ))}
      </Etat>
    </div>
  );
}
