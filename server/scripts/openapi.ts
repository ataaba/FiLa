/*
 * Écrit docs/openapi.json : npm run openapi
 * Les corps de requête viennent des schémas Zod ; la forme des réponses est déduite de celles que
 * renvoie réellement l'API pendant les tests (la base locale doit être démarrée).
 */
import { execSync } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerApp } from '../src/app.js';
import { chargerConfig } from '../src/config.js';
import { creerPool } from '../src/db.js';

type Schema = { type?: string; format?: string; nullable?: boolean; properties?: Record<string, Schema>; required?: string[]; items?: Schema };

function deduire(v: unknown): Schema {
  if (v === null) return { nullable: true };
  if (Array.isArray(v)) return { type: 'array', items: v.map(deduire).reduce(fusionner, {}) };
  if (typeof v === 'object') {
    const entrees = Object.entries(v);
    return { type: 'object', properties: Object.fromEntries(entrees.map(([k, x]) => [k, deduire(x)])), required: entrees.map(([k]) => k) };
  }
  if (typeof v === 'number') return { type: Number.isInteger(v) ? 'integer' : 'number' };
  if (typeof v === 'boolean') return { type: 'boolean' };
  const s = String(v);
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(s)) return { type: 'string', format: 'uuid' };
  if (/^\d{4}-\d\d-\d\dT/.test(s)) return { type: 'string', format: 'date-time' };
  return { type: 'string' };
}

function fusionner(a: Schema, b: Schema): Schema {
  if (!a.type) return { ...b, ...((a.nullable || b.nullable) && { nullable: true }) };
  if (!b.type) return { ...a, ...((a.nullable || b.nullable) && { nullable: true }) };
  const nullable = (a.nullable || b.nullable) && { nullable: true };
  if (a.type !== b.type) return { type: [a.type, b.type].every((t) => t === 'integer' || t === 'number') ? 'number' : undefined, ...nullable };
  if (a.type === 'object') {
    const properties = { ...a.properties };
    for (const [k, v] of Object.entries(b.properties!)) properties[k] = properties[k] ? fusionner(properties[k], v) : v;
    return { type: 'object', properties, required: a.required!.filter((k) => b.required!.includes(k)), ...nullable };
  }
  if (a.type === 'array') return { type: 'array', items: fusionner(a.items!, b.items!), ...nullable };
  return { type: a.type, ...(a.format === b.format && a.format && { format: a.format }), ...nullable };
}

const releve = join(tmpdir(), `fila-releve-${process.pid}.jsonl`);
execSync('npm test', { stdio: 'ignore', env: { ...process.env, RELEVE: releve } });

const config = chargerConfig({ DATABASE_URL: 'postgres://inutile@127.0.0.1:1/inutile', AUTH_SECRET: 'export' });
const db = creerPool(config.databaseUrl);
const app = await creerApp({ db, config, expedier: async () => undefined });
await app.ready();
const contrat = app.swagger() as unknown as { paths: Record<string, Record<string, { responses?: Record<string, unknown> }>> };

// Les chemins fixes sont essayés avant les chemins à paramètres.
const routes = Object.keys(contrat.paths)
  .sort((a, b) => a.split('{').length - b.split('{').length)
  .map((p) => [p, new RegExp(`^${p.replace(/\./g, '\\.').replace(/\{[^}]+\}/g, '[^/]+')}$`)] as const);
const formes = new Map<string, Schema>();
const fichiers = new Map<string, Set<string>>();
for (const ligne of (await readFile(releve, 'utf8')).trim().split('\n')) {
  const { method, chemin, statut, type, corps } = JSON.parse(ligne);
  const route = routes.find(([p, re]) => re.test(chemin) && contrat.paths[p][method.toLowerCase()])?.[0];
  if (!route) continue;
  const cle = `${route} ${method.toLowerCase()} ${statut}`;
  if (type !== 'application/json') {
    fichiers.set(cle, (fichiers.get(cle) ?? new Set()).add(type));
    continue;
  }
  formes.set(cle, formes.has(cle) ? fusionner(formes.get(cle)!, deduire(corps)) : deduire(corps));
}
const decrire = (cle: string, description: string, content: Record<string, { schema: object }>) => {
  const [chemin, methode, statut] = cle.split(' ');
  const operation = contrat.paths[chemin][methode];
  if (JSON.stringify(operation.responses?.[statut] ?? {}).includes('"schema"')) return;
  operation.responses = { ...operation.responses, [statut]: { description, content } };
  if (statut !== '200' && JSON.stringify(operation.responses['200'] ?? {}).includes('Default Response')) delete operation.responses['200'];
};
for (const [cle, schema] of formes) decrire(cle, 'Réponse', { 'application/json': { schema } });
for (const [cle, types] of fichiers) {
  decrire(cle, 'Fichier', Object.fromEntries([...types].map((t) => [t, { schema: { type: 'string', format: 'binary' } }])));
}

const sans = Object.entries(contrat.paths).flatMap(([p, ops]) =>
  Object.entries(ops).filter(([, o]) => !JSON.stringify(o.responses ?? {}).includes('"schema"')).map(([m]) => `${m.toUpperCase()} ${p}`));
await writeFile(new URL('../docs/openapi.json', import.meta.url), `${JSON.stringify(contrat, null, 2)}\n`);
await rm(releve, { force: true });
await app.close();
await db.end();
console.log(`Réponses non décrites (${sans.length}) :\n${sans.join('\n')}`);
