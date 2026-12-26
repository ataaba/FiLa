import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import FicheForm, { formVide } from '../components/FicheForm';
import Message from '../components/Message';
import { envoyerCollecte, HorsLigneError } from '../api/client';
import { enregistrerLocal } from '../lib/offline';
import { messageErreur } from '../lib/format';
import type { FicheDraft } from '../types';

/**
 * Collecte terrain. Sans réseau, la fiche est enregistrée sur l'appareil et envoyée à la reconnexion.
 * Un agent ne publie jamais : la fiche passe toujours par la validation.
 */
export default function NouveauRecensement() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState<{ type: 'succes' | 'erreur' | 'info'; texte: string } | null>(null);

  if (!user || user.role !== 'agent') return <Navigate to="/connexion" replace />;

  const sauver = async (valeurs: FicheDraft, soumettre: boolean, consentement: boolean) => {
    const cons = consentement ? { date: new Date().toISOString().slice(0, 10), agentId: user.id } : null;
    if (!cons) return setMessage({ type: 'erreur', texte: 'Le consentement de la personne recensée est obligatoire.' });

    // Brouillon local : pas de réseau, ou simple enregistrement.
    if (!soumettre || !navigator.onLine) {
      enregistrerLocal(user.id, valeurs, cons);
      setMessage({ type: 'info', texte: 'Enregistré sur l’appareil. Il sera envoyé à la reconnexion.' });
      setTimeout(() => navigate('/espace'), 1200);
      return;
    }

    setEnvoi(true); setMessage(null);
    try {
      await envoyerCollecte(user.id, valeurs, cons);
      setMessage({ type: 'succes', texte: 'Fiche envoyée pour validation.' });
      setTimeout(() => navigate('/espace'), 1000);
    } catch (e) {
      if (e instanceof HorsLigneError) {
        enregistrerLocal(user.id, valeurs, cons);
        setMessage({ type: 'info', texte: 'Connexion perdue. La fiche est conservée sur l’appareil.' });
      } else {
        setMessage({ type: 'erreur', texte: messageErreur(e) });
      }
    } finally { setEnvoi(false); }
  };

  return (
    <section>
      <h1>Nouveau recensement</h1>
      <p className="petit">Recensez un établissement sur place. Vous pouvez enregistrer sans réseau.</p>
      {message && <Message type={message.type === 'info' ? 'info' : message.type}>{message.texte}</Message>}
      <FicheForm mode="agent" initial={formVide} envoiEnCours={envoi} onSubmit={sauver} />
    </section>
  );
}
