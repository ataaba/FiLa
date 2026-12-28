import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { invalide } from './errors.js';

/* Stockage d'objets sur disque. Pour un service S3, remplacer ces trois fonctions. */
export async function enregistrer(dossier: string, contenu: Buffer, extension: string) {
  const fichier = `${randomUUID()}.${extension}`;
  await mkdir(dossier, { recursive: true });
  await writeFile(join(dossier, fichier), contenu);
  return fichier;
}
export const lireFlux = (dossier: string, fichier: string) => createReadStream(join(dossier, fichier));
export const effacer = (dossier: string, fichier: string) => unlink(join(dossier, fichier)).catch(() => undefined);

const Mo = 1024 * 1024;

/**
 * Contrôle le contenu réel du fichier (jamais le nom ni le type annoncé).
 * Les images sont réduites et recompressées, ce qui retire les métadonnées, position GPS comprise.
 */
export async function preparer(brut: Buffer, admis: ('image' | 'video' | 'pdf')[]) {
  const debut = brut.subarray(0, 12);
  const pdf = debut.subarray(0, 5).toString() === '%PDF-';
  const video = debut.subarray(4, 8).toString() === 'ftyp' && !/heic|heix|avif|mif1/.test(debut.subarray(8, 12).toString());
  if (pdf) {
    if (!admis.includes('pdf') || brut.length > 5 * Mo) throw invalide('PDF non accepté ici, ou supérieur à 5 Mo.');
    return { contenu: brut, mime: 'application/pdf', extension: 'pdf' };
  }
  if (video) {
    if (!admis.includes('video') || brut.length > 20 * Mo) throw invalide('Vidéo non acceptée ici, ou supérieure à 20 Mo.');
    return { contenu: brut, mime: 'video/mp4', extension: 'mp4' };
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
