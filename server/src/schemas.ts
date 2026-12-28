import { z } from 'zod';
import { normaliserContact } from './auth.js';

export const id = z.uuid();
export const paramsId = z.object({ id });
export const texte = (max: number) => z.string().trim().min(1).max(max);
export const drapeau = z.enum(['0', '1', 'true', 'false']).transform((v) => v === '1' || v === 'true').optional();
export const securise = [{ jeton: [] }];

export const contactCompte = z.string().trim().min(5).max(200)
  .transform(normaliserContact)
  .refine((c) => (c.includes('@') ? z.email().safeParse(c).success : /^\+\d{8,15}$/.test(c)), 'Courriel, ou téléphone avec indicatif (+221…).');

const heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format attendu : HH:MM');
export const heureSaisie = heure;
const horaire = z
  .object({ jour: z.number().int().min(0).max(6), ferme: z.boolean(), ouverture: heure.optional(), fermeture: heure.optional() })
  .refine((h) => h.ferme || (h.ouverture && h.fermeture), 'Heures d’ouverture et de fermeture requises.');

const lien = z.url({ protocol: /^https?$/ }).max(300);

const contact = z
  .object({ type: z.enum(['telephone', 'whatsapp', 'courriel', 'web']), valeur: z.string().trim().min(3).max(200), public: z.boolean() })
  .refine((c) => (c.type !== 'telephone' && c.type !== 'whatsapp') || /^\+?[\d\s().-]{7,20}$/.test(c.valeur), 'Numéro invalide.')
  .refine((c) => c.type !== 'courriel' || z.email().safeParse(c.valeur).success, 'Courriel invalide.')
  .refine((c) => c.type !== 'web' || lien.safeParse(c.valeur).success, 'Le lien doit commencer par http:// ou https://.');

export const gps = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

export const ficheSaisie = z.object({
  nom: texte(120),
  type: z.enum(['etablissement', 'independant']).default('etablissement'),
  description: z.string().trim().max(1000).default(''),
  categorieIds: z.array(id).min(1).max(8),
  zoneId: id,
  repere: texte(200),
  adresse: z.string().trim().max(200).optional(),
  adressePrivee: z.boolean().default(false),
  gps: gps.optional(),
  gpsPrecisionM: z.number().min(0).max(100_000).optional(),
  zonesDesserviesIds: z.array(id).max(50).default([]),
  interventionDomicile: z.boolean().default(false),
  contacts: z.array(contact).max(10).default([]),
  reseaux: z.array(z.object({ reseau: z.enum(['facebook', 'instagram', 'tiktok', 'youtube', 'linkedin', 'x']), url: lien })).max(6).default([]),
  equipements: z.array(texte(60)).max(30).default([]),
  specialites: z.array(texte(60)).max(30).default([]),
  modalitesRdv: z.string().trim().max(300).optional(),
  horaires: z.array(horaire).max(7).default([]).refine((h) => new Set(h.map((x) => x.jour)).size === h.length, 'Jour en double.'),
});
export type FicheSaisie = z.output<typeof ficheSaisie>;

export const pagination = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  parPage: z.coerce.number().int().min(1).max(50).default(10),
};

/* Réponses documentées dans le contrat OpenAPI. */
export const erreurReponse = z.object({ erreur: z.object({ code: z.string(), message: z.string() }) });
export const fichePublique = z.looseObject({
  id: z.string(), nom: z.string(), type: z.string(), description: z.string(), categorieIds: z.array(z.string()),
  zoneId: z.string(), repere: z.string(), contacts: z.array(z.object({ type: z.string(), valeur: z.string(), public: z.boolean() })),
  horaires: z.array(z.looseObject({ jour: z.number(), ferme: z.boolean() })), statut: z.string(), verifiee: z.boolean(),
  aConfirmer: z.boolean(), photos: z.array(z.string()), dateMaj: z.string(), version: z.number(),
});
