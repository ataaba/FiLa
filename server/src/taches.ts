import type { Contexte } from './app.js';
import { gestionnaires } from './auth.js';
import { peutEnvoyer } from './integrations/expediteur.js';
import { notifier } from './notifications.js';
import { lireParametre } from './parametres.js';
import { effacer } from './stockage.js';

/** Envoie les messages en file. Trois essais au plus. */
export async function envoyerNotifications({ db, config, expedier }: Contexte): Promise<number> {
  const c = await db.connect();
  let envoyees = 0;
  try {
    await c.query('BEGIN');
    const { rows } = await c.query(
      `SELECT n.id, n.titre, n.corps, u.contact FROM notifications n JOIN utilisateurs u ON u.id = n.utilisateur_id
       WHERE n.statut = 'en_attente' ORDER BY n.cree_le LIMIT 50 FOR UPDATE OF n SKIP LOCKED`);
    for (const n of rows) {
      // Sans fournisseur, le message reste consultable dans l'application.
      if (!peutEnvoyer(config, n.contact)) {
        await c.query(`UPDATE notifications SET canal = 'interne', statut = 'envoyee' WHERE id = $1`, [n.id]);
        continue;
      }
      try {
        await expedier(n.contact, n.titre, n.corps);
        await c.query(`UPDATE notifications SET statut = 'envoyee' WHERE id = $1`, [n.id]);
        envoyees++;
      } catch {
        await c.query(
          `UPDATE notifications SET essais = essais + 1, statut = CASE WHEN essais >= 2 THEN 'echec' ELSE 'en_attente' END WHERE id = $1`, [n.id]);
      }
    }
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
  return envoyees;
}

/** Entretien quotidien : abonnements échus, rappels, relances de vérification, conservation des données. */
export async function entretien({ db, config }: Contexte) {
  await db.query(`DELETE FROM codes_confirmation WHERE expire_le < now()`);
  await db.query(`DELETE FROM sessions WHERE expire_le < now()`);
  // Durées de conservation : à valider juridiquement (10.2).
  await db.query(`DELETE FROM evenements WHERE date < now() - interval '13 months'`);
  await db.query(`DELETE FROM recherches_vides WHERE date < now() - interval '13 months'`);
  await db.query(`DELETE FROM notifications WHERE cree_le < now() - interval '6 months'`);
  await db.query(
    `UPDATE demandes SET contenu = '{"efface":true}' WHERE statut IN ('cloturee','refusee','annulee')
       AND maj_le < now() - interval '12 months' AND NOT contenu ? 'efface'`);

  await db.query(`DELETE FROM journal WHERE date < now() - interval '3 years'`);
  await db.query(`DELETE FROM prospects WHERE statut <> 'converti' AND maj_le < now() - interval '3 years'`);
  await db.query(`UPDATE imports SET lignes = '[]' WHERE date < now() - interval '3 months'`);
  const justificatifs = (await db.query(
    `DELETE FROM medias m WHERE m.usage = 'preuve' AND m.cree_le < now() - interval '12 months'
       AND NOT EXISTS (SELECT 1 FROM revendications r WHERE r.fiche_id = m.fiche_id AND r.statut = 'ouverte') RETURNING fichier`)).rows;
  for (const j of justificatifs) await effacer(config, j.fichier);

  const jours = await lireParametre(db, 'fiches.confirmation_jours', config.confirmationJours);
  const fiches = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as { id: string; nom: string }[];
  const prevenir = async (liste: { id: string; nom: string }[], cle: string, variables = {}) => {
    for (const f of liste) await notifier(db, await gestionnaires(db, f.id), cle, { nom: f.nom, ...variables });
  };
  await prevenir(await fiches(
    `WITH e AS (UPDATE abonnements SET statut = 'expire' WHERE statut = 'actif' AND fin < current_date RETURNING fiche_id)
     SELECT f.id, f.nom FROM e JOIN fiches f ON f.id = e.fiche_id`), 'abonnement', { etat: 'il a expiré' });
  await prevenir(await fiches(
    `WITH e AS (UPDATE abonnements SET rappel_le = now() WHERE statut = 'actif' AND rappel_le IS NULL
       AND fin <= current_date + 7 RETURNING fiche_id)
     SELECT f.id, f.nom FROM e JOIN fiches f ON f.id = e.fiche_id`), 'abonnement', { etat: 'il expire bientôt' });
  await prevenir(await fiches(
    `UPDATE fiches SET relance_le = now() WHERE statut = 'publiee'
       AND coalesce(date_confirmation, maj_le) < now() - make_interval(days => $1)
       AND (relance_le IS NULL OR relance_le < now() - interval '30 days') RETURNING id, nom`, [jours]), 'relance');
}

/**
 * Alertes d'exploitation : erreurs serveur, messages non envoyés.
 * À appeler toutes les 5 minutes ; une même alerte n'est répétée qu'après une heure.
 */
export function creerSurveillance({ db, config, expedier, compteurs }: Contexte, journal: (texte: string) => void) {
  const dernieres = new Map<string, number>();
  let erreursVues = 0;
  return async () => {
    const total = compteurs?.get('5xx') ?? 0;
    const nouvelles = total - erreursVues;
    erreursVues = total;
    const compter = async (sql: string) => (await db.query(sql)).rows[0].n as number;
    const constats: [string, boolean, string][] = [
      ['erreurs', nouvelles >= 10, `${nouvelles} erreurs serveur en 5 minutes`],
      ['messages', await compter(`SELECT count(*)::int AS n FROM notifications WHERE statut = 'echec' AND cree_le > now() - interval '1 hour'`) >= 5,
        'Des messages ne partent pas (vérifier le fournisseur)'],
    ];
    for (const [cle, actif, texte] of constats) {
      if (!actif || Date.now() - (dernieres.get(cle) ?? 0) < 3600_000) continue;
      dernieres.set(cle, Date.now());
      journal(`ALERTE : ${texte}`);
      if (config.alerteCourriel) await expedier(config.alerteCourriel, 'Alerte FiLa', texte);
    }
  };
}
