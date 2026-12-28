import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { Secret, TOTP } from 'otpauth';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { chiffrer, dechiffrer, exiger, hacherCode, hacherJeton, jetonDe, nouveauCode, nouveauJeton } from '../auth.js';
import { journaliser, transaction, type Requeteur } from '../db.js';
import { ROLES_SENSIBLES } from '../droits.js';
import { conflit, ErreurApi } from '../errors.js';
import { VERSION_LEGALE } from '../legal.js';
import { contactCompte, securise, texte } from '../schemas.js';
import { effacer } from '../stockage.js';

const code6 = z.string().regex(/^\d{6}$/);
const profil = z.object({ id: z.string(), nom: z.string(), contact: z.string(), role: z.string(), zonesIds: z.array(z.string()) });

const comptes: FastifyPluginAsyncZod<Contexte> = async (app, { db, config, expedier }) => {
  const limite = { rateLimit: { max: 10, timeWindow: '10 minutes' } };
  const schema = { tags: ['auth'], security: securise };

  async function envoyerCode(contact: string) {
    const code = config.devCode ?? nouveauCode();
    // Au plus un envoi par minute et par contact.
    const r = await db.query(
      `INSERT INTO codes_confirmation (contact, code_hash, expire_le) VALUES ($1, $2, now() + interval '10 minutes')
       ON CONFLICT (contact) DO UPDATE SET code_hash = $2, expire_le = now() + interval '10 minutes', essais = 0, envoye_le = now()
       WHERE codes_confirmation.envoye_le < now() - interval '1 minute'`,
      [contact, hacherCode(config.authSecret, contact, code)]);
    if (r.rowCount) await expedier(contact, 'FiLa', `Votre code de confirmation est ${code}. Il expire dans 10 minutes.`);
  }

  /** Vérifie puis consomme un code. Cinq essais au plus, comptés même en cas d'échec. */
  async function consommerCode(contact: string, code: string, avant?: () => Promise<void>) {
    const essai = await db.query(
      `UPDATE codes_confirmation SET essais = essais + 1
       WHERE contact = $1 AND expire_le > now() AND essais < 5 RETURNING code_hash`, [contact]);
    const attendu = hacherCode(config.authSecret, contact, code);
    const juste = essai.rows[0]?.code_hash === attendu;
    if (juste) await avant?.();
    const utilise = juste && (await db.query('DELETE FROM codes_confirmation WHERE contact = $1 AND code_hash = $2', [contact, attendu])).rowCount;
    if (!utilise) throw new ErreurApi(401, 'code_incorrect', 'Code incorrect ou expiré.');
  }

  /** Accepte un code TOTP une seule fois. */
  async function verifierTotp(c: Requeteur, userId: string, chiffre: string, code: string) {
    const totp = new TOTP({ secret: Secret.fromBase32(dechiffrer(config.authSecret, chiffre)) });
    const delta = totp.validate({ token: code, window: 1 });
    const pas = delta === null ? null : Math.floor(Date.now() / 30_000) + delta;
    const ok = pas !== null && (await c.query(
      'UPDATE utilisateurs SET totp_dernier = $2 WHERE id = $1 AND coalesce(totp_dernier, 0) < $2', [userId, pas])).rowCount;
    if (!ok) throw new ErreurApi(401, 'code_incorrect', 'Code de double authentification incorrect.');
  }

  app.post('/auth/request-code', { config: limite, schema: { tags: ['auth'], body: z.object({ contact: contactCompte }), response: { 200: z.object({ envoye: z.boolean() }) } } },
    async (req) => {
      await envoyerCode(req.body.contact);
      return { envoye: true };
    });

  // Inscription et récupération de compte : prouver la possession du contact (principal ou de secours).
  app.post('/auth/verify', {
    config: limite,
    schema: {
      tags: ['auth'],
      body: z.object({ contact: contactCompte, code: code6, nom: texte(120).optional(), totp: code6.optional() }),
      response: { 200: z.object({ jeton: z.string(), utilisateur: profil, doubleAuthentificationRequise: z.boolean() }) },
    },
  }, async (req) => {
    const { contact, code, nom, totp } = req.body;
    await consommerCode(contact, code, async () => {
      const actif = await db.query('SELECT 1 FROM utilisateurs WHERE (contact = $1 OR contact_secours = $1) AND totp_actif', [contact]);
      if (actif.rowCount && !totp) throw new ErreurApi(401, 'totp_requis', 'Saisissez aussi le code de votre application d’authentification.');
    });
    return transaction(db, async (t) => {
      const lire = () => t.query(
        `SELECT id, nom, contact, role, statut, totp_actif, totp_secret,
           ARRAY(SELECT zone_id FROM utilisateur_zones WHERE utilisateur_id = utilisateurs.id) AS "zonesIds"
         FROM utilisateurs WHERE (contact = $1 OR contact_secours = $1) AND supprime_le IS NULL`, [contact]);
      let u = (await lire()).rows[0];
      if (!u) {
        // En créant son compte, la personne accepte la version en vigueur des conditions.
        await t.query(`INSERT INTO utilisateurs (nom, contact, role, cgu_version, cgu_acceptees_le) VALUES ($1, $2, 'utilisateur', $3, now())`,
          [nom ?? 'Nouveau compte', contact, VERSION_LEGALE]);
        u = (await lire()).rows[0];
      }
      if (u.statut !== 'actif') throw new ErreurApi(403, 'compte_suspendu', 'Ce compte est suspendu.');
      if (u.totp_actif) {
        await verifierTotp(t, u.id, u.totp_secret, totp!);
      }
      const jeton = nouveauJeton();
      const sensible = ROLES_SENSIBLES.includes(u.role);
      await t.query(
        `INSERT INTO sessions (jeton_hash, utilisateur_id, expire_le, renforcee) VALUES ($1, $2, now() + make_interval(hours => $3), $4)`,
        [hacherJeton(jeton), u.id, sensible ? 8 : 24 * 30, u.totp_actif]);
      if (sensible) await journaliser(t, u.id, 'connexion', `utilisateurs:${u.id}`);
      return {
        jeton,
        utilisateur: { id: u.id, nom: u.nom, contact: u.contact, role: u.role, zonesIds: u.zonesIds },
        doubleAuthentificationRequise: sensible && !u.totp_actif && config.totpObligatoire,
      };
    });
  });

  app.get('/auth/me', { schema: { ...schema, response: { 200: profil } } }, (req) => exiger(db, req));

  app.post('/auth/logout', { schema }, async (req) => {
    await exiger(db, req);
    await db.query('DELETE FROM sessions WHERE jeton_hash = $1', [hacherJeton(jetonDe(req)!)]);
    return { ok: true };
  });

  app.post('/auth/totp/setup', { config: limite, schema }, async (req) => {
    const s = await exiger(db, req);
    if (s.totpActif) throw conflit('La double authentification est déjà active.');
    const secret = new Secret({ size: 20 });
    await db.query('UPDATE utilisateurs SET totp_secret = $2 WHERE id = $1', [s.id, chiffrer(config.authSecret, secret.base32)]);
    return { secret: secret.base32, uri: new TOTP({ issuer: 'FiLa', label: s.contact, secret }).toString() };
  });

  app.post('/auth/totp/confirm', { config: limite, schema: { ...schema, body: z.object({ code: code6 }) } }, async (req) => {
    const s = await exiger(db, req);
    await transaction(db, async (t) => {
      const u = (await t.query('SELECT totp_secret FROM utilisateurs WHERE id = $1', [s.id])).rows[0];
      if (!u.totp_secret) throw conflit('Commencez par /auth/totp/setup.');
      await verifierTotp(t, s.id, u.totp_secret, req.body.code);
      await t.query('UPDATE utilisateurs SET totp_actif = true WHERE id = $1', [s.id]);
      // Les autres sessions sont fermées ; la session courante devient renforcée.
      await t.query('DELETE FROM sessions WHERE utilisateur_id = $1 AND jeton_hash <> $2', [s.id, hacherJeton(jetonDe(req)!)]);
      await t.query('UPDATE sessions SET renforcee = true WHERE jeton_hash = $1', [hacherJeton(jetonDe(req)!)]);
      await journaliser(t, s.id, 'activer_totp', `utilisateurs:${s.id}`);
    });
    return { ok: true };
  });

  /* ---------- Données personnelles : accès, rectification, suppression (10.2) ---------- */

  app.patch('/me', { schema: { ...schema, tags: ['compte'], body: z.object({
    nom: texte(120).optional(),
    preferences: z.object({ courriel: z.boolean(), sms: z.boolean(), promotions: z.boolean() }).partial().optional(),
  }) } }, async (req) => {
    const s = await exiger(db, req);
    return (await db.query(
      `UPDATE utilisateurs SET nom = coalesce($2, nom), preferences = preferences || coalesce($3::jsonb, '{}') WHERE id = $1
       RETURNING nom, preferences`, [s.id, req.body.nom ?? null, req.body.preferences ? JSON.stringify(req.body.preferences) : null])).rows[0];
  });

  app.post('/me/recovery-contact/request', { config: limite, schema: { ...schema, tags: ['compte'], body: z.object({ contact: contactCompte }) } },
    async (req) => {
      await exiger(db, req);
      await envoyerCode(req.body.contact);
      return { envoye: true };
    });

  app.post('/me/recovery-contact/confirm', { config: limite, schema: { ...schema, tags: ['compte'], body: z.object({ contact: contactCompte, code: code6 }) } },
    async (req) => {
      const s = await exiger(db, req);
      await consommerCode(req.body.contact, req.body.code);
      const pris = await db.query('SELECT 1 FROM utilisateurs WHERE contact = $1 OR (contact_secours = $1 AND id <> $2)', [req.body.contact, s.id]);
      if (pris.rowCount) throw conflit('Ce contact est déjà utilisé.');
      await db.query('UPDATE utilisateurs SET contact_secours = $2 WHERE id = $1', [s.id, req.body.contact]);
      return { ok: true };
    });

  app.get('/me/export', { schema: { ...schema, tags: ['compte'] } }, async (req) => {
    const s = await exiger(db, req);
    const q = async (sql: string) => (await db.query(sql, [s.id])).rows;
    return {
      compte: (await q('SELECT nom, contact, contact_secours, role, preferences, cree_le FROM utilisateurs WHERE id = $1'))[0],
      organisations: await q('SELECT o.id, o.nom, m.droit FROM membres m JOIN organisations o ON o.id = m.organisation_id WHERE m.utilisateur_id = $1'),
      fiches: await q('SELECT id, nom, statut FROM fiches WHERE responsable_id = $1'),
      demandes: await q('SELECT id, type, fiche_id, statut, contenu, cree_le FROM demandes WHERE demandeur_id = $1'),
      avis: await q('SELECT fiche_id, note, commentaire, statut, cree_le FROM avis WHERE auteur_id = $1'),
      favoris: await q('SELECT fiche_id, date FROM favoris WHERE utilisateur_id = $1'),
      signalements: await q('SELECT fiche_id, motif, date FROM signalements WHERE auteur_id = $1'),
      notifications: await q('SELECT titre, corps, cree_le FROM notifications WHERE utilisateur_id = $1'),
    };
  });

  app.delete('/me', { schema: { ...schema, tags: ['compte'] } }, async (req) => {
    const s = await exiger(db, req);
    if (ROLES_SENSIBLES.includes(s.role)) throw conflit('Demandez d’abord le retrait de votre rôle à un super administrateur.');
    const fichiers = await transaction(db, async (t) => {
      const prives = (await t.query(
        `DELETE FROM medias WHERE proprietaire_id = $1 AND usage IN ('preuve','piece_jointe') RETURNING fichier`, [s.id])).rows;
      for (const sql of [
        'DELETE FROM sessions WHERE utilisateur_id = $1', 'DELETE FROM favoris WHERE utilisateur_id = $1',
        'DELETE FROM membres WHERE utilisateur_id = $1', 'DELETE FROM notifications WHERE utilisateur_id = $1',
        'DELETE FROM utilisateur_zones WHERE utilisateur_id = $1', 'DELETE FROM avis WHERE auteur_id = $1 AND statut <> \'publie\'',
        `UPDATE demandes SET contenu = '{"efface":true}', cle_client = NULL,
           statut = CASE WHEN statut IN ('envoyee','consultee','proposition','acceptee') THEN 'annulee' ELSE statut END WHERE demandeur_id = $1`,
        `UPDATE avis SET commentaire = '' WHERE auteur_id = $1`,
        // Les fiches sans autre gestionnaire sortent de l'annuaire et perdent leurs contacts.
        `DELETE FROM contacts WHERE fiche_id IN (SELECT id FROM fiches WHERE responsable_id = $1 AND organisation_id IS NULL)`,
        `UPDATE fiches SET statut = 'archivee', adresse = NULL, gps = NULL WHERE responsable_id = $1 AND organisation_id IS NULL`,
        'UPDATE fiches SET responsable_id = NULL WHERE responsable_id = $1',
        `UPDATE utilisateurs SET nom = 'Compte supprimé', contact = 'supprime-' || id, contact_secours = NULL, totp_secret = NULL,
           totp_actif = false, statut = 'suspendu', supprime_le = now() WHERE id = $1`,
      ]) await t.query(sql, [s.id]);
      await journaliser(t, s.id, 'supprimer_compte', `utilisateurs:${s.id}`);
      return prives;
    });
    for (const f of fichiers) await effacer(config.dossierMedias, f.fichier);
    return { ok: true };
  });
};
export default comptes;
