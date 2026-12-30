import type { Config } from './config.js';

/*
 * Textes légaux de base, établis d'après la loi sénégalaise n° 2008-12.
 * Ils décrivent ce que fait réellement le code : toute modification des traitements ou des durées
 * (src/taches.ts) doit être reportée ici. À faire relire par un juriste avant la mise en ligne.
 */
export const VERSION_LEGALE = '2026-12-30';

export function documentsLegaux(config: Config) {
  const { courriel, telephone, adresse } = config.contact;
  const contact = `${courriel}, ${telephone}, ${adresse}`;
  return {
    'mentions-legales': {
      titre: 'Mentions légales',
      sections: [
        ['Éditeur', `FiLa est un service édité par ATAABA Expertise. Contact : ${contact}.`],
        ['Directeur de la publication', 'Amadou Bamba CISS'],
        ['Hébergeur', 'L’hébergeur sera indiqué à la mise en ligne.'],
        ['Propriété intellectuelle', 'La marque, le logo et l’interface FiLa appartiennent à ATAABA Expertise. Les contenus publiés sur une fiche restent la propriété de leurs auteurs, qui en autorisent l’affichage sur FiLa.'],
      ],
    },
    confidentialite: {
      titre: 'Politique de confidentialité',
      sections: [
        ['Responsable du traitement', `ATAABA Expertise. Contact : ${contact}.`],
        ['Données collectées', 'Compte : nom, téléphone ou courriel, rôle. Fiche professionnelle : nom commercial, activité, localisation, horaires, contacts choisis, photos. Collecte sur le terrain : mêmes informations, avec la date du consentement et l’agent. Usage : demandes de devis, de rendez-vous et de livraison, avis, favoris, signalements. Mesure d’audience : consultations et clics, sans identifier le visiteur. La consultation de l’annuaire ne demande aucun compte.'],
        ['À quoi elles servent', 'Faire fonctionner l’annuaire et la mise en relation, vérifier les fiches, prévenir les abus, et vous envoyer les messages liés au service. Les messages promotionnels ne sont envoyés qu’avec votre accord. Vos données ne sont pas vendues.'],
        ['Ce qui est public', 'Seuls les contacts que le professionnel choisit d’afficher sont publics. L’adresse personnelle d’un intervenant à domicile et la position d’un livreur indépendant ne sont jamais publiées. Les demandes privées ne sont visibles que du demandeur et du professionnel concerné.'],
        ['Destinataires', 'Le professionnel que vous contactez, les personnes habilitées de FiLa, l’hébergeur et, le cas échéant, le prestataire d’envoi des messages. La confirmation et la récupération d’un compte peuvent passer par WhatsApp. Les paiements sont traités par Dexpay : FiLa ne voit ni ne conserve vos moyens de paiement.'],
        ['Durées de conservation', 'Codes et sessions expirés : supprimés chaque jour. Notifications : 6 mois. Contenu des demandes terminées : 12 mois. Justificatifs de revendication : 12 mois après la décision. Contenu des fichiers importés : 3 mois. Prospects commerciaux sans suite et journal d’administration : 3 ans. Mesures d’audience : 13 mois. Paiements : 10 ans (obligations comptables). Fiches et avis publiés : tant qu’ils sont en ligne.'],
        ['Sécurité', 'Échanges chiffrés (HTTPS), mots de passe et codes de connexion non lisibles en base, droits contrôlés par rôle, double authentification des comptes sensibles, journal des actions d’administration, sauvegardes chiffrées.'],
        ['Vos droits', `Accès, rectification, opposition et suppression, conformément à la loi sénégalaise n° 2008-12. Depuis votre compte, vous pouvez télécharger vos données et supprimer le compte ; sinon écrivez à : ${contact}. Vous pouvez saisir la Commission de Protection des Données Personnelles (CDP).`],
        ['Stockage sur votre appareil', 'FiLa n’utilise pas de cookie publicitaire ni de mesure d’audience tierce. L’application garde seulement ce qui sert à rester connecté, les pages consultées hors ligne et les brouillons de collecte.'],
      ],
    },
    cgu: {
      titre: 'Conditions générales d’utilisation',
      sections: [
        ['Objet', 'FiLa est un annuaire et un service de mise en relation. La prestation, son prix et son exécution relèvent du professionnel choisi ; ATAABA Expertise n’est pas partie à ce contrat.'],
        ['Comptes', 'La consultation est libre. Un compte, dont le numéro ou le courriel est confirmé, est nécessaire pour gérer une fiche, publier un avis, garder des favoris ou suivre une demande. Vous êtes responsable de l’usage de votre compte.'],
        ['Fiches', 'Les informations doivent être exactes et à jour, et publiées avec l’accord de la personne concernée. Une fiche est contrôlée avant publication. La mention « vérifiée » ne garantit pas la qualité des prestations.'],
        ['Avis et contenus', 'Les avis reflètent une expérience réelle. Sont interdits : contenus illicites, injurieux, trompeurs, publicitaires non signalés ou portant atteinte aux droits d’autrui. La modération motive ses décisions ; un recours est possible.'],
        ['Offres', 'Le référencement de base est gratuit. Les offres payantes précisent leurs droits et leur durée ; elles se règlent en ligne par Dexpay ou auprès de l’équipe, sans renouvellement automatique. Reprendre la même offre prolonge sa durée ; en choisir une autre remplace immédiatement la précédente ; les mises en avant sont signalées comme telles. La fin d’une offre ne supprime pas vos données.'],
        ['Suspension', 'Un compte ou une fiche peut être suspendu en cas de fraude ou de non-respect de ces conditions.'],
        ['Droit applicable', `Droit sénégalais. Réclamations : ${contact}.`],
      ],
    },
  };
}
