# FiLa : interface

Application web responsive et installable (PWA) de l'annuaire FiLa, reliée à l'API du dossier
`server/`. Réalisée par l'équipe ATAABA Expertise.

## Lancer le projet

1. Démarrer l'API : voir [server/README.md](server/README.md) (Node 22 et Docker).
2. Démarrer l'interface :

```bash
npm install
npm run dev        # développement, http://localhost:5173
npm run build      # version de production (dist/)
npm run preview    # essayer la version de production
```

En local, `/api` est redirigé vers `http://127.0.0.1:3333` (`vite.config.ts`). En production, si l'API
est à une autre adresse, renseigner `VITE_API_URL` (voir `.env.example`).

Les comptes de démonstration sont dans `server/README.md`. Pour s'en servir : « Mot de passe oublié, ou
code reçu », puis « Recevoir un code ».

## Organisation

```
src/
  api/http.ts          Appels HTTP, jeton de session, erreurs
  api/client.ts        Routes publiques et espaces connectés
  api/admin.ts         Routes du back-office
  types.ts             Types des réponses de l'API
  auth/                Session
  lib/droits.ts        Rôles et permissions (affichage seulement : le serveur contrôle)
  lib/offline.ts       Collectes gardées sur l'appareil
  lib/referentiels.tsx Catégories et zones, gardées pour le hors ligne
  components/          Éléments partagés
  pages/               Écrans ; gestion/ : une fiche ; admin/ : back-office
public/sw.js           Service worker
```

## À savoir

- Hors ligne : l'annuaire et les fiches déjà consultés, et la collecte terrain. Une collecte soumise part
  à la reconnexion ; un brouillon attend l'agent. Les réponses liées à un compte ne sont jamais mises en cache.
- Les écrans peu utilisés sont chargés à la demande. Le recensement reste dans le fichier principal pour
  s'ouvrir sans réseau.
- Une fiche publiée reste en ligne quand son responsable la modifie.
