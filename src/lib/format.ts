import type {
  Contact, Disponibilite, Fermeture, Fiche, FicheDraft, NomReseau, Portee, Sens, ServiceLivraison, StatutDemande, StatutFiche, StatutModeration, TypeContenu, TypeDemande, TypeZone, Vehicule,
} from '../types';

export const libelleStatut: Record<Fiche['statut'], string> = {
  brouillon: 'Brouillon', soumise: 'En validation', a_corriger: 'À corriger', publiee: 'Publiée', suspendue: 'Suspendue', archivee: 'Archivée',
};
export const libelleContact: Record<Contact['type'], string> = {
  telephone: 'Téléphone', whatsapp: 'WhatsApp', courriel: 'Courriel', web: 'Site web',
};
export const libelleReseau: Record<NomReseau, string> = {
  facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn', x: 'X',
};
export const libelleZone: Record<TypeZone, string> = {
  pays: 'Pays', region: 'Région', departement: 'Département', commune: 'Commune', quartier: 'Quartier', village: 'Village',
};
export const libelleDisponibilite: Record<Disponibilite, string> = {
  disponible: 'Disponible', occupe: 'Occupé', indisponible: 'Indisponible', non_renseigne: 'Non renseigné',
};
export const libelleFermeture: Record<Fermeture, string> = {
  aucune: 'En activité', temporaire: 'Fermé temporairement', definitive: 'Fermé définitivement',
};
export const libelleContenu: Record<TypeContenu, string> = {
  service: 'Service', produit: 'Produit', realisation: 'Réalisation', actualite: 'Actualité', promotion: 'Promotion',
};
export const libelleModeration: Record<StatutModeration, string> = { en_attente: 'En attente', publie: 'Publié', refuse: 'Refusé' };
export const libelleDemande: Record<TypeDemande, string> = { devis: 'Devis', rendez_vous: 'Rendez-vous', livraison: 'Livraison' };
export const libelleStatutDemande: Record<StatutDemande, string> = {
  envoyee: 'Envoyée', consultee: 'Consultée', proposition: 'Proposition en attente', acceptee: 'Acceptée', refusee: 'Refusée',
  annulee: 'Annulée', cloturee: 'Terminée',
};
export const libelleVehicule: Record<Vehicule, string> = {
  a_pied: 'À pied', velo: 'Vélo', moto: 'Moto', tricycle: 'Tricycle', voiture: 'Voiture', utilitaire: 'Utilitaire',
};
export const libelleService: Record<ServiceLivraison, string> = {
  courses: 'Courses', repas: 'Repas', documents: 'Documents', colis: 'Colis', e_commerce: 'E-commerce', collecte: 'Collecte',
  programmee: 'Livraison programmée', retour: 'Retour',
};
export const libellePortee: Record<Portee, string> = { locale: 'Locale', interurbaine: 'Entre villes', interregionale: 'Entre régions' };
export const libelleSens: Record<Sens, string> = { les_deux: 'Départ et arrivée', depart: 'Départ', arrivee: 'Arrivée' };

export const jours = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

/** Chiffres seulement, pour les liens wa.me et tel:. Un numéro local reçoit l'indicatif du Sénégal. */
export const chiffres = (valeur: string) => {
  const n = valeur.replace(/\D/g, '').replace(/^00/, '');
  return n.length === 9 ? `221${n}` : n;
};
export const lienWhatsApp = (valeur: string) => `https://wa.me/${chiffres(valeur)}`;
export const lienAppel = (valeur: string) => `tel:+${chiffres(valeur)}`;

/** Identifiant de compte attendu par l'API : courriel, ou téléphone avec indicatif. */
export const normaliserContact = (saisie: string) => (saisie.includes('@') ? saisie.trim() : `+${chiffres(saisie)}`);

export function lienItineraire(f: Fiche, zone: string): string {
  const cible = f.gps ? `${f.gps.lat},${f.gps.lng}` : [f.repere, zone, 'Sénégal'].filter(Boolean).join(', ');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(cible)}`;
}

/** Lien saisi par un tiers : seuls http et https sont ouverts. */
export const lienSur = (url: string) => (/^https?:\/\//i.test(url) ? url : undefined);

const DAKAR = { timeZone: 'Africa/Dakar' } as const;
export const dateFr = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', ...DAKAR }) : '—';
export const heureFr = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', ...DAKAR });
export const dateHeureFr = (iso: string) => `${dateFr(iso)} à ${heureFr(iso)}`;
/** Date du jour à Dakar, AAAA-MM-JJ. */
export const aujourdhui = () => new Date().toLocaleDateString('en-CA', DAKAR);

export const fcfa = (n: number) => `${n.toLocaleString('fr-FR')} FCFA`;
export const distanceFr = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`);

/** Même règle que le serveur : heure de Dakar, fermeture après minuit admise. */
export function estOuvert(f: Pick<Fiche, 'horaires' | 'fermeture'>, date = new Date()): boolean {
  if (f.fermeture !== 'aucune') return false;
  // Dakar est à UTC+0 toute l'année.
  const jour = (date.getUTCDay() + 6) % 7;
  const h = date.toISOString().slice(11, 16);
  return f.horaires.some((x) => {
    if (x.ferme || !x.ouverture || !x.fermeture) return false;
    const nuit = x.fermeture < x.ouverture;
    return (x.jour === jour && h >= x.ouverture && (nuit || h < x.fermeture))
      || (nuit && x.jour === (jour + 6) % 7 && h < x.fermeture);
  });
}

/** Champs saisis d'une fiche existante, tous repris : l'API remplace la fiche entière. */
export const versBrouillon = (f: Fiche): FicheDraft => ({
  nom: f.nom, type: f.type, description: f.description, categorieIds: f.categorieIds, zoneId: f.zoneId, repere: f.repere,
  adresse: f.adresse, adressePrivee: f.adressePrivee, gps: f.gps, gpsPrecisionM: f.gpsPrecisionM, zonesDesserviesIds: f.zonesDesserviesIds,
  interventionDomicile: f.interventionDomicile, contacts: f.contacts, reseaux: f.reseaux, equipements: f.equipements,
  specialites: f.specialites, modalitesRdv: f.modalitesRdv, horaires: f.horaires,
});

/** Nom ou numéros modifiés : la fiche publiée repasse en validation (même règle que le serveur). */
export const modificationSensible = (a: FicheDraft, b: FicheDraft) => {
  const cle = (f: FicheDraft) => JSON.stringify([f.nom.trim(), f.contacts.filter((c) => c.type === 'telephone' || c.type === 'whatsapp')
    .map((c) => `${c.type}:${c.valeur.replace(/\D/g, '')}`).sort()]);
  return cle(a) !== cle(b);
};

const FORMAT_TECHNIQUE = /\b(Invalid|Too (small|big)|Unrecognized|expected)\b/;
/** Les messages du serveur sont en français, sauf ceux du contrôle de format, écrits pour les développeurs. */
export const messageErreur = (e: unknown) => {
  if (!(e instanceof Error)) return 'Une erreur est survenue.';
  if (!FORMAT_TECHNIQUE.test(e.message)) return e.message;
  const champs = [...new Set(e.message.split(' ; ').map((m) => m.split(' ')[0]).filter((c) => /^[a-z][\w/]*$/.test(c)))];
  return `Une information n’est pas valable${champs.length ? ` (${champs.join(', ')})` : ''}. Vérifiez votre saisie.`;
};

/** Le motif d'une décision ne concerne plus une fiche renvoyée en validation ou publiée. */
export const motifActuel = (statut: StatutFiche, motif?: string | null) => (statut === 'soumise' || statut === 'publiee' ? null : motif);

/** Identifiant unique, aussi disponible hors contexte sécurisé (test sur le réseau local). */
export const nouvelleCle = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (o) => o.toString(16).padStart(2, '0')).join('');
