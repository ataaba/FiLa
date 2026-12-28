# Conformité au cahier des charges v1.0, tests et limites

« Fait » désigne la partie serveur. L'interface ne l'utilise pas encore.

| Section | État | Reste |
|---|---|---|
| 3. Référentiels | Fait | |
| 4. Utilisateurs et droits | Fait | Permissions par rôle, retirables compte par compte |
| 5. Annuaire et fiches | Fait | Carte (interface) ; vidéos non recompressées |
| 6. Livreurs et demandes | Fait | |
| 6.3 Yobou Colis | Fait, essayé contre l'API réelle en local | Compte marchand et adresse de production ; expéditeur = FiLa |
| 7.1–7.2 Espace pro, devis, rendez-vous, avis | Fait | |
| 7.3 Offres | Fait | Paiement en ligne non géré |
| 7.4 Notifications | Fait côté application | Aucun fournisseur SMS ni courriel : rien ne part réellement |
| 8. Collecte et back-office | Fait | |
| 9. Architecture | Fait en partie | Stockage sur disque, pas encore de stockage d'objets externe |
| 10.1 API | Fait | |
| 10.2 Sécurité | Fait | HTTPS par le proxy ; ClamAV à brancher ; relecture juridique |
| 10.3 Exploitation | Fait en partie | Messages en français uniquement (pas de textes wolof) |
| 11. Livrables | Fait en partie | Guides utilisateurs, à écrire avec l'interface |

## Recette

Tests automatisés sur une base PostGIS réelle : `npm test`, 46 réussis.

| Scénario | Vérifié côté API |
|---|---|
| Recherche et filtres | oui |
| Fiche et contact | oui |
| Livreur | oui |
| Intégration logistique | oui : service simulé dans les tests, et essai manuel contre l'API Yobou Colis (envoi, nouvel essai, retour de statut) |
| Collecte hors ligne | envoi et nouvel essai ; le brouillon local relève de l'interface |
| Vérification et modération | oui |
| Rendez-vous | oui |
| Contrôle d'accès | oui |
| Abonnement | oui |
| Résilience et accessibilité | recherche sans GPS ; restauration essayée à la main ; accessibilité : interface |

Aucun scénario n'est validé de bout en bout sur mobile et ordinateur.

## Essai de charge (indicatif)

20 000 fiches, 10 requêtes simultanées, PC de développement, base dans Docker : médianes entre
150 et 700 ms selon le scénario et l'essai, 95e centile jusqu'à 1,6 s. Les mesures varient
beaucoup d'un essai à l'autre. Seuils à fixer avec ATAABA et à remesurer sur le serveur cible.

## Anomalies et limites connues

- Seuls le nom et les numéros comptent comme « modification sensible », pas l'adresse.
- Un compte sensible sans double authentification peut l'enrôler avec le seul code reçu.
- La limite de requêtes et les métriques ne sont pas partagées entre plusieurs instances.
