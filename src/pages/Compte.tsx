import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  changerMotDePasse, confirmerContactSecours, confirmerTotp, demanderContactSecours, exporterMesDonnees, majProfil, preparerTotp, supprimerMonCompte,
} from '../api/client';
import { lireConfirmation, oublierConfirmation, useAuth } from '../auth/AuthContext';
import Confirmer from '../components/Confirmer';
import Etat from '../components/Etat';
import { Retour } from '../components/Message';
import { libelleRole, ROLES_SENSIBLES } from '../lib/droits';
import { normaliserContact } from '../lib/format';
import { useAction, useCharge } from '../lib/requetes';
import type { Preferences } from '../types';

export default function Compte() {
  const { user, deconnecter } = useAuth();
  const donnees = useAction();
  if (!user) return null;
  return (
    <section>
      <h1>Mon compte</h1>
      <ConfirmationWhatsapp />
      <div className="carte">
        <h2>{user.nom}</h2>
        <p>{user.contact} <span className="badge badge-info">{libelleRole[user.role]}</span></p>
        <div className="actions-formulaire">
          <Link className="btn-secondaire" to="/favoris">Mes favoris</Link>
          <Link className="btn-secondaire" to="/demandes">Mes demandes</Link>
          <Link className="btn-secondaire" to="/espace">Espace professionnel</Link>
        </div>
      </div>
      <Profil />
      <DoubleAuthentification sensible={ROLES_SENSIBLES.includes(user.role)} />
      <MotDePasse />
      <ContactSecours />
      <div className="carte">
        <h2>Mes données</h2>
        <p>Téléchargez toutes les données liées à votre compte, ou supprimez-le.</p>
        <button type="button" className="btn-secondaire" disabled={donnees.occupe} onClick={() => donnees.lancer(exporterMesDonnees, 'Téléchargement lancé.')}>Télécharger mes données</button>
        <Confirmer libelle="Supprimer mon compte" disabled={donnees.occupe}
          question="Votre compte, vos favoris et vos fiches seront retirés définitivement. Cette action ne peut pas être annulée."
          onConfirmer={() => donnees.lancer(supprimerMonCompte, undefined, deconnecter)} />
        <Retour info={donnees.info} />
      </div>
    </section>
  );
}

function ConfirmationWhatsapp() {
  const [c, setC] = useState(lireConfirmation);
  if (!c) return null;
  return (
    <div className="carte consentement">
      <h2>Confirmez votre compte</h2>
      <p>Envoyez ce code à l’équipe FiLa. Tant que le compte n’est pas confirmé, vous ne pouvez pas revendiquer une fiche, rejoindre une organisation ni payer une offre.</p>
      <p className="code-secret">{c.code}</p>
      <div className="actions-formulaire">
        {c.lienWhatsapp
          ? <a className="btn-or" href={c.lienWhatsapp} target="_blank" rel="noopener noreferrer">Envoyer par WhatsApp</a>
          : <p>Écrivez à l’équipe FiLa depuis votre adresse : <Link to="/legal/mentions-legales">voir les contacts</Link>.</p>}
        <button type="button" className="btn-discret" onClick={() => { oublierConfirmation(); setC(null); }}>Mon compte est confirmé, masquer</button>
      </div>
    </div>
  );
}

function Profil() {
  const charge = useCharge(() => majProfil(), []);
  return (
    <div className="carte">
      <h2>Profil et messages</h2>
      <Etat charge={charge}>{(p) => <FormProfil nomInitial={p.nom} initiales={p.preferences} />}</Etat>
    </div>
  );
}
function FormProfil({ nomInitial, initiales }: { nomInitial: string; initiales: Preferences }) {
  const { rafraichir } = useAuth();
  const action = useAction();
  const [nom, setNom] = useState(nomInitial);
  const [pref, setPref] = useState(initiales);
  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    if (!nom.trim()) return action.setInfo({ type: 'erreur', texte: 'Saisissez votre nom.' });
    void action.lancer(() => majProfil({ nom: nom.trim(), preferences: pref }), 'Modifications enregistrées.', () => void rafraichir());
  };
  const cases: [keyof Omit<Preferences, 'langue'>, string][] = [
    ['courriel', 'Recevoir les messages du service par courriel'], ['sms', 'Recevoir les messages du service par SMS'], ['promotions', 'Recevoir les offres et nouveautés'],
  ];
  return (
    <form className="formulaire" onSubmit={soumettre}>
      <label>Nom<input value={nom} maxLength={120} autoComplete="name" onChange={(e) => setNom(e.target.value)} /></label>
      {cases.map(([cle, libelle]) => (
        <label key={cle} className="case">
          <input type="checkbox" checked={!!pref[cle]} onChange={(e) => setPref({ ...pref, [cle]: e.target.checked })} />{libelle}
        </label>
      ))}
      <label>Langue des messages
        <select value={pref.langue ?? 'fr'} onChange={(e) => setPref({ ...pref, langue: e.target.value as 'fr' | 'wo' })}>
          <option value="fr">Français</option>
          <option value="wo">Wolof (quand il est disponible)</option>
        </select>
      </label>
      <Retour info={action.info} />
      <button className="btn-principal" disabled={action.occupe}>Enregistrer</button>
    </form>
  );
}

function MotDePasse() {
  const action = useAction();
  const [actuel, setActuel] = useState('');
  const [nouveau, setNouveau] = useState('');
  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    if (nouveau.length < 8) return action.setInfo({ type: 'erreur', texte: 'Le mot de passe compte au moins 8 caractères.' });
    void action.lancer(() => changerMotDePasse(nouveau, actuel || undefined), 'Mot de passe enregistré. Vos autres appareils sont déconnectés.', () => { setActuel(''); setNouveau(''); });
  };
  return (
    <form className="carte formulaire" onSubmit={soumettre}>
      <h2>Mot de passe</h2>
      <label>Mot de passe actuel, si vous en avez un
        <input type="password" autoComplete="current-password" value={actuel} onChange={(e) => setActuel(e.target.value)} />
      </label>
      <label>Nouveau mot de passe
        <input type="password" autoComplete="new-password" maxLength={128} value={nouveau} onChange={(e) => setNouveau(e.target.value)} />
      </label>
      <Retour info={action.info} />
      <button className="btn-secondaire" disabled={action.occupe}>Changer le mot de passe</button>
    </form>
  );
}

function DoubleAuthentification({ sensible }: { sensible: boolean }) {
  const action = useAction();
  const [cle, setCle] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState('');
  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    void action.lancer(() => confirmerTotp(code), 'Double authentification activée. Un code sera demandé à chaque connexion.', () => { setCle(null); setCode(''); });
  };
  return (
    <div className="carte">
      <h2>Double authentification</h2>
      <p>{sensible ? 'Obligatoire pour votre rôle. ' : ''}Un code de votre application d’authentification s’ajoute au mot de passe.</p>
      {!cle ? (
        <button type="button" className="btn-secondaire" disabled={action.occupe} onClick={() => action.lancer(preparerTotp, undefined, setCle)}>Activer</button>
      ) : (
        <form className="formulaire" onSubmit={soumettre}>
          <p>1. Ajoutez cette clé dans votre application (Google Authenticator, Microsoft Authenticator…) :</p>
          <p className="code-secret">{cle.secret}</p>
          <p><a href={cle.uri}>Ouvrir l’application sur ce téléphone</a></p>
          <label>2. Saisissez le code affiché
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
          <button className="btn-principal" disabled={action.occupe || code.length !== 6}>Confirmer</button>
        </form>
      )}
      <Retour info={action.info} />
    </div>
  );
}

function ContactSecours() {
  const action = useAction();
  const [contact, setContact] = useState('');
  const [envoye, setEnvoye] = useState(false);
  const [code, setCode] = useState('');
  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    const c = normaliserContact(contact);
    if (!envoye) return void action.lancer(() => demanderContactSecours(c), 'Code envoyé à ce contact.', () => setEnvoye(true));
    void action.lancer(() => confirmerContactSecours(c, code), 'Contact de secours enregistré.', () => { setEnvoye(false); setCode(''); setContact(''); });
  };
  return (
    <form className="carte formulaire" onSubmit={soumettre}>
      <h2>Contact de secours</h2>
      <p>Il permet de retrouver l’accès à votre compte.</p>
      <label>Téléphone ou courriel
        <input autoCapitalize="none" value={contact} disabled={envoye} onChange={(e) => setContact(e.target.value)} />
      </label>
      {envoye && (
        <label>Code reçu
          <input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        </label>
      )}
      <Retour info={action.info} />
      <div className="actions-formulaire">
        <button className="btn-secondaire" disabled={action.occupe || contact.trim().length < 5}>{envoye ? 'Confirmer' : 'Recevoir un code'}</button>
        {envoye && <button type="button" className="btn-discret" onClick={() => setEnvoye(false)}>Changer de contact</button>}
      </div>
    </form>
  );
}
