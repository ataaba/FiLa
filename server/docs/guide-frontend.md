# Brancher l'interface sur l'API

Le frontend (racine du dépôt) utilise encore des données fictives : `src/api/client.ts`. C'est le fichier à
réécrire avec de vrais appels.

## Démarrer le backend

Prérequis : Node 22 et Docker.

```bash
cd server
cp .env.example .env
docker compose up -d --wait
npm install
npm run migrate
npm run seed
npm run dev          # http://localhost:3333
```

- Documentation interactive de toutes les routes : http://localhost:3333/api/v1/docs (contrat : [openapi.json](openapi.json)).
- Dans `server/.env`, mettre `CORS_ORIGINS=http://localhost:5173` (adresse du serveur Vite).
- En développement, le code de confirmation des comptes de démonstration est `123456` (voir [README](../README.md)).

## Règles communes

- Préfixe `/api/v1`. Session : en-tête `Authorization: Bearer <jeton>`. Ne pas envoyer `content-type: application/json` sans corps.
- Identifiants UUID. Listes paginées : `page`, `parPage` (50 au plus).
- Erreurs : `{ "erreur": { "code", "message" } }`. Se fier à `code` ; `message` est en français.

| Code | Que faire dans l'interface |
|---|---|
| `non_authentifie` (401) | revenir à la connexion |
| `totp_requis` (401) | demander le code de l'application d'authentification, renvoyer avec `totp` |
| `identifiants_incorrects`, `compte_bloque` | afficher le message |
| `offre_insuffisante` (402) | proposer les offres |
| `authentification_renforcee` (403) | faire activer la double authentification |
| `trop_de_requetes` (429) | demander de patienter |

## Comptes (pas de fournisseur SMS)

| Écran | Appel |
|---|---|
| Inscription | `POST /auth/register` `{ contact, motDePasse, nom }` → `jeton` et `confirmation { code, lienWhatsapp }` |
| Connexion | `POST /auth/login` `{ contact, motDePasse, totp? }` |
| Code reçu par courriel ou remis par l'équipe, mot de passe oublié | `POST /auth/verify` `{ contact, code, motDePasse? }` |
| Changer de mot de passe | `PUT /me/password` `{ actuel, nouveau }` |
| Profil, langue (`fr`, `wo`) | `GET /auth/me`, `PATCH /me` |

Après l'inscription, afficher le bouton WhatsApp (`lienWhatsapp`). Tant que l'équipe n'a pas confirmé le compte,
revendiquer une fiche, rejoindre une organisation et payer une offre sont refusés. `request-code` répond 503
quand aucun envoi n'est configuré : proposer alors le mot de passe.

Le back-office doit permettre : confirmer un compte (`POST /admin/users/:id/confirm-contact`) et remettre un code
(`POST /admin/users/:id/access-code`).

## Correspondance avec `client.ts`

| Fonction actuelle | API |
|---|---|
| `demanderCode`, `verifierCode`, `connecterParRole` | voir « Comptes » ; supprimer la connexion par rôle |
| `listerCategories`, `listerZones` | `GET /categories`, `GET /locations` |
| `sauverCategorie` | `POST /categories`, `PATCH /categories/:id` |
| `rechercher` | `GET /search` → `{ items, sponsorises, total, page, parPage, suggestions }` |
| `getFiche` | `GET /listings/:id` |
| `signalerFiche` | `POST /listings/:id/reports` `{ motif }` |
| `mesFiches` | `GET /me/listings` |
| `sauverFiche` | `POST /listings`, `PUT /listings/:id` (`soumettre`, `version`) |
| `revendiquerFiche` | `POST /listings/:id/claim` `{ message }` |
| `envoyerCollecte`, `mesCollectes` | `POST /collections` `{ cleClient, consentementDate, fiche }`, `GET /collections` |

Le serveur compte neuf rôles (l'interface en prévoit quatre) ; un nouveau compte est « utilisateur ».

## Écrans qui n'existent pas encore

Demandes, devis et rendez-vous (`/requests`), livreurs (`/couriers`), avis (`/reviews`), favoris, notifications,
photos et vidéos (`/listings/:id/media`, envoi `multipart/form-data`), offres et paiement
(`/offers`, `/me/subscriptions/checkout`, puis page de retour `/paiement?reference=…` qui appelle
`/me/payments/:reference`), textes légaux (`/legal/:document`), terrain et back-office (`/admin/...`).

## Défauts connus de l'interface actuelle

- Écran blanc hors ligne : `rechercher` et `getFiche` lèvent une erreur immédiate au lieu de rendre une promesse rejetée.
- « Enregistrer le brouillon » (agent) synchronise le brouillon automatiquement.
- Modifier une fiche publiée la dépublie (l'API ne renvoie en validation que pour le nom ou un numéro).
- `revendiquerFiche` efface le responsable de la fiche.
