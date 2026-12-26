import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { estOuvert, getFiche, signalerFiche, HorsLigneError } from '../api/client';
import type { Fiche as TFiche } from '../types';
import { contactsPublics, dateFr, jours, lienAppel, lienItineraire, lienWhatsApp, libelleContact, nomCategorie, nomZone, messageErreur } from '../lib/format';
import Message from '../components/Message';

export default function Fiche() {
  const { id = '' } = useParams();
  const [fiche, setFiche] = useState<TFiche | null | undefined>(undefined);
  const [signalementOuvert, setSignalementOuvert] = useState(false);
  const [motif, setMotif] = useState('');
  const [info, setInfo] = useState<{ type: 'succes' | 'erreur'; texte: string } | null>(null);

  useEffect(() => {
    getFiche(id).then(setFiche).catch((e) => { setFiche(null); setInfo({ type: 'erreur', texte: messageErreur(e) }); });
  }, [id]);

  if (fiche === undefined) return <p aria-live="polite">Chargement…</p>;
  if (fiche === null || fiche.statut !== 'publiee') {
    return (
      <section className="carte">
        <h1>Fiche introuvable</h1>
        <p>Cette fiche n’existe pas ou n’est pas encore publiée.</p>
        <Link to="/annuaire">Retour à l’annuaire</Link>
      </section>
    );
  }

  const ouvert = estOuvert(fiche, new Date());
  const contacts = contactsPublics(fiche.contacts);
  const tel = contacts.find((c) => c.type === 'telephone');
  const wa = contacts.find((c) => c.type === 'whatsapp');

  const partager = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: fiche.nom, url });
      else { await navigator.clipboard.writeText(url); setInfo({ type: 'succes', texte: 'Lien copié.' }); }
    } catch { /* partage annulé */ }
  };

  const envoyerSignalement = async (e: FormEvent) => {
    e.preventDefault();
    if (!motif.trim()) return setInfo({ type: 'erreur', texte: 'Décrivez l’erreur en quelques mots.' });
    try {
      await signalerFiche(fiche.id, motif.trim());
      setMotif('');
      setSignalementOuvert(false);
      setInfo({ type: 'succes', texte: 'Merci. L’équipe va vérifier la fiche.' });
    } catch (err) {
      setInfo({ type: 'erreur', texte: err instanceof HorsLigneError ? 'Pas de connexion. Réessayez plus tard.' : messageErreur(err) });
    }
  };

  return (
    <article className="fiche">
      <h1>{fiche.nom}</h1>
      <p className="meta">{fiche.categorieIds.map(nomCategorie).join(' · ')}</p>
      <p className="badges">
        <span className={ouvert ? 'badge badge-ok' : 'badge'}>{ouvert ? 'Ouvert maintenant' : 'Fermé maintenant'}</span>
        {fiche.verifiee ? <span className="badge badge-info">Vérifiée le {dateFr(fiche.dateConfirmation)}</span> : <span className="badge">Non vérifiée</span>}
      </p>

      {fiche.photos[0] && <img className="photo" src={fiche.photos[0]} alt={fiche.nom} loading="lazy" />}
      <p>{fiche.description}</p>

      <div className="actions-contact" role="group" aria-label="Contacter">
        {tel && <a className="btn-principal" href={lienAppel(tel.valeur)}>Appeler</a>}
        {wa && <a className="btn-secondaire" href={lienWhatsApp(wa.valeur)} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
        <a className="btn-secondaire" href={lienItineraire(fiche)} target="_blank" rel="noopener noreferrer">Itinéraire</a>
        <button className="btn-secondaire" onClick={partager}>Partager</button>
      </div>

      {info && <Message type={info.type}>{info.texte}</Message>}

      <section>
        <h2>Localisation</h2>
        <p>{nomZone(fiche.zoneId)} — {fiche.repere}</p>
      </section>

      <section>
        <h2>Contacts</h2>
        <ul className="liste-simple">
          {contacts.map((c) => (
            <li key={c.type + c.valeur}>{libelleContact[c.type]} : {c.valeur}</li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Horaires</h2>
        <ul className="liste-simple">
          {fiche.horaires.map((h) => (
            <li key={h.jour}>
              {jours[h.jour]} : {h.ferme || !h.ouverture ? 'Fermé' : `${h.ouverture} – ${h.fermeture}`}
            </li>
          ))}
        </ul>
        {fiche.dateConfirmation && <p className="petit">Dernière confirmation : {dateFr(fiche.dateConfirmation)}</p>}
      </section>

      <section>
        {!signalementOuvert ? (
          <button className="btn-discret" onClick={() => setSignalementOuvert(true)}>Signaler une erreur</button>
        ) : (
          <form className="formulaire" onSubmit={envoyerSignalement}>
            <label>Quelle information est fausse ?
              <textarea rows={3} maxLength={500} value={motif} onChange={(e) => setMotif(e.target.value)} />
            </label>
            <div className="actions-formulaire">
              <button type="button" className="btn-secondaire" onClick={() => setSignalementOuvert(false)}>Annuler</button>
              <button type="submit" className="btn-principal">Envoyer</button>
            </div>
          </form>
        )}
      </section>

      <p><Link to="/annuaire">← Retour à l’annuaire</Link></p>
    </article>
  );
}
