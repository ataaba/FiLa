import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { accesFiche, exiger, exigerGestion, gestionnaires, type Session } from '../auth.js';
import { journaliser, transaction, type Requeteur } from '../db.js';
import { conflit, indisponible, interdit, introuvable, invalide } from '../errors.js';
import { transmettre } from '../integrations/yobou.js';
import { notifier } from '../notifications.js';
import { droitsFiche, offreInsuffisante } from '../offres.js';
import { heureSaisie, id, paramsId, securise, texte } from '../schemas.js';

const lieu = z.object({ adresse: texte(200), zoneId: id.optional(), repere: z.string().trim().max(200).optional() });
const personne = z.object({ nom: texte(120), telephone: z.string().trim().regex(/^\+?[\d\s().-]{7,20}$/, 'Numéro invalide.') });
const commun = { ficheId: id, cleClient: z.string().min(8).max(80).optional(), moyenContact: texte(200) };

const saisie = z.discriminatedUnion('type', [
  z.object({ ...commun, type: z.literal('devis'), description: texte(2000), dateSouhaitee: z.iso.date().optional(),
    reponses: z.record(z.string(), z.string().max(500)).default({}) }),
  z.object({ ...commun, type: z.literal('rendez_vous'), debut: z.iso.datetime({ offset: true }), message: z.string().trim().max(500).optional() }),
  z.object({ ...commun, type: z.literal('livraison'), collecte: lieu, destination: lieu, destinataire: personne.optional(),
    colis: z.object({ type: texte(60), dimensions: z.string().trim().max(100).optional(), poidsKg: z.number().positive().max(100_000).optional() }),
    creneau: z.string().trim().max(120).optional(), instructions: z.string().trim().max(500).optional() }),
]);

const COLONNES = `d.id, d.type, d.fiche_id AS "ficheId", f.nom AS "ficheNom", d.statut, d.debut, d.fin, d.montant_fcfa AS "montantFcfa",
  d.cree_le AS "creeLe", d.maj_le AS "majLe"`;

/** Créneaux d'une journée (heure de Dakar = UTC), hors créneaux déjà confirmés ou passés. */
async function creneaux(c: Requeteur, ficheId: string, date: string) {
  const { rows } = await c.query(
    `SELECT g.debut, g.debut + make_interval(mins => r.duree_min) AS fin FROM regles_rdv r
     CROSS JOIN LATERAL generate_series(($2::date + r.debut) AT TIME ZONE 'UTC',
       ($2::date + r.fin) AT TIME ZONE 'UTC' - make_interval(mins => r.duree_min), make_interval(mins => r.duree_min)) AS g(debut)
     WHERE r.fiche_id = $1 AND r.jour = extract(isodow FROM $2::date) - 1 AND g.debut > now()
       AND NOT EXISTS (SELECT 1 FROM demandes d WHERE d.fiche_id = $1 AND d.type = 'rendez_vous' AND d.statut = 'acceptee'
         AND tstzrange(d.debut, d.fin) && tstzrange(g.debut, g.debut + make_interval(mins => r.duree_min)))
     ORDER BY g.debut`, [ficheId, date]);
  return rows as { debut: Date; fin: Date }[];
}

async function creneauLibre(c: Requeteur, ficheId: string, debut: string) {
  const instant = new Date(debut);
  const trouve = (await creneaux(c, ficheId, instant.toISOString().slice(0, 10))).find((x) => x.debut.getTime() === instant.getTime());
  if (!trouve) throw conflit('Ce créneau n’est pas disponible.');
  return trouve;
}

const demandes: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {
  const schema = { tags: ['demandes'], security: securise };

  app.put('/listings/:id/slot-rules', {
    schema: { ...schema, tags: ['rendez-vous'], params: paramsId, body: z.object({
      regles: z.array(z.object({ jour: z.number().int().min(0).max(6), debut: heureSaisie, fin: heureSaisie,
        dureeMin: z.number().int().min(5).max(480) })).max(21),
    }) },
  }, async (req) => {
    const s = await exiger(db, req);
    await transaction(db, async (c) => {
      await exigerGestion(c, s.id, req.params.id, true);
      if (!(await droitsFiche(c, req.params.id)).rendezVous) throw offreInsuffisante('Rendez-vous');
      await c.query('DELETE FROM regles_rdv WHERE fiche_id = $1', [req.params.id]);
      for (const r of req.body.regles) {
        if (r.fin <= r.debut) throw invalide('Une plage se termine avant de commencer.');
        await c.query('INSERT INTO regles_rdv VALUES ($1,$2,$3,$4,$5)', [req.params.id, r.jour, r.debut, r.fin, r.dureeMin]);
      }
    });
    return { ok: true };
  });

  app.get('/listings/:id/slots', { schema: { tags: ['rendez-vous'], params: paramsId, querystring: z.object({ date: z.iso.date() }) } },
    async (req) => creneaux(db, req.params.id, req.query.date));

  app.post('/requests', { config: { rateLimit: { max: 30, timeWindow: '10 minutes' } }, schema: { ...schema, body: saisie } }, async (req, reply) => {
    const s = await exiger(db, req);
    const { type, ficheId, cleClient, ...contenu } = req.body;
    const r = await transaction(db, async (c) => {
      // Un nouvel envoi du même formulaire ne crée pas de doublon.
      if (cleClient) {
        await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${s.id}:${cleClient}`]);
        const deja = (await c.query('SELECT id, statut FROM demandes WHERE demandeur_id = $1 AND cle_client = $2', [s.id, cleClient])).rows[0];
        if (deja) return { nouvelle: false, ...deja };
      }
      const f = (await c.query(`SELECT nom FROM fiches WHERE id = $1 AND statut = 'publiee' AND fermeture = 'aucune'`, [ficheId])).rows[0];
      if (!f) throw introuvable('Fiche');
      const destinataires = await gestionnaires(c, ficheId);
      if (!destinataires.length) throw conflit('Ce professionnel ne reçoit pas encore de demandes : contactez-le directement.');

      let creneau: { debut: Date; fin: Date } | undefined;
      if (req.body.type === 'devis') {
        const champs = (await c.query(
          `SELECT champs_devis FROM categories WHERE id IN (SELECT categorie_id FROM fiche_categories WHERE fiche_id = $1)`, [ficheId]))
          .rows.flatMap((x) => x.champs_devis as { cle: string; libelle: string; obligatoire: boolean }[]);
        const reponses = req.body.reponses;
        const manquant = champs.find((x) => x.obligatoire && !reponses[x.cle]?.trim());
        if (manquant) throw invalide(`Champ obligatoire : ${manquant.libelle}.`);
      }
      if (req.body.type === 'rendez_vous') {
        if (!(await droitsFiche(c, ficheId)).rendezVous) throw offreInsuffisante('Rendez-vous');
        creneau = await creneauLibre(c, ficheId, req.body.debut);
      }
      if (type === 'livraison' && !(await c.query('SELECT 1 FROM profils_livreur WHERE fiche_id = $1', [ficheId])).rowCount) {
        throw invalide('Cette fiche ne propose pas de livraison.');
      }
      const d = (await c.query(
        `INSERT INTO demandes (type, demandeur_id, fiche_id, contenu, debut, fin, cle_client) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, statut`,
        [type, s.id, ficheId, JSON.stringify(contenu), creneau?.debut ?? null, creneau?.fin ?? null, cleClient ?? null])).rows[0];
      await c.query(`INSERT INTO demande_evenements (demande_id, acteur_id, statut) VALUES ($1,$2,'envoyee')`, [d.id, s.id]);
      await notifier(c, destinataires, 'demande_recue', { nom: f.nom });
      return { nouvelle: true, ...d };
    });
    const { nouvelle, ...corps } = r;
    return reply.status(nouvelle ? 201 : 200).send(corps);
  });

  app.get('/requests', { schema }, async (req) => {
    const s = await exiger(db, req);
    return (await db.query(`SELECT ${COLONNES} FROM demandes d JOIN fiches f ON f.id = d.fiche_id
      WHERE d.demandeur_id = $1 ORDER BY d.cree_le DESC LIMIT 200`, [s.id])).rows;
  });

  app.get('/requests/received', { schema }, async (req) => {
    const s = await exiger(db, req);
    return (await db.query(`SELECT ${COLONNES} FROM demandes d JOIN fiches f ON f.id = d.fiche_id
      WHERE f.responsable_id = $1 OR f.organisation_id IN (SELECT organisation_id FROM membres WHERE utilisateur_id = $1)
      ORDER BY d.cree_le DESC LIMIT 200`, [s.id])).rows;
  });

  /** Seuls le demandeur et les gestionnaires de la fiche voient une demande. */
  async function ouvrir(c: Requeteur, s: Session, demandeId: string, verrou = false) {
    const d = (await c.query(
      `SELECT ${COLONNES}, d.contenu, d.demandeur_id AS "demandeurId" FROM demandes d JOIN fiches f ON f.id = d.fiche_id
       WHERE d.id = $1 ${verrou ? 'FOR UPDATE OF d' : ''}`, [demandeId])).rows[0];
    const gere = d ? !!(await accesFiche(c, s.id, d.ficheId)) : false;
    if (!d || (d.demandeurId !== s.id && !gere)) throw introuvable('Demande');
    return { d, gere };
  }

  const evenement = (c: Requeteur, demandeId: string, acteur: string, statut: string, message?: string) =>
    c.query('INSERT INTO demande_evenements (demande_id, acteur_id, statut, message) VALUES ($1,$2,$3,$4)',
      [demandeId, acteur, statut, message ?? null]);

  app.get('/requests/:id', { schema: { ...schema, params: paramsId } }, async (req) => {
    const s = await exiger(db, req);
    return transaction(db, async (c) => {
      const { d, gere } = await ouvrir(c, s, req.params.id, true);
      if (gere && d.demandeurId !== s.id && d.statut === 'envoyee') {
        await c.query(`UPDATE demandes SET statut = 'consultee', maj_le = now() WHERE id = $1`, [d.id]);
        await evenement(c, d.id, s.id, 'consultee');
        d.statut = 'consultee';
      }
      const historique = (await c.query('SELECT statut, message, date FROM demande_evenements WHERE demande_id = $1 ORDER BY id', [d.id])).rows;
      const pieces = (await c.query(`SELECT '/api/v1/media/' || id AS url, mime FROM medias WHERE demande_id = $1`, [d.id])).rows;
      const transfert = (await c.query('SELECT statut, etat, reference, numero_suivi AS "numeroSuivi", url_suivi AS "urlSuivi" FROM transferts WHERE demande_id = $1', [d.id])).rows[0];
      const { demandeurId, ...reste } = d;
      return { ...reste, role: demandeurId === s.id ? 'demandeur' : 'prestataire', historique, pieces, transfert };
    });
  });

  app.post('/requests/:id/actions', {
    schema: { ...schema, params: paramsId, body: z.object({
      action: z.enum(['accepter', 'refuser', 'proposer', 'annuler', 'cloturer', 'reporter']),
      message: z.string().trim().max(500).optional(), debut: z.iso.datetime({ offset: true }).optional(),
      montantFcfa: z.number().int().min(0).max(2_000_000_000).optional(),
    }) },
  }, async (req) => {
    const s = await exiger(db, req);
    const { action, message, debut, montantFcfa } = req.body;
    return transaction(db, async (c) => {
      const { d } = await ouvrir(c, s, req.params.id, true);
      const demandeur = d.demandeurId === s.id;
      const ouvertes = ['envoyee', 'consultee'];
      // action → [statuts de départ, statut d'arrivée] selon le côté.
      const regles: Record<string, [string[], string] | undefined> = demandeur
        ? { accepter: [['proposition'], 'acceptee'], refuser: [['proposition'], 'refusee'],
            annuler: [[...ouvertes, 'proposition', 'acceptee'], 'annulee'], cloturer: [['acceptee'], 'cloturee'],
            reporter: [[...ouvertes, 'proposition', 'acceptee'], 'envoyee'] }
        : { accepter: [ouvertes, 'acceptee'], refuser: [[...ouvertes, 'proposition'], 'refusee'],
            proposer: [ouvertes, 'proposition'], cloturer: [['acceptee'], 'cloturee'] };
      const regle = regles[action];
      if (!regle) throw interdit('Cette action ne vous est pas ouverte.');
      if (!regle[0].includes(d.statut)) throw conflit(`Action impossible sur une demande « ${d.statut} ».`);
      if (montantFcfa !== undefined && !(d.type === 'devis' && action === 'proposer')) throw invalide('Un montant accompagne une proposition de devis.');
      if (action === 'proposer' && !message && !debut && montantFcfa === undefined) throw invalide('Décrivez la modalité proposée.');
      let creneau: { debut: Date; fin: Date } | undefined;
      if (d.type === 'rendez_vous' && (action === 'reporter' || (action === 'proposer' && debut))) {
        if (!debut) throw invalide('Choisissez un nouveau créneau.');
        creneau = await creneauLibre(c, d.ficheId, debut);
      }
      // La contrainte d'exclusion refuse ici un second rendez-vous confirmé sur le même créneau.
      await c.query(`UPDATE demandes SET statut = $2, debut = coalesce($3, debut), fin = coalesce($4, fin),
        montant_fcfa = coalesce($5, montant_fcfa), maj_le = now() WHERE id = $1`,
        [d.id, regle[1], creneau?.debut ?? null, creneau?.fin ?? null, montantFcfa ?? null]);
      await evenement(c, d.id, s.id, regle[1], message);
      await notifier(c, demandeur ? await gestionnaires(c, d.ficheId) : d.demandeurId, 'demande_maj', { nom: d.ficheNom });
      return { id: d.id, statut: regle[1] };
    });
  });

  /* ---------- Transfert facultatif vers Yobou Colis (6.3) ---------- */

  app.post('/requests/:id/transfer', { schema: { ...schema, tags: ['integrations'], params: paramsId, body: z.object({ consentement: z.literal(true) }) } },
    async (req) => {
      const s = await exiger(db, req);
      if (!config.yobou) throw indisponible('L’intégration Yobou Colis n’est pas activée.');
      const { d } = await ouvrir(db, s, req.params.id);
      if (d.demandeurId !== s.id) throw interdit('Seul le demandeur peut autoriser le transfert.');
      if (d.type !== 'livraison' || ['annulee', 'refusee', 'cloturee'].includes(d.statut)) throw conflit('Cette demande ne peut pas être transférée.');
      const contenu = d.contenu as {
        collecte: { adresse: string; zoneId?: string; repere?: string }; destination: { adresse: string; zoneId?: string; repere?: string };
        destinataire?: { nom: string; telephone: string }; colis: { type: string; dimensions?: string; poidsKg?: number };
        creneau?: string; instructions?: string; moyenContact: string;
      };
      if (!contenu.destinataire) throw invalide('Yobou Colis exige le nom et le téléphone du destinataire : refaites la demande en les indiquant.');
      const zone = async (zoneId?: string) => zoneId ? (await db.query('SELECT nom FROM zones WHERE id = $1', [zoneId])).rows[0]?.nom as string : undefined;

      // La même référence de commande est envoyée à chaque essai : Yobou Colis ne crée pas de doublon.
      await db.query('INSERT INTO transferts (demande_id) VALUES ($1) ON CONFLICT DO NOTHING', [d.id]);
      const lire = async () => (await db.query(
        `SELECT correlation_id, statut, etat, reference, numero_suivi AS "numeroSuivi", url_suivi AS "urlSuivi" FROM transferts WHERE demande_id = $1`,
        [d.id])).rows[0];
      const { correlation_id, ...t } = await lire();
      if (t.statut === 'transmise') return t;
      await journaliser(db, s.id, 'transferer', `demandes:${d.id}`);
      const enlevement = [contenu.collecte.adresse, await zone(contenu.collecte.zoneId), contenu.collecte.repere].filter(Boolean).join(', ');
      try {
        const r = await transmettre(config.yobou, {
          orderReference: `FILA-${correlation_id}`,
          recipient: {
            name: contenu.destinataire.nom, phone: contenu.destinataire.telephone.replace(/[^\d+ ]/g, ''),
            address: contenu.destination.adresse, commune: await zone(contenu.destination.zoneId), landmark: contenu.destination.repere,
          },
          // L'expéditeur enregistré est le compte FiLa : le lieu d'enlèvement réel est donné en consigne.
          instructions: [`ENLÈVEMENT : ${enlevement}`, `Contact : ${contenu.moyenContact}`,
            contenu.creneau && `Créneau : ${contenu.creneau}`, contenu.instructions].filter(Boolean).join('. ').slice(0, 500),
          parcels: [{
            description: [contenu.colis.type, contenu.colis.dimensions].filter(Boolean).join(' ').slice(0, 255),
            weightKg: contenu.colis.poidsKg && Math.round(contenu.colis.poidsKg * 1000) / 1000,
          }],
        });
        await db.query(
          `UPDATE transferts SET statut = 'transmise', etat = $2, reference = $3, numero_suivi = $4, url_suivi = $5, erreur = NULL,
             essais = essais + 1, maj_le = now() WHERE demande_id = $1`, [d.id, r.etat, r.reference, r.numeroSuivi, r.urlSuivi]);
        return { statut: 'transmise', ...r };
      } catch (e) {
        req.log.warn(e);
        await db.query(`UPDATE transferts SET statut = 'echec', erreur = $2, essais = essais + 1, maj_le = now() WHERE demande_id = $1`,
          [d.id, String(e).slice(0, 300)]);
        throw indisponible('Yobou Colis n’a pas accepté la demande. Elle est conservée ; réessayez plus tard.');
      }
    });
};
export default demandes;
