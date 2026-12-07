# Club Manager

Jeu de carrière football en français (usage privé) : la profondeur d'un Football Manager avec la simplicité d'un Top Eleven.
Solo, multijoueur en ligne entre amis, mode « Créer mon club » et mode spectateur.

> ⚠️ Les effectifs sont ceux du **début de saison 2025-26** (base EA FC 26). Les transferts récents ne sont pas pris en compte.

## Avancement

| Étape | Contenu | État |
|---|---|---|
| 1 | Moteur de jeu solo complet + tests + simulation 20 saisons | ✅ terminé |
| 2 | Interface web solo (PC et mobile, PWA) | à faire |
| 3 | Serveur multijoueur (Node + `ws`), sauvegardes JSON | à faire |
| 4 | Scripts de lancement, tunnel Cloudflare, dépôt GitHub privé, Render | à faire |

## Prérequis

- Node.js 20 ou plus (testé avec Node 24)

## Commandes

À lancer depuis le dossier du projet :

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
  match/                    moteur de match (Poisson, énergie, cartons, blessures, prolongation, tirs au but)
  competitions/             championnats, coupes nationales, coupes d'Europe (format à 36), barrages
  joueurs/                  progression, potentiel caché, blessures, recrutement, retraites, jeunes
  marche/                   valeur, négociation, offres, prêts, IA du mercato
  club/                     composition, finances, installations, board et objectifs
  simulation/cotes.ts       cotes de titre / top 4 / relégation
  outils/                   CLI de simulation et de démo, indicateurs d'équilibre
packages/engine/test/       tests unitaires ; test/long/ pour la simulation 20 saisons
```

Le moteur est pur et déterministe : même graine + mêmes commandes = même partie. L'état complet (`EtatJeu`) est du JSON
(`serialiser` / `deserialiser`), ce qui servira aux sauvegardes et au serveur multijoueur.
