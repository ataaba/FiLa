import type { Role } from '../types';

/*
 * Copie des droits du serveur (server/src/droits.ts), pour n'afficher que les écrans utiles.
 * Le contrôle réel est fait par le serveur à chaque requête.
 */
const GESTION: Role[] = ['admin', 'super_admin'];
export const PERMISSIONS = {
  collecter: ['agent'],
  superviserTerrain: ['superviseur', ...GESTION],
  validerFiches: ['superviseur', 'moderateur', ...GESTION],
  moderer: ['moderateur', ...GESTION],
  referentiels: GESTION,
  comptes: GESTION,
  offres: GESTION,
  prospecter: ['commercial', ...GESTION],
  rapports: ['superviseur', 'commercial', ...GESTION],
  echanges: GESTION,
  parametres: ['super_admin'],
  journal: ['super_admin'],
} satisfies Record<string, Role[]>;

export type Permission = keyof typeof PERMISSIONS;
export const peut = (role: Role | undefined, p: Permission) => !!role && (PERMISSIONS[p] as Role[]).includes(role);

export const BACK_OFFICE: Role[] = ['superviseur', 'commercial', 'moderateur', 'admin', 'super_admin'];
export const ROLES_SENSIBLES: Role[] = ['superviseur', 'moderateur', 'admin', 'super_admin'];

export const libelleRole: Record<Role, string> = {
  utilisateur: 'Utilisateur', prestataire: 'Prestataire', livreur: 'Livreur', agent: 'Agent de recensement',
  superviseur: 'Superviseur terrain', commercial: 'Commercial', moderateur: 'Modérateur', admin: 'Administrateur',
  super_admin: 'Super administrateur',
};
export const TOUS_ROLES = Object.keys(libelleRole) as Role[];

export const libellePermission: Record<Permission, string> = {
  collecter: 'Recenser sur le terrain', superviserTerrain: 'Superviser le terrain', validerFiches: 'Valider les fiches',
  moderer: 'Modérer', referentiels: 'Gérer les référentiels', comptes: 'Gérer les comptes', offres: 'Gérer les offres',
  prospecter: 'Suivre les prospects', rapports: 'Voir les statistiques', echanges: 'Importer et exporter',
  parametres: 'Régler les paramètres', journal: 'Lire le journal',
};

/** Page d'arrivée après la connexion. */
export const accueilDe = (role: Role) => (BACK_OFFICE.includes(role) ? '/admin' : role === 'utilisateur' ? '/compte' : '/espace');
