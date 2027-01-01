import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { creerFiche, getFichePrivee, mesOrganisations, modifierFiche } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import Etat from '../components/Etat';
import FicheForm from '../components/FicheForm';
import Message, { Retour } from '../components/Message';
import { versBrouillon } from '../lib/format';
import { useAction, useCharge } from '../lib/requetes';
import type { Fiche, FicheDraft } from '../types';

export default function FicheEdit() {
  const { id } = useParams();
  return id ? <Modifier key={id} id={id} /> : <Creer />;
}

const message = (f: Fiche) => (f.statut === 'publiee' ? 'Modifications enregistrées. Votre fiche reste en ligne.'
  : f.statut === 'soumise' ? 'Votre fiche est envoyée pour validation. Elle sera publiée après contrôle.' : 'Brouillon enregistré.');

function Creer() {
  const navigate = useNavigate();
  const { rafraichir } = useAuth();
  const organisations = useCharge(mesOrganisations, []);
  const gerees = organisations.data?.filter((o) => o.droit !== 'collaborateur') ?? [];
  const [organisationId, setOrganisationId] = useState('');
  const action = useAction();
  const enregistrer = (v: FicheDraft, soumettre: boolean) => {
    void action.lancer(() => creerFiche(v, soumettre, organisationId || undefined), undefined, (f) => {
      void rafraichir();
      navigate(`/espace/fiches/${f.id}/gerer`, { replace: true, state: { message: message(f) } });
    });
  };
  return (
    <section>
      <h1>Créer ma fiche</h1>
      <p className="petit">Votre établissement est peut-être déjà recensé : <Link to="/annuaire">cherchez-le</Link> avant de créer une fiche.</p>
      {gerees.length > 0 && (
        <label>Gérer cette fiche
          <select value={organisationId} onChange={(e) => setOrganisationId(e.target.value)}>
            <option value="">Seul</option>
            {gerees.map((o) => <option key={o.id} value={o.id}>Avec l’équipe {o.nom}</option>)}
          </select>
        </label>
      )}
      <FicheForm mode="prestataire" envoiEnCours={action.occupe} onSubmit={enregistrer} />
      <Retour info={action.info} />
    </section>
  );
}

function Modifier({ id }: { id: string }) {
  const navigate = useNavigate();
  const charge = useCharge(() => getFichePrivee(id), [id]);
  const action = useAction();
  return (
    <section>
      <h1>Modifier ma fiche</h1>
      <Etat charge={charge}>
        {(f) => (f.statut === 'suspendue' || f.statut === 'archivee' ? <Message>Cette fiche ne peut plus être modifiée.</Message> : (
          <>
            {f.statut === 'a_corriger' && f.motifDecision && <Message>Correction demandée : {f.motifDecision}</Message>}
            <FicheForm key={f.version} mode="prestataire" statut={f.statut} initial={versBrouillon(f)} envoiEnCours={action.occupe}
              onSubmit={(v, soumettre) => action.lancer(() => modifierFiche(id, v, soumettre, f.version), undefined,
                (r) => navigate(`/espace/fiches/${id}/gerer`, { replace: true, state: { message: message(r) } }))} />
          </>
        ))}
      </Etat>
      <Retour info={action.info} />
    </section>
  );
}
