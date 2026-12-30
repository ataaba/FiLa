import type { Requeteur } from './db.js';
import { lireParametre } from './parametres.js';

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

export const LANGUES = ['fr', 'wo'] as const;

/* Brouillon à faire relire par un locuteur avant d'activer le paramètre « messages.wolof ». */
export const MODELES_WO: typeof MODELES = {
  fiche_decision: { titre: 'Saytu nañu sa fiche', corps: 'Am na dogal ci « {nom} ». Xoolal sa barab ci FiLa.' },
  demande_recue: { titre: 'Laaj bu bees', corps: 'Am nga laaj bu bees ci « {nom} ». Xoolal sa barab ci FiLa.' },
  demande_maj: { titre: 'Sa laaj soppeeku na', corps: 'Sa laaj ci « {nom} » am na lu bees. Xoolal sa barab ci FiLa.' },
  avis_publie: { titre: 'Xalaat bu bees', corps: 'Siiwal nañu xalaat ci « {nom} ».' },
  moderation: { titre: 'Dogalu saytukat yi', corps: 'Am na dogal ci li nga yónnee ci « {nom} ». Mën nga sàkku ñu xoolaat ko.' },
  relance: { titre: 'Dëggalal sa xibaar yi', corps: 'Yàgg na ñu dëggalul xibaari « {nom} ».' },
  abonnement: { titre: 'Sa abonnement', corps: 'Abonnement bu « {nom} » : {etat}.' },
  mission: { titre: 'Liggéey bu bees', corps: 'Jox nañu la liggéeyu limtu bu bees.' },
  annonce: { titre: '{titre}', corps: '{corps}' },
};

/** Ajoute la notification interne, et la met en file pour courriel ou SMS selon les préférences. */
export async function notifier(
  c: Requeteur, userIds: string | string[], cle: string, variables: Record<string, string> = {},
  categorie: 'transactionnel' | 'promotion' = 'transactionnel',
) {
  const ids = [...new Set([userIds].flat())];
  if (!ids.length) return;
  const wolof = (await lireParametre(c, 'messages.wolof', false)) === true;
  const remplir = (t: string) => t.replace(/\{(\w+)\}/g, (_, k) => variables[k] ?? '');
  // Chaque destinataire reçoit le message dans sa langue ; le français reste la langue par défaut.
  for (const langue of wolof ? LANGUES : (['fr'] as const)) {
    const perso = (await c.query('SELECT titre, corps FROM modeles_messages WHERE cle = $1', [langue === 'fr' ? cle : `${cle}.${langue}`])).rows[0];
    const modele = perso ?? (langue === 'wo' ? MODELES_WO : MODELES)[cle];
    await c.query(
      `INSERT INTO notifications (utilisateur_id, canal, categorie, titre, corps, statut)
       SELECT u.id, canal, $2, $3, $4, CASE WHEN canal = 'interne' THEN 'envoyee' ELSE 'en_attente' END
       FROM utilisateurs u CROSS JOIN LATERAL (VALUES ('interne'),
         (CASE WHEN position('@' IN u.contact) > 0 THEN 'courriel' ELSE 'sms' END)) v(canal)
       WHERE u.id = ANY($1) AND u.statut = 'actif'
         AND ($2 <> 'promotion' OR (u.preferences->>'promotions')::boolean)
         AND (canal = 'interne' OR (u.preferences->>canal)::boolean)
         AND (NOT $6::boolean OR coalesce(u.preferences->>'langue', 'fr') = $5)`,
      [ids, categorie, remplir(modele.titre), remplir(modele.corps), langue, wolof]);
  }
}
