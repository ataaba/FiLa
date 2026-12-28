import type { Requeteur } from './db.js';
import { ErreurApi } from './errors.js';

export interface Droits {
  medias: number;
  catalogue: number;
  etablissements: number;
  statistiques: boolean;
  rendezVous: boolean;
  sponsorise: boolean;
}

/** Droits de l'offre en cours d'une fiche ; à défaut, ceux de l'offre gratuite. Aucune donnée n'est supprimée. */
export async function droitsFiche(c: Requeteur, ficheId: string | null): Promise<Droits> {
  const { rows } = await c.query(
    `SELECT coalesce(
       (SELECT o.droits FROM abonnements a JOIN offres o ON o.id = a.offre_id
         WHERE a.fiche_id = $1 AND a.statut = 'actif' AND current_date BETWEEN a.debut AND a.fin),
       (SELECT droits FROM offres WHERE code = 'gratuit')) AS droits`, [ficheId]);
  return rows[0].droits;
}

export const offreInsuffisante = (quoi: string) => new ErreurApi(402, 'offre_insuffisante', `${quoi} : votre offre ne le permet pas.`);
