import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ajouterFavori, ajouterMedia, avisPublics, compterClic, contenusPublics, donnerAvis, getFiche, mesFavoris, profilLivreur, retirerFavori, revendiquerFiche,
  signaler,
} from '../api/client';
import { ErreurApi, urlMedia } from '../api/http';
import { useAuth } from '../auth/AuthContext';
import Etat from '../components/Etat';
import Etoiles from '../components/Etoiles';
import Icon from '../components/Icon';
import { MediaPrive, MediaPublic } from '../components/Media';
import Message, { Retour } from '../components/Message';
import {
  dateFr, estOuvert, fcfa, jours, libelleContact, libelleContenu, libelleDisponibilite, libelleFermeture, libellePortee, libelleReseau,
  libelleSens, libelleService, libelleStatut, libelleVehicule, lienAppel, lienItineraire, lienSur, lienWhatsApp,
} from '../lib/format';
import { iconeSecteur } from '../lib/icones';
import { useReferentiels } from '../lib/referentiels';
import { useAction, useCharge } from '../lib/requetes';
import type { Fiche as TFiche } from '../types';

export default function Fiche() {
  const { id = '' } = useParams();
  const charge = useCharge(() => getFiche(id), [id]);
  const absente = charge.erreur instanceof ErreurApi && [400, 404].includes(charge.erreur.statut);
  if (absente) {
    return (
      <section className="carte">
        <h1>Fiche introuvable</h1>
        <p>Cette fiche n’existe pas ou n’est pas encore publiée.</p>
        <Link to="/annuaire">Retour à l’annuaire</Link>
      </section>
    );
  }
  return <Etat charge={charge}>{(fiche) => <Detail key={fiche.id} fiche={fiche} />}</Etat>;
}

function Detail({ fiche }: { fiche: TFiche }) {
  const { nomZone, nomCategorie, secteurDe } = useReferentiels();
  const { user } = useAuth();
  const action = useAction();
  const publiee = fiche.statut === 'publiee';
  const contenus = useCharge(() => (publiee ? contenusPublics(fiche.id) : Promise.resolve([])), [fiche.id]);
  const livreur = useCharge(() => (publiee ? profilLivreur(fiche.id) : Promise.resolve(null)), [fiche.id]);

  const ouvert = estOuvert(fiche);
  const contacts = fiche.contacts.filter((c) => c.public);
  const tel = contacts.find((c) => c.type === 'telephone');
  const wa = contacts.find((c) => c.type === 'whatsapp');

  const partager = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: fiche.nom, url });
      else { await navigator.clipboard.writeText(url); action.setInfo({ type: 'succes', texte: 'Lien copié.' }); }
      compterClic(fiche.id, 'clic_partage');
    } catch { /* partage annulé */ }
  };

  return (
    <article className="fiche">
      {!publiee && <Message>Aperçu : cette fiche n’est pas visible du public ({libelleStatut[fiche.statut].toLowerCase()}).</Message>}
      <header className="fiche-entete">
        <div className="fiche-entete-icone" aria-hidden="true">
          {fiche.logo ? <img src={urlMedia(fiche.logo)} alt="" /> : <Icon nom={iconeSecteur(secteurDe(fiche.categorieIds[0])?.nom)} size={30} />}
        </div>
        <h1>{fiche.nom}</h1>
        <p className="meta">{fiche.categorieIds.map(nomCategorie).join(' · ')} · {nomZone(fiche.zoneId)}</p>
        <p className="badges">
          {fiche.fermeture !== 'aucune' ? <span className="badge">{libelleFermeture[fiche.fermeture]}</span> : fiche.horaires.length > 0 && (
            <span className={ouvert ? 'badge badge-ok' : 'badge badge-sombre'}>
              <span className={ouvert ? 'point point-vivant' : 'point'} aria-hidden="true" />
              {ouvert ? 'Ouvert maintenant' : 'Fermé maintenant'}
            </span>
          )}
          {fiche.disponibilite !== 'non_renseigne' && <span className="badge">{libelleDisponibilite[fiche.disponibilite]}</span>}
          {fiche.verifiee
            ? <span className="badge badge-info"><Icon nom="check" size={14} /> Vérifiée{fiche.dateConfirmation && ` le ${dateFr(fiche.dateConfirmation)}`}</span>
            : <span className="badge">Non vérifiée</span>}
        </p>
      </header>

      {fiche.photos.length > 0 && (
        <div className="galerie">{fiche.photos.map((p, i) => {
          const Media = publiee ? MediaPublic : MediaPrive;
          return <Media key={p} url={p} alt={`${fiche.nom}, photo ${i + 1}`} />;
        })}</div>
      )}
      {fiche.description && <p className="description">{fiche.description}</p>}

      <div className="actions-contact" role="group" aria-label="Contacter">
        {tel && <a className="action action-principal" href={lienAppel(tel.valeur)} onClick={() => compterClic(fiche.id, 'clic_appel')}><Icon nom="phone" size={20} />Appeler</a>}
        {wa && <a className="action action-chat" href={lienWhatsApp(wa.valeur)} target="_blank" rel="noopener noreferrer" onClick={() => compterClic(fiche.id, 'clic_whatsapp')}><Icon nom="chat" size={20} />WhatsApp</a>}
        {!(fiche.adressePrivee && !fiche.gps) && (
          <a className="action" href={lienItineraire(fiche, nomZone(fiche.zoneId))} target="_blank" rel="noopener noreferrer" onClick={() => compterClic(fiche.id, 'clic_itineraire')}><Icon nom="route" size={20} />Itinéraire</a>
        )}
        <button type="button" className="action" onClick={partager}><Icon nom="share" size={20} />Partager</button>
      </div>
      <Retour info={action.info} />

      {publiee && fiche.fermeture === 'aucune' && (
        <section>
          <h2>Faire une demande</h2>
          <div className="actions-formulaire">
            <Link className="btn-principal" to={`/demander/${fiche.id}/devis`}>Demander un devis</Link>
            <Link className="btn-secondaire" to={`/demander/${fiche.id}/rendez_vous`}>Prendre rendez-vous</Link>
            {livreur.data && <Link className="btn-secondaire" to={`/demander/${fiche.id}/livraison`}>Demander une livraison</Link>}
          </div>
          {user && <Favori ficheId={fiche.id} />}
        </section>
      )}

      {livreur.data && (
        <section>
          <h2>Livraison</h2>
          <dl className="details">
            <dt>Véhicules</dt><dd>{livreur.data.vehicules.map((v) => libelleVehicule[v]).join(', ')}</dd>
            {livreur.data.capaciteKg && <><dt>Capacité</dt><dd>{livreur.data.capaciteKg} kg</dd></>}
            {livreur.data.services.length > 0 && <><dt>Services</dt><dd>{livreur.data.services.map((v) => libelleService[v]).join(', ')}</dd></>}
            {livreur.data.portees.length > 0 && <><dt>Distance</dt><dd>{livreur.data.portees.map((v) => libellePortee[v]).join(', ')}</dd></>}
            <dt>Zones</dt><dd>{livreur.data.zones.map((z) => `${nomZone(z.zoneId)} (${libelleSens[z.sens].toLowerCase()})`).join(', ')}</dd>
            {livreur.data.colis.length > 0 && <><dt>Colis</dt><dd>{livreur.data.colis.join(', ')}</dd></>}
            {livreur.data.experience && <><dt>Expérience</dt><dd>{livreur.data.experience}</dd></>}
          </dl>
        </section>
      )}

      {!!contenus.data?.length && (
        <section>
          <h2>Services et produits</h2>
          <ul className="liste-simple">
            {contenus.data.map((k) => (
              <li key={k.id}>
                <strong>{k.titre}</strong> <span className="badge">{libelleContenu[k.type]}</span>
                {k.prixFcfa !== null && <span> {fcfa(k.prixFcfa)}</span>}
                {k.description && <p>{k.description}</p>}
                {k.fin && <p className="petit">Jusqu’au {dateFr(k.fin)}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>Localisation</h2>
        <p>{[nomZone(fiche.zoneId), fiche.repere, fiche.adresse].filter(Boolean).join(', ')}</p>
        {fiche.zonesDesserviesIds.length > 0 && <p>Zones desservies : {fiche.zonesDesserviesIds.map(nomZone).join(', ')}</p>}
        {fiche.interventionDomicile && <p>Se déplace chez le client.</p>}
      </section>

      <section>
        <h2>Contacts</h2>
        {!contacts.length && <p className="petit">Aucun contact public.</p>}
        <ul className="liste-simple">
          {contacts.map((c) => (
            <li key={c.type + c.valeur}>
              {libelleContact[c.type]} : {c.type === 'web' && lienSur(c.valeur)
                ? <a href={lienSur(c.valeur)} target="_blank" rel="noopener noreferrer nofollow">{c.valeur}</a>
                : c.type === 'courriel' ? <a href={`mailto:${c.valeur}`}>{c.valeur}</a> : c.valeur}
            </li>
          ))}
          {fiche.reseaux.filter((r) => lienSur(r.url)).map((r) => (
            <li key={r.reseau + r.url}><a href={r.url} target="_blank" rel="noopener noreferrer nofollow">{libelleReseau[r.reseau]}</a></li>
          ))}
        </ul>
        {fiche.modalitesRdv && <p>Rendez-vous : {fiche.modalitesRdv}</p>}
      </section>

      {(fiche.specialites.length > 0 || fiche.equipements.length > 0) && (
        <section>
          <h2>À savoir</h2>
          {fiche.specialites.length > 0 && <p>Spécialités : {fiche.specialites.join(', ')}</p>}
          {fiche.equipements.length > 0 && <p>Équipements : {fiche.equipements.join(', ')}</p>}
        </section>
      )}

      {fiche.horaires.length > 0 && (
        <section>
          <h2>Horaires</h2>
          <ul className="liste-simple">
            {[...fiche.horaires].sort((a, b) => a.jour - b.jour).map((h) => (
              <li key={h.jour}>{jours[h.jour]} : {h.ferme || !h.ouverture ? 'Fermé' : `${h.ouverture} – ${h.fermeture}`}</li>
            ))}
          </ul>
          <p className="petit">
            {fiche.aConfirmer ? 'Ces informations n’ont pas été confirmées récemment.' : fiche.dateConfirmation && `Dernière confirmation : ${dateFr(fiche.dateConfirmation)}`}
          </p>
        </section>
      )}

      {publiee && <LesAvis fiche={fiche} />}
      {publiee && <Signaler ficheId={fiche.id} />}
      {publiee && <Revendiquer ficheId={fiche.id} />}
      <p><Link to="/annuaire">← Retour à l’annuaire</Link></p>
    </article>
  );
}

function Favori({ ficheId }: { ficheId: string }) {
  const favoris = useCharge(mesFavoris, []);
  const action = useAction();
  if (!favoris.data) return null;
  const present = favoris.data.some((f) => f.id === ficheId);
  return (
    <>
      <button type="button" className="btn-discret" aria-pressed={present} disabled={action.occupe}
        onClick={() => action.lancer<unknown>(() => (present ? retirerFavori(ficheId) : ajouterFavori(ficheId)), undefined, favoris.recharger)}>
        <Icon nom="heart" size={18} />{present ? 'Retirer de mes favoris' : 'Ajouter à mes favoris'}
      </button>
      <Retour info={action.info} />
    </>
  );
}

function LesAvis({ fiche }: { fiche: TFiche }) {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const avis = useCharge(() => avisPublics(fiche.id, page), [fiche.id, page]);
  const action = useAction();
  const [ouvert, setOuvert] = useState(false);
  const [note, setNote] = useState(0);
  const [texte, setTexte] = useState('');
  const pages = Math.ceil(fiche.notes.nombre / 10);

  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    if (!note || !texte.trim()) return action.setInfo({ type: 'erreur', texte: 'Choisissez une note et écrivez quelques mots.' });
    void action.lancer(() => donnerAvis({ ficheId: fiche.id, note, commentaire: texte.trim() }), undefined, (r) => {
      setOuvert(false); setNote(0); setTexte('');
      action.setInfo({ type: 'succes', texte: r.statut === 'publie' ? 'Merci, votre avis est publié.' : 'Merci. Votre avis sera publié après relecture.' });
      avis.recharger();
    });
  };

  return (
    <section>
      <h2>Avis</h2>
      {fiche.notes.moyenne !== null && <Etoiles note={fiche.notes.moyenne} nombre={fiche.notes.nombre} />}
      <Etat charge={avis}>
        {(liste) => (
          <>
            {!liste.length && <p className="petit">Aucun avis pour le moment.</p>}
            <ul className="liste-simple">
              {liste.map((a) => (
                <li key={a.id}>
                  <Etoiles note={a.note} /> <strong>{a.auteur}</strong>, {dateFr(a.date)} {a.echangeConfirme && <span className="badge badge-ok">Échange confirmé</span>}
                  <p>{a.commentaire}</p>
                  {a.reponse && <p className="petit">Réponse du professionnel : {a.reponse}</p>}
                  <SignalerAvis ficheId={fiche.id} avisId={a.id} />
                </li>
              ))}
            </ul>
          </>
        )}
      </Etat>
      {pages > 1 && (
        <div className="pagination">
          <button type="button" className="btn-secondaire" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédents</button>
          <span>Page {page} sur {pages}</span>
          <button type="button" className="btn-secondaire" disabled={page >= pages} onClick={() => setPage(page + 1)}>Suivants</button>
        </div>
      )}
      <Retour info={action.info} />
      {!user ? <Link to="/connexion" state={{ de: `/fiche/${fiche.id}` }}>Connectez-vous pour donner un avis</Link>
        : !ouvert ? <button type="button" className="btn-secondaire" onClick={() => setOuvert(true)}>Donner mon avis</button> : (
          <form className="formulaire" onSubmit={envoyer}>
            <div className="puces" role="group" aria-label="Note sur 5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" className="puce" aria-pressed={note === n} onClick={() => setNote(n)}>{n} ★</button>
              ))}
            </div>
            <label>Votre expérience
              <textarea rows={3} maxLength={1000} value={texte} onChange={(e) => setTexte(e.target.value)} />
            </label>
            <div className="actions-formulaire">
              <button type="button" className="btn-secondaire" onClick={() => setOuvert(false)}>Annuler</button>
              <button className="btn-principal" disabled={action.occupe}>Publier mon avis</button>
            </div>
          </form>
        )}
    </section>
  );
}

function SignalerAvis({ ficheId, avisId }: { ficheId: string; avisId: string }) {
  return <Saisie bouton="Signaler cet avis" libelle="Pourquoi signaler cet avis ?" succes="Merci. L’équipe va examiner cet avis."
    envoyer={(motif) => signaler(ficheId, motif, avisId)} />;
}
function Signaler({ ficheId }: { ficheId: string }) {
  return (
    <section>
      <Saisie bouton="Signaler une erreur" libelle="Quelle information est fausse ?" succes="Merci. L’équipe va vérifier la fiche."
        envoyer={(motif) => signaler(ficheId, motif)} />
    </section>
  );
}
function Revendiquer({ ficheId }: { ficheId: string }) {
  const { user } = useAuth();
  if (user && user.role !== 'utilisateur' && user.role !== 'prestataire' && user.role !== 'livreur') return null;
  return (
    <section>
      <h2>C’est votre établissement ?</h2>
      {user ? (
        <>
          <p>Demandez à gérer cette fiche. Elle ne change pas tant que l’équipe n’a pas accepté.</p>
          <Saisie bouton="Revendiquer cette fiche" libelle="Votre lien avec l’établissement" min={5}
            succes="Demande envoyée. Ajoutez un justificatif pour accélérer l’examen."
            envoyer={(m) => revendiquerFiche(ficheId, m)} />
          <Justificatif ficheId={ficheId} />
        </>
      ) : <Link to="/connexion" state={{ de: `/fiche/${ficheId}` }}>Connectez-vous pour la gérer</Link>}
    </section>
  );
}

function Justificatif({ ficheId }: { ficheId: string }) {
  const action = useAction();
  return (
    <details className="secteur">
      <summary>Joindre un justificatif à ma demande</summary>
      <label>Photo ou PDF (5 Mo au plus)
        <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={action.occupe} onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void action.lancer(() => ajouterMedia(ficheId, 'preuve', f), 'Justificatif envoyé. Il n’est visible que de l’équipe FiLa.');
        }} />
      </label>
      <Retour info={action.info} />
    </details>
  );
}

/** Bouton qui ouvre une courte saisie. */
function Saisie({ bouton, libelle, succes, envoyer, min = 1 }: {
  bouton: string; libelle: string; succes: string; min?: number; envoyer: (texte: string) => Promise<unknown>;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState('');
  const action = useAction();
  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    if (texte.trim().length < min) return action.setInfo({ type: 'erreur', texte: 'Écrivez quelques mots.' });
    void action.lancer(() => envoyer(texte.trim()), succes, () => { setTexte(''); setOuvert(false); });
  };
  return (
    <>
      <Retour info={action.info} />
      {!ouvert ? <button type="button" className="btn-discret" onClick={() => setOuvert(true)}>{bouton}</button> : (
        <form className="formulaire" onSubmit={soumettre}>
          <label>{libelle}
            <textarea rows={3} maxLength={500} value={texte} onChange={(e) => setTexte(e.target.value)} />
          </label>
          <div className="actions-formulaire">
            <button type="button" className="btn-secondaire" onClick={() => setOuvert(false)}>Annuler</button>
            <button className="btn-principal" disabled={action.occupe}>Envoyer</button>
          </div>
        </form>
      )}
    </>
  );
}
