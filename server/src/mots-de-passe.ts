import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export const motDePasse = z.string().min(8, '8 caractères minimum').max(128);

const deriver = (clair: string, sel: Buffer) => new Promise<Buffer>((ok, ko) =>
  scrypt(clair, sel, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, cle) => (e ? ko(e) : ok(cle))));

export async function hacherMotDePasse(clair: string): Promise<string> {
  const sel = randomBytes(16);
  return `${sel.toString('base64')}$${(await deriver(clair, sel)).toString('base64')}`;
}

/** Sans empreinte, le calcul a quand même lieu : la durée ne révèle pas si le compte existe. */
export async function motDePasseJuste(clair: string, empreinte: string | null | undefined): Promise<boolean> {
  const [sel, cle] = (empreinte ?? 'AAAAAAAAAAAAAAAAAAAAAA==$').split('$');
  const calculee = await deriver(clair, Buffer.from(sel, 'base64'));
  const attendue = Buffer.from(cle, 'base64');
  return attendue.length === calculee.length && timingSafeEqual(calculee, attendue);
}
