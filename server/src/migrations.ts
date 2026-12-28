import { readdir, readFile } from 'node:fs/promises';
import { transaction, type Db } from './db.js';
import { indexer } from './fiches.js';

const DOSSIER = new URL('../migrations/', import.meta.url);

/** Applique, dans l'ordre, les fichiers SQL pas encore exécutés. */
export async function migrer(db: Db): Promise<string[]> {
  const appliquees: string[] = [];
  await transaction(db, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(4812)');
    await c.query('CREATE TABLE IF NOT EXISTS migrations (nom text PRIMARY KEY, date timestamptz NOT NULL DEFAULT now())');
    const faites = new Set((await c.query('SELECT nom FROM migrations')).rows.map((r) => r.nom));
    for (const nom of (await readdir(DOSSIER)).filter((n) => n.endsWith('.sql')).sort()) {
      if (faites.has(nom)) continue;
      await c.query(await readFile(new URL(nom, DOSSIER), 'utf8'));
      await c.query('INSERT INTO migrations (nom) VALUES ($1)', [nom]);
      appliquees.push(nom);
    }
    if (appliquees.length) await indexer(c);
  });
  return appliquees;
}
