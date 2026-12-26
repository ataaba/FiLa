export type Role = 'visiteur' | 'prestataire' | 'agent' | 'admin';

export type StatutFiche = 'brouillon' | 'soumise' | 'a_corriger' | 'publiee' | 'suspendue' | 'archivee';

export interface Categorie {
  id: string;
  nom: string;
  parentId: string | null;
  actif: boolean;
  ordre: number;
}

export type TypeZone = 'pays' | 'region' | 'departement' | 'commune' | 'quartier' | 'village';

export interface Zone {
  id: string;
  nom: string;
  type: TypeZone;
  parentId: string | null;
  variantes: string[];
  repere?: string;
}

export type TypeContact = 'telephone' | 'whatsapp' | 'courriel' | 'web';

export interface Contact {
  type: TypeContact;
  valeur: string;
  public: boolean;
}

/** jour : 0 = lundi ... 6 = dimanche. Heures au format HH:MM. */
export interface Horaire {
  jour: number;
  ferme: boolean;
  ouverture?: string;
  fermeture?: string;
}

export interface Fiche {
  id: string;
  nom: string;
  categorieIds: string[];
  description: string;
  statut: StatutFiche;
  responsableId: string | null;
  zoneId: string;
  repere: string;
  gps?: { lat: number; lng: number };
  contacts: Contact[];
  horaires: Horaire[];
  verifiee: boolean;
  dateConfirmation?: string;
  photos: string[];
  creeeParAgentId?: string;
  motifDecision?: string;
  dateMaj: string;
}

export type FicheDraft = Omit<Fiche, 'id' | 'statut' | 'responsableId' | 'verifiee' | 'dateMaj'>;

export interface Utilisateur {
  id: string;
  nom: string;
  contact: string;
  role: Role;
  zonesIds: string[];
}

export type StatutCollecte = 'local' | 'envoye' | 'recu';

export interface Collecte {
  id: string;
  agentId: string;
  ficheId?: string;
  brouillon: FicheDraft;
  consentement: { date: string; agentId: string } | null;
  statut: StatutCollecte;
  dateSync?: string;
}

export interface Signalement {
  id: string;
  ficheId: string;
  auteur?: string;
  motif: string;
  statut: 'ouvert' | 'traite';
  date: string;
}

export interface DecisionValidation {
  id: string;
  ficheId: string;
  adminId: string;
  decision: 'publier' | 'corriger' | 'refuser';
  motif?: string;
  date: string;
}
