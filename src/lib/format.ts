import { zones, categories } from '../data/seed';
import type { Contact, Fiche } from '../types';

export const nomZone = (id: string) => zones.find((z) => z.id === id)?.nom ?? '—';
export const nomCategorie = (id: string) => categories.find((c) => c.id === id)?.nom ?? '—';

export const libelleStatut: Record<Fiche['statut'], string> = {
  brouillon: 'Brouillon',
  soumise: 'En validation',
  a_corriger: 'À corriger',
  publiee: 'Publiée',
  suspendue: 'Suspendue',
  archivee: 'Archivée',
};

/** Chiffres seulement, pour les liens wa.me et tel:. */
export const chiffres = (valeur: string) => valeur.replace(/\D/g, '');

export const lienWhatsApp = (valeur: string) => `https://wa.me/${chiffres(valeur)}`;
export const lienAppel = (valeur: string) => `tel:+${chiffres(valeur)}`;

export function lienItineraire(f: Fiche): string {
  const cible = f.gps ? `${f.gps.lat},${f.gps.lng}` : `${f.repere}, ${nomZone(f.zoneId)}, Sénégal`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(cible)}`;
}

/** Seuls les contacts marqués publics sont affichés aux visiteurs. */
export const contactsPublics = (contacts: Contact[]) => contacts.filter((c) => c.public);

export const libelleContact: Record<Contact['type'], string> = {
  telephone: 'Téléphone',
  whatsapp: 'WhatsApp',
  courriel: 'Courriel',
  web: 'Site web',
};

export const jours = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

export const dateFr = (iso?: string) =>
  iso ? new Date(iso + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';

/** Message lisible pour une erreur, en français. */
export const messageErreur = (e: unknown) => (e instanceof Error ? e.message : 'Une erreur est survenue.');
