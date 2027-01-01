import { useState, type FormEvent } from 'react';
import { enregistrerLivreur, enregistrerRegles, profilLivreur } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import ChoixZone from '../../components/ChoixZone';
import Etat from '../../components/Etat';
import Message, { Retour } from '../../components/Message';
import { jours, libellePortee, libelleSens, libelleService, libelleVehicule } from '../../lib/format';
import { useAction, useCharge } from '../../lib/requetes';
import type { Fiche, ProfilLivreur, RegleRdv, Sens } from '../../types';

/* ---------- Plages de rendez-vous ---------- */

export function RendezVous({ ficheId }: { ficheId: string }) {
  const action = useAction();
  const [regles, setRegles] = useState<RegleRdv[]>([]);
  const maj = (i: number, p: Partial<RegleRdv>) => setRegles(regles.map((r, n) => (n === i ? { ...r, ...p } : r)));
  const enregistrer = (e: FormEvent) => {
    e.preventDefault();
    if (regles.some((r) => !r.debut || !r.fin || r.fin <= r.debut)) return action.setInfo({ type: 'erreur', texte: 'Chaque plage se termine après son début.' });
    if (regles.some((r) => !(r.dureeMin >= 5 && r.dureeMin <= 480))) return action.setInfo({ type: 'erreur', texte: 'Un rendez-vous dure entre 5 et 480 minutes.' });
    void action.lancer(() => enregistrerRegles(ficheId, regles), regles.length ? 'Plages enregistrées. Vos clients peuvent réserver.' : 'La réservation en ligne est arrêtée.');
  };
  return (
    <form className="element" onSubmit={enregistrer}>
      <h2>Plages de rendez-vous</h2>
      {/* L'API permet d'écrire les plages, pas encore de les relire. */}
      <Message>Vos plages déjà enregistrées ne s’affichent pas ici. Enregistrer remplace toutes les anciennes : saisissez la semaine complète.</Message>
      {regles.map((r, i) => (
        <div key={i} className="grille-champs element">
          <label>Jour<select value={r.jour} onChange={(e) => maj(i, { jour: Number(e.target.value) })}>{jours.map((j, n) => <option key={j} value={n}>{j}</option>)}</select></label>
          <label>De<input type="time" value={r.debut} onChange={(e) => maj(i, { debut: e.target.value })} /></label>
          <label>À<input type="time" value={r.fin} onChange={(e) => maj(i, { fin: e.target.value })} /></label>
          <label>Durée (minutes)<input type="number" min={5} max={480} value={r.dureeMin} onChange={(e) => maj(i, { dureeMin: Number(e.target.value) })} /></label>
          <button type="button" className="btn-discret" onClick={() => setRegles(regles.filter((_, n) => n !== i))}>Retirer</button>
        </div>
      ))}
      <div className="actions-formulaire">
        <button type="button" className="btn-secondaire" disabled={regles.length >= 21}
          onClick={() => { const d = regles.at(-1); setRegles([...regles, d ? { ...d, jour: (d.jour + 1) % 7 } : { jour: 0, debut: '09:00', fin: '12:00', dureeMin: 30 }]); }}>Ajouter une plage</button>
        <button className="btn-principal" disabled={action.occupe}>{regles.length ? 'Remplacer mes plages' : 'Arrêter la réservation'}</button>
      </div>
      <Retour info={action.info} />
    </form>
  );
}

/* ---------- Profil livreur ---------- */

const VIDE: ProfilLivreur = { typePrestataire: 'independant', vehicules: [], colis: [], services: [], portees: [], zones: [] };

export function Livraison({ fiche }: { fiche: Fiche }) {
  const charge = useCharge(() => profilLivreur(fiche.id), [fiche.id]);
  return (
    <>
      {fiche.statut !== 'publiee' && <Message>Tant que la fiche n’est pas publiée, un profil déjà enregistré ne s’affiche pas ici.</Message>}
      <Etat charge={charge}>{(p) => <FormLivreur ficheId={fiche.id} initial={p ?? VIDE} existe={!!p} />}</Etat>
    </>
  );
}

function FormLivreur({ ficheId, initial, existe }: { ficheId: string; initial: ProfilLivreur; existe: boolean }) {
  const { rafraichir } = useAuth();
  const action = useAction();
  const [p, setP] = useState(initial);
  const [colis, setColis] = useState(initial.colis.join(', '));
  const cases = <K extends 'vehicules' | 'services' | 'portees'>(cle: K, titre: string, libelles: Record<string, string>) => {
    const valeurs = p[cle] as string[];
    return (
      <fieldset>
        <legend>{titre}</legend>
        <div className="cases">
          {Object.entries(libelles).map(([k, l]) => (
            <label key={k} className="case">
              <input type="checkbox" checked={valeurs.includes(k)}
                onChange={() => setP({ ...p, [cle]: valeurs.includes(k) ? valeurs.filter((x) => x !== k) : [...valeurs, k] })} />{l}
            </label>
          ))}
        </div>
      </fieldset>
    );
  };
  const enregistrer = (e: FormEvent) => {
    e.preventDefault();
    if (!p.vehicules.length) return action.setInfo({ type: 'erreur', texte: 'Choisissez au moins un véhicule.' });
    if (!p.zones.length || p.zones.some((z) => !z.zoneId)) return action.setInfo({ type: 'erreur', texte: 'Indiquez au moins une zone desservie.' });
    void action.lancer(() => enregistrerLivreur(ficheId, {
      ...p, experience: p.experience?.trim() || undefined, capaciteKg: p.capaciteKg || undefined,
      colis: [...new Set(colis.split(',').map((x) => x.trim()).filter(Boolean))],
    }), 'Profil livreur enregistré.', () => void rafraichir());
  };
  return (
    <form className="formulaire" onSubmit={enregistrer} noValidate>
      {!existe && <Message>Vous livrez ? Remplissez ce profil pour apparaître dans la recherche de livreurs.</Message>}
      <fieldset>
        <legend>Activité</legend>
        <label>Statut
          <select value={p.typePrestataire} onChange={(e) => setP({ ...p, typePrestataire: e.target.value as ProfilLivreur['typePrestataire'] })}>
            <option value="independant">Livreur indépendant (adresse jamais publiée)</option>
            <option value="societe">Société de livraison</option>
          </select>
        </label>
        <div className="grille-champs">
          <label>Capacité (kg)<input type="number" min={1} max={100000} inputMode="numeric" value={p.capaciteKg ?? ''} onChange={(e) => setP({ ...p, capaciteKg: Number(e.target.value) || undefined })} /></label>
          <label>Types de colis, séparés par des virgules<input value={colis} onChange={(e) => setColis(e.target.value)} /></label>
        </div>
        <label>Expérience<input maxLength={300} value={p.experience ?? ''} onChange={(e) => setP({ ...p, experience: e.target.value })} /></label>
      </fieldset>
      {cases('vehicules', 'Véhicules *', libelleVehicule)}
      {cases('services', 'Services', libelleService)}
      {cases('portees', 'Distance', libellePortee)}
      <fieldset>
        <legend>Zones desservies *</legend>
        {p.zones.map((z, i) => (
          <div key={i} className="ligne-champs">
            <select aria-label="Sens" value={z.sens} onChange={(e) => setP({ ...p, zones: p.zones.map((x, n) => (n === i ? { ...x, sens: e.target.value as Sens } : x)) })}>
              {Object.entries(libelleSens).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <ChoixZone valeur={z.zoneId} exclure={p.zones.map((x) => x.zoneId)} onChange={(id) => setP({ ...p, zones: p.zones.map((x, n) => (n === i ? { ...x, zoneId: id } : x)) })} />
            <button type="button" className="btn-discret" onClick={() => setP({ ...p, zones: p.zones.filter((_, n) => n !== i) })}>Retirer</button>
          </div>
        ))}
        <button type="button" className="btn-secondaire" onClick={() => setP({ ...p, zones: [...p.zones, { zoneId: '', sens: 'les_deux' }] })}>Ajouter une zone</button>
      </fieldset>
      <Retour info={action.info} />
      <button className="btn-principal" disabled={action.occupe}>Enregistrer le profil</button>
    </form>
  );
}
