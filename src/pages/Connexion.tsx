import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import Message from '../components/Message';
import { CODE_DEMO, connecterParRole, demanderCode, HorsLigneError, verifierCode } from '../api/client';
import { messageErreur } from '../lib/format';

export default function Connexion() {
  const { user, connecter } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const destination = (location.state as { de?: string } | null)?.de ?? '/espace';

  const [etape, setEtape] = useState<'contact' | 'code'>('contact');
  const [contact, setContact] = useState('');
  const [code, setCode] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  if (user) return <Navigate to={destination} replace />;

  const envoyerCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!contact.trim()) return setErreur('Saisissez votre téléphone ou votre courriel.');
    setOccupe(true); setErreur(null);
    try {
      await demanderCode(contact);
      setEtape('code');
    } catch (err) {
      setErreur(err instanceof HorsLigneError ? err.message : messageErreur(err));
    } finally { setOccupe(false); }
  };

  const valider = async (e: FormEvent) => {
    e.preventDefault();
    setOccupe(true); setErreur(null);
    try {
      const u = await verifierCode(contact, code);
      if (!u) return setErreur('Code incorrect ou compte inconnu.');
      connecter(u);
      navigate(destination, { replace: true });
    } catch (err) {
      setErreur(messageErreur(err));
    } finally { setOccupe(false); }
  };

  return (
    <section className="carte">
      <h1>Connexion</h1>
      {etape === 'contact' ? (
        <form className="formulaire" onSubmit={envoyerCode}>
          <label>Téléphone ou courriel
            <input type="text" inputMode="tel" autoComplete="username" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="+221 77 … ou nom@exemple.sn" />
          </label>
          {erreur && <Message type="erreur">{erreur}</Message>}
          <button className="btn-principal" disabled={occupe}>Recevoir le code</button>
        </form>
      ) : (
        <form className="formulaire" onSubmit={valider}>
          <p>Saisissez le code de confirmation envoyé à {contact}.</p>
          <label>Code à 6 chiffres
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
          {erreur && <Message type="erreur">{erreur}</Message>}
          <button className="btn-principal" disabled={occupe || code.length !== 6}>Me connecter</button>
          <button type="button" className="btn-discret" onClick={() => setEtape('contact')}>Changer de contact</button>
        </form>
      )}

      <details className="demo">
        <summary>Démonstration (données fictives)</summary>
        <p>Code de test : <strong>{CODE_DEMO}</strong></p>
        <div className="actions-formulaire">
          {(['prestataire', 'agent', 'admin'] as const).map((r) => (
            <button key={r} className="btn-secondaire" onClick={async () => { connecter(await connecterParRole(r)); navigate(destination, { replace: true }); }}>
              Compte {r}
            </button>
          ))}
        </div>
      </details>
    </section>
  );
}
