import { useState, type FormEvent } from 'react';
import { jours, libelleContact, libelleReseau, modificationSensible, normaliserContact } from '../lib/format';
import { useReferentiels } from '../lib/referentiels';
import type { Contact, FicheDraft, Horaire, NomReseau, StatutFiche, TypeContact } from '../types';
import ChoixZone, { ChoixZones, LIEUX } from './ChoixZone';
import Message from './Message';

const SEMAINE: Horaire[] = jours.map((_, jour) => ({ jour, ferme: jour === 6, ouverture: '08:00', fermeture: '18:00' }));

export const formVide: FicheDraft = {
  nom: '', type: 'etablissement', description: '', categorieIds: [], zoneId: '', repere: '', adressePrivee: false, zonesDesserviesIds: [],
  interventionDomicile: false, contacts: [{ type: 'telephone', valeur: '', public: true }], reseaux: [], equipements: [], specialites: [],
  horaires: SEMAINE,
};

const liste = (t: string) => [...new Set(t.split(',').map((x) => x.trim()).filter(Boolean))];

interface Props {
  initial?: FicheDraft;
  mode: 'prestataire' | 'agent';
  /** Statut actuel : une fiche publiée n'a pas de brouillon, elle s'enregistre directement. */
  statut?: StatutFiche;
  consentementInitial?: boolean;
  /** Correction d'une collecte déjà envoyée : le serveur n'accepte qu'un renvoi. */
  sansBrouillon?: boolean;
  envoiEnCours: boolean;
  onSubmit: (valeurs: FicheDraft, soumettre: boolean) => void;
}

export default function FicheForm({ initial = formVide, mode, statut, consentementInitial = false, sansBrouillon = false, envoiEnCours, onSubmit }: Props) {
  const { categories, nomCategorie, pret } = useReferentiels();
  const [valeurs, setValeurs] = useState<FicheDraft>(initial);
  const [specialites, setSpecialites] = useState(initial.specialites.join(', '));
  const [equipements, setEquipements] = useState(initial.equipements.join(', '));
  const [consentement, setConsentement] = useState(consentementInitial);
  const [erreur, setErreur] = useState<string | null>(null);
  const [position, setPosition] = useState<string | null>(null);

  const actives = categories.filter((c) => c.actif || valeurs.categorieIds.includes(c.id));
  const publiee = statut === 'publiee';

  const maj = <K extends keyof FicheDraft>(cle: K, val: FicheDraft[K]) => setValeurs((v) => ({ ...v, [cle]: val }));
  const toggleCat = (id: string) => maj('categorieIds', valeurs.categorieIds.includes(id)
    ? valeurs.categorieIds.filter((x) => x !== id) : [...valeurs.categorieIds, id]);
  const majContact = (i: number, patch: Partial<Contact>) => maj('contacts', valeurs.contacts.map((c, n) => (n === i ? { ...c, ...patch } : c)));
  const majReseau = (i: number, patch: Partial<{ reseau: NomReseau; url: string }>) =>
    maj('reseaux', valeurs.reseaux.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  // Un jour absent de la fiche est « non renseigné » : le toucher l'ajoute.
  const horaires = jours.map((_, jour) => valeurs.horaires.find((h) => h.jour === jour) ?? { jour, ferme: true });
  const majHoraire = (jour: number, patch: Partial<Horaire>) =>
    maj('horaires', horaires.map((h) => (h.jour === jour ? { ouverture: '08:00', fermeture: '18:00', ...h, ...patch } : h)));

  const localiser = () => {
    if (!navigator.geolocation) return setPosition('La localisation n’est pas disponible sur cet appareil.');
    setPosition('Recherche de la position…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setValeurs((v) => ({ ...v, gps: { lat: coords.latitude, lng: coords.longitude }, gpsPrecisionM: Math.min(Math.round(coords.accuracy), 100_000) }));
        setPosition(null);
      },
      () => setPosition('Position introuvable. Le repère suffit pour enregistrer la fiche.'),
      { enableHighAccuracy: true, timeout: 20_000 },
    );
  };

  const preparer = (): FicheDraft => ({
    ...valeurs,
    nom: valeurs.nom.trim(),
    repere: valeurs.repere.trim(),
    adresse: valeurs.adresse?.trim() || undefined,
    modalitesRdv: valeurs.modalitesRdv?.trim() || undefined,
    contacts: valeurs.contacts.filter((c) => c.valeur.trim()).map((c) => ({
      ...c, valeur: c.type === 'web' && !/^https?:\/\//i.test(c.valeur.trim()) ? `https://${c.valeur.trim()}` : c.valeur.trim(),
    })),
    reseaux: valeurs.reseaux.filter((r) => r.url.trim())
      .map((r) => ({ ...r, url: /^https?:\/\//i.test(r.url.trim()) ? r.url.trim() : `https://${r.url.trim()}` })),
    horaires: valeurs.horaires.map((h) => (h.ferme ? { jour: h.jour, ferme: true } : h)),
    specialites: liste(specialites),
    equipements: liste(equipements),
  });

  const soumettre = (e: { preventDefault: () => void }, versValidation: boolean) => {
    e.preventDefault();
    const v = preparer();
    const refuser = (texte: string) => { setErreur(texte); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    setErreur(null);
    if (!v.nom) return refuser('Le nom commercial est obligatoire.');
    if (!v.categorieIds.length) return refuser('Choisissez au moins une catégorie.');
    if (v.categorieIds.length > 8) return refuser('Huit catégories au maximum.');
    if (!v.zoneId) return refuser('Choisissez une zone.');
    if (!v.repere) return refuser('Indiquez un repère pour trouver le lieu.');
    const numero = v.contacts.find((c) => (c.type === 'telephone' || c.type === 'whatsapp') && !/^\+?[\d\s().-]{7,20}$/.test(c.valeur));
    if (numero) return refuser(`Numéro invalide : ${numero.valeur}`);
    const jour = v.horaires.find((h) => !h.ferme && (!h.ouverture || !h.fermeture));
    if (jour) return refuser(`Indiquez l’ouverture et la fermeture du ${jours[jour.jour].toLowerCase()}, ou cochez « Fermé ».`);
    if (mode === 'agent' && !consentement) return refuser('Le consentement de la personne recensée est obligatoire.');
    onSubmit(v, versValidation);
  };

  const sensible = publiee && modificationSensible(initial, preparer());

  return (
    <form className="formulaire" onSubmit={(e: FormEvent) => soumettre(e, true)} noValidate>
      {erreur && <Message type="erreur">{erreur}</Message>}
      {!pret && <Message>Les catégories et les zones se chargent à la première connexion.</Message>}

      <fieldset>
        <legend>Établissement</legend>
        <label>Nom commercial *
          <input value={valeurs.nom} maxLength={120} onChange={(e) => maj('nom', e.target.value)} autoComplete="organization" />
        </label>
        <label>Type
          <select value={valeurs.type} onChange={(e) => maj('type', e.target.value as FicheDraft['type'])}>
            <option value="etablissement">Établissement avec un local</option>
            <option value="independant">Indépendant</option>
          </select>
        </label>
        <label>Description
          <textarea rows={3} maxLength={1000} value={valeurs.description} onChange={(e) => maj('description', e.target.value)} />
        </label>
        <label>Spécialités, séparées par des virgules
          <input value={specialites} onChange={(e) => setSpecialites(e.target.value)} placeholder="Ex. pain complet, viennoiseries" />
        </label>
        <label>Équipements, séparés par des virgules
          <input value={equipements} onChange={(e) => setEquipements(e.target.value)} placeholder="Ex. parking, climatisation" />
        </label>
      </fieldset>

      <fieldset>
        <legend>Catégories *</legend>
        {valeurs.categorieIds.length > 0 && <p className="petit">Choisies : {valeurs.categorieIds.map(nomCategorie).join(', ')}</p>}
        {actives.filter((c) => !c.parentId).map((secteur) => {
          const enfants = actives.filter((c) => c.parentId === secteur.id);
          const n = [secteur, ...enfants].filter((c) => valeurs.categorieIds.includes(c.id)).length;
          return (
            <details key={secteur.id} className="secteur">
              <summary>{secteur.nom}{n > 0 && <span className="badge badge-info">{n}</span>}</summary>
              <div className="cases">
                {[secteur, ...enfants].map((c) => (
                  <label key={c.id} className="case">
                    <input type="checkbox" checked={valeurs.categorieIds.includes(c.id)} onChange={() => toggleCat(c.id)} />
                    {c.id === secteur.id ? 'Tout le secteur' : c.nom}
                  </label>
                ))}
              </div>
            </details>
          );
        })}
      </fieldset>

      <fieldset>
        <legend>Localisation</legend>
        <label>Zone *
          <ChoixZone valeur={valeurs.zoneId} types={LIEUX} onChange={(id) => maj('zoneId', id)} />
        </label>
        <label>Repère pour trouver le lieu *
          <input value={valeurs.repere} maxLength={200} onChange={(e) => maj('repere', e.target.value)} placeholder="Ex. près de la mosquée, rue 12" />
        </label>
        <label>Adresse
          <input value={valeurs.adresse ?? ''} maxLength={200} onChange={(e) => maj('adresse', e.target.value)} />
        </label>
        <div className="actions-formulaire">
          <button type="button" className="btn-secondaire" onClick={localiser}>{valeurs.gps ? 'Relever à nouveau la position' : 'Relever la position GPS'}</button>
          {valeurs.gps && (
            <button type="button" className="btn-discret" onClick={() => setValeurs((v) => ({ ...v, gps: undefined, gpsPrecisionM: undefined }))}>
              Retirer la position
            </button>
          )}
        </div>
        {valeurs.gps && (
          <p className="petit">
            Position : {valeurs.gps.lat.toFixed(5)}, {valeurs.gps.lng.toFixed(5)}{valeurs.gpsPrecisionM ? ` (à ${Math.round(valeurs.gpsPrecisionM)} m près)` : ''}
          </p>
        )}
        {position && <p className="petit" role="status">{position}</p>}
        <label className="case">
          <input type="checkbox" checked={valeurs.interventionDomicile} onChange={(e) => maj('interventionDomicile', e.target.checked)} />
          Se déplace chez le client
        </label>
        <label className="case">
          <input type="checkbox" checked={valeurs.adressePrivee} onChange={(e) => maj('adressePrivee', e.target.checked)} />
          Ne pas afficher le repère, l’adresse et la position au public
        </label>
        <ChoixZones libelle="Autres zones desservies" valeurs={valeurs.zonesDesserviesIds} onChange={(ids) => maj('zonesDesserviesIds', ids)} />
      </fieldset>

      <fieldset>
        <legend>Contacts professionnels</legend>
        {valeurs.contacts.map((c, i) => (
          <div className="ligne-champs" key={i}>
            <select aria-label="Type de contact" value={c.type} onChange={(e) => majContact(i, { type: e.target.value as TypeContact })}>
              {Object.entries(libelleContact).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <input aria-label={libelleContact[c.type]} value={c.valeur} maxLength={200}
              inputMode={c.type === 'courriel' ? 'email' : c.type === 'web' ? 'url' : 'tel'}
              placeholder={c.type === 'courriel' ? 'nom@exemple.sn' : c.type === 'web' ? 'https://…' : '+221 …'}
              onChange={(e) => majContact(i, { valeur: e.target.value })}
              onBlur={() => { if ((c.type === 'telephone' || c.type === 'whatsapp') && /^\d{9}$/.test(c.valeur.replace(/\s/g, ''))) majContact(i, { valeur: normaliserContact(c.valeur) }); }} />
            <label className="case">
              <input type="checkbox" checked={c.public} onChange={(e) => majContact(i, { public: e.target.checked })} />
              Public
            </label>
            <button type="button" className="btn-discret" onClick={() => maj('contacts', valeurs.contacts.filter((_, n) => n !== i))}>Retirer</button>
          </div>
        ))}
        {valeurs.contacts.length < 10 && (
          <button type="button" className="btn-secondaire"
            onClick={() => maj('contacts', [...valeurs.contacts, { type: valeurs.contacts.some((c) => c.type === 'telephone') ? 'whatsapp' : 'telephone', valeur: '', public: true }])}>
            Ajouter un contact
          </button>
        )}
        <label>Prise de rendez-vous
          <input value={valeurs.modalitesRdv ?? ''} maxLength={300} onChange={(e) => maj('modalitesRdv', e.target.value)} placeholder="Ex. sur appel, la veille" />
        </label>
      </fieldset>

      <fieldset>
        <legend>Réseaux sociaux</legend>
        {valeurs.reseaux.map((r, i) => (
          <div className="ligne-champs" key={i}>
            <select aria-label="Réseau" value={r.reseau} onChange={(e) => majReseau(i, { reseau: e.target.value as NomReseau })}>
              {Object.entries(libelleReseau).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <input aria-label={`Lien ${libelleReseau[r.reseau]}`} inputMode="url" value={r.url} placeholder="https://…" onChange={(e) => majReseau(i, { url: e.target.value })} />
            <button type="button" className="btn-discret" onClick={() => maj('reseaux', valeurs.reseaux.filter((_, n) => n !== i))}>Retirer</button>
          </div>
        ))}
        {valeurs.reseaux.length < 6 && (
          <button type="button" className="btn-secondaire" onClick={() => maj('reseaux', [...valeurs.reseaux, { reseau: 'facebook', url: '' }])}>Ajouter un réseau</button>
        )}
      </fieldset>

      <fieldset>
        <legend>Horaires</legend>
        {horaires.map((h) => (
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

      {sensible && <Message>Vous changez le nom ou un numéro : la fiche quittera l’annuaire le temps d’une nouvelle validation.</Message>}
      <div className="actions-formulaire">
        {!publiee && !sansBrouillon && (
          <button type="button" className="btn-secondaire" disabled={envoiEnCours} onClick={(e) => soumettre(e, false)}>Enregistrer le brouillon</button>
        )}
        <button type="submit" className="btn-principal" disabled={envoiEnCours}>
          {envoiEnCours ? 'Envoi…' : publiee && !sensible ? 'Enregistrer' : 'Soumettre pour validation'}
        </button>
      </div>
    </form>
  );
}
