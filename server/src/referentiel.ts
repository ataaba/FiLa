import type { Requeteur } from './db.js';

/** Secteurs et activités du cahier des charges (section 3). Modifiables ensuite dans le back-office. */
export const SECTEURS: [string, string[]][] = [
  ['Éducation et formation', ['Écoles', 'Crèches', 'Daaras', 'Collèges', 'Lycées', 'Universités', 'Instituts', 'Centres de formation', 'Cours particuliers']],
  ['Restauration et hôtellerie', ['Restaurants', 'Fast-foods', 'Gargotes', 'Traiteurs', 'Cafés', 'Hôtels', 'Auberges', 'Résidences']],
  ['Beauté, mode et couture', ['Salons de coiffure', 'Barbiers', 'Instituts de beauté', 'Maquilleurs', 'Tailleurs', 'Stylistes', 'Ateliers de confection']],
  ['Artisanat et bâtiment', ['Menuisiers', 'Soudeurs', 'Maçons', 'Plombiers', 'Peintres', 'Électriciens', 'Carreleurs', 'Ateliers de réparation']],
  ['Automobile et transport', ['Garages', 'Mécaniciens', 'Vulcanisateurs', 'Taxis', 'Transporteurs', 'Agences de location']],
  ['Livraison et logistique', ['Livreurs indépendants', 'Coursiers', 'Sociétés de livraison', 'Transport de colis', 'Points relais']],
  ['Santé et bien-être', ['Pharmacies', 'Cliniques', 'Cabinets médicaux', 'Laboratoires', 'Opticiens', 'Centres de santé']],
  ['Commerces et services', ['Boutiques', 'Boulangeries', 'Marchés', 'Supermarchés', 'Quincailleries', 'Réparation informatique', 'Téléphonie', 'Imprimeries']],
  ['Immobilier et événementiel', ['Agences immobilières', 'Logements', 'Salles', 'Décorateurs', 'Photographes', 'Vidéastes', 'Sonorisation']],
  ['Services professionnels et publics', ['Cabinets', 'Consultants', 'Associations', 'Administrations', 'Autres services']],
  ['Agriculture et élevage', ['Fournisseurs agricoles', 'Producteurs', 'Vétérinaires', 'Coopératives', 'Équipements agricoles']],
];

/** Crée les secteurs manquants. Sans effet si des catégories existent déjà. */
export async function semerCategories(c: Requeteur): Promise<boolean> {
  if ((await c.query('SELECT 1 FROM categories LIMIT 1')).rowCount) return false;
  for (const [i, [secteur, activites]] of SECTEURS.entries()) {
    const id = (await c.query('INSERT INTO categories (nom, ordre) VALUES ($1,$2) RETURNING id', [secteur, i + 1])).rows[0].id;
    for (const [j, nom] of activites.entries()) {
      await c.query('INSERT INTO categories (nom, parent_id, ordre) VALUES ($1,$2,$3)', [nom, id, j + 1]);
    }
  }
  return true;
}
