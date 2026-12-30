import { gestionnaires } from './auth.js';
import type { Contexte } from './app.js';
import { journaliser, transaction, type Requeteur } from './db.js';
import { lireSession, type Session } from './integrations/dexpay.js';
import { notifier } from './notifications.js';

/** Même offre : la durée s'ajoute. Autre offre : elle remplace l'offre en cours. */
export async function activerAbonnement(c: Requeteur, ficheId: string, offreId: string) {
  const f = (await c.query('SELECT nom FROM fiches WHERE id = $1 FOR UPDATE', [ficheId])).rows[0];
  const o = (await c.query('SELECT duree_jours FROM offres WHERE id = $1', [offreId])).rows[0];
  const prolonge = (await c.query(
    `UPDATE abonnements SET fin = greatest(fin, current_date) + $3::int, statut = 'actif', rappel_le = NULL
     WHERE fiche_id = $1 AND offre_id = $2 AND statut <> 'expire' RETURNING id, statut, debut::text, fin::text`,
    [ficheId, offreId, o.duree_jours])).rows[0];
  let abonnement = prolonge;
  if (!abonnement) {
    await c.query(`UPDATE abonnements SET statut = 'expire' WHERE fiche_id = $1 AND statut <> 'expire'`, [ficheId]);
    abonnement = (await c.query(
      `INSERT INTO abonnements (fiche_id, offre_id, fin) VALUES ($1,$2, current_date + $3::int) RETURNING id, statut, debut::text, fin::text`,
      [ficheId, offreId, o.duree_jours])).rows[0];
  }
  await notifier(c, await gestionnaires(c, ficheId), 'abonnement', { nom: f.nom, etat: 'il est actif' });
  return abonnement;
}

/** Une session qui ne correspond pas exactement au paiement enregistré n'est jamais prise en compte. */
const ecart = (p: { reference: string; montant_fcfa: number; sandbox: boolean }, s: Session) =>
  s.reference !== p.reference || Number(s.amount) !== p.montant_fcfa || s.currency !== 'XOF' || !!s.isSandbox !== p.sandbox;

/**
 * Aligne un paiement sur Dexpay. Le statut est toujours relu chez Dexpay, jamais tiré d'une notification,
 * et l'abonnement n'est activé qu'une fois.
 */
export async function synchroniser({ db, config }: Contexte, reference: string): Promise<void> {
  const p = (await db.query('SELECT * FROM paiements WHERE reference = $1', [reference])).rows[0];
  if (!p || p.statut === 'paye' || !config.dexpay) return;
  const s = await lireSession(config.dexpay, reference);
  if (s && ecart(p, s)) {
    await db.query(`UPDATE paiements SET anomalie = 'Montant, devise ou environnement différent chez Dexpay.' WHERE id = $1`, [p.id]);
    return;
  }
  if (s && ['completed', 'refund_pending', 'refunded', 'partially_refunded'].includes(s.status)) {
    await transaction(db, async (c) => {
      const pris = await c.query(`UPDATE paiements SET statut = 'paye', paye_le = now() WHERE id = $1 AND statut <> 'paye'`, [p.id]);
      if (!pris.rowCount) return;
      await activerAbonnement(c, p.fiche_id, p.offre_id);
      await journaliser(c, p.utilisateur_id, 'paiement_recu', `paiements:${p.id}`);
    });
    return;
  }
  const statut = s?.status === 'cancelled' ? 'annule' : p.expire_le < new Date() ? 'expire' : s?.status === 'failed' ? 'echoue' : null;
  if (statut) await db.query(`UPDATE paiements SET statut = $2 WHERE id = $1 AND statut <> 'paye'`, [p.id, statut]);
}

/** Notifications perdues : les paiements récents encore ouverts sont relus. */
export async function relirePaiements(ctx: Contexte): Promise<void> {
  const { rows } = await ctx.db.query(
    `SELECT reference FROM paiements WHERE statut IN ('en_attente','echoue') AND expire_le > now() - interval '24 hours' ORDER BY cree_le LIMIT 50`);
  for (const p of rows) await synchroniser(ctx, p.reference).catch(() => undefined);
}
