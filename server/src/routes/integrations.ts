import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Contexte } from '../app.js';
import { exiger } from '../auth.js';
import { indisponible } from '../errors.js';
import { documentsLegaux, VERSION_LEGALE } from '../legal.js';
import { securise, texte } from '../schemas.js';

const integrations: FastifyPluginAsyncZod<Contexte> = async (app, { db, config }) => {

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
