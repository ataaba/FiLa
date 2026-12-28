import type { Db } from './db.js';
import { transaction } from './db.js';
import { creerFiche as creer } from './fiches.js';
import { semerCategories } from './referentiel.js';
import { ficheSaisie } from './schemas.js';

const creerFiche = (c: Parameters<typeof creer>[0], f: Record<string, unknown>, meta: Parameters<typeof creer>[2]) =>
  creer(c, ficheSaisie.parse(f), meta);

/** Données fictives (cahier des charges, 11). Ne fait rien si la base contient déjà des zones. */
export async function semer(db: Db) {
  return transaction(db, async (c) => {
    if ((await c.query('SELECT 1 FROM zones LIMIT 1')).rowCount) return false;
    const un = async (sql: string, p: unknown[]): Promise<string> => (await c.query(`${sql} RETURNING id`, p)).rows[0].id;

    const zone = (nom: string, type: string, parent: string | null, variantes: string[] = []) =>
      un('INSERT INTO zones (nom, type, parent_id, variantes) VALUES ($1,$2,$3,$4)', [nom, type, parent, variantes]);
    const sn = await zone('Sénégal', 'pays', null);
    const dakar = await zone('Dakar', 'region', sn, ['Dakar-Ville']);
    const plateau = await zone('Plateau', 'commune', dakar, ['Le Plateau']);
    const medina = await zone('Médina', 'quartier', plateau, ['Medina']);
    const parcelles = await zone('Parcelles Assainies', 'commune', dakar, ['Parcelles']);
    const thies = await zone('Thiès', 'region', sn);

    await semerCategories(c);
    const categorie = async (nom: string): Promise<string> => (await c.query('SELECT id FROM categories WHERE nom = $1', [nom])).rows[0].id;
    const resto = await categorie('Restauration et hôtellerie');
    const commerces = await categorie('Commerces et services');
    const boulangerie = await categorie('Boulangeries');
    const artisanat = await categorie('Artisanat et bâtiment');
    const menuiserie = await categorie('Menuisiers');
    const pharmacie = await categorie('Pharmacies');
    const coursiers = await categorie('Coursiers');

    const user = (nom: string, contact: string, role: string) =>
      un('INSERT INTO utilisateurs (nom, contact, role) VALUES ($1,$2,$3)', [nom, contact, role]);
    const prestataire = await user('Awa Diop (boulangerie)', '+221770000001', 'prestataire');
    const agent = await user('Moussa Ndiaye (agent)', '+221770000002', 'agent');
    const admin = await user('Fatou Sow (admin)', 'admin@fila.example', 'admin');
    const superAdmin = await user('Direction (super admin)', 'super@fila.example', 'super_admin');
    const superviseur = await user('Ibrahima Fall (superviseur)', '+221770000003', 'superviseur');
    const moderateur = await user('Aïda Ba (modératrice)', 'moderation@fila.example', 'moderateur');
    const commercial = await user('Cheikh Sy (commercial)', '+221770000004', 'commercial');
    const livreurCompte = await user('Ousmane (livreur)', '+221770000005', 'livreur');
    const client = await user('Mariama (cliente)', '+221770000006', 'utilisateur');
    for (const z of [plateau, medina]) await c.query('INSERT INTO utilisateur_zones VALUES ($1,$2)', [agent, z]);

    const horaires = (ouverture: string, fermeture: string) =>
      [0, 1, 2, 3, 4, 5, 6].map((jour) => (jour === 6 ? { jour, ferme: true } : { jour, ferme: false, ouverture, fermeture }));
    const boul = await creerFiche(c, {
      nom: 'Boulangerie Ndiaga', description: 'Pain frais tous les matins.', categorieIds: [boulangerie], zoneId: medina,
      repere: 'Derrière la mosquée, rue 12', gps: { lat: 14.6837, lng: -17.4518 }, horaires: horaires('06:00', '20:00'),
      contacts: [
        { type: 'telephone', valeur: '+221 33 000 00 11', public: true },
        { type: 'telephone', valeur: '+221 77 999 99 99', public: false },
      ],
    }, { statut: 'publiee', responsableId: prestataire });
    const menu = await creerFiche(c, {
      nom: 'Menuiserie Mame Diarra', description: 'Meubles sur mesure.', categorieIds: [menuiserie], zoneId: plateau,
      repere: 'Atelier près du marché', horaires: horaires('08:00', '18:00'),
      contacts: [{ type: 'whatsapp', valeur: '+221 76 000 00 22', public: true }],
    }, { statut: 'publiee', agentId: agent });
    await creerFiche(c, {
      nom: 'Pharmacie du Stade', description: 'Pharmacie de quartier.', categorieIds: [pharmacie], zoneId: parcelles,
      repere: 'Face au stade', horaires: horaires('08:30', '21:00'),
      contacts: [{ type: 'telephone', valeur: '+221 33 000 00 33', public: true }],
    }, { statut: 'publiee' });
    const livreur = await creerFiche(c, {
      nom: 'Ousmane Express', type: 'independant', description: 'Courses et colis à moto.', categorieIds: [coursiers], zoneId: medina,
      repere: 'Médina', adressePrivee: true, contacts: [{ type: 'whatsapp', valeur: '+221 77 000 00 55', public: true }],
      horaires: horaires('08:00', '20:00'),
    }, { statut: 'publiee', responsableId: livreurCompte });
    await c.query(`INSERT INTO profils_livreur (fiche_id, type_prestataire, vehicules, capacite_kg, services, portees)
      VALUES ($1, 'independant', '{moto}', 30, '{colis,documents,repas}', '{locale}')`, [livreur]);
    await c.query(`INSERT INTO livreur_zones VALUES ($1,$2,'les_deux'), ($1,$3,'arrivee')`, [livreur, plateau, parcelles]);
    await c.query('UPDATE fiches SET verifiee = true, date_confirmation = now() WHERE id = $1', [boul]);
    return { sn, dakar, plateau, medina, parcelles, thies, resto, commerces, boulangerie, artisanat, menuiserie, coursiers,
      prestataire, agent, admin, superAdmin, superviseur, moderateur, commercial, client, boul, menu, livreur };
  });
}
