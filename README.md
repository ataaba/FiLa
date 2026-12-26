# FiLa : frontend (lot 1, MVP)

Application web responsive et installable (PWA) de l'annuaire FiLa, conforme au
cahier des charges v1.1 (lot 1). Réalisée par l'équipe ATAABA Expertise.

## Lancer le projet

```bash
npm install
npm run dev        # développement
npm run build      # build de production (dist/)
npm run preview    # tester le build
```

Compte de démonstration : cliquer sur « Connexion » puis un des comptes
démo (prestataire, agent, administrateur). Code de test : `123456`.

## Organisation

```
src/
  api/client.ts        Couche d'accès aux données (fictive pour l'instant)
  data/seed.ts         Données de démonstration fictives
  auth/AuthContext.tsx Session (identifiant stocké localement)
  lib/offline.ts       Brouillons de collecte hors ligne
  lib/format.ts        Liens tel:, WhatsApp, itinéraire, horaires, libellés
  components/          Mise en page, garde par rôle, formulaire de fiche…
  pages/               Accueil, annuaire, fiche, connexion, espace, admin…
public/
  sw.js                Service worker (cache des pages publiques)
  manifest.webmanifest Manifeste PWA
```

## Passer au vrai backend

Toutes les pages passent par `src/api/client.ts`. Pour brancher l'API REST
(section 8 du cahier des charges), remplacer le corps de chaque fonction
par un appel `fetch` vers l'API versionnée. Les signatures ne changent pas.

## Choix retenus (à valider)

- Stack : React, TypeScript, Vite, React Router. Pas de framework CSS (poids
  minimal pour smartphone d'entrée de gamme). Bundle JS d'environ 93 Ko gzip.
- Hors ligne : limité à la collecte terrain de l'agent (cahier des charges 6.5).
  Les modifications des prestataires exigent la connexion.
- Synchronisation : les brouillons sont renvoyés à la reconnexion. Résolution
  des conflits détaillée reportée (lot 2).
- Droits : contrôle d'interface uniquement. Le contrôle réel doit être fait par
  le serveur à chaque requête.

## Restes à faire (hors périmètre de cette première version)

- Téléversement des photos (limite proposée : 5 par fiche) et compression.
- Revendication d'une fiche (fonction présente, interface à ajouter).
- Carte (facultative au lot 1).
- Journal détaillé des décisions et recette sur appareil d'entrée de gamme.
