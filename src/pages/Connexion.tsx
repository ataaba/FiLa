import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { demanderCode, seConnecter, sInscrire, verifierCode } from '../api/client';
import { ErreurApi } from '../api/http';
import { lireConfirmation, useAuth } from '../auth/AuthContext';
import Message, { Retour } from '../components/Message';
import Onglets from '../components/Onglets';
import { accueilDe, ROLES_SENSIBLES } from '../lib/droits';
import { normaliserContact } from '../lib/format';
import { useAction } from '../lib/requetes';
import type { Session } from '../types';

type Mode = 'connexion' | 'inscription' | 'code';
const MODES: { id: Mode; libelle: string }[] = [
  { id: 'connexion', libelle: 'Se connecter' }, { id: 'inscription', libelle: 'Créer un compte' },
];

export default function Connexion() {
  const { user, expiree, connecter } = useAuth();
  const de = (useLocation().state as { de?: string } | null)?.de;
  const [mode, setMode] = useState<Mode>('connexion');
  const [contact, setContact] = useState('');
  const [nom, setNom] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [code, setCode] = useState('');
  const [totp, setTotp] = useState('');
  const [totpDemande, setTotpDemande] = useState(false);
  const [accepte, setAccepte] = useState(false);
  const [renforcer, setRenforcer] = useState(false);
  const action = useAction();

  if (user) {
    // Compte à confirmer, ou double authentification à activer : d'abord la page du compte.
    const but = lireConfirmation() || (renforcer && ROLES_SENSIBLES.includes(user.role)) ? '/compte' : de ?? accueilDe(user.role);
    return <Navigate to={but} replace />;
  }

  const ouvrir = (s: Session) => { setRenforcer(s.doubleAuthentificationRequise); connecter(s); };
  const erreur = (texte: string) => action.setInfo({ type: 'erreur', texte });
  /** Le serveur demande le code de l'application d'authentification seulement après une identité correcte. */
  const avecTotp = async <T,>(appel: () => Promise<T>) => {
    try { return await appel(); } catch (e) {
      if (e instanceof ErreurApi && e.code === 'totp_requis') setTotpDemande(true);
      throw e;
    }
  };

  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    const c = normaliserContact(contact);
    if (c.length < 5) return erreur('Saisissez votre téléphone ou votre courriel.');
    if (mode === 'connexion') {
      if (!motDePasse) return erreur('Saisissez votre mot de passe.');
      return void action.lancer(() => avecTotp(() => seConnecter({ contact: c, motDePasse, totp: totp || undefined })), undefined, ouvrir);
    }
    if (motDePasse && motDePasse.length < 8) return erreur('Le mot de passe compte au moins 8 caractères.');
    if (mode === 'inscription') {
      if (!nom.trim()) return erreur('Saisissez votre nom.');
      if (!motDePasse) return erreur('Choisissez un mot de passe.');
      if (!accepte) return erreur('Acceptez les conditions d’utilisation pour créer un compte.');
      return void action.lancer(() => sInscrire({ contact: c, motDePasse, nom: nom.trim() }), undefined, (s) => connecter(s, s.confirmation));
    }
    if (code.length !== 6) return erreur('Le code compte 6 chiffres.');
    void action.lancer(() => avecTotp(() => verifierCode({ contact: c, code, motDePasse: motDePasse || undefined, totp: totp || undefined })), undefined, ouvrir);
  };

  const changer = (m: Mode) => { setMode(m); action.setInfo(null); setTotpDemande(false); setTotp(''); setMotDePasse(''); };

  const envoyerCode = () => {
    const c = normaliserContact(contact);
    if (c.length < 5) return erreur('Saisissez d’abord votre téléphone ou votre courriel.');
    void action.lancer(() => demanderCode(c), 'Si ce contact est joignable, un code vient de lui être envoyé. Il expire dans 10 minutes.');
  };

  return (
    <section className="carte">
      <h1>{mode === 'inscription' ? 'Créer un compte' : 'Connexion'}</h1>
      {expiree && <Message>Votre session a expiré. Reconnectez-vous.</Message>}
      <Onglets libelle="Façon de se connecter" onglets={MODES} actif={mode === 'code' ? 'connexion' : mode} onChange={changer} />
      {mode === 'code' && <p className="petit">Utilisez le code reçu par courriel ou remis par l’équipe FiLa, par exemple si vous avez oublié votre mot de passe.</p>}

      <form className="formulaire" onSubmit={soumettre} noValidate>
        {mode === 'inscription' && (
          <label>Nom
            <input autoComplete="name" maxLength={120} value={nom} onChange={(e) => setNom(e.target.value)} />
          </label>
        )}
        <label>Téléphone ou courriel
          <input autoComplete="username" autoCapitalize="none" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="77 123 45 67 ou nom@exemple.sn" />
        </label>
        {mode === 'code' && (
          <>
            <button type="button" className="btn-discret" disabled={action.occupe} onClick={envoyerCode}>Recevoir un code</button>
            <label>Code à 6 chiffres
              <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            </label>
          </>
        )}
        <label>{mode === 'code' ? 'Nouveau mot de passe (facultatif)' : 'Mot de passe'}
          <input type="password" autoComplete={mode === 'connexion' ? 'current-password' : 'new-password'} maxLength={128} value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} />
        </label>
        {mode !== 'connexion' && <p className="petit">8 caractères au minimum.</p>}
        {totpDemande && (
          <label>Code de votre application d’authentification
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totp} onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))} />
          </label>
        )}
        {mode === 'inscription' && (
          <label className="case">
            <input type="checkbox" checked={accepte} onChange={(e) => setAccepte(e.target.checked)} />
            <span>J’accepte les <Link to="/legal/cgu" target="_blank">conditions d’utilisation</Link> et la <Link to="/legal/confidentialite" target="_blank">politique de confidentialité</Link>.</span>
          </label>
        )}
        <Retour info={action.info} />
        <button className="btn-principal" disabled={action.occupe}>
          {action.occupe ? 'Un instant…' : mode === 'inscription' ? 'Créer mon compte' : 'Me connecter'}
        </button>
        {mode === 'connexion' && <button type="button" className="btn-discret" onClick={() => changer('code')}>Mot de passe oublié, ou code reçu</button>}
      </form>
    </section>
  );
}
