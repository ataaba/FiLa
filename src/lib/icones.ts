import type { NomIcone } from '../components/Icon';

const REGLES: [RegExp, NomIcone][] = [
  [/education|formation/, 'book'], [/restauration|hotel/, 'food'], [/beaute|mode|couture/, 'scissors'], [/artisanat|batiment/, 'tool'],
  [/automobile|transport/, 'car'], [/livraison|logistique/, 'truck'], [/sante|bien-etre/, 'heart'], [/commerce/, 'store'],
  [/immobilier|evenement/, 'building'], [/professionnel|public/, 'briefcase'], [/agriculture|elevage/, 'leaf'],
];

/** Icône d'un secteur d'après son nom : les secteurs se modifient dans le back-office. */
export function iconeSecteur(nom: string | undefined): NomIcone {
  const n = (nom ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return REGLES.find(([r]) => r.test(n))?.[1] ?? 'pin';
}
