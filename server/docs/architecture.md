# Architecture, données et droits

## Organisation

Un service HTTP unique, découpé en modules, devant PostgreSQL/PostGIS et un stockage de fichiers.

```
src/routes/       comptes, referentiels, annuaire, espace, livreurs, demandes,
                  social, medias, offres, terrain, admin, echanges, integrations
src/integrations/ expediteur (SMTP, SMS), yobou
src/              auth, droits, fiches, notifications, offres, stockage, taches
migrations/       schéma SQL, appliqué dans l'ordre par `npm run migrate`
```

Choix : SQL direct avec paramètres (pas d'ORM), validation Zod à l'entrée, transactions pour
toute écriture multiple, et contraintes en base pour les invariants (rendez-vous, avis unique,
collecte sans doublon). Les tâches périodiques tournent dans le même processus : envoi des
messages toutes les 15 s, entretien quotidien.

## Modèle de données

| Domaine | Tables |
|---|---|
| Comptes | `utilisateurs`, `sessions`, `codes_confirmation`, `organisations`, `membres` |
| Référentiels | `categories`, `zones` |
| Fiches | `fiches`, `fiche_categories`, `fiche_zones`, `contacts`, `contenus`, `medias` |
| Livreurs | `profils_livreur`, `livreur_zones` |
| Relation client | `demandes`, `demande_evenements`, `regles_rdv`, `avis`, `favoris`, `transferts` |
| Modération | `signalements`, `recours`, `revendications`, `decisions` |
| Terrain | `collectes`, `missions`, `utilisateur_zones` |
| Offres | `offres`, `abonnements`, `promotions`, `prospects` |
| Réglages | `parametres` : `fiches.confirmation_jours`, `annuaire.masquer_apres_jours`, `moderation.avis_a_priori` |
| Exploitation | `notifications`, `modeles_messages`, `parametres`, `journal`, `evenements`, `recherches_vides`, `imports`, `webhook_evenements` |

## Droits

Contrôlés sur le serveur à chaque requête (`src/droits.ts`). Le super administrateur peut retirer une
permission à un compte (`permissionsRetirees`), jamais en ajouter hors de son rôle.

| Permission | Superviseur | Commercial | Modérateur | Admin | Super admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Valider les fiches, fusionner | oui | | oui | oui | oui |
| Modérer avis, contenus, médias, signalements | | | oui | oui | oui |
| Superviser le terrain | oui | | | oui | oui |
| Prospects | | oui | | oui | oui |
| Rapports | oui | oui | | oui | oui |
| Référentiels, comptes, offres, import/export | | | | oui | oui |
| Rôles sensibles, paramètres, journal | | | | | oui |

La collecte est réservée aux agents, dans leurs zones. Sur une fiche, le responsable et le
propriétaire ou gestionnaire de l'organisation peuvent la modifier ; un collaborateur gère le
contenu, les demandes et les réponses. Une demande privée n'est visible que du demandeur et des
gestionnaires de la fiche, y compris vis-à-vis des administrateurs.

## Cycle d'une fiche

`brouillon → soumise → publiee`, avec `a_corriger`, `suspendue` et `archivee`. Seul un
vérificateur publie. Sur une fiche publiée, changer le nom ou un numéro la renvoie en
validation. Une fiche fusionnée redirige vers la fiche conservée : le lien partagé reste valable.

## Intégrations

- **SMS** : `POST SMS_URL` `{ to, message }` avec jeton porteur.
- **Courriel** : SMTP.
- **Yobou Colis** (contrat relevé dans son dépôt, `apps/api`) : FiLa a un compte **marchand** relié à une
  fiche client. `POST /auth/login`, puis `POST /portal/shipments` en livraison à domicile, avec
  `orderReference = FILA-<identifiant>` : un nouvel essai reçoit 409 et l'expédition existante, sans doublon.
  Le retour se fait sur `POST /api/v1/webhooks/yobou`, signé `x-yobou-signature: t=…,v1=…`
  (déclaration : `npm run yobou:webhook -- <URL publique>`).
  **Limite** : l'expéditeur enregistré est toujours le compte FiLa ; l'adresse d'enlèvement et le contact
  du demandeur figurent dans les consignes. Un expéditeur distinct demanderait une évolution de Yobou Colis.
- **Géocodage** : service compatible Nominatim (`GEOCODE_URL`) ; respecter ses conditions d'usage.
- **Stockage** : disque local (`src/stockage.ts`, trois fonctions à remplacer pour un service S3).
