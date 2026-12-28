import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import type { Config } from './config.js';
import type { Db, Requeteur } from './db.js';
import { peut, ROLES_SENSIBLES, type Permission, type Role } from './droits.js';
import { ErreurApi, interdit } from './errors.js';

export interface Session {
  id: string;
  nom: string;
  contact: string;
  role: Role;
  zonesIds: string[];
  totpActif: boolean;
  renforcee: boolean;
  permissionsRetirees: string[];
}

export const hacherJeton = (jeton: string) => createHash('sha256').update(jeton).digest('hex');
export const hacherCode = (secret: string, contact: string, code: string) =>
  createHmac('sha256', secret).update(`${contact}:${code}`).digest('hex');
export const nouveauJeton = () => randomBytes(32).toString('base64url');
export const nouveauCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** Téléphone sans séparateurs, ou courriel en minuscules. */
export const normaliserContact = (c: string) =>
  c.includes('@') ? c.trim().toLowerCase() : c.replace(/[\s().-]/g, '');

// Les secrets TOTP sont chiffrés au repos (AES-256-GCM).
const cle = (secret: string) => createHash('sha256').update(`totp:${secret}`).digest();
export function chiffrer(secret: string, clair: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', cle(secret), iv);
  const corps = Buffer.concat([c.update(clair, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), corps]).toString('base64');
}
export function dechiffrer(secret: string, chiffre: string): string {
  const b = Buffer.from(chiffre, 'base64');
  const d = createDecipheriv('aes-256-gcm', cle(secret), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

export const jetonDe = (req: FastifyRequest) => req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];

export async function sessionDe(db: Db, req: FastifyRequest): Promise<Session | null> {
  const jeton = jetonDe(req);
  if (!jeton) return null;
  const { rows } = await db.query(
    `SELECT u.id, u.nom, u.contact, u.role, u.totp_actif AS "totpActif", s.renforcee, u.permissions_retirees AS "permissionsRetirees",
       ARRAY(SELECT zone_id FROM utilisateur_zones WHERE utilisateur_id = u.id) AS "zonesIds"
     FROM sessions s JOIN utilisateurs u ON u.id = s.utilisateur_id
     WHERE s.jeton_hash = $1 AND s.expire_le > now() AND u.statut = 'actif'`,
    [hacherJeton(jeton)],
  );
  return rows[0] ?? null;
}

export async function exiger(db: Db, req: FastifyRequest): Promise<Session> {
  const s = await sessionDe(db, req);
  if (!s) throw new ErreurApi(401, 'non_authentifie', 'Connexion requise.');
  return s;
}

const renforcementManquant = (config: Config, s: Session) =>
  config.totpObligatoire && ROLES_SENSIBLES.includes(s.role) && !s.renforcee;

/** Contrôle des droits côté serveur, à chaque requête. */
export async function permettre(db: Db, config: Config, req: FastifyRequest, permission: Permission): Promise<Session> {
  const s = await exiger(db, req);
  if (!peut(s.role, permission) || s.permissionsRetirees.includes(permission)) throw interdit();
  if (renforcementManquant(config, s)) {
    throw new ErreurApi(403, 'authentification_renforcee', 'Activez la double authentification pour ce compte.');
  }
  return s;
}

export const aPermission = (config: Config, s: Session | null, p: Permission) =>
  !!s && peut(s.role, p) && !s.permissionsRetirees.includes(p) && !renforcementManquant(config, s);

export type Acces = 'proprietaire' | 'gestionnaire' | 'collaborateur';

/** Droit du compte sur une fiche : responsable direct, ou membre de l'organisation. */
export async function accesFiche(c: Requeteur, userId: string, ficheId: string): Promise<Acces | null> {
  const { rows } = await c.query(
    `SELECT CASE WHEN f.responsable_id = $1 THEN 'proprietaire' ELSE m.droit END AS droit
     FROM fiches f LEFT JOIN membres m ON m.organisation_id = f.organisation_id AND m.utilisateur_id = $1
     WHERE f.id = $2`, [userId, ficheId]);
  return rows[0]?.droit ?? null;
}

/** Un collaborateur traite les demandes et le contenu ; la fiche elle-même reste aux gestionnaires. */
export async function exigerGestion(c: Requeteur, userId: string, ficheId: string, collaborateurAdmis = false): Promise<Acces> {
  const acces = await accesFiche(c, userId, ficheId);
  if (!acces || (!collaborateurAdmis && acces === 'collaborateur')) throw interdit('Vous ne gérez pas cette fiche.');
  return acces;
}

/** Identifiants des comptes qui gèrent une fiche (pour les notifications). */
export async function gestionnaires(c: Requeteur, ficheId: string): Promise<string[]> {
  const { rows } = await c.query(
    `SELECT responsable_id AS id FROM fiches WHERE id = $1 AND responsable_id IS NOT NULL
     UNION SELECT m.utilisateur_id FROM fiches f JOIN membres m ON m.organisation_id = f.organisation_id WHERE f.id = $1`,
    [ficheId]);
  return rows.map((r) => r.id);
}
