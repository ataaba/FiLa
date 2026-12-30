import nodemailer from 'nodemailer';
import type { Config } from '../config.js';

/** Sans fournisseur en production, rien ne peut partir vers ce contact. En développement : console. */
export const peutEnvoyer = (config: Config, contact: string) =>
  !config.production || (contact.includes('@') ? !!config.smtpUrl : !!config.sms);

export const lienWhatsapp = (numero: string, texte: string) =>
  `https://wa.me/${numero.replace(/\D/g, '')}?text=${encodeURIComponent(texte)}`;

/** Envoie un message à un courriel ou à un numéro de téléphone. */
export type Expediteur = (contact: string, titre: string, corps: string) => Promise<void>;

export function creerExpediteur(config: Config): Expediteur {
  const smtp = config.smtpUrl ? nodemailer.createTransport(config.smtpUrl) : null;
  return async (contact, titre, corps) => {
    if (contact.includes('@')) {
      if (smtp) return void (await smtp.sendMail({ from: config.courrielExpediteur, to: contact, subject: titre, text: corps }));
    } else if (config.sms) {
      // Passerelle SMS générique : POST JSON { to, message } avec jeton porteur.
      const r = await fetch(config.sms.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${config.sms.jeton}` },
        body: JSON.stringify({ to: contact, message: `${titre} : ${corps}` }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) throw new Error(`Passerelle SMS : ${r.status}`);
      return;
    }
    if (config.production) throw new Error('Canal d’envoi non configuré.');
    console.log(`[DEV] Message pour ${contact} : ${titre} — ${corps}`);
  };
}
