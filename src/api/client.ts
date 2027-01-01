/*
 * Fonctions d'accès à l'API utilisées par les pages (hors back-office : voir admin.ts).
 * Toutes rendent une promesse, rejetée avec HorsLigneError ou ErreurApi.
 */
import type {
  Abonnement, ActionDemande, Avis, Categorie, Collecte, Confirmation, Contenu, Creneau, Demande, DemandeDetail, Disponibilite,
  DocumentLegal, DroitOrganisation, Fermeture, Fiche, FicheDraft, FicheExistante, FicheLivreur, Media, Mission, Notification, Offre,
  Organisation, Page, Paiement, Preferences, ProfilLivreur, RegleRdv, ResultatCollecte, ResultatRecherche, Session, StatsFiche,
  StatutModeration, TypeContenu, TypeDemande, UsageMedia, Utilisateur, Zone,
} from '../types';
import { ErreurApi, lire, lireJeton, lirePublic, modifier, poster, remplacer, supprimer, telecharger, televerser } from './http';

type Ok = { ok: boolean };

/* ---------- Compte ---------- */

export const sInscrire = (p: { contact: string; motDePasse: string; nom: string }) =>
  poster<Session & { confirmation: Confirmation }>('/auth/register', p);
export const seConnecter = (p: { contact: string; motDePasse: string; totp?: string }) => poster<Session>('/auth/login', p);
export const demanderCode = (contact: string) => poster<{ envoye: boolean }>('/auth/request-code', { contact });
export const verifierCode = (p: { contact: string; code: string; totp?: string; motDePasse?: string; nom?: string }) =>
  poster<Session>('/auth/verify', p);
export const moi = () => lire<Utilisateur>('/auth/me');
export const seDeconnecter = () => poster<Ok>('/auth/logout');
export const changerMotDePasse = (nouveau: string, actuel?: string) => remplacer<Ok>('/me/password', { nouveau, actuel });
/** Sans argument, rend les réglages actuels sans rien changer. */
export const majProfil = (p: { nom?: string; preferences?: Partial<Preferences> } = {}) =>
  modifier<{ nom: string; preferences: Preferences }>('/me', p);
export const demanderContactSecours = (contact: string) => poster<{ envoye: boolean }>('/me/recovery-contact/request', { contact });
export const confirmerContactSecours = (contact: string, code: string) => poster<Ok>('/me/recovery-contact/confirm', { contact, code });
export const preparerTotp = () => poster<{ secret: string; uri: string }>('/auth/totp/setup');
export const confirmerTotp = (code: string) => poster<Ok>('/auth/totp/confirm', { code });
export const exporterMesDonnees = () => telecharger('/me/export', 'mes-donnees-fila.json');
export const supprimerMonCompte = () => supprimer<Ok>('/me');

/* ---------- Référentiels et textes ---------- */

export const listerCategories = () => lirePublic<Categorie[]>('/categories');
export const listerZones = () => lirePublic<Zone[]>('/locations');
export const lireDocument = (nom: string) => lirePublic<DocumentLegal>(`/legal/${encodeURIComponent(nom)}`);

/* ---------- Annuaire public ---------- */

export interface Recherche {
  q?: string; categorieId?: string; zoneId?: string; ouvert?: boolean; verifiee?: boolean; disponible?: boolean; domicile?: boolean;
  service?: string; noteMin?: number; lat?: number; lng?: number; rayonKm?: number; page?: number; parPage?: number;
}
export const rechercher = (p: Recherche) => lirePublic<ResultatRecherche>('/search', { ...p });

/** Fiche publiée ; à défaut, version privée si le compte connecté la gère. */
export async function getFiche(id: string): Promise<Fiche> {
  try {
    return await lirePublic<Fiche>(`/listings/${id}`);
  } catch (e) {
    if (e instanceof ErreurApi && e.statut === 404 && lireJeton()) return getFichePrivee(id);
    throw e;
  }
}
/** Avec les contacts non publics, l'adresse masquée et la version : à utiliser avant une modification. */
export const getFichePrivee = (id: string) => lire<Fiche>(`/listings/${id}`);
export const contenusPublics = (id: string) => lirePublic<Contenu[]>(`/listings/${id}/content`);
export const avisPublics = (id: string, page = 1) => lirePublic<Avis[]>(`/listings/${id}/reviews`, { page, parPage: 10 });
export const profilLivreur = (id: string) =>
  lirePublic<ProfilLivreur>(`/listings/${id}/courier`).catch((e) => {
    if (e instanceof ErreurApi && e.statut === 404) return null;
    throw e;
  });
export type Clic = 'clic_appel' | 'clic_whatsapp' | 'clic_itineraire' | 'clic_partage';
/** Mesure sans incidence pour le visiteur : un échec est ignoré. */
export const compterClic = (id: string, type: Clic) => void poster(`/listings/${id}/events`, { type }).catch(() => undefined);
export const signaler = (ficheId: string, motif: string, avisId?: string) =>
  poster<{ id: string }>(`/listings/${ficheId}/reports`, { motif, avisId });
export const revendiquerFiche = (ficheId: string, message: string) => poster<{ id: string }>(`/listings/${ficheId}/claim`, { message });

export interface RechercheLivreur {
  zoneDepartId?: string; zoneArriveeId?: string; vehicule?: string; capaciteMinKg?: number; service?: string; portee?: string;
  disponible?: boolean; verifie?: boolean; noteMin?: number; page?: number; parPage?: number;
}
export const rechercherLivreurs = (p: RechercheLivreur) => lirePublic<Page<FicheLivreur>>('/couriers', { ...p });

/* ---------- Favoris, avis, notifications ---------- */

export const mesFavoris = () => lire<Fiche[]>('/favorites');
export const ajouterFavori = (id: string) => remplacer<Ok>(`/favorites/${id}`);
export const retirerFavori = (id: string) => supprimer<Ok>(`/favorites/${id}`);
export const donnerAvis = (p: { ficheId: string; note: number; commentaire: string }) =>
  poster<{ id: string; statut: StatutModeration }>('/reviews', p);
export const repondreAvis = (id: string, reponse: string) => remplacer<Ok>(`/reviews/${id}/response`, { reponse });
export const contester = (cibleType: 'fiche' | 'avis' | 'contenu' | 'media', cibleId: string, message: string) =>
  poster<{ id: string }>('/appeals', { cibleType, cibleId, message });
export const mesNotifications = () => lire<Notification[]>('/notifications');
/** Émis après lecture, pour que la cloche se remette à jour. */
export const NOTIFICATIONS_LUES = 'fila:notifications-lues';
export const marquerLue = (id: string) => poster<Ok>(`/notifications/${id}/read`);

/* ---------- Demandes : devis, rendez-vous, livraisons ---------- */

export const creneauxLibres = (ficheId: string, date: string) => lirePublic<Creneau[]>(`/listings/${ficheId}/slots`, { date });
export const creerDemande = (p: { type: TypeDemande; ficheId: string; cleClient: string; moyenContact: string } & Record<string, unknown>) =>
  poster<{ id: string }>('/requests', p);
export const demandesEnvoyees = () => lire<Demande[]>('/requests');
export const demandesRecues = () => lire<Demande[]>('/requests/received');
export const getDemande = (id: string) => lire<DemandeDetail>(`/requests/${id}`);
export const agirSurDemande = (id: string, p: { action: ActionDemande; message?: string; debut?: string; montantFcfa?: number }) =>
  poster<{ id: string }>(`/requests/${id}/actions`, p);
export const joindre = (demandeId: string, fichier: File) => televerser<{ id: string }>(`/requests/${demandeId}/attachments`, fichier);

/* ---------- Espace professionnel ---------- */

export const mesFiches = () => lire<Fiche[]>('/me/listings');
export const creerFiche = (f: FicheDraft, soumettre: boolean, organisationId?: string) =>
  poster<Fiche>('/listings', { ...f, soumettre, organisationId });
export const modifierFiche = (id: string, f: FicheDraft, soumettre: boolean, version: number) =>
  remplacer<Fiche>(`/listings/${id}`, { ...f, soumettre, version });
export const confirmerFiche = (id: string) => poster<Fiche>(`/listings/${id}/confirm`);
export const majEtat = (id: string, p: { disponibilite?: Disponibilite; fermeture?: Fermeture }) => modifier<Fiche>(`/listings/${id}/state`, p);
export const retirerFiche = (id: string) => supprimer<Ok>(`/listings/${id}`);
export const exporterMesFiches = (format: 'csv' | 'xlsx') => telecharger('/me/export/listings.csv', `mes-fiches.${format}`, { format });

export const mediasFiche = (id: string) => lire<Media[]>(`/me/listings/${id}/media`);
export const ajouterMedia = (ficheId: string, usage: UsageMedia, fichier: File) =>
  televerser<{ id: string; statut: StatutModeration; url: string }>(`/listings/${ficheId}/media`, fichier, { usage, droitsConfirmes: 1 });
export const supprimerMedia = (id: string) => supprimer<Ok>(`/media/${id}`);

export const contenusFiche = (id: string) => lire<Contenu[]>(`/me/listings/${id}/content`);
export interface ContenuSaisi { type: TypeContenu; titre: string; description: string; prixFcfa?: number; debut?: string; fin?: string }
export const ajouterContenu = (ficheId: string, c: ContenuSaisi) => poster<{ id: string }>(`/listings/${ficheId}/content`, c);
export const supprimerContenu = (id: string) => supprimer<Ok>(`/content/${id}`);

export const enregistrerRegles = (ficheId: string, regles: RegleRdv[]) => remplacer<Ok>(`/listings/${ficheId}/slot-rules`, { regles });
export const enregistrerLivreur = (ficheId: string, p: ProfilLivreur) => remplacer<ProfilLivreur>(`/listings/${ficheId}/courier`, p);
export const statsFiche = (id: string, jours: number) => lire<StatsFiche>(`/listings/${id}/stats`, { jours });

export const mesOrganisations = () => lire<Organisation[]>('/me/organisations');
export const creerOrganisation = (nom: string) => poster<{ id: string }>('/organisations', { nom });
export const majMembre = (organisationId: string, contact: string, droit: DroitOrganisation) =>
  remplacer<Ok>(`/organisations/${organisationId}/members`, { contact, droit });
export const retirerMembre = (organisationId: string, userId: string) => supprimer<Ok>(`/organisations/${organisationId}/members/${userId}`);

/* ---------- Offres et paiement ---------- */

export const listerOffres = () => lirePublic<Offre[]>('/offers');
export const mesAbonnements = () => lire<Abonnement[]>('/me/subscriptions');
export const payerOffre = (ficheId: string, offreId: string) =>
  poster<{ reference: string; url: string }>('/me/subscriptions/checkout', { ficheId, offreId });
export const lirePaiement = (reference: string) => lire<Paiement>(`/me/payments/${encodeURIComponent(reference)}`);

/* ---------- Collecte terrain (agent) ---------- */

/** `cleClient` identifie le brouillon : un nouvel essai après une coupure ne crée pas de doublon. */
export const envoyerCollecte = (p: { cleClient: string; consentementDate: string; fiche: FicheDraft }) =>
  poster<ResultatCollecte>('/collections', p);
export const corrigerCollecte = (id: string, fiche: FicheDraft, version: number) => remplacer<Fiche>(`/collections/${id}`, { fiche, version });
export const mesCollectes = () => lire<Collecte[]>('/collections');
export const fichesDansZone = (zoneId: string) => lire<FicheExistante[]>('/collections/existing', { zoneId });
export const listerMissions = () => lire<Mission[]>('/field/missions');
