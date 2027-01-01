/* Back-office. Chaque route contrôle les droits du compte côté serveur. */
import type { Permission } from '../lib/droits';
import type {
  Categorie, Confirmation, DroitsOffre, Fiche, Mission, Offre, Page, Role, StatutFiche, StatutMission, TypeContenu, UsageMedia, Zone,
} from '../types';
import { lire, modifier, poster, remplacer, telecharger, televerser } from './http';

type Ok = { ok: boolean };

/* ---------- Validation ---------- */

export type Decision = 'publier' | 'corriger' | 'refuser' | 'suspendre';
export interface DecisionPassee { id: string; decision: string; motif: string | null; date: string }
export const fichesParStatut = (statut: StatutFiche, page: number) => lire<Page<Fiche>>('/admin/listings', { statut, page, parPage: 20 });
export const decider = (id: string, decision: Decision, motif?: string) => poster<Fiche>(`/admin/listings/${id}/decision`, { decision, motif });
export const decisionsFiche = (id: string) => lire<DecisionPassee[]>(`/admin/listings/${id}/decisions`);

export interface Doublon { a: string; nomA: string; b: string; nomB: string; motifs: string[] }
export const listerDoublons = () => lire<Doublon[]>('/admin/duplicates');
export const fusionnerFiches = (garde: string, doublonId: string, motif: string) => poster<Ok>(`/admin/listings/${garde}/merge`, { doublonId, motif });

export interface Revendication {
  id: string; ficheId: string; ficheNom: string; demandeur: string; contact: string; message: string; date: string; preuves: string[];
}
export const listerRevendications = () => lire<Revendication[]>('/admin/claims');
export const deciderRevendication = (id: string, accepter: boolean, motif?: string) => poster<Ok>(`/admin/claims/${id}/decision`, { accepter, motif });

/* ---------- Modération ---------- */

export interface Signalement {
  id: string; ficheId: string; ficheNom: string; avisId: string | null; motif: string; statut: 'ouvert' | 'traite'; priorite: number;
  decision: string | null; date: string;
}
export const listerSignalements = () => lire<Signalement[]>('/admin/reports');
export const majSignalement = (id: string, p: { statut?: 'traite'; priorite?: number; decision?: string }) => modifier<Ok>(`/admin/reports/${id}`, p);

export type TypeModere = 'avis' | 'content' | 'media';
export interface AModerer {
  id: string; ficheId: string; ficheNom: string;
  note?: number; commentaire?: string; type?: TypeContenu; titre?: string; description?: string; usage?: UsageMedia; mime?: string; url?: string;
}
export const aModerer = (type: TypeModere) => lire<AModerer[]>(`/admin/moderation/${type}`);
export const moderer = (type: TypeModere, id: string, publier: boolean, motif?: string) => poster<Ok>(`/admin/moderation/${type}/${id}`, { publier, motif });

export interface RecoursOuvert { id: string; cibleType: 'fiche' | 'avis' | 'contenu' | 'media'; cibleId: string; message: string; date: string }
export const listerRecours = () => lire<RecoursOuvert[]>('/admin/appeals');
export const repondreRecours = (id: string, accepter: boolean, reponse: string) => poster<Ok>(`/admin/appeals/${id}`, { accepter, reponse });

/* ---------- Référentiels ---------- */

export const creerCategorie = (c: Partial<Categorie> & { nom: string }) => poster<Categorie>('/categories', c);
export const majCategorie = (id: string, c: Partial<Omit<Categorie, 'id'>>) => modifier<Categorie>(`/categories/${id}`, c);
export const fusionnerCategories = (source: string, cibleId: string) => poster<Ok>(`/categories/${source}/merge`, { cibleId });
export const creerZone = (z: Partial<Omit<Zone, 'id'>> & Pick<Zone, 'nom' | 'type'>) => poster<Zone>('/locations', z);
export const majZone = (id: string, z: Partial<Omit<Zone, 'id'>>) => modifier<Zone>(`/locations/${id}`, z);

/* ---------- Comptes ---------- */

export interface CompteAdmin {
  id: string; nom: string; contact: string; role: Role; statut: 'actif' | 'suspendu'; totpActif: boolean; contactConfirme: boolean;
  permissionsRetirees: Permission[]; zonesIds: string[];
}
export const listerComptes = (q: string, page: number) => lire<CompteAdmin[]>('/admin/users', { q, page, parPage: 20 });
export const creerCompte = (p: { nom: string; contact: string; role: Role }) => poster<CompteAdmin>('/admin/users', p);
export const majCompte = (id: string, p: {
  role?: Role; statut?: 'actif' | 'suspendu'; zonesIds?: string[]; reinitialiserTotp?: boolean; permissionsRetirees?: Permission[];
}) => modifier<Ok>(`/admin/users/${id}`, p);
export const confirmerContact = (id: string, code: string) => poster<Ok>(`/admin/users/${id}/confirm-contact`, { code });
export const donnerCodeAcces = (id: string) => poster<Confirmation & { contact: string }>(`/admin/users/${id}/access-code`);

/* ---------- Terrain ---------- */

export interface Indicateur {
  agentId: string; nom: string; collectes: number; validees: number; rejetees: number; aCorriger: number; completudePct: number; motifs: string[] | null;
}
export const indicateurs = (zoneId?: string) => lire<Indicateur[]>('/field/indicators', { zoneId });
export const affecterZones = (agentId: string, zonesIds: string[]) => remplacer<Ok>(`/field/agents/${agentId}/zones`, { zonesIds });
export const creerMission = (m: { agentId: string; zoneId: string; titre: string; echeance?: string }) => poster<{ id: string }>('/field/missions', m);
export const majMission = (id: string, statut: StatutMission) => modifier<Ok>(`/field/missions/${id}`, { statut });
export type { Mission };

/* ---------- Offres et suivi commercial ---------- */

export const enregistrerOffre = (o: { code: string; nom: string; prixFcfa: number; dureeJours: number; droits: DroitsOffre; actif: boolean }) =>
  remplacer<Offre>('/admin/offers', o);
export interface AbonnementAdmin { id: string; statut: string; fin: string }
export const activerOffre = (ficheId: string, offreId: string) => poster<AbonnementAdmin>('/admin/subscriptions', { ficheId, offreId });
export const mettreEnAvant = (p: { ficheId: string; zoneId?: string; categorieId?: string; debut: string; fin: string }) =>
  poster<{ id: string }>('/admin/promotions', p);
export interface PaiementAdmin {
  reference: string; ficheId: string; ficheNom: string; offre: string; montantFcfa: number; statut: string; sandbox: boolean;
  anomalie: string | null; creeLe: string; payeLe: string | null;
}
export const listerPaiements = (page: number) => lire<PaiementAdmin[]>('/admin/payments', { page, parPage: 20 });
export const annoncer = (p: { titre: string; corps: string; role?: Role }) => poster<{ destinataires: number }>('/admin/announcements', p);

export type StatutProspect = 'nouveau' | 'contacte' | 'interesse' | 'converti' | 'perdu';
export interface ProspectSaisi { nom: string; contact: string; statut: StatutProspect; notes: string; ficheId?: string }
export interface Prospect extends Omit<ProspectSaisi, 'ficheId'> { id: string; ficheId: string | null; majLe: string }
export const listerProspects = () => lire<Prospect[]>('/sales/prospects');
export const creerProspect = (p: ProspectSaisi) => poster<Prospect>('/sales/prospects', p);
export const majProspect = (id: string, p: ProspectSaisi) => remplacer<Prospect>(`/sales/prospects/${id}`, p);

/* ---------- Pilotage ---------- */

type Compte<C extends string> = Record<C, string> & { total: number };
export interface Statistiques {
  fichesParZone: Compte<'zone'>[]; fichesParCategorie: Compte<'categorie'>[]; inscriptions: Compte<'role'>[]; fichesActualisees: number;
  demandes: Compte<'type' | 'statut'>[]; avis: Compte<'statut'>[]; recherchesSansResultat: Compte<'q'>[];
  agents: { nom: string; collectes: number; validees: number }[];
}
export const statistiques = (jours: number) => lire<Statistiques>('/admin/statistics', { jours });
export type Format = 'csv' | 'xlsx';
export const exporterStatistiques = (jours: number, format: Format) => telecharger('/admin/statistics.csv', `rapports.${format}`, { jours, format });
export const exporterFiches = (format: Format, zoneId?: string) => telecharger('/admin/export/listings.csv', `fiches.${format}`, { format, zoneId });

export interface Apercu {
  id: string; total: number; valides: number; erreurs: { numero: number; erreurs: string[] }[]; doublons: { numero: number; doublons: string[] }[];
}
export const apercuImport = (f: File) => televerser<Apercu>('/admin/imports', f);
export const appliquerImport = (id: string, inclureDoublons: boolean) => poster<{ creees: number }>(`/admin/imports/${id}/apply`, { inclureDoublons });
export const annulerImport = (id: string) => poster<{ retirees: number; conservees: number }>(`/admin/imports/${id}/cancel`);

export interface Modele { cle: string; titre: string; corps: string; personnalise: boolean }
export const listerModeles = () => lire<Modele[]>('/admin/templates');
export const majModele = (cle: string, titre: string, corps: string) => remplacer<Ok>(`/admin/templates/${cle}`, { titre, corps });

export const lireParametres = () => lire<Record<string, number | boolean>>('/admin/settings');
export const majParametre = (cle: string, valeur: number | boolean) => remplacer<Ok>(`/admin/settings/${cle}`, { valeur });
export interface LigneJournal { id: string; acteurId: string | null; action: string; ressource: string; date: string }
export const lireJournal = (page: number) => lire<LigneJournal[]>('/admin/audit', { page, parPage: 50 });
