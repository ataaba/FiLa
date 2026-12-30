# FiLa : API (backend)

API REST/JSON versionnée (`/api/v1`) sur PostgreSQL/PostGIS.
Node 22, TypeScript, Fastify, validation Zod, contrat OpenAPI généré.

## Lancer en développement

Prérequis : Node 22 et Docker.

```bash
cp .env.example .env
docker compose up -d --wait   # base locale sur le port 5433
npm install
npm run migrate
npm run seed                  # données fictives
npm run dev                   # http://localhost:3333
```

Documentation interactive : http://localhost:3333/api/v1/docs (hors production).
Sans SMTP ni passerelle SMS, les codes et messages s'affichent dans la console en développement ; en
production, on se connecte par mot de passe (voir [exploitation](docs/exploitation.md)).

| Compte de démonstration (code `123456`) | Profil |
|---|---|
| `+221770000001` | prestataire |
| `+221770000002` | agent de recensement |
| `+221770000003` | superviseur terrain |
| `+221770000004` | commercial |
| `+221770000005` | livreur |
| `+221770000006` | utilisateur inscrit |
| `moderation@fila.example` | modérateur |
| `admin@fila.example` | administrateur |
| `super@fila.example` | super administrateur |

## Commandes

| Commande | Rôle |
|---|---|
| `npm test` | tests d'intégration (recrée les bases `fila_test_*`) |
| `npm run typecheck` / `build` | vérification des types / compilation |
| `npm run charge` | essai de charge de la recherche |
| `npm run openapi` | rejoue les tests et écrit `docs/openapi.json` |
| `npm run seed -- --referentiel` | crée les 11 secteurs (utilisable en production) |
| `npm run super-admin -- <contact>` | premier super administrateur |

## Documentation

- [Guide pour brancher l'interface](docs/guide-frontend.md)
- [Architecture, données et droits](docs/architecture.md)
- [Exploitation : déploiement, sauvegarde, secrets](docs/exploitation.md)
- [Conformité au cahier des charges, tests et limites](docs/conformite.md)
- [Dépendances et licences](docs/dependances.md)
- [Contrat OpenAPI](docs/openapi.json)

## Brancher le frontend

Le frontend utilise encore `src/api/client.ts` (données fictives). Différences à prendre en compte :

- identifiants UUID ; `GET /categories` et `GET /locations` remplacent `data/seed.ts` ;
- session par jeton (`Authorization: Bearer …`) ;
- neuf rôles au lieu de quatre ; un nouveau compte est « utilisateur » ;
- collecte : `{ cleClient, consentementDate, fiche }` ;
- revendication : un message est demandé, la fiche n'est pas modifiée ;
- erreurs : `{ erreur: { code, message } }`.
