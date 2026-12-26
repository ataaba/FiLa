import type { Categorie, Collecte, Fiche, Horaire, Signalement, Utilisateur, Zone } from '../types';

// Données de démonstration fictives (cahier des charges, section 9).

export const categories: Categorie[] = [
  { id: 'c-alim', nom: 'Alimentation', parentId: null, actif: true, ordre: 1 },
  { id: 'c-alim-boul', nom: 'Boulangerie', parentId: 'c-alim', actif: true, ordre: 1 },
  { id: 'c-alim-epi', nom: 'Épicerie', parentId: 'c-alim', actif: true, ordre: 2 },
  { id: 'c-art', nom: 'Artisanat', parentId: null, actif: true, ordre: 2 },
  { id: 'c-art-menu', nom: 'Menuiserie', parentId: 'c-art', actif: true, ordre: 1 },
  { id: 'c-art-couture', nom: 'Couture', parentId: 'c-art', actif: true, ordre: 2 },
  { id: 'c-sante', nom: 'Santé', parentId: null, actif: true, ordre: 3 },
  { id: 'c-sante-pharm', nom: 'Pharmacie', parentId: 'c-sante', actif: true, ordre: 1 },
  { id: 'c-autre', nom: 'Services divers', parentId: null, actif: false, ordre: 4 },
];

export const zones: Zone[] = [
  { id: 'z-sn', nom: 'Sénégal', type: 'pays', parentId: null, variantes: ['Senegal'] },
  { id: 'z-dkr', nom: 'Dakar', type: 'region', parentId: 'z-sn', variantes: ['Dakar-Ville'] },
  { id: 'z-plat', nom: 'Plateau', type: 'commune', parentId: 'z-dkr', variantes: ['Le Plateau'], repere: 'Près de la place de l’Indépendance' },
  { id: 'z-med', nom: 'Médina', type: 'quartier', parentId: 'z-plat', variantes: ['Medina'], repere: 'Derrière la mosquée' },
  { id: 'z-parc', nom: 'Parcelles Assainies', type: 'commune', parentId: 'z-dkr', variantes: ['Parcelles'] },
  { id: 'z-thies', nom: 'Thiès', type: 'region', parentId: 'z-sn', variantes: ['Thies'] },
];

export const utilisateurs: Utilisateur[] = [
  { id: 'u-visit', nom: 'Visiteur', contact: '', role: 'visiteur', zonesIds: [] },
  { id: 'u-prest', nom: 'Awa Diop (boulangerie)', contact: '+221 77 000 00 01', role: 'prestataire', zonesIds: [] },
  { id: 'u-agent', nom: 'Moussa Ndiaye (agent)', contact: '+221 77 000 00 02', role: 'agent', zonesIds: ['z-plat', 'z-med'] },
  { id: 'u-admin', nom: 'Fatou Sow (admin)', contact: 'admin@fila.example', role: 'admin', zonesIds: [] },
];

const semaine = (ouvre: string, ferme: string): Horaire[] => [
  ...[0, 1, 2, 3, 4, 5].map((jour) => ({ jour, ferme: false, ouverture: ouvre, fermeture: ferme })),
  { jour: 6, ferme: true },
];

export const fiches: Fiche[] = [
  {
    id: 'f-1', nom: 'Boulangerie Ndiaga', categorieIds: ['c-alim', 'c-alim-boul'],
    description: 'Pain frais tous les matins, pâtisseries et commandes pour événements.',
    statut: 'publiee', responsableId: 'u-prest', zoneId: 'z-med', repere: 'Derrière la mosquée, rue 12',
    contacts: [
      { type: 'telephone', valeur: '+221 33 000 00 11', public: true },
      { type: 'whatsapp', valeur: '+221 77 000 00 11', public: true },
      { type: 'telephone', valeur: '+221 77 999 99 99', public: false },
    ],
    horaires: semaine('06:00', '20:00'), verifiee: true, dateConfirmation: '2026-11-30',
    photos: [], dateMaj: '2026-12-01',
  },
  {
    id: 'f-2', nom: 'Menuiserie Mame Diarra', categorieIds: ['c-art', 'c-art-menu'],
    description: 'Meubles sur mesure, portes et fenêtres. Devis gratuit.',
    statut: 'publiee', responsableId: null, zoneId: 'z-plat', repere: 'Atelier près du marché',
    contacts: [{ type: 'whatsapp', valeur: '+221 76 000 00 22', public: true }],
    horaires: semaine('08:00', '18:00'), verifiee: false, photos: [], creeeParAgentId: 'u-agent', dateMaj: '2026-12-03',
  },
  {
    id: 'f-3', nom: 'Pharmacie du Stade', categorieIds: ['c-sante', 'c-sante-pharm'],
    description: 'Pharmacie de quartier, garde le dimanche.',
    statut: 'publiee', responsableId: null, zoneId: 'z-parc', repere: 'Face au stade',
    contacts: [{ type: 'telephone', valeur: '+221 33 000 00 33', public: true }],
    horaires: semaine('08:30', '21:00'), verifiee: true, dateConfirmation: '2026-12-10', photos: [], dateMaj: '2026-12-10',
  },
  {
    id: 'f-4', nom: 'Couture Sokhna', categorieIds: ['c-art', 'c-art-couture'],
    description: 'Retouches et couture de boubous.',
    statut: 'soumise', responsableId: null, zoneId: 'z-plat', repere: 'Rue Carnot',
    contacts: [{ type: 'telephone', valeur: '+221 70 000 00 44', public: true }],
    horaires: semaine('09:00', '19:00'), verifiee: false, photos: [], creeeParAgentId: 'u-agent', dateMaj: '2026-12-18',
  },
];

export const collectes: Collecte[] = [
  {
    id: 'col-1', agentId: 'u-agent', brouillon: {
      nom: 'Couture Sokhna', categorieIds: ['c-art', 'c-art-couture'], description: 'Retouches et couture de boubous.',
      zoneId: 'z-plat', repere: 'Rue Carnot', contacts: [{ type: 'telephone', valeur: '+221 70 000 00 44', public: true }],
      horaires: semaine('09:00', '19:00'), photos: [],
    },
    consentement: { date: '2026-12-18', agentId: 'u-agent' }, statut: 'recu', dateSync: '2026-12-18',
  },
];

export const signalements: Signalement[] = [
  { id: 's-1', ficheId: 'f-3', motif: 'Les horaires du dimanche sont faux.', statut: 'ouvert', date: '2026-12-17' },
];
