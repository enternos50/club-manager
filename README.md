# Club Manager

Jeu de carrière football en français (usage privé) : la profondeur d'un Football Manager avec la simplicité d'un Top Eleven.
Solo, multijoueur en ligne entre amis, mode « Créer mon club » et mode spectateur.

> ⚠️ Les effectifs sont ceux du **début de saison 2025-26** (base EA FC 26). Les transferts récents ne sont pas pris en compte.

## Avancement

| Étape | Contenu | État |
|---|---|---|
| 1 | Moteur de jeu solo complet + tests + simulation 20 saisons | ✅ terminé |
| 2 | Interface web solo (PC et mobile, installable, hors connexion) | ✅ terminé |
| 3 | Serveur multijoueur (Node + `ws`), sauvegardes JSON | ✅ première version |
| 4 | Scripts de lancement, tunnel Cloudflare, dépôt GitHub privé, Render | à faire |

## Prérequis

- Node.js 20 ou plus (testé avec Node 24)

## Jouer

À lancer depuis le dossier du projet (la première fois : `npm install`) :

```powershell
npm run jouer
```
Construit le jeu et l'ouvre dans le navigateur (http://localhost:4173). Le jeu tourne entièrement dans le navigateur ;
les parties y sont enregistrées automatiquement (menu « Exporter » pour les copier ailleurs).

```powershell
npm run jouer:reseau
```
Pareil, mais accessible depuis un téléphone sur le même Wi-Fi (adresse « Network » affichée dans le terminal).
Sur téléphone, l'installation sur l'écran d'accueil et le jeu hors connexion demandent une adresse en HTTPS :
ce sera le cas une fois le jeu mis en ligne (étape 4).

```powershell
npm run serveur
```
Jeu en ligne à 2 à 4 : construit le jeu et lance le serveur (http://localhost:8080). Bouton « Jouer en ligne » :
un joueur crée la partie, les autres entrent son code. Le temps avance quand tous ont cliqué « Prêt » (l'hôte peut forcer).
Les parties sont gardées dans `saves/en-ligne/` ; on les reprend
avec le même code et le même nom (utile quand l'adresse du tunnel change). Pour jouer à distance, gratuitement et sans compte, avec
[cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) dans un second terminal,
puis donner l'adresse `https://….trycloudflare.com` affichée :

```powershell
cloudflared tunnel --url http://localhost:8080
```

```powershell
npm run web
```
Version de développement (rechargement automatique à chaque modification du code), sur http://localhost:5173.

## Commandes du moteur

```powershell
npm install
```

```powershell
npm test
```
Tests unitaires du moteur (~20 s).

```powershell
npm run test:long
```
Simulation de 20 saisons avec contrôles d'équilibre (~3 min).

```powershell
npm run demo
```
Une saison complète avec l'OM géré par un humain. Options : `-- --club paris-saint-germain --graine maGraine`.

```powershell
npm run sim -- --saisons 20 --graine 42 --blessures rares
```
Simulation longue avec rapport d'équilibre par saison, écrit dans `rapports/`.

```powershell
npm run data
```
Reconstruit `data/base-2025-26.json` à partir de `players_clean.json` (dépôt GitHub `BabaProMessi/fc26-players`, mis en cache dans `data/raw/`).

## Organisation

```
data/base-2025-26.json      base de départ : 276 clubs, 6 674 joueurs
tools/data/                 construction de la base (clubs, couleurs, stades, invités européens)
packages/engine/src/
  rng.ts, dates.ts          hasard déterministe (graine), calendrier (jour 0 = 1er juillet 2025)
  types.ts, reglages.ts     modèle de données et toutes les constantes d'équilibrage
  partie.ts, jeu.ts         création d'une partie, avancée jour par jour
  commandes.ts, vues.ts     actions d'un manager humain, vues filtrées (ce qu'un manager a le droit de voir)
  match/                    moteur de match (Poisson, énergie, blessures, remplacements, prolongation, tirs au but)
  competitions/             championnats, coupes nationales, coupes d'Europe (format à 36), barrages
  joueurs/                  progression, potentiel caché, blessures, recrutement, retraites, jeunes
  marche/                   valeur, négociation, offres, prêts, IA du mercato
  club/                     composition, finances, installations, board et objectifs
  simulation/cotes.ts       cotes de titre / top 4 / relégation
  outils/                   CLI de simulation et de démo, indicateurs d'équilibre
  interface.ts              aides pour l'interface (cotes avant match, décisions en attente, finances)
packages/engine/test/       tests unitaires ; test/long/ pour la simulation 20 saisons
packages/web/               interface (Vite + Preact) : le moteur tourne dans le navigateur
  src/jeu/session.ts        partie en cours, bouton « Continuer », sauvegarde automatique
  src/jeu/sauvegarde.ts     sauvegardes IndexedDB compressées, export / import (.cmsave)
  src/ecrans/               accueil, nouvelle partie, tableau de bord, effectif, joueur, tactique, calendrier,
                            match en direct, compétitions, mercato, club, actualités
  sw-modele.js              service worker (hors connexion), complété à la construction par vite.config.ts
tools/icones.ts             génère les icônes PNG de l'application
```

Le moteur est pur et déterministe : même graine + mêmes commandes = même partie. L'état complet (`EtatJeu`) est du JSON
(`serialiser` / `deserialiser`), ce qui servira aux sauvegardes et au serveur multijoueur.
