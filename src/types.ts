/* Types alignés sur le contrat de l'API (server/docs/openapi.json). */

export type Role =
  | 'utilisateur' | 'prestataire' | 'livreur' | 'agent' | 'superviseur' | 'commercial' | 'moderateur' | 'admin' | 'super_admin';

export type StatutFiche = 'brouillon' | 'soumise' | 'a_corriger' | 'publiee' | 'suspendue' | 'archivee';

export interface ChampDevis { cle: string; libelle: string; obligatoire: boolean }

export interface Categorie {
  id: string;
  nom: string;
  parentId: string | null;
  actif: boolean;
  ordre: number;
  champsDevis: ChampDevis[];
}

export type TypeZone = 'pays' | 'region' | 'departement' | 'commune' | 'quartier' | 'village';

export interface Zone {
  id: string;
  nom: string;
  type: TypeZone;
  parentId: string | null;
  variantes: string[];
  repere: string | null;
  lat: number | null;
  lng: number | null;
}

export type TypeContact = 'telephone' | 'whatsapp' | 'courriel' | 'web';
export interface Contact { type: TypeContact; valeur: string; public: boolean }

export type NomReseau = 'facebook' | 'instagram' | 'tiktok' | 'youtube' | 'linkedin' | 'x';
export interface Reseau { reseau: NomReseau; url: string }

/** jour : 0 = lundi ... 6 = dimanche. Heures au format HH:MM. */
export interface Horaire { jour: number; ferme: boolean; ouverture?: string; fermeture?: string }

export type Disponibilite = 'disponible' | 'occupe' | 'indisponible' | 'non_renseigne';
export type Fermeture = 'aucune' | 'temporaire' | 'definitive';

/** Champs saisis. Une modification remplace la fiche entière : tous doivent être renvoyés. */
export interface FicheDraft {
  nom: string;
  type: 'etablissement' | 'independant';
  description: string;
  categorieIds: string[];
  zoneId: string;
  repere: string;
  adresse?: string;
  adressePrivee: boolean;
  gps?: { lat: number; lng: number };
  gpsPrecisionM?: number;
  zonesDesserviesIds: string[];
  interventionDomicile: boolean;
  contacts: Contact[];
  reseaux: Reseau[];
  equipements: string[];
  specialites: string[];
  modalitesRdv?: string;
  horaires: Horaire[];
}

export interface Fiche extends FicheDraft {
  id: string;
  statut: StatutFiche;
  verifiee: boolean;
  aConfirmer: boolean;
  dateConfirmation?: string;
  disponibilite: Disponibilite;
  fermeture: Fermeture;
  logo?: string;
  photos: string[];
  notes: { moyenne: number | null; nombre: number };
  dateMaj: string;
  version: number;
  distanceM?: number;
  sponsorise?: boolean;
  // Présents seulement pour les gestionnaires et le back-office.
  responsableId?: string | null;
  organisationId?: string;
  creeeParAgentId?: string;
  motifDecision?: string;
}

export interface Page<T> { items: T[]; total: number; page: number; parPage: number }
export interface ResultatRecherche extends Page<Fiche> { sponsorises: Fiche[]; suggestions: string[] }

export interface Utilisateur { id: string; nom: string; contact: string; role: Role; zonesIds: string[] }
export interface Session { jeton: string; utilisateur: Utilisateur; doubleAuthentificationRequise: boolean }
export interface Confirmation { code: string; lienWhatsapp: string | null }
export interface Preferences { courriel: boolean; sms: boolean; promotions: boolean; langue?: 'fr' | 'wo' }

export type TypeContenu = 'service' | 'produit' | 'realisation' | 'actualite' | 'promotion';
export type StatutModeration = 'en_attente' | 'publie' | 'refuse';
export interface Contenu {
  id: string;
  type: TypeContenu;
  titre: string;
  description: string;
  prixFcfa: number | null;
  debut: string | null;
  fin: string | null;
  statut?: StatutModeration;
  motif?: string | null;
}

export type UsageMedia = 'logo' | 'galerie' | 'preuve';
export interface Media { id: string; usage: UsageMedia; mime: string; statut: StatutModeration; motif: string | null; url: string }

export interface Avis {
  id: string; note: number; commentaire: string; reponse: string | null; date: string; auteur: string; echangeConfirme: boolean;
}

export type Vehicule = 'a_pied' | 'velo' | 'moto' | 'tricycle' | 'voiture' | 'utilitaire';
export type ServiceLivraison = 'courses' | 'repas' | 'documents' | 'colis' | 'e_commerce' | 'collecte' | 'programmee' | 'retour';
export type Portee = 'locale' | 'interurbaine' | 'interregionale';
export type Sens = 'depart' | 'arrivee' | 'les_deux';
export interface ProfilLivreur {
  typePrestataire: 'independant' | 'societe';
  experience?: string | null;
  vehicules: Vehicule[];
  capaciteKg?: number | null;
  colis: string[];
  services: ServiceLivraison[];
  portees: Portee[];
  zones: { zoneId: string; sens: Sens }[];
}
export type FicheLivreur = Fiche & { livreur: ProfilLivreur };

export type TypeDemande = 'devis' | 'rendez_vous' | 'livraison';
export type StatutDemande = 'envoyee' | 'consultee' | 'proposition' | 'acceptee' | 'refusee' | 'annulee' | 'cloturee';
export type ActionDemande = 'accepter' | 'refuser' | 'proposer' | 'annuler' | 'cloturer' | 'reporter';
export interface Demande {
  id: string;
  type: TypeDemande;
  ficheId: string;
  ficheNom: string;
  statut: StatutDemande;
  debut: string | null;
  fin: string | null;
  montantFcfa: number | null;
  creeLe: string;
  majLe: string;
}
export interface DemandeDetail extends Demande {
  contenu: Record<string, unknown>;
  role: 'demandeur' | 'prestataire';
  historique: { statut: StatutDemande; message: string | null; date: string }[];
  pieces: { url: string; mime: string }[];
}
export interface Creneau { debut: string; fin: string }
export interface RegleRdv { jour: number; debut: string; fin: string; dureeMin: number }

export interface Notification { id: string; titre: string; corps: string; categorie: string; lueLe: string | null; date: string }

export type DroitOrganisation = 'proprietaire' | 'gestionnaire' | 'collaborateur';
export interface Organisation {
  id: string; nom: string; droit: DroitOrganisation; membres: { id: string; nom: string; droit: DroitOrganisation }[];
}

export interface DroitsOffre {
  medias: number; catalogue: number; etablissements: number; statistiques: boolean; rendezVous: boolean; sponsorise: boolean;
}
export interface Offre { id: string; code: string; nom: string; prixFcfa: number; dureeJours: number; droits: DroitsOffre; actif: boolean }
export interface Abonnement {
  id: string; ficheId: string; ficheNom: string; offre: string; droits: DroitsOffre; statut: string; debut: string; fin: string;
}
export interface Paiement {
  reference: string; ficheId: string; ficheNom: string; offre: string; montantFcfa: number;
  statut: 'en_attente' | 'paye' | 'echoue' | 'annule' | 'expire'; sandbox: boolean; anomalie: string | null; creeLe: string; payeLe: string | null;
}

export interface StatsFiche {
  jours: number;
  evenements: { type: string; jour: string; total: number }[];
  demandes: { type: TypeDemande; statut: StatutDemande; total: number }[];
}

export interface Collecte {
  id: string; cleClient: string; ficheId: string; nom: string; zoneId: string; statutFiche: StatutFiche;
  motifDecision: string | null; version: number; dateSync: string;
}
export interface ResultatCollecte { id: string; ficheId: string; statut: string; doublonsPossibles: { id: string; nom: string }[] }
export interface FicheExistante { id: string; nom: string; repere: string; statut: StatutFiche }
export type StatutMission = 'ouverte' | 'terminee' | 'annulee';
export interface Mission { id: string; agentId: string; zoneId: string; titre: string; echeance: string | null; statut: StatutMission }

export interface DocumentLegal { titre: string; version: string; sections: { titre: string; texte: string }[] }
