import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { AwsClient } from 'aws4fetch';
import sharp from 'sharp';
import type { Config } from './config.js';
import { indisponible, invalide } from './errors.js';

/* Stockage des fichiers : service compatible S3 si S3_ENDPOINT est défini, sinon disque local. */
async function objet(s3: NonNullable<Config['s3']>, methode: 'GET' | 'PUT' | 'DELETE', fichier: string, corps?: Buffer) {
  const client = new AwsClient({ accessKeyId: s3.cle, secretAccessKey: s3.secret, region: s3.region, service: 's3' });
  const r = await client.fetch(`${s3.url.replace(/\/$/, '')}/${s3.seau}/${fichier}`, {
    method: methode, body: corps && new Uint8Array(corps), signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`Stockage d’objets : ${r.status}`);
  return r;
}

export async function enregistrer(config: Config, contenu: Buffer, extension: string) {
  const fichier = `${randomUUID()}.${extension}`;
  if (config.s3) {
    await objet(config.s3, 'PUT', fichier, contenu);
  } else {
    await mkdir(config.dossierMedias, { recursive: true });
    await writeFile(join(config.dossierMedias, fichier), contenu);
  }
  return fichier;
}

export async function lireFlux(config: Config, fichier: string): Promise<Readable> {
  if (!config.s3) return createReadStream(join(config.dossierMedias, fichier));
  return Readable.fromWeb((await objet(config.s3, 'GET', fichier)).body as Parameters<typeof Readable.fromWeb>[0]);
}

export async function effacer(config: Config, fichier: string): Promise<void> {
  const fait = config.s3 ? objet(config.s3, 'DELETE', fichier) : unlink(join(config.dossierMedias, fichier));
  await fait.catch(() => undefined);
}

/* Les vidéos sont réencodées une à une pour ne pas saturer le serveur. */
let file: Promise<unknown> = Promise.resolve();

function compresser(ffmpeg: string, brut: Buffer): Promise<Buffer> {
  const travail = file.then(async () => {
    const dossier = await mkdtemp(join(tmpdir(), 'fila-video-'));
    try {
      const entree = join(dossier, 'entree.mp4');
      const sortie = join(dossier, 'sortie.mp4');
      await writeFile(entree, brut);
      await new Promise<void>((ok, ko) => {
        // Format d'entrée imposé et accès limité aux fichiers ; les métadonnées (position comprise) sont retirées.
        const p = spawn(ffmpeg, [
          '-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-i', entree,
          '-map', '0:v:0', '-map', '0:a:0?', '-t', '120',
          '-vf', 'scale=1280:1280:force_original_aspect_ratio=decrease:force_divisible_by=2',
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k',
          '-map_metadata', '-1', '-movflags', '+faststart', sortie,
        ], { stdio: 'ignore', timeout: 90_000 });
        p.on('error', () => ko(indisponible('La compression vidéo est indisponible.')));
        p.on('close', (code) => (code === 0 ? ok() : ko(invalide('Vidéo illisible ou trop longue à traiter.'))));
      });
      return await readFile(sortie);
    } finally {
      await rm(dossier, { recursive: true, force: true });
    }
  });
  file = travail.catch(() => undefined);
  return travail;
}

const Mo = 1024 * 1024;

/**
 * Contrôle le contenu réel du fichier (jamais le nom ni le type annoncé).
 * Les images sont réduites et recompressées, ce qui retire les métadonnées, position GPS comprise.
 */
export async function preparer(config: Config, brut: Buffer, admis: ('image' | 'video' | 'pdf')[]) {
  const debut = brut.subarray(0, 12);
  const pdf = debut.subarray(0, 5).toString() === '%PDF-';
  const video = debut.subarray(4, 8).toString() === 'ftyp' && !/heic|heix|avif|mif1/.test(debut.subarray(8, 12).toString());
  if (pdf) {
    if (!admis.includes('pdf') || brut.length > 5 * Mo) throw invalide('PDF non accepté ici, ou supérieur à 5 Mo.');
    return { contenu: brut, mime: 'application/pdf', extension: 'pdf' };
  }
  if (video) {
    if (!admis.includes('video') || brut.length > 20 * Mo) throw invalide('Vidéo non acceptée ici, ou supérieure à 20 Mo.');
    const contenu = config.ffmpeg ? await compresser(config.ffmpeg, brut) : brut;
    return { contenu, mime: 'video/mp4', extension: 'mp4' };
  }
  if (brut.length > 8 * Mo) throw invalide('Image supérieure à 8 Mo.');
  try {
    const image = sharp(brut, { limitInputPixels: 40_000_000 });
    const { format } = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(format ?? '')) throw new Error('format');
    const contenu = await image.rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 75 }).toBuffer();
    return { contenu, mime: 'image/webp', extension: 'webp' };
  } catch {
    throw invalide('Fichier non reconnu : JPEG, PNG ou WebP attendu.');
  }
}
