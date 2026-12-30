import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { gestionnaires, permettre } from '../auth.js';
import { journaliser, transaction } from '../db.js';
import { hacherCode, nouveauCode } from '../auth.js';
import { lienWhatsapp } from '../integrations/expediteur.js';
import { PERMISSIONS, ROLES, ROLES_SENSIBLES, type Permission } from '../droits.js';
import { PARAMETRES, type CleParametre } from '../parametres.js';
import { conflit, interdit, introuvable, invalide } from '../errors.js';
import { indexer, lireFiches, protegerPosition } from '../fiches.js';
import { MODELES, MODELES_WO, notifier } from '../notifications.js';
import { contactCompte, id, pagination, paramsId, securise, texte } from '../schemas.js';

const motif = z.string().trim().max(500).optional();
const STATUTS = ['brouillon', 'soumise', 'a_corriger', 'publiee', 'suspendue', 'archivee'] as const;

const admin: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {
  const schema = (tag = 'admin') => ({ tags: [tag], security: securise });
  const droit = (req: FastifyRequest, p: Permission) => permettre(db, config, req, p);

  /* ---------- Validation des fiches ---------- */

  app.get('/admin/listings', { schema: { ...schema(), querystring: z.object({ statut: z.enum(STATUTS).default('soumise'), ...pagination }) } },
    async (req) => {
      await droit(req, 'validerFiches');
      const { statut, page, parPage } = req.query;
      const total = (await db.query('SELECT count(*)::int AS n FROM fiches WHERE statut = $1', [statut])).rows[0].n;
      const { rows } = await db.query('SELECT id FROM fiches WHERE statut = $1 ORDER BY maj_le, id LIMIT $2 OFFSET $3',
        [statut, parPage, (page - 1) * parPage]);
      return { items: await lireFiches(db, rows.map((r) => r.id), true, config.confirmationJours), total, page, parPage };
    });

  app.post('/admin/listings/:id/decision', {
    schema: { ...schema(), params: paramsId, body: z.object({ decision: z.enum(['publier', 'corriger', 'refuser', 'suspendre']), motif }) },
  }, async (req) => {
    const s = await droit(req, 'validerFiches');
    const { decision } = req.body;
    if (decision !== 'publier' && !req.body.motif) throw invalide('Un motif est obligatoire.');
    return transaction(db, async (c) => {
      const f = (await c.query('SELECT statut, nom, creee_par_agent_id FROM fiches WHERE id = $1 FOR UPDATE', [req.params.id])).rows[0];
      if (!f) throw introuvable('Fiche');
      const depuis = { publier: ['soumise', 'suspendue'], corriger: ['soumise'], refuser: ['soumise'], suspendre: ['publiee'] }[decision];
      if (!depuis.includes(f.statut)) throw conflit(`Décision impossible sur une fiche au statut « ${f.statut} ».`);
      const statut = { publier: 'publiee', corriger: 'a_corriger', refuser: 'archivee', suspendre: 'suspendue' }[decision];
      await c.query(
        `UPDATE fiches SET statut = $2::text, motif_decision = $3, maj_le = now(), version = version + 1,
           verifiee = CASE WHEN $2::text = 'publiee' THEN true ELSE verifiee END,
           date_confirmation = CASE WHEN $2::text = 'publiee' THEN now() ELSE date_confirmation END
         WHERE id = $1`, [req.params.id, statut, req.body.motif ?? null]);
      await c.query('INSERT INTO decisions (fiche_id, admin_id, decision, motif) VALUES ($1,$2,$3,$4)',
        [req.params.id, s.id, decision, req.body.motif ?? null]);
      await journaliser(c, s.id, decision, `fiches:${req.params.id}`);
      const prevenir = [...await gestionnaires(c, req.params.id), ...(f.creee_par_agent_id ? [f.creee_par_agent_id] : [])];
      await notifier(c, prevenir, 'fiche_decision', { nom: f.nom });
      return (await lireFiches(c, [req.params.id], true))[0];
    });
  });

  app.get('/admin/listings/:id/decisions', { schema: { ...schema(), params: paramsId } }, async (req) => {
    await droit(req, 'validerFiches');
    return (await db.query(
      'SELECT id, fiche_id AS "ficheId", admin_id AS "adminId", decision, motif, date FROM decisions WHERE fiche_id = $1 ORDER BY date DESC',
      [req.params.id])).rows;
  });

  /* ---------- Doublons : détection puis fusion, historique conservé ---------- */

  app.get('/admin/duplicates', { schema: schema() }, async (req) => {
    await droit(req, 'validerFiches');
    return (await db.query(
      `WITH paires AS (
         SELECT c1.fiche_id AS a, c2.fiche_id AS b, 'telephone' AS motif FROM contacts c1 JOIN contacts c2
           ON c1.normalise = c2.normalise AND c1.fiche_id < c2.fiche_id AND c1.type IN ('telephone','whatsapp')
         UNION
         SELECT f1.id, f2.id, 'nom_et_distance' FROM fiches f1 JOIN fiches f2 ON f1.id < f2.id
           AND (f1.zone_id = f2.zone_id OR ST_DWithin(f1.gps, f2.gps, 100))
           AND similarity(unaccent(lower(f1.nom)), unaccent(lower(f2.nom))) > 0.5
       )
       SELECT p.a, fa.nom AS "nomA", p.b, fb.nom AS "nomB", array_agg(DISTINCT p.motif) AS motifs
       FROM paires p JOIN fiches fa ON fa.id = p.a JOIN fiches fb ON fb.id = p.b
       WHERE fa.statut <> 'archivee' AND fb.statut <> 'archivee' GROUP BY p.a, fa.nom, p.b, fb.nom LIMIT 200`)).rows;
  });

  app.post('/admin/listings/:id/merge', { schema: { ...schema(), params: paramsId, body: z.object({ doublonId: id, motif: texte(500) }) } },
    async (req) => {
      const s = await droit(req, 'validerFiches');
      const garde = req.params.id;
      const { doublonId } = req.body;
      if (garde === doublonId) throw invalide('Choisissez deux fiches différentes.');
      await transaction(db, async (c) => {
        const r = await c.query(`SELECT id FROM fiches WHERE id = ANY($1) AND fusionnee_dans IS NULL AND statut <> 'archivee' FOR UPDATE`,
          [[garde, doublonId]]);
        if (r.rowCount !== 2) throw introuvable('Fiche active');
        const p = [garde, doublonId];
        await c.query(`INSERT INTO favoris SELECT utilisateur_id, $1, date FROM favoris WHERE fiche_id = $2 ON CONFLICT DO NOTHING`, p);
        await c.query('DELETE FROM favoris WHERE fiche_id = $1', [doublonId]);
        await c.query(`UPDATE avis SET fiche_id = $1 WHERE fiche_id = $2 AND auteur_id NOT IN (SELECT auteur_id FROM avis WHERE fiche_id = $1)`, p);
        // Offre, mise en avant, profil livreur et rendez-vous suivent la fiche conservée, sauf si elle a déjà les siens.
        await c.query(`UPDATE abonnements SET fiche_id = $1 WHERE fiche_id = $2
          AND NOT EXISTS (SELECT 1 FROM abonnements WHERE fiche_id = $1 AND statut <> 'expire')`, p);
        await c.query('UPDATE promotions SET fiche_id = $1 WHERE fiche_id = $2', p);
        await c.query(`UPDATE paiements SET statut = 'annule' WHERE fiche_id = $2 AND statut = 'en_attente' AND $1::uuid IS NOT NULL`, p);
        await c.query('UPDATE paiements SET fiche_id = $1 WHERE fiche_id = $2', p);
        const livreur = await c.query(
          `INSERT INTO profils_livreur SELECT $1, type_prestataire, experience, vehicules, capacite_kg, colis, services, portees
           FROM profils_livreur WHERE fiche_id = $2 ON CONFLICT DO NOTHING`, p);
        if (livreur.rowCount) await c.query('UPDATE livreur_zones SET fiche_id = $1 WHERE fiche_id = $2', p);
        await c.query(`INSERT INTO regles_rdv SELECT $1, jour, debut, fin, duree_min FROM regles_rdv WHERE fiche_id = $2
          AND NOT EXISTS (SELECT 1 FROM regles_rdv WHERE fiche_id = $1)`, p);
        await protegerPosition(c, garde);
        for (const t of ['signalements', 'demandes', 'medias', 'contenus', 'evenements', 'collectes']) {
          await c.query(`UPDATE ${t} SET fiche_id = $1 WHERE fiche_id = $2`, p);
        }
        await c.query(
          `UPDATE fiches k SET responsable_id = coalesce(k.responsable_id, d.responsable_id),
             organisation_id = coalesce(k.organisation_id, d.organisation_id), maj_le = now() FROM fiches d WHERE k.id = $1 AND d.id = $2`, p);
        await c.query(`UPDATE fiches SET statut = 'archivee', fusionnee_dans = $1 WHERE id = $2`, p);
        await c.query(`INSERT INTO decisions (fiche_id, admin_id, decision, motif) VALUES ($1,$2,'fusionner',$3)`,
          [doublonId, s.id, req.body.motif]);
        await indexer(c, [garde]);
        await journaliser(c, s.id, 'fusionner', `fiches:${doublonId}>${garde}`);
      });
      return { ok: true };
    });

  /* ---------- Signalements et revendications ---------- */

  app.get('/admin/reports', { schema: schema('moderation') }, async (req) => {
    await droit(req, 'moderer');
    return (await db.query(
      `SELECT s.id, s.fiche_id AS "ficheId", f.nom AS "ficheNom", s.avis_id AS "avisId", s.motif, s.statut, s.priorite, s.decision, s.date
       FROM signalements s JOIN fiches f ON f.id = s.fiche_id ORDER BY s.statut, s.priorite, s.date LIMIT 200`)).rows;
  });

  app.patch('/admin/reports/:id', {
    schema: { ...schema('moderation'), params: paramsId, body: z.object({
      statut: z.literal('traite').optional(), priorite: z.number().int().min(1).max(3).optional(), decision: motif,
    }) },
  }, async (req) => {
    const s = await droit(req, 'moderer');
    const { statut, priorite, decision } = req.body;
    if (statut && !decision) throw invalide('Motivez la décision.');
    await transaction(db, async (c) => {
      const r = await c.query(
        `UPDATE signalements SET statut = coalesce($2, statut), priorite = coalesce($3, priorite), decision = coalesce($4, decision) WHERE id = $1`,
        [req.params.id, statut ?? null, priorite ?? null, decision ?? null]);
      if (!r.rowCount) throw introuvable('Signalement');
      await journaliser(c, s.id, 'traiter', `signalements:${req.params.id}`);
    });
    return { ok: true };
  });

  app.get('/admin/claims', { schema: schema() }, async (req) => {
    await droit(req, 'validerFiches');
    return (await db.query(
      `SELECT r.id, r.fiche_id AS "ficheId", f.nom AS "ficheNom", u.nom AS demandeur, u.contact, r.message, r.date,
         ARRAY(SELECT '/api/v1/media/' || id FROM medias WHERE fiche_id = r.fiche_id AND proprietaire_id = u.id AND usage = 'preuve') AS preuves
       FROM revendications r JOIN fiches f ON f.id = r.fiche_id JOIN utilisateurs u ON u.id = r.demandeur_id
       WHERE r.statut = 'ouverte' ORDER BY r.date LIMIT 200`)).rows;
  });

  app.post('/admin/claims/:id/decision', { schema: { ...schema(), params: paramsId, body: z.object({ accepter: z.boolean(), motif }) } },
    async (req) => {
      const s = await droit(req, 'validerFiches');
      const { accepter } = req.body;
      if (!accepter && !req.body.motif) throw invalide('Un motif est obligatoire.');
      await transaction(db, async (c) => {
        const r = (await c.query(
          `SELECT r.fiche_id, r.demandeur_id, f.nom FROM revendications r JOIN fiches f ON f.id = r.fiche_id
           WHERE r.id = $1 AND r.statut = 'ouverte' FOR UPDATE`, [req.params.id])).rows[0];
        if (!r) throw introuvable('Revendication ouverte');
        if (accepter) {
          const maj = await c.query('UPDATE fiches SET responsable_id = $2, maj_le = now() WHERE id = $1 AND responsable_id IS NULL',
            [r.fiche_id, r.demandeur_id]);
          if (!maj.rowCount) throw conflit('Cette fiche a déjà un responsable.');
          await c.query(`UPDATE utilisateurs SET role = 'prestataire' WHERE id = $1 AND role = 'utilisateur'`, [r.demandeur_id]);
        }
        await c.query('UPDATE revendications SET statut = $2, motif = $3 WHERE id = $1',
          [req.params.id, accepter ? 'acceptee' : 'refusee', req.body.motif ?? null]);
        await notifier(c, r.demandeur_id, 'moderation', { nom: r.nom });
        await journaliser(c, s.id, accepter ? 'accepter' : 'refuser', `revendications:${req.params.id}`);
      });
      return { ok: true };
    });

  /* ---------- Modération des avis, contenus et médias ; recours ---------- */

  const MODERES = { avis: 'avis', content: 'contenus', media: 'medias' } as const;
  const type = z.enum(['avis', 'content', 'media']);

  app.get('/admin/moderation/:type', { schema: { ...schema('moderation'), params: z.object({ type }) } }, async (req) => {
    await droit(req, 'moderer');
    const champs = {
      avis: 't.note, t.commentaire', content: 't.type, t.titre, t.description',
      media: `t.usage, t.mime, '/api/v1/media/' || t.id AS url`,
    }[req.params.type];
    return (await db.query(
      `SELECT t.id, t.fiche_id AS "ficheId", f.nom AS "ficheNom", ${champs} FROM ${MODERES[req.params.type]} t
       JOIN fiches f ON f.id = t.fiche_id WHERE t.statut = 'en_attente' ORDER BY t.cree_le LIMIT 200`)).rows;
  });

  async function moderer(table: string, cible: string, publier: boolean, raison: string | undefined, acteur: string) {
    await transaction(db, async (c) => {
      const auteur = table === 'avis' ? 't.auteur_id' : table === 'medias' ? 't.proprietaire_id' : 'NULL::uuid';
      const t = (await c.query(
        `SELECT t.fiche_id, f.nom, ${auteur} AS auteur FROM ${table} t JOIN fiches f ON f.id = t.fiche_id WHERE t.id = $1 FOR UPDATE OF t`,
        [cible])).rows[0];
      if (!t) throw introuvable();
      await c.query(`UPDATE ${table} SET statut = $2, motif = $3 WHERE id = $1`, [cible, publier ? 'publie' : 'refuse', raison ?? null]);
      await indexer(c, [t.fiche_id]);
      const concernes = t.auteur ? [t.auteur] : await gestionnaires(c, t.fiche_id);
      if (!publier) await notifier(c, concernes, 'moderation', { nom: t.nom });
      else if (table === 'avis') await notifier(c, await gestionnaires(c, t.fiche_id), 'avis_publie', { nom: t.nom });
      await journaliser(c, acteur, publier ? 'publier' : 'refuser', `${table}:${cible}`);
    });
  }

  app.post('/admin/moderation/:type/:id', {
    schema: { ...schema('moderation'), params: z.object({ type, id }), body: z.object({ publier: z.boolean(), motif }) },
  }, async (req) => {
    const s = await droit(req, 'moderer');
    if (!req.body.publier && !req.body.motif) throw invalide('Un motif est obligatoire.');
    await moderer(MODERES[req.params.type], req.params.id, req.body.publier, req.body.motif, s.id);
    return { ok: true };
  });

  app.get('/admin/appeals', { schema: schema('moderation') }, async (req) => {
    await droit(req, 'moderer');
    return (await db.query(
      `SELECT id, cible_type AS "cibleType", cible_id AS "cibleId", message, date FROM recours WHERE statut = 'ouvert' ORDER BY date LIMIT 200`)).rows;
  });

  app.post('/admin/appeals/:id', { schema: { ...schema('moderation'), params: paramsId, body: z.object({ accepter: z.boolean(), reponse: texte(500) }) } },
    async (req) => {
      const s = await droit(req, 'moderer');
      const r = (await db.query(
        `UPDATE recours SET statut = $2, reponse = $3 WHERE id = $1 AND statut = 'ouvert' RETURNING auteur_id, cible_type, cible_id`,
        [req.params.id, req.body.accepter ? 'accepte' : 'rejete', req.body.reponse])).rows[0];
      if (!r) throw introuvable('Recours ouvert');
      if (req.body.accepter) {
        // Une fiche retourne en file de validation ; un contenu est republié.
        if (r.cible_type === 'fiche') await db.query(`UPDATE fiches SET statut = 'soumise', maj_le = now() WHERE id = $1`, [r.cible_id]);
        else await moderer(({ avis: 'avis', contenu: 'contenus', media: 'medias' } as Record<string, string>)[r.cible_type], r.cible_id, true, undefined, s.id);
      }
      await notifier(db, r.auteur_id, 'moderation', { nom: 'votre recours' });
      await journaliser(db, s.id, req.body.accepter ? 'accepter' : 'rejeter', `recours:${req.params.id}`);
      return { ok: true };
    });

  /* ---------- Comptes et rôles ---------- */

  const COMPTE = `id, nom, contact, role, statut, totp_actif AS "totpActif", permissions_retirees AS "permissionsRetirees",
    contact_confirme AS "contactConfirme", ARRAY(SELECT zone_id FROM utilisateur_zones WHERE utilisateur_id = utilisateurs.id) AS "zonesIds"`;

  app.get('/admin/users', { schema: { ...schema(), querystring: z.object({ q: z.string().max(100).optional(), ...pagination }) } }, async (req) => {
    await droit(req, 'comptes');
    const { q, page, parPage } = req.query;
    return (await db.query(
      `SELECT ${COMPTE} FROM utilisateurs WHERE supprime_le IS NULL AND ($1::text IS NULL OR nom ILIKE '%' || $1 || '%' OR contact ILIKE '%' || $1 || '%')
       ORDER BY nom, id LIMIT $2 OFFSET $3`, [q ?? null, parPage, (page - 1) * parPage])).rows;
  });

  app.post('/admin/users', { schema: { ...schema(), body: z.object({ nom: texte(120), contact: contactCompte, role: z.enum(ROLES) }) } },
    async (req, reply) => {
      const s = await droit(req, 'comptes');
      if (ROLES_SENSIBLES.includes(req.body.role) && s.role !== 'super_admin') throw interdit('Rôle réservé au super administrateur.');
      const r = await db.query(
        `INSERT INTO utilisateurs (nom, contact, role) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING ${COMPTE}`,
        [req.body.nom, req.body.contact, req.body.role]);
      if (!r.rowCount) throw conflit('Ce contact est déjà utilisé.');
      await journaliser(db, s.id, 'creer', `utilisateurs:${r.rows[0].id}`);
      return reply.status(201).send(r.rows[0]);
    });

  app.patch('/admin/users/:id', {
    schema: { ...schema(), params: paramsId, body: z.object({
      role: z.enum(ROLES).optional(), statut: z.enum(['actif', 'suspendu']).optional(),
      zonesIds: z.array(id).max(100).optional(), reinitialiserTotp: z.boolean().optional(),
      permissionsRetirees: z.array(z.enum(Object.keys(PERMISSIONS) as [Permission, ...Permission[]])).optional(),
    }) },
  }, async (req) => {
    const s = await droit(req, 'comptes');
    const { role, statut, zonesIds, reinitialiserTotp, permissionsRetirees } = req.body;
    if (req.params.id === s.id && (role || statut || reinitialiserTotp || permissionsRetirees)) throw conflit('Vous ne pouvez pas modifier vos propres accès.');
    await transaction(db, async (c) => {
      const cible = (await c.query('SELECT role, contact_confirme FROM utilisateurs WHERE id = $1 AND supprime_le IS NULL FOR UPDATE', [req.params.id])).rows[0];
      if (!cible) throw introuvable('Compte');
      // Attribuer ou retirer un rôle sensible, ou agir sur un tel compte : super administrateur.
      if (s.role !== 'super_admin' && (ROLES_SENSIBLES.includes(cible.role) || (role && ROLES_SENSIBLES.includes(role)))) {
        throw interdit('Réservé au super administrateur.');
      }
      if (role && !cible.contact_confirme) throw conflit('Confirmez d’abord le contact de ce compte.');
      await c.query(
        `UPDATE utilisateurs SET role = coalesce($2, role), statut = coalesce($3, statut),
           totp_actif = totp_actif AND NOT $4, totp_secret = CASE WHEN $4 THEN NULL ELSE totp_secret END WHERE id = $1`,
        [req.params.id, role ?? null, statut ?? null, reinitialiserTotp ?? false]);
      if (permissionsRetirees) {
        await c.query('UPDATE utilisateurs SET permissions_retirees = $2 WHERE id = $1', [req.params.id, permissionsRetirees]);
      }
      if (zonesIds) {
        const ids = [...new Set(zonesIds)];
        if ((await c.query('SELECT 1 FROM zones WHERE id = ANY($1)', [ids])).rowCount !== ids.length) throw invalide('Zone inconnue.');
        await c.query('DELETE FROM utilisateur_zones WHERE utilisateur_id = $1', [req.params.id]);
        await c.query('INSERT INTO utilisateur_zones SELECT $1, unnest($2::uuid[])', [req.params.id, ids]);
      }
      // Changement de rôle, suspension ou réinitialisation : les sessions ouvertes sont révoquées.
      if (role || statut || reinitialiserTotp) await c.query('DELETE FROM sessions WHERE utilisateur_id = $1', [req.params.id]);
      await journaliser(c, s.id, `modifier${role ? `:role=${role}` : ''}${statut ? `:statut=${statut}` : ''}`, `utilisateurs:${req.params.id}`);
    });
    return { ok: true };
  });

  // L'utilisateur envoie son code par WhatsApp : la personne habilitée vérifie que le numéro d'envoi est bien le sien.
  app.post('/admin/users/:id/confirm-contact', { schema: { ...schema(), params: paramsId, body: z.object({ code: z.string().regex(/^\d{6}$/) }) } },
    async (req) => {
      const s = await droit(req, 'comptes');
      const r = await db.query(
        `UPDATE utilisateurs SET contact_confirme = true, code_confirmation = NULL
         WHERE id = $1 AND code_confirmation = $2 AND supprime_le IS NULL`, [req.params.id, req.body.code]);
      if (!r.rowCount) throw invalide('Ce code ne correspond pas à ce compte.');
      await journaliser(db, s.id, 'confirmer_contact', `utilisateurs:${req.params.id}`);
      return { ok: true };
    });

  // Première connexion ou mot de passe oublié : le code est remis au numéro du compte, et à lui seul.
  app.post('/admin/users/:id/access-code', { schema: { ...schema(), params: paramsId } }, async (req) => {
    const s = await droit(req, 'comptes');
    if (req.params.id === s.id) throw conflit('Demandez ce code à une autre personne habilitée.');
    const u = (await db.query('SELECT contact, role FROM utilisateurs WHERE id = $1 AND supprime_le IS NULL', [req.params.id])).rows[0];
    if (!u) throw introuvable('Compte');
    if (s.role !== 'super_admin' && ROLES_SENSIBLES.includes(u.role)) throw interdit('Réservé au super administrateur.');
    const code = nouveauCode();
    await db.query(
      `INSERT INTO codes_confirmation (contact, code_hash, expire_le) VALUES ($1, $2, now() + interval '24 hours')
       ON CONFLICT (contact) DO UPDATE SET code_hash = $2, expire_le = now() + interval '24 hours', essais = 0, envoye_le = now()`,
      [u.contact, hacherCode(config.authSecret, u.contact, code)]);
    await journaliser(db, s.id, 'code_acces', `utilisateurs:${req.params.id}`);
    return {
      code, contact: u.contact,
      lienWhatsapp: u.contact.includes('@') ? null : lienWhatsapp(u.contact, `Votre code FiLa est ${code}. Il expire dans 24 heures.`),
    };
  });

  /* ---------- Modèles de messages, annonces, paramètres, journal ---------- */

  app.get('/admin/templates', { schema: schema() }, async (req) => {
    await droit(req, 'referentiels');
    const perso = new Map((await db.query('SELECT * FROM modeles_messages')).rows.map((r) => [r.cle, r]));
    const tous = [...Object.entries(MODELES), ...Object.entries(MODELES_WO).map(([c, m]) => [`${c}.wo`, m] as const)];
    return tous.map(([cle, m]) => ({ cle, ...m, ...perso.get(cle), personnalise: perso.has(cle) }));
  });
  app.put('/admin/templates/:cle', {
    schema: { ...schema(), params: z.object({ cle: z.enum(Object.keys(MODELES).flatMap((c) => [c, `${c}.wo`]) as [string, ...string[]]) }), body: z.object({ titre: texte(120), corps: texte(500) }) },
  }, async (req) => {
    const s = await droit(req, 'referentiels');
    await db.query(`INSERT INTO modeles_messages VALUES ($1,$2,$3) ON CONFLICT (cle) DO UPDATE SET titre = $2, corps = $3`,
      [req.params.cle, req.body.titre, req.body.corps]);
    await journaliser(db, s.id, 'modifier', `modeles:${req.params.cle}`);
    return { ok: true };
  });

  // Communication promotionnelle : uniquement vers les comptes qui l'ont acceptée.
  app.post('/admin/announcements', { schema: { ...schema(), body: z.object({ titre: texte(120), corps: texte(500), role: z.enum(ROLES).optional() }) } },
    async (req) => {
      const s = await droit(req, 'offres');
      const { rows } = await db.query(
        `SELECT id FROM utilisateurs WHERE statut = 'actif' AND (preferences->>'promotions')::boolean AND ($1::text IS NULL OR role = $1)`,
        [req.body.role ?? null]);
      await notifier(db, rows.map((r) => r.id), 'annonce', { titre: req.body.titre, corps: req.body.corps }, 'promotion');
      await journaliser(db, s.id, 'annoncer', 'notifications');
      return { destinataires: rows.length };
    });

  app.get('/admin/settings', { schema: schema() }, async (req) => {
    await droit(req, 'parametres');
    return Object.fromEntries((await db.query('SELECT cle, valeur FROM parametres')).rows.map((r) => [r.cle, r.valeur]));
  });
  app.put('/admin/settings/:cle', {
    schema: { ...schema(), params: z.object({ cle: z.enum(Object.keys(PARAMETRES) as [CleParametre, ...CleParametre[]]) }), body: z.object({ valeur: z.json() }) },
  }, async (req) => {
    const s = await droit(req, 'parametres');
    const lu = PARAMETRES[req.params.cle].safeParse(req.body.valeur);
    if (!lu.success) throw invalide('Valeur incorrecte pour ce paramètre.');
    await db.query('INSERT INTO parametres VALUES ($1,$2) ON CONFLICT (cle) DO UPDATE SET valeur = $2', [req.params.cle, JSON.stringify(lu.data)]);
    await journaliser(db, s.id, 'modifier', `parametres:${req.params.cle}`);
    return { ok: true };
  });

  app.get('/admin/audit', { schema: { ...schema(), querystring: z.object(pagination) } }, async (req) => {
    await droit(req, 'journal');
    const { page, parPage } = req.query;
    return (await db.query('SELECT id, acteur_id AS "acteurId", action, ressource, date FROM journal ORDER BY id DESC LIMIT $1 OFFSET $2',
      [parPage, (page - 1) * parPage])).rows;
  });
};
export default admin;
