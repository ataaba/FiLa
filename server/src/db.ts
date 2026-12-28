import pg from 'pg';

export type Db = pg.Pool;
export type Requeteur = pg.Pool | pg.PoolClient;

export const creerPool = (url: string): Db => new pg.Pool({ connectionString: url });

export async function transaction<T>(db: Db, travail: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const resultat = await travail(c);
    await c.query('COMMIT');
    return resultat;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

export const journaliser = (c: Requeteur, acteurId: string, action: string, ressource: string) =>
  c.query('INSERT INTO journal (acteur_id, action, ressource) VALUES ($1, $2, $3)', [acteurId, action, ressource]);
