import { useState, type FormEvent } from 'react';
import { creerOrganisation, majMembre, mesOrganisations, retirerMembre } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import Confirmer from '../components/Confirmer';
import Etat from '../components/Etat';
import Message, { Retour } from '../components/Message';
import { normaliserContact } from '../lib/format';
import { useAction, useCharge } from '../lib/requetes';
import type { DroitOrganisation, Organisation } from '../types';

const DROITS: Record<DroitOrganisation, string> = {
  proprietaire: 'Propriétaire', gestionnaire: 'Gestionnaire (modifie les fiches)', collaborateur: 'Collaborateur (traite les demandes)',
};

export default function Organisations() {
  const charge = useCharge(mesOrganisations, []);
  const action = useAction();
  const [nom, setNom] = useState('');
  const creer = (e: FormEvent) => {
    e.preventDefault();
    if (nom.trim()) void action.lancer(() => creerOrganisation(nom.trim()), 'Équipe créée.', () => { setNom(''); charge.recharger(); });
  };
  return (
    <section>
      <h1>Mon équipe</h1>
      <p>Une équipe permet à plusieurs personnes de gérer les mêmes fiches. Choisissez-la en créant une fiche.</p>
      <Etat charge={charge}>
        {(liste) => (
          <>
            {!liste.length && <Message>Vous n’avez pas encore d’équipe.</Message>}
            {liste.map((o) => <Equipe key={o.id} o={o} recharger={charge.recharger} />)}
          </>
        )}
      </Etat>
      <form className="ligne-ajout" onSubmit={creer}>
        <input aria-label="Nom de la nouvelle équipe" maxLength={120} placeholder="Nom de la nouvelle équipe" value={nom} onChange={(e) => setNom(e.target.value)} />
        <button className="btn-secondaire" disabled={action.occupe}>Créer</button>
      </form>
      <Retour info={action.info} />
    </section>
  );
}

function Equipe({ o, recharger }: { o: Organisation; recharger: () => void }) {
  const { user } = useAuth();
  const action = useAction();
  const [contact, setContact] = useState('');
  const [droit, setDroit] = useState<DroitOrganisation>('collaborateur');
  const proprietaire = o.droit === 'proprietaire';
  return (
    <div className="carte">
      <h2>{o.nom}</h2>
      <ul className="liste-simple">
        {o.membres.map((m) => (
          <li key={m.id}>
            {m.nom} <span className="badge">{DROITS[m.droit].split(' (')[0]}</span>
            {proprietaire && m.id !== user?.id && (
              <Confirmer libelle="Retirer" question={`Retirer ${m.nom} de l’équipe ?`} disabled={action.occupe}
                onConfirmer={() => action.lancer(() => retirerMembre(o.id, m.id), 'Personne retirée.', recharger)} />
            )}
          </li>
        ))}
      </ul>
      {proprietaire && (
        <form className="formulaire" onSubmit={(e) => {
          e.preventDefault();
          void action.lancer(() => majMembre(o.id, normaliserContact(contact), droit), 'Équipe mise à jour.', () => { setContact(''); recharger(); });
        }}>
          <div className="grille-champs">
            <label>Téléphone ou courriel du compte<input value={contact} autoCapitalize="none" onChange={(e) => setContact(e.target.value)} /></label>
            <label>Droit
              <select value={droit} onChange={(e) => setDroit(e.target.value as DroitOrganisation)}>
                {Object.entries(DROITS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
          </div>
          <button className="btn-secondaire" disabled={action.occupe || contact.trim().length < 5}>Ajouter ou modifier</button>
        </form>
      )}
      <Retour info={action.info} />
    </div>
  );
}
