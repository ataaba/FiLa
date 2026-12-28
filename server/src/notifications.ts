import type { Requeteur } from './db.js';

/* Messages transactionnels volontairement génériques : aucun détail privé hors de l'application. */
export const MODELES: Record<string, { titre: string; corps: string }> = {
  fiche_decision: { titre: 'Votre fiche a été examinée', corps: 'Une décision concerne « {nom} ». Consultez votre espace FiLa.' },
  demande_recue: { titre: 'Nouvelle demande', corps: 'Vous avez une nouvelle demande pour « {nom} ». Consultez votre espace FiLa.' },
  demande_maj: { titre: 'Demande mise à jour', corps: 'Votre demande concernant « {nom} » a évolué. Consultez votre espace FiLa.' },
  avis_publie: { titre: 'Nouvel avis', corps: 'Un avis a été publié sur « {nom} ».' },
  moderation: { titre: 'Décision de modération', corps: 'Une décision concerne votre contribution sur « {nom} ». Un recours est possible.' },
  relance: { titre: 'Confirmez vos informations', corps: 'Les informations de « {nom} » n’ont pas été confirmées récemment.' },
  abonnement: { titre: 'Abonnement', corps: 'L’abonnement de « {nom} » : {etat}.' },
  mission: { titre: 'Nouvelle mission', corps: 'Une mission de recensement vous est affectée.' },
  annonce: { titre: '{titre}', corps: '{corps}' },
};

/** Ajoute la notification interne, et la met en file pour courriel ou SMS selon les préférences. */
export async function notifier(
  c: Requeteur, userIds: string | string[], cle: string, variables: Record<string, string> = {},
  categorie: 'transactionnel' | 'promotion' = 'transactionnel',
) {
  const ids = [...new Set([userIds].flat())];
  if (!ids.length) return;
  const perso = (await c.query('SELECT titre, corps FROM modeles_messages WHERE cle = $1', [cle])).rows[0];
  const modele = perso ?? MODELES[cle];
  const remplir = (t: string) => t.replace(/\{(\w+)\}/g, (_, k) => variables[k] ?? '');
  await c.query(
    `INSERT INTO notifications (utilisateur_id, canal, categorie, titre, corps, statut)
     SELECT u.id, canal, $2, $3, $4, CASE WHEN canal = 'interne' THEN 'envoyee' ELSE 'en_attente' END
     FROM utilisateurs u CROSS JOIN LATERAL (VALUES ('interne'),
       (CASE WHEN position('@' IN u.contact) > 0 THEN 'courriel' ELSE 'sms' END)) v(canal)
     WHERE u.id = ANY($1) AND u.statut = 'actif'
       AND ($2 <> 'promotion' OR (u.preferences->>'promotions')::boolean)
       AND (canal = 'interne' OR (u.preferences->>canal)::boolean)`,
    [ids, categorie, remplir(modele.titre), remplir(modele.corps)]);
}
