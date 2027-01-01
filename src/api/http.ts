/* Appels à l'API : session, erreurs et mode hors ligne sont traités ici, une seule fois. */

const BASE = String(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
const PREFIXE = '/api/v1';
const CLE_JETON = 'fila.jeton';

/** Émis quand le serveur ne reconnaît plus la session. */
export const SESSION_EXPIREE = 'fila:session-expiree';

export class HorsLigneError extends Error {
  constructor() {
    super('Pas de connexion. Vérifiez votre réseau puis réessayez.');
  }
}

/** Refus du serveur. Se fier à `code` ; `message` est déjà en français. */
export class ErreurApi extends Error {
  statut: number;
  code: string;
  constructor(statut: number, code: string, message: string) {
    super(message);
    this.statut = statut;
    this.code = code;
  }
}

export const lireJeton = () => localStorage.getItem(CLE_JETON);
export const ecrireJeton = (jeton: string | null) => {
  if (jeton) localStorage.setItem(CLE_JETON, jeton);
  else localStorage.removeItem(CLE_JETON);
};

type Valeur = string | number | boolean | null | undefined;
export interface Options {
  corps?: unknown;
  fichier?: File;
  params?: Record<string, Valeur>;
  /** Appel sans jeton : la réponse est la même pour tous et peut être gardée hors ligne. */
  anonyme?: boolean;
}

/** Adresse complète d'un média renvoyé par l'API (« /api/v1/media/… »). */
export const urlMedia = (chemin: string) => (chemin.startsWith('/api/') ? BASE + chemin : chemin);

async function envoyer(methode: string, chemin: string, o: Options = {}): Promise<Response> {
  const requete = new URLSearchParams();
  for (const [cle, v] of Object.entries(o.params ?? {})) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    requete.set(cle, v === true ? '1' : String(v));
  }
  const url = `${BASE}${chemin.startsWith('/api/') ? chemin : PREFIXE + chemin}${requete.size ? `?${requete}` : ''}`;
  const jeton = o.anonyme ? null : lireJeton();
  const entetes: Record<string, string> = {};
  if (jeton) entetes.authorization = `Bearer ${jeton}`;
  let body: BodyInit | undefined;
  if (o.fichier) {
    const f = new FormData();
    f.append('fichier', o.fichier);
    body = f;
  } else if (o.corps !== undefined) {
    entetes['content-type'] = 'application/json';
    body = JSON.stringify(o.corps);
  }

  let r: Response;
  try {
    r = await fetch(url, { method: methode, headers: entetes, body });
  } catch {
    throw new HorsLigneError();
  }
  if (r.ok) return r;
  const lu = (await r.json().catch(() => null)) as { erreur?: { code: string; message: string } } | null;
  const code = lu?.erreur?.code ?? 'service_indisponible';
  if (code === 'non_authentifie' && jeton && jeton === lireJeton()) window.dispatchEvent(new Event(SESSION_EXPIREE));
  throw new ErreurApi(r.status, code, lu?.erreur?.message ?? 'Le service ne répond pas. Réessayez dans un instant.');
}

async function json<T>(methode: string, chemin: string, o?: Options): Promise<T> {
  const r = await envoyer(methode, chemin, o);
  return (r.status === 204 ? undefined : await r.json()) as T;
}

export const lire = <T>(chemin: string, params?: Options['params']) => json<T>('GET', chemin, { params });
export const lirePublic = <T>(chemin: string, params?: Options['params']) => json<T>('GET', chemin, { params, anonyme: true });
export const poster = <T>(chemin: string, corps?: unknown) => json<T>('POST', chemin, { corps });
export const remplacer = <T>(chemin: string, corps?: unknown) => json<T>('PUT', chemin, { corps });
export const modifier = <T>(chemin: string, corps?: unknown) => json<T>('PATCH', chemin, { corps });
export const supprimer = <T>(chemin: string) => json<T>('DELETE', chemin);
export const televerser = <T>(chemin: string, fichier: File, params?: Options['params']) => json<T>('POST', chemin, { fichier, params });

/** Contenu protégé (justificatif, média en attente) : une balise <img> n'enverrait pas le jeton. */
export const lireBlob = async (chemin: string) => (await envoyer('GET', chemin)).blob();

export async function telecharger(chemin: string, nom: string, params?: Options['params']) {
  enregistrerFichier(await (await envoyer('GET', chemin, { params })).blob(), nom);
}

export function enregistrerFichier(contenu: Blob, nom: string) {
  const url = URL.createObjectURL(contenu);
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
