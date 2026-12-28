export const ROLES = ['utilisateur', 'prestataire', 'livreur', 'agent', 'superviseur', 'commercial', 'moderateur', 'admin', 'super_admin'] as const;
export type Role = (typeof ROLES)[number];

/** Rôles sensibles : authentification renforcée et attribution réservée au super administrateur. */
export const ROLES_SENSIBLES: Role[] = ['superviseur', 'moderateur', 'admin', 'super_admin'];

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
export const peut = (role: Role, p: Permission) => (PERMISSIONS[p] as Role[]).includes(role);
