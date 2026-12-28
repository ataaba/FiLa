import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { creerApp, type Contexte } from '../src/app.js';
import { chargerConfig } from '../src/config.js';
import { creerPool } from '../src/db.js';
import { semer } from '../src/donnees-demo.js';
import { migrer } from '../src/migrations.js';

const ADMIN_URL = process.env.TEST_ADMIN_URL ?? 'postgres://fila:fila_dev@127.0.0.1:5433/postgres';

/** Pour la documentation (npm run openapi) : forme des réponses réussies, rattachée à la route appelée. */
function relever(method: string, chemin: string, r: { statusCode: number; headers: Record<string, unknown>; json: () => unknown }) {
  if (!process.env.RELEVE || r.statusCode >= 300) return;
  const type = String(r.headers['content-type'] ?? '').split(';')[0];
  appendFileSync(process.env.RELEVE, `${JSON.stringify({
    method, chemin: `/api/v1${chemin.split('?')[0]}`, statut: r.statusCode, type, corps: type === 'application/json' ? r.json() : undefined,
  })}\n`);
}

/** Base neuve avec les données de démonstration, et une application prête à recevoir des requêtes. */
export async function preparer(base: string, env: Record<string, string> = {}) {
  const racine = new pg.Client({ connectionString: ADMIN_URL });
  await racine.connect();
  await racine.query(`DROP DATABASE IF EXISTS ${base} WITH (FORCE)`);
  await racine.query(`CREATE DATABASE ${base}`);
  await racine.end();
  const url = new URL(ADMIN_URL);
  url.pathname = base;
  const db = creerPool(url.href);
  await migrer(db);
  const ref = await semer(db);
  assert.ok(ref);
  const dossier = await mkdtemp(join(tmpdir(), 'fila-medias-'));
  const config = chargerConfig({ DATABASE_URL: url.href, AUTH_SECRET: 'secret-de-test', MEDIA_DIR: dossier, ...env });
  const messages: { contact: string; corps: string }[] = [];
  const contexte: Contexte = { db, config, expedier: async (contact, _titre, corps) => void messages.push({ contact, corps }) };
  const app = await creerApp(contexte);

  let adresse = 1;
  async function appeler(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', chemin: string, jeton?: string, payload?: object, ip?: string) {
    // Une adresse par requête : la limite anti-abus est testée à part.
    const r = await app.inject({
      method, url: `/api/v1${chemin}`, payload, remoteAddress: ip ?? `10.${(adresse >> 8) & 255}.${adresse++ & 255}.1`,
      headers: jeton ? { authorization: `Bearer ${jeton}` } : {},
    });
    const texte = r.payload;
    relever(method, chemin, r);
    return { statut: r.statusCode, texte, entetes: r.headers, corps: r.headers['content-type']?.toString().includes('json') ? r.json() : undefined };
  }

  /** Envoi multipart d'un fichier. */
  async function televerser(chemin: string, jeton: string, nom: string, contenu: Buffer) {
    const limite = 'fila-test';
    const payload = Buffer.concat([
      Buffer.from(`--${limite}\r\nContent-Disposition: form-data; name="fichier"; filename="${nom}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
      contenu, Buffer.from(`\r\n--${limite}--\r\n`),
    ]);
    const r = await app.inject({
      method: 'POST', url: `/api/v1${chemin}`, payload,
      headers: { authorization: `Bearer ${jeton}`, 'content-type': `multipart/form-data; boundary=${limite}` },
    });
    relever('POST', chemin, r);
    return { statut: r.statusCode, corps: r.json() };
  }

  const dernierCode = (contact: string) => messages.filter((m) => m.contact === contact).at(-1)!.corps.match(/\d{6}/)![0];

  async function connecter(contact: string, extra: object = {}): Promise<string> {
    await appeler('POST', '/auth/request-code', undefined, { contact });
    const r = await appeler('POST', '/auth/verify', undefined, { contact, code: dernierCode(contact), ...extra });
    assert.equal(r.statut, 200, r.texte);
    return r.corps.jeton;
  }

  async function fermer() {
    await app.close();
    await db.end();
    await rm(dossier, { recursive: true, force: true });
  }
  return { app, db, config, contexte, ref, messages, appeler, televerser, connecter, dernierCode, fermer };
}
