import { connect } from 'node:net';
import type { Config } from './config.js';
import { indisponible, invalide } from './errors.js';

/** Analyse par ClamAV (protocole INSTREAM) si CLAMAV_HOST est défini. Antivirus injoignable : le fichier est refusé. */
export async function analyser(config: Config, contenu: Buffer): Promise<void> {
  if (!config.antivirus) return;
  const { hote, port } = config.antivirus;
  const reponse = await new Promise<string>((ok, ko) => {
    let recu = '';
    const s = connect(port, hote, () => {
      const taille = Buffer.alloc(4);
      taille.writeUInt32BE(contenu.length);
      s.write('zINSTREAM\0');
      s.write(taille);
      s.write(contenu);
      s.write(Buffer.alloc(4));
    });
    s.setTimeout(15_000, () => s.destroy(new Error('délai dépassé')));
    s.on('data', (d) => (recu += d.toString()));
    s.on('end', () => ok(recu));
    s.on('error', ko);
  }).catch(() => { throw indisponible('Analyse antivirus indisponible. Réessayez plus tard.'); });
  if (/FOUND/.test(reponse)) throw invalide('Fichier refusé par l’antivirus.');
  if (!/\bOK\b/.test(reponse)) throw indisponible('Analyse antivirus impossible.');
}
