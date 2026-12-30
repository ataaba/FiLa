import { z } from 'zod';
import type { Requeteur } from './db.js';

/** Paramètres réglables dans le back-office. Seules ces clés existent et sont appliquées. */
export const PARAMETRES = {
  // Au-delà, une fiche publiée est signalée « à confirmer » et son gestionnaire relancé.
  'fiches.confirmation_jours': z.number().int().min(30).max(730),
  // Règle de visibilité : au-delà, la fiche sort des résultats de recherche (0 = jamais).
  'annuaire.masquer_apres_jours': z.number().int().min(0).max(3650),
  // true : un avis attend la modération ; false : publié immédiatement et modérable ensuite.
  'moderation.avis_a_priori': z.boolean(),
  // true : les comptes qui ont choisi le wolof reçoivent les messages en wolof (après relecture des textes).
  'messages.wolof': z.boolean(),
} as const;

export type CleParametre = keyof typeof PARAMETRES;

export async function lireParametre<T>(c: Requeteur, cle: CleParametre, defaut: T): Promise<T> {
  const r = await c.query('SELECT valeur FROM parametres WHERE cle = $1', [cle]);
  return r.rowCount ? (r.rows[0].valeur as T) : defaut;
}
