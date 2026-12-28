import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { exiger } from '../auth.js';
import { transaction } from '../db.js';
import { ErreurApi, indisponible, invalide } from '../errors.js';
import { signatureValide } from '../integrations/yobou.js';
import { documentsLegaux, VERSION_LEGALE } from '../legal.js';
import { notifier } from '../notifications.js';
import { securise, texte } from '../schemas.js';

const integrations: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {
  // Le corps brut est nécessaire pour vérifier la signature.
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, corps, fin) => fin(null, corps));

  app.post('/webhooks/yobou', { schema: { tags: ['integrations'] } }, async (req) => {
    if (!config.yobou?.secretWebhook) throw indisponible('Intégration non activée.');
    const corps = req.body as string;
    if (!signatureValide(config.yobou.secretWebhook, String(req.headers['x-yobou-signature'] ?? ''), corps)) {
      throw new ErreurApi(401, 'signature_invalide', 'Signature invalide.');
    }
    let evenement;
    try {
      evenement = z.object({
        id: z.string().min(1).max(100), type: z.string(), occurredAt: z.iso.datetime(), status: z.string().min(1).max(60),
        trackingNumber: z.string().max(80), orderReference: z.string().max(100).nullish(), reference: z.string().max(80),
      }).parse(JSON.parse(corps));
    } catch {
      throw invalide('Événement illisible.');
    }
    await transaction(db, async (c) => {
      // Un événement rejoué est ignoré ; l'ordre d'arrivée n'est pas garanti, seul le plus récent compte.
      const nouveau = await c.query('INSERT INTO webhook_evenements (id) VALUES ($1) ON CONFLICT DO NOTHING', [evenement.id]);
      if (!nouveau.rowCount) return;
      const t = await c.query(
        `UPDATE transferts SET etat = $2, etat_le = $3, numero_suivi = coalesce(numero_suivi, $4), maj_le = now()
         WHERE (reference = $1 OR 'FILA-' || correlation_id = $5) AND (etat_le IS NULL OR etat_le < $3) RETURNING demande_id`,
        [evenement.reference, evenement.status, evenement.occurredAt, evenement.trackingNumber, evenement.orderReference ?? null]);
      if (t.rowCount) {
        const d = (await c.query('SELECT d.demandeur_id, f.nom FROM demandes d JOIN fiches f ON f.id = d.fiche_id WHERE d.id = $1',
          [t.rows[0].demande_id])).rows[0];
        await notifier(c, d.demandeur_id, 'demande_maj', { nom: d.nom });
      }
    });
    return { ok: true };
  });

  app.get('/legal/:document', {
    schema: { tags: ['legal'], params: z.object({ document: z.enum(['mentions-legales', 'confidentialite', 'cgu']) }) },
  }, async (req) => {
    const d = documentsLegaux(config)[req.params.document];
    return { titre: d.titre, version: VERSION_LEGALE, sections: d.sections.map(([titre, texte]) => ({ titre, texte })) };
  });

  // Géocodage interchangeable (service compatible Nominatim). La saisie manuelle reste toujours possible.
  app.get('/geocode', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: { tags: ['integrations'], security: securise, querystring: z.object({ q: texte(200) }) },
  }, async (req) => {
    await exiger(db, req);
    if (!config.geocodageUrl) throw indisponible('Géocodage non configuré.');
    try {
      const url = `${config.geocodageUrl}/search?format=json&limit=5&countrycodes=sn&q=${encodeURIComponent(req.query.q)}`;
      const r = await fetch(url, { headers: { 'user-agent': 'FiLa' }, signal: AbortSignal.timeout(5000) });
      if (!r.ok) throw new Error(String(r.status));
      return ((await r.json()) as { display_name: string; lat: string; lon: string }[])
        .map((x) => ({ libelle: x.display_name, lat: Number(x.lat), lng: Number(x.lon) }));
    } catch {
      throw indisponible('Le service de géocodage ne répond pas.');
    }
  });
};
export default integrations;
