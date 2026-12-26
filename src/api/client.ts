import { categories as seedCategories, collectes as seedCollectes, fiches as seedFiches, signalements as seedSignalements, utilisateurs, zones as seedZones } from '../data/seed';
import type { Categorie, Collecte, DecisionValidation, Fiche, FicheDraft, Signalement, StatutFiche, Utilisateur, Zone } from '../types';

/*
 * Couche d'accès aux données du frontend.
 * Version actuelle : implémentation en mémoire (données fictives).
 * Le contrat suit l'API REST/JSON prévue au cahier des charges (section 8) :
 * pour brancher le backend, remplacer le corps de chaque fonction par un appel fetch
 * sans toucher aux pages.
 */

export class HorsLigneError extends Error {
  constructor() {
    super('Pas de connexion. Vos données sont conservées sur l’appareil.');
  }
}

const delai = <T>(valeur: T, ms = 150): Promise<T> =>
  new Promise((resolve) => setTimeout(() => resolve(structuredClone(valeur)), ms));

let categories: Categorie[] = structuredClone(seedCategories);
let zones: Zone[] = structuredClone(seedZones);
let fiches: Fiche[] = structuredClone(seedFiches);
let collectes: Collecte[] = structuredClone(seedCollectes);
let signalements: Signalement[] = structuredClone(seedSignalements);
const decisions: DecisionValidation[] = [];
let compteur = 100;
const nouvelId = (prefixe: string) => `${prefixe}-${++compteur}`;
const maintenant = () => new Date().toISOString().slice(0, 10);

function exigeReseau() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new HorsLigneError();
}

// ---------- Authentification (code de confirmation fictif : 123456) ----------

export const CODE_DEMO = '123456';

export function demanderCode(contact: string): Promise<{ envoye: boolean }> {
  exigeReseau();
  return delai({ envoye: contact.trim().length > 0 });
}

export function verifierCode(contact: string, code: string): Promise<Utilisateur | null> {
  exigeReseau();
  const u = utilisateurs.find((x) => x.contact === contact.trim());
  return delai(code === CODE_DEMO && u ? u : null);
}

export function connecterParRole(role: Utilisateur['role']): Promise<Utilisateur> {
  return delai(utilisateurs.find((u) => u.role === role)!);
}

// ---------- Référentiels ----------

export const listerCategories = () => delai(categories);
export const listerZones = () => delai(zones);

export function sauverCategorie(c: Partial<Categorie> & { nom: string }): Promise<Categorie> {
  if (c.id) {
    categories = categories.map((x) => (x.id === c.id ? { ...x, ...c } : x));
    return delai(categories.find((x) => x.id === c.id)!);
  }
  const nouvelle: Categorie = { id: nouvelId('c'), parentId: null, actif: true, ordre: categories.length + 1, ...c };
  categories = [...categories, nouvelle];
  return delai(nouvelle);
}

// ---------- Annuaire public ----------

export interface Recherche {
  q?: string;
  categorieId?: string;
  zoneId?: string;
  ouvert?: boolean;
  verifiee?: boolean;
  page?: number;
  parPage?: number;
}

export interface ResultatRecherche {
  items: Fiche[];
  total: number;
  page: number;
  parPage: number;
}

export function rechercher(p: Recherche): Promise<ResultatRecherche> {
  exigeReseau();
  const q = (p.q ?? '').trim().toLowerCase();
  const parPage = p.parPage ?? 10;
  const page = Math.max(1, p.page ?? 1);
  const zonesCorrespondantes = p.zoneId ? zonesDescendantes(p.zoneId) : null;

  let res = fiches.filter((f) => f.statut === 'publiee');
  if (q) {
    res = res.filter((f) => {
      const zone = zones.find((z) => z.id === f.zoneId);
      const texte = [f.nom, f.description, zone?.nom, ...(zone?.variantes ?? [])].join(' ').toLowerCase();
      return q.split(/\s+/).every((mot) => texte.includes(mot));
    });
  }
  if (p.categorieId) res = res.filter((f) => f.categorieIds.includes(p.categorieId!));
  if (zonesCorrespondantes) res = res.filter((f) => zonesCorrespondantes.includes(f.zoneId));
  if (p.ouvert) res = res.filter((f) => estOuvert(f, new Date()));
  if (p.verifiee) res = res.filter((f) => f.verifiee);

  // Classement : pertinence (nom) puis fiches vérifiées.
  res.sort((a, b) => Number(b.verifiee) - Number(a.verifiee) || a.nom.localeCompare(b.nom));
  const debut = (page - 1) * parPage;
  return delai({ items: res.slice(debut, debut + parPage), total: res.length, page, parPage });
}

function zonesDescendantes(id: string): string[] {
  const enfants = zones.filter((z) => z.parentId === id).map((z) => z.id);
  return [id, ...enfants.flatMap(zonesDescendantes)];
}

export function estOuvert(f: Fiche, date: Date): boolean {
  const jour = (date.getDay() + 6) % 7; // 0 = lundi
  const h = f.horaires.find((x) => x.jour === jour);
  if (!h || h.ferme || !h.ouverture || !h.fermeture) return false;
  const min = date.getHours() * 60 + date.getMinutes();
  const [oh, om] = h.ouverture.split(':').map(Number);
  const [fh, fm] = h.fermeture.split(':').map(Number);
  return min >= oh * 60 + om && min < fh * 60 + fm;
}

export function getFiche(id: string): Promise<Fiche | null> {
  exigeReseau();
  return delai(fiches.find((f) => f.id === id) ?? null);
}

export function signalerFiche(ficheId: string, motif: string): Promise<Signalement> {
  exigeReseau();
  const s: Signalement = { id: nouvelId('s'), ficheId, motif, statut: 'ouvert', date: maintenant() };
  signalements = [...signalements, s];
  return delai(s);
}

// ---------- Espace prestataire et agent ----------

export function mesFiches(u: Utilisateur): Promise<Fiche[]> {
  const liste = fiches.filter((f) =>
    u.role === 'prestataire' ? f.responsableId === u.id : f.creeeParAgentId === u.id,
  );
  return delai(liste);
}

/** Crée ou met à jour une fiche. Un prestataire ne peut modifier que ses fiches. */
export function sauverFiche(u: Utilisateur, id: string | null, brouillon: FicheDraft, soumettre: boolean): Promise<Fiche> {
  exigeReseau();
  const existante = id ? fiches.find((f) => f.id === id) : undefined;
  if (existante && u.role === 'prestataire' && existante.responsableId !== u.id) {
    throw new Error('Accès refusé : cette fiche appartient à un autre responsable.');
  }
  // Une modification sensible repasse en validation.
  const statut: StatutFiche = soumettre ? 'soumise' : 'brouillon';
  if (existante) {
    const maj: Fiche = { ...existante, ...brouillon, statut, dateMaj: maintenant() };
    fiches = fiches.map((f) => (f.id === id ? maj : f));
    return delai(maj);
  }
  const nouvelle: Fiche = {
    ...brouillon, id: nouvelId('f'), statut, responsableId: u.role === 'prestataire' ? u.id : null,
    verifiee: false, photos: brouillon.photos ?? [], creeeParAgentId: u.role === 'agent' ? u.id : undefined, dateMaj: maintenant(),
  };
  fiches = [...fiches, nouvelle];
  return delai(nouvelle);
}

export function revendiquerFiche(ficheId: string): Promise<Fiche> {
  exigeReseau();
  fiches = fiches.map((f) => (f.id === ficheId ? { ...f, statut: 'soumise', responsableId: null, dateMaj: maintenant() } : f));
  return delai(fiches.find((f) => f.id === ficheId)!);
}

// ---------- Collecte terrain (agent) ----------

export function envoyerCollecte(agentId: string, brouillon: FicheDraft, consentement: Collecte['consentement']): Promise<Collecte> {
  exigeReseau();
  if (!consentement) throw new Error('Consentement requis avant la soumission.');
  const fiche = creerFicheCollectee(agentId, brouillon);
  const c: Collecte = { id: nouvelId('col'), agentId, ficheId: fiche.id, brouillon, consentement, statut: 'recu', dateSync: maintenant() };
  collectes = [...collectes, c];
  return delai(c);
}

// Crée la fiche soumise à validation (un agent ne publie jamais).
function creerFicheCollectee(agentId: string, brouillon: FicheDraft): Fiche {
  const f: Fiche = {
    ...brouillon, id: nouvelId('f'), statut: 'soumise', responsableId: null, verifiee: false,
    creeeParAgentId: agentId, dateMaj: maintenant(),
  };
  fiches = [...fiches, f];
  return f;
}

export function mesCollectes(agentId: string): Promise<Collecte[]> {
  return delai(collectes.filter((c) => c.agentId === agentId));
}

/** Fiches déjà présentes dans la zone, pour limiter les doublons. */
export function fichesDansZone(zoneId: string): Promise<Fiche[]> {
  const ids = zonesDescendantes(zoneId);
  return delai(fiches.filter((f) => ids.includes(f.zoneId)));
}

// ---------- Validation et administration ----------

export function listerSoumises(): Promise<Fiche[]> {
  return delai(fiches.filter((f) => f.statut === 'soumise').sort((a, b) => a.dateMaj.localeCompare(b.dateMaj)));
}

export function listerSignalements(): Promise<Signalement[]> {
  return delai(signalements);
}

export function traiterSignalement(id: string): Promise<void> {
  signalements = signalements.map((s) => (s.id === id ? { ...s, statut: 'traite' } : s));
  return delai(undefined);
}

export function decider(
  adminId: string, ficheId: string, decision: DecisionValidation['decision'], motif?: string,
): Promise<Fiche> {
  exigeReseau();
  if (decision !== 'publier' && !motif?.trim()) throw new Error('Un motif est obligatoire.');
  const statut: StatutFiche = decision === 'publier' ? 'publiee' : decision === 'corriger' ? 'a_corriger' : 'archivee';
  fiches = fiches.map((f) =>
    f.id === ficheId
      ? { ...f, statut, motifDecision: motif, verifiee: decision === 'publier' ? true : f.verifiee, dateConfirmation: decision === 'publier' ? maintenant() : f.dateConfirmation }
      : f,
  );
  decisions.push({ id: nouvelId('d'), ficheId, adminId, decision, motif, date: maintenant() });
  return delai(fiches.find((f) => f.id === ficheId)!);
}

export const historiqueFiche = (ficheId: string) => delai(decisions.filter((d) => d.ficheId === ficheId));

export function tousLesUtilisateurs(): Promise<Utilisateur[]> {
  return delai(utilisateurs);
}
