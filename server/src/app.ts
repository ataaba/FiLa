import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify from 'fastify';
import {
  hasZodFastifySchemaValidationErrors, jsonSchemaTransform, serializerCompiler, validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { ErreurApi } from './errors.js';
import type { Expediteur } from './integrations/expediteur.js';
import admin from './routes/admin.js';
import annuaire from './routes/annuaire.js';
import comptes from './routes/comptes.js';
import demandes from './routes/demandes.js';
import echanges from './routes/echanges.js';
import espace from './routes/espace.js';
import integrations from './routes/integrations.js';
import livreurs from './routes/livreurs.js';
import medias from './routes/medias.js';
import offres from './routes/offres.js';
import paiements from './routes/paiements.js';
import referentiels from './routes/referentiels.js';
import social from './routes/social.js';
import terrain from './routes/terrain.js';

export interface Contexte {
  db: Db;
  config: Config;
  expedier: Expediteur;
  compteurs?: Map<string, number>;
}

export async function creerApp(ctx: Contexte, options: { logger?: boolean } = {}) {
  const app = Fastify({
    // Les paramètres d'URL (mots cherchés, position) ne sont pas journalisés.
    logger: options.logger ? { serializers: { req: (r) => ({ method: r.method, url: r.url.split('?')[0] }) } } : false,
    bodyLimit: 128 * 1024,
    trustProxy: ctx.config.proxy,
  }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, req, reply) => {
    const repondre = (statut: number, code: string, message: string) => reply.status(statut).send({ erreur: { code, message } });
    if (hasZodFastifySchemaValidationErrors(err)) {
      return repondre(400, 'donnees_invalides', err.validation.map((v) => `${v.instancePath.slice(1)} ${v.message}`.trim()).join(' ; '));
    }
    if (err instanceof ErreurApi) return repondre(err.statusCode, err.code, err.message);
    // Erreurs PostgreSQL attendues.
    if (err.code === '23P01') return repondre(409, 'conflit', 'Ce créneau vient d’être réservé.');
    if (err.code === '23505') return repondre(409, 'conflit', 'Cet élément existe déjà.');
    if (err.code === '23503') return repondre(400, 'donnees_invalides', 'Référence inconnue.');
    if (err.statusCode === 429) return repondre(429, 'trop_de_requetes', 'Trop de requêtes. Réessayez plus tard.');
    if (err.statusCode === 413) return repondre(413, 'fichier_trop_gros', 'Envoi trop volumineux.');
    if (err.statusCode && err.statusCode < 500) return repondre(err.statusCode, 'requete_invalide', err.message);
    req.log.error(err);
    return repondre(500, 'erreur_interne', 'Une erreur est survenue.');
  });
  app.setNotFoundHandler((_req, reply) => reply.status(404).send({ erreur: { code: 'introuvable', message: 'Route inconnue.' } }));

  const compteurs = (ctx.compteurs ??= new Map<string, number>());
  app.addHook('onRequest', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff').header('referrer-policy', 'no-referrer').header('x-frame-options', 'DENY');
    if (ctx.config.production) reply.header('strict-transport-security', 'max-age=31536000');
  });
  app.addHook('onResponse', async (_req, reply) => {
    const classe = `${Math.floor(reply.statusCode / 100)}xx`;
    compteurs.set(classe, (compteurs.get(classe) ?? 0) + 1);
  });

  await app.register(cors, { origin: ctx.config.corsOrigins, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  await app.register(multipart, { limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 0 } });
  await app.register(swagger, {
    openapi: {
      info: { title: 'API FiLa', version: '1.0.0' },
      components: { securitySchemes: { jeton: { type: 'http', scheme: 'bearer' } } },
    },
    transform: jsonSchemaTransform,
  });
  if (!ctx.config.production) await app.register(swaggerUi, { routePrefix: '/api/v1/docs' });

  app.get('/api/v1/health', async () => {
    await ctx.db.query('SELECT 1');
    return { statut: 'ok' };
  });
  // Métriques au format Prometheus, protégées par un jeton.
  app.get('/api/v1/metrics', async (req, reply) => {
    if (!ctx.config.metriquesJeton || req.headers.authorization !== `Bearer ${ctx.config.metriquesJeton}`) return reply.callNotFound();
    const lignes = [...compteurs].map(([k, v]) => `fila_reponses_total{classe="${k}"} ${v}`);
    lignes.push(`fila_uptime_secondes ${Math.round(process.uptime())}`, `fila_memoire_octets ${process.memoryUsage().rss}`,
      `fila_connexions_base ${ctx.db.totalCount}`);
    return reply.type('text/plain').send(`${lignes.join('\n')}\n`);
  });

  for (const routes of [comptes, referentiels, annuaire, espace, livreurs, demandes, social, medias, offres, paiements, terrain, admin, echanges, integrations]) {
    await app.register(routes, { prefix: '/api/v1', ...ctx });
  }
  return app;
}
