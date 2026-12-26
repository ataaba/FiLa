import { useEffect, useState, type FormEvent } from 'react';
import type { Categorie, Contact, FicheDraft, Horaire, Zone } from '../types';
import { jours } from '../lib/format';
import { listerCategories, listerZones } from '../api/client';

export const formVide: FicheDraft = {
  nom: '',
  categorieIds: [],
  description: '',
  zoneId: '',
  repere: '',
  contacts: [],
  horaires: [0, 1, 2, 3, 4, 5, 6].map((jour) => ({ jour, ferme: false, ouverture: '08:00', fermeture: '18:00' })),
  photos: [],
};

interface Props {
  initial?: FicheDraft;
  mode: 'prestataire' | 'agent';
  envoiEnCours: boolean;
  onSubmit: (valeurs: FicheDraft, soumettre: boolean, consentement: boolean) => void;
}

const contactDe = (contacts: Contact[], type: Contact['type']) => contacts.find((c) => c.type === type);

export default function FicheForm({ initial, mode, envoiEnCours, onSubmit }: Props) {
  const [valeurs, setValeurs] = useState<FicheDraft>(initial ?? formVide);
  const [cats, setCats] = useState<Categorie[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [consentement, setConsentement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    listerCategories().then((c) => setCats(c.filter((x) => x.actif)));
    listerZones().then(setZones);
  }, []);

  const maj = <K extends keyof FicheDraft>(cle: K, val: FicheDraft[K]) => setValeurs((v) => ({ ...v, [cle]: val }));

  const toggleCat = (id: string) =>
    maj('categorieIds', valeurs.categorieIds.includes(id)
      ? valeurs.categorieIds.filter((x) => x !== id)
      : [...valeurs.categorieIds, id]);

  const majContact = (type: Contact['type'], patch: Partial<Contact>) => {
    const existant = contactDe(valeurs.contacts, type);
    const autres = valeurs.contacts.filter((c) => c.type !== type);
    const nouveau: Contact = { type, valeur: '', public: true, ...existant, ...patch };
    maj('contacts', nouveau.valeur ? [...autres, nouveau] : autres);
  };

  const majHoraire = (jour: number, patch: Partial<Horaire>) =>
    maj('horaires', valeurs.horaires.map((h) => (h.jour === jour ? { ...h, ...patch } : h)));

  const soumettre = (e: FormEvent, versValidation: boolean) => {
    e.preventDefault();
    setErreur(null);
    if (!valeurs.nom.trim()) return setErreur('Le nom commercial est obligatoire.');
    if (valeurs.categorieIds.length === 0) return setErreur('Choisissez au moins une catégorie.');
    if (!valeurs.zoneId) return setErreur('Choisissez une zone.');
    if (!valeurs.repere.trim()) return setErreur('Indiquez un repère pour trouver le lieu.');
    if (mode === 'agent' && !consentement) return setErreur('Le consentement de la personne recensée est obligatoire.');
    onSubmit(valeurs, versValidation, consentement);
  };

  const telephone = contactDe(valeurs.contacts, 'telephone');
  const whatsapp = contactDe(valeurs.contacts, 'whatsapp');

  return (
    <form className="formulaire" onSubmit={(e) => soumettre(e, true)} noValidate>
      {erreur && <p className="message message-erreur" role="alert">{erreur}</p>}

      <fieldset>
        <legend>Établissement</legend>
        <label>Nom commercial *
          <input value={valeurs.nom} onChange={(e) => maj('nom', e.target.value)} autoComplete="organization" />
        </label>
        <label>Description courte
          <textarea rows={3} maxLength={300} value={valeurs.description} onChange={(e) => maj('description', e.target.value)} />
        </label>
      </fieldset>

      <fieldset>
        <legend>Catégories *</legend>
        <div className="cases">
          {cats.map((c) => (
            <label key={c.id} className="case">
              <input type="checkbox" checked={valeurs.categorieIds.includes(c.id)} onChange={() => toggleCat(c.id)} />
              {c.parentId ? `  ${c.nom}` : <strong>{c.nom}</strong>}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>Localisation</legend>
        <label>Zone *
          <select value={valeurs.zoneId} onChange={(e) => maj('zoneId', e.target.value)}>
            <option value="">Choisir une zone</option>
            {zones.filter((z) => z.type === 'commune' || z.type === 'quartier' || z.type === 'village').map((z) => (
              <option key={z.id} value={z.id}>{z.nom}</option>
            ))}
          </select>
        </label>
        <label>Repère pour trouver le lieu *
          <input value={valeurs.repere} onChange={(e) => maj('repere', e.target.value)} placeholder="Ex. près de la mosquée, rue 12" />
        </label>
      </fieldset>

      <fieldset>
        <legend>Contacts professionnels</legend>
        <label>Téléphone
          <input type="tel" inputMode="tel" value={telephone?.valeur ?? ''}
            onChange={(e) => majContact('telephone', { valeur: e.target.value })} placeholder="+221 …" />
        </label>
        <label className="case">
          <input type="checkbox" checked={telephone?.public ?? true} onChange={(e) => majContact('telephone', { public: e.target.checked })} />
          Afficher le téléphone au public
        </label>
        <label>WhatsApp
          <input type="tel" inputMode="tel" value={whatsapp?.valeur ?? ''}
            onChange={(e) => majContact('whatsapp', { valeur: e.target.value })} placeholder="+221 …" />
        </label>
        <label className="case">
          <input type="checkbox" checked={whatsapp?.public ?? true} onChange={(e) => majContact('whatsapp', { public: e.target.checked })} />
          Afficher WhatsApp au public
        </label>
      </fieldset>

      <fieldset>
        <legend>Horaires</legend>
        {valeurs.horaires.map((h) => (
          <div className="ligne-horaire" key={h.jour}>
            <span className="jour">{jours[h.jour]}</span>
            <label className="case">
              <input type="checkbox" checked={h.ferme} onChange={(e) => majHoraire(h.jour, { ferme: e.target.checked })} />
              Fermé
            </label>
            {!h.ferme && (
              <>
                <input type="time" aria-label={`Ouverture ${jours[h.jour]}`} value={h.ouverture ?? ''}
                  onChange={(e) => majHoraire(h.jour, { ouverture: e.target.value })} />
                <input type="time" aria-label={`Fermeture ${jours[h.jour]}`} value={h.fermeture ?? ''}
                  onChange={(e) => majHoraire(h.jour, { fermeture: e.target.value })} />
              </>
            )}
          </div>
        ))}
      </fieldset>

      {mode === 'agent' && (
        <fieldset className="consentement">
          <legend>Consentement</legend>
          <label className="case">
            <input type="checkbox" checked={consentement} onChange={(e) => setConsentement(e.target.checked)} />
            La personne recensée accepte que ces informations soient publiées dans l’annuaire après validation.
          </label>
        </fieldset>
      )}

      <div className="actions-formulaire">
        <button type="button" className="btn-secondaire" disabled={envoiEnCours} onClick={(e) => soumettre(e, false)}>
          Enregistrer le brouillon
        </button>
        <button type="submit" className="btn-principal" disabled={envoiEnCours}>
          {envoiEnCours ? 'Envoi…' : 'Soumettre pour validation'}
        </button>
      </div>
    </form>
  );
}
