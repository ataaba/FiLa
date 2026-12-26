import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import FicheForm, { formVide } from '../components/FicheForm';
import Message from '../components/Message';
import { getFiche, HorsLigneError, sauverFiche } from '../api/client';
import { messageErreur } from '../lib/format';
import type { Fiche, FicheDraft } from '../types';

const versBrouillon = (f: Fiche): FicheDraft => ({
  nom: f.nom, categorieIds: f.categorieIds, description: f.description, zoneId: f.zoneId, repere: f.repere,
  gps: f.gps, contacts: f.contacts, horaires: f.horaires, photos: f.photos,
});

/** Création ou modification d'une fiche par son prestataire. */
export default function FicheEdit() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [initial, setInitial] = useState<FicheDraft | undefined>(id ? undefined : formVide);
  const [chargement, setChargement] = useState(!!id);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    getFiche(id).then((f) => { if (f) setInitial(versBrouillon(f)); else setErreur('Fiche introuvable.'); })
      .catch((e) => setErreur(messageErreur(e)))
      .finally(() => setChargement(false));
  }, [id]);

  if (!user || user.role !== 'prestataire') return <Navigate to="/connexion" replace />;

  const enregistrer = async (valeurs: FicheDraft, soumettre: boolean) => {
    setEnvoi(true); setErreur(null); setSucces(null);
    try {
      await sauverFiche(user, id ?? null, valeurs, soumettre);
      if (soumettre) {
        setSucces('Votre fiche est envoyée pour validation. Elle sera publiée après contrôle.');
        setTimeout(() => navigate('/espace'), 1200);
      } else {
        setSucces('Brouillon enregistré.');
      }
    } catch (e) {
      setErreur(e instanceof HorsLigneError ? 'Pas de connexion. Votre brouillon n’a pas été envoyé ; réessayez en ligne.' : messageErreur(e));
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <section>
      <h1>{id ? 'Modifier ma fiche' : 'Créer ma fiche'}</h1>
      <p className="petit">Une modification sensible (nom, téléphone) repasse en validation.</p>
      {erreur && <Message type="erreur">{erreur}</Message>}
      {succes && <Message type="succes">{succes}</Message>}
      {chargement || !initial ? <p>Chargement…</p> : (
        <FicheForm mode="prestataire" initial={initial} envoiEnCours={envoi}
          onSubmit={(v, soumettre) => enregistrer(v, soumettre)} />
      )}
    </section>
  );
}
