# Suivi du travail (pour reprendre là où on s'est arrêté)

Dernière mise à jour : 2026-12-07.

## Fait et commité
- Étape 1 : moteur (b173f1c). Étape 2 : interface web solo (b74759e).
- Finitions : cartes, bustes, match 2D v1, corrections de playtest (36b610c).

## Demandes en cours (message de l'utilisateur après 36b610c)
1. Changer la tactique pendant le match doit changer le résultat (le résultat était calculé d'avance).
2. Le match 2D n'est pas fluide : s'inspirer de la vue 2D des matchs en carrière FIFA (petits points fluides).
3. Le jeu n'est pas beau, trop de texte à lire : le rendre plus « jeu vidéo » et intuitif, en s'inspirant de FIFA / Top Eleven
   (sans copier leurs visuels). Exemple donné : une offre de transfert reçue ne montrait que le nom et la valeur du joueur.

Choix retenus (options recommandées, l'utilisateur n'a pas répondu aux questions) :
- style de la maquette : fond bleu nuit, grandes tuiles colorées avec icônes, bouton jaune pour l'action principale,
  barre de menu en bas sur téléphone ;
- changements possibles à tout moment pendant le match (pause → tactique / remplacements → la suite est recalculée) ;
- 4 minutes par mi-temps, x1/x2/x4, bouton « Passer ».

## Avancement (non commité)
- [x] Offres de transfert : carte du joueur + jauge du prix par rapport à sa valeur + rôle (titulaire…), âge, saison, contrat
  (`packages/web/src/ecrans/mercato.tsx`, `CarteOffre`, `JaugePrix`, `FaitsJoueur` ; CSS « Offres » dans `style.css`).
- [x] Moteur : simulation minute par minute avec un tirage par minute (`match/simulation.ts`) ; `Match.interventions`
  (`types.ts`, type `Intervention`) ; ce qui précède une intervention reste identique. Test ajouté dans `test/match.test.ts`.
  `ordonnerOnze` (club/compo.ts) exporté avec `lignesDesTitulaires`.
- [x] Session web : copie de l'état la veille de notre match (`direct`), `intervenir(iv)` rejoue la journée avec le changement,
  `matchModifiable()` (`packages/web/src/jeu/session.ts`).
- [x] Scénario 2D : dispositions successives (`phases`, `onzeA(s, e, t)`) pour suivre les changements de formation
  (`packages/web/src/match2d/scenario.ts`).
- [x] `match2d/Match2D.tsx` réécrit : mouvement fluide (vitesse/accélération limitées), score façon télé, barre de domination, puces d'événements, « BUT ! », panneau Tactique (fenêtre centrée) → `intervenir`. `ecrans/match.tsx` : en direct, la 2D seule ; récapitulatif après. Testé dans le navigateur (remplacement + 4-3-3 offensif à la 4e : appliqué, suite recalculée).
  À savoir : après une intervention, plus de changements automatiques pour notre club (le joueur gère lui-même).
- [x] `npm run test:long` passe avec la simulation minute par minute.
- [x] Bureau (`ecrans/tableau.tsx`) refait en hub : bandeaux d'alerte, grande tuile « Prochain match » (barre des chances en couleurs, bouton jaune « Jouer le match / Continuer · match dans N j »), 6 tuiles colorées (effectif, tactique, mercato, classement, finances, direction), derniers résultats en vignettes. `ui/continuer.ts` (`lancerContinuer`) partagé avec `app.tsx`. CSS « Bureau (hub façon jeu) ».
- [ ] Reste à refaire façon jeu : calendrier, classements, fiche club, fiche joueur, actualités, menu latéral PC, écran de tactique (terrain plus grand, glisser-déposer ?), écran de fin de match (récap visuel).
- [ ] Vérifications : `npm run typecheck`, `npx vitest run` (98 tests), `npm run test:long` (équilibre après la
  simulation minute par minute), `npm run build:web`, navigateur PC + téléphone. Puis proposer un commit (ne jamais
  commiter sans accord).

## Lot du 2026-12-07 (soir)
- [x] Match 2D : chaque joueur décide seul (pressing, couverture, marquage, appels, décrochages, montées des latéraux,
  démarquage), avec son temps de réaction, trot/sprint selon VIT, accélération limitée (`bouger` dans `Match2D.tsx`).
- [x] Mercato : filtres « Note min » et « Note max ».
- Design choisi par l'utilisateur : **C · Console de salon** — fond bleu canard (#06222b / #0c3b47), accent turquoise
  #19d3c5 (texte foncé #04211f dessus), onglets en haut façon menu de console, grandes cartes qui défilent
  horizontalement, titres en capitales condensées, coins peu arrondis (4-6 px), liseré d'accent à gauche des cartes actives.
- [x] Refonte « console de salon » faite par un sous-agent (style.css, app.tsx : onglets en haut sur PC sur leur propre ligne, barre du bas sur téléphone ; tuiles du bureau en carrousel). Vérifiée dans le navigateur (PC 1280 px, téléphone). Non commitée.
- Consigne de l'utilisateur : après les designs, dépenser le moins de tokens possible (sous-agents, modèle moins cher).
- [x] Retour utilisateur : « trop carré, pas pro, mais la couleur est bien » → arrondis 10/12/16 px, plus de barres
  d'accent dures (lueurs et dégradés doux à la place), boutons en dégradé turquoise avec ombre. Couleurs inchangées.

## Lot suivant (amélioration continue — voir mémoire « feedback-amelioration-continue »)
- [x] Match 2D : joueurs dessinés comme de petits footballeurs vus de dessus (épaules au maillot, manches et
  chaussettes 2e couleur, tête, foulée animée, orientés dans le sens de la course). Plus d'emojis dans la 2D (icônes Lucide).
- [x] Emojis de l'interface → icônes `lucide-preact`. Attention : lucide tire preact 11 à la racine ; `resolve.dedupe: ['preact']`
  dans `vite.config.ts` est indispensable, sinon les icônes ne s'affichent pas (balises vides).
- [x] Boîte mail (demande de l'utilisateur) : messages des joueurs après les matchs avec réponses (moral, promesses
  de temps de jeu suivies), fin de contrat, joueurs intéressés pendant le mercato, offres reçues, blessures, direction.
  Moteur `engine/src/boite.ts` (+14 tests), écran `ecrans/boite.tsx`, route `#/boite[/id]`, onglet « Messages » avec
  compteur de non-lus (dans la barre du bas sur téléphone, Tactique passe dans « Plus »). Vérifié au navigateur PC + téléphone.
- Idées suivantes : messages plus variés (capitaine, presse, supporters), conditions d'agent concrètes dans « recrutement ».
- [x] Match 2D refait (retour utilisateur : « laisse des ronds, montre de vraies actions ») : `scenario.ts` simule les 22
  joueurs + le ballon ensemble (pas 0,1 s, déterministe), le rendu ne fait qu'interpoler. Passes depuis la vraie position
  du passeur vers le receveur, duels DRI/VIT/PHY contre DEF/PHY, interceptions par le joueur dans la ligne de passe,
  forme du jour = note moteur (±9 %/point). Buts/occasions du moteur joués par les bons joueurs (fenêtre de script
  ~9,5 s). Panneau « Joueurs » (passes, duels, pertes, note en direct) + marqueurs +/− sur le terrain. Ronds avec initiales.
  Limite de hors-jeu sur les appels. À surveiller : saut du ballon aux remises en jeu, tirs libres souvent contrés.
- [x] Retour utilisateur « tout le monde s'arrête juste avant un but / tir seul devant le but très loin à côté » :
  le tireur scénarisé arrivait trop tôt et attendait la minute exacte ballon au pied → il tire dès qu'il est bien placé
  dans les 2,5 s avant, sinon il conduit le long de la surface ; le passeur décisif pareil. Tirs ratés désormais
  0,4-2,5 m à côté du poteau ; sur occasion ratée / arrêt, le défenseur le plus proche revient presser le tireur.
  Pastille « but » affichée seulement quand le ballon est au fond (plus de spoiler avant le tir).
- [x] Stats détaillées dans le résultat (demande utilisateur) : `bonusProfil(j, ligne)` dans `joueurs/attributs.ts`
  (attributs pondérés selon la ligne jouée — D : DEF/PHY/VIT/PAS, M : PAS/DRI/DEF/PHY/VIT, A : TIR/DRI/VIT/PHY/PAS,
  G : REF/PLO/PLA/MAI — comparés au profil type de son poste, borné ±4, moyenne ≈ 0, écart-type ≈ 1,6) ajouté à
  `noteEffective` (donc force d'équipe, compos auto, remplacements). Buteurs choisis sur (note+TIR)/2, passeurs sur
  (note+PAS)/2 : à note égale, les bons finisseurs marquent ~50 % de plus que les mauvais. Attributs mis en cache.
- [x] Bouton « Retour » sur les pages de détail (fiche joueur, club, récap de match) : revient à la page précédente
  de l'app (pile des adresses dans `ui/routeur.ts`, `retour(parent)`), sinon à la page parente.
