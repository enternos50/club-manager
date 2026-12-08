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

## Lot en cours (idées validées par l'utilisateur)
- Sous-agent « match » (worktree) : cartons, penalties, suspensions, jeu à 10, affichage 2D, revoir les buts, sons Web Audio.
- Sous-agent « club » (worktree) : entraînement (programme + focus individuel), conférences de presse (boîte mail),
  recruteurs/missions, centre de formation RÉALISTE (la plupart des jeunes sont moyens, pépite très rare, potentiel flou).
- Ensuite sous-agent « interface » : animations, tutoriel premiers pas, pages stats et historique, sons d'interface.
- [x] Perf : `bonusProfil` recalculé des milliers de fois → cache par joueur (note/âge/ligne/poste) dans
  `joueurs/attributs.ts`, coût revenu à ~0 (120 jours ≈ 5,3 s). Non commité. Le test 20 saisons passe ; l'« erreur »
  signalée était un délai de communication interne de vitest (« Timeout calling onTaskUpdate ») dû à la machine
  surchargée par les sous-agents, pas un bug du jeu.
- Conseil coûts donné à l'utilisateur : nouvelle conversation après chaque gros lot (SUIVI.md + mémoire suffisent).

## PAUSE (limite de crédits) — pour reprendre
1. Branche `main` : dernier commit c4bcdc4 ; non commité : cache `bonusProfil` (joueurs/attributs.ts) + SUIVI.md.
2. Deux sous-agents travaillaient dans des worktrees isolés (`git worktree list`) sans commiter :
   « match » = .claude/worktrees/agent-ad148db9b02b032e8 (cartons, penalties, suspensions, jeu à 10, 2D, revoir les buts, sons `ui/sons.ts`) et
   « club » = .claude/worktrees/agent-aa51053518864b8a9 (entraînement, presse, recruteurs, centre de formation réaliste). S'ils n'ont pas fini, relancer ce qui
   manque ; sinon relire leur diff (`git -C <worktree> diff` + fichiers non suivis) et l'appliquer sur main
   (attention aux conflits dans types.ts, index.ts, commandes.ts, jeu.ts, partie.ts, app.tsx, style.css, attributs.ts :
   le cache par joueur doit intégrer `bonusAttributs` de l'entraînement).
3. Puis : typecheck, vitest, build, test:long ; prévenir l'utilisateur qu'il peut tester ; lui ouvrir une nouvelle
   conversation (Sonnet) pour la suite ; lot interface (animations, tutoriel, stats, historique, sons d'interface).
4. Sous-agent « match » TERMINÉ (122 tests OK, build OK, 20 saisons OK) : tout est non commité dans son worktree.
   Fichiers : engine boite.ts, club/compo.ts, match/simulation.ts, reglages.ts (bloc DISCIPLINE), saison.ts, types.ts,
   util.ts (+ test/cartons.test.ts) ; web ecrans/joueur.tsx, match.tsx, tactique.tsx, match2d/Match2D.tsx, scenario.ts,
   style.css, ui/table-joueurs.tsx (+ match2d/Relecture.tsx, ui/sons.ts). ~3,7 jaunes, 0,17 rouge, 0,29 penalty/match,
   76 % convertis. Non vérifié au navigateur. Sous-agent « club » : encore en cours au moment de la pause.
5. Sous-agent « club » TERMINÉ aussi (163 tests OK, build OK, 20 saisons OK), non commité dans son worktree.
   Nouveaux : engine club/entrainement.ts, club/academie.ts, presse.ts, scouting.ts (+4 tests) ; web ecrans/entrainement.tsx
   (#/entrainement), academie.tsx (#/formation), scouting.tsx (onglet mercato/recruteurs). Modifie aussi attributs.ts
   (bonusAttributs dans la clé de cache → à fusionner avec le cache par joueur de main), compo.ts, blessures.ts,
   evolution.ts, cycle.ts, boite.ts, types/index/commandes/jeu/partie, app.tsx, boite.tsx, joueur.tsx, mercato.tsx,
   tableau.tsx, tactique.tsx, effectif.tsx, club.tsx, style.css. Supprimer les jonctions node_modules/@club-manager
   créées dans les worktrees avant de fusionner. Académie seulement pour les clubs humains ; derbys = liste en dur.
   PROCHAINE ÉTAPE : fusionner les deux worktrees dans main (conflits attendus : types.ts, compo.ts, boite.ts,
   attributs.ts, style.css, joueur.tsx), puis typecheck/vitest/build/test:long, puis prévenir l'utilisateur.

## FUSION FAITE (2026-12-07)
Les deux lots (match + club) sont appliqués sur `main` (non commité, fichiers indexés). Conflits résolus : forceEquipe
(bonus tactique + malus d'exclusion), types Joueur (suspension + bonusAttributs), cache d'attributs par joueur avec
empreinte des bonus d'entraînement. typecheck OK, 173 tests OK, build OK. Reste :
- test:long sur l'ensemble fusionné (pas encore lancé) ;
- vérification au navigateur par l'utilisateur (aucun des deux lots n'a été vu à l'écran) ;
- commit quand l'utilisateur le demande ;
- nettoyer les worktrees des sous-agents (.claude/worktrees/agent-*) une fois le commit fait ;
- lot interface : animations, tutoriel premiers pas, pages stats et historique, sons d'interface (ui/sons.ts existe).

## Lot du 2026-12-08 (retours groupés) — non commité
- [x] Négociations en direct (`engine/src/marche/direct.ts`, commande `discuter`, patience) : prix avec le club puis
  contrat avec le joueur, vente avec l'acheteur ; fenêtre `web/src/ui/negociation.tsx` ; célébration à la signature.
- [x] Offres reçues : dossier complet du joueur + négociation. Mercato : curseur « Valeur max », filtres gardés,
  budget transferts et marge salaires. Budget aussi dans la barre du haut (téléphone compris).
- [x] Bureau : bloc « À ne pas manquer » + fenêtre « Nouveau » après « Continuer » ; messages « a signé / a prolongé ».
- [x] Bouton « Retour » plus visible et collé en haut.
- Vérifié au navigateur : bureau, offre reçue, achat jusqu'à la signature, filtres, retour. Pas vu : fenêtre « Nouveau ».
- Reste : retours de l'utilisateur, commit sur demande puis nettoyage des worktrees, lot interface (animations,
  tutoriel, stats, historique, sons d'interface).

## Retours du 2026-12-08 (suite) — non commité
- [x] Club vendeur qui demande parfois 1 à 3 jours ; joueur d'accord qui réfléchit 2 à 4 jours avec de vrais clubs
  concurrents visibles (« Sur le dossier ») et « Améliorer mon offre » (`engine/src/marche/direct.ts`).
- [x] Mercato : avancer d'« 1 jour » ou « 1 semaine » (`web/src/ui/avancer.tsx`), jours restants affichés.
- En attente : l'utilisateur dit avoir eu un joueur à 70 M après une demande à 83 M (impossible d'après le code) ;
  demander le nom du joueur si ça se reproduit.
- [x] Dernier retour : pas toujours de concurrents (selon âge et note), joueur très emballé qui signe tout de suite,
  club voulant se séparer du joueur qui répond sans attendre et accepte dès 90 % de son prix.
  176 tests OK, build OK ; test long OK avant ce dernier réglage (qui ne touche que les négociations du manager).

## REPRISE (état au 2026-12-08)
- Tout est commité sur `main` (lots match, club, négociations en direct) ; anciens worktrees supprimés.
  Commiter seulement quand l'utilisateur le demande.
- Mercato, offres reçues (commit 6c20c8c, à essayer en jeu) : rythme selon l'attrait du joueur (`attrait` dans
  `marche/ia.ts`), 3 clubs à la fois, 6 par mercato d'été et 4 en hiver, un club refusé ne revient pas ;
  pas de rachat d'un joueur vendu depuis moins de 2 ans. 178 tests OK.
- Tutoriel de premiers pas fait et commité (`web/src/ui/tutoriel.tsx` + `.css`, branché dans `app.tsx`) :
  5 bulles (bureau, effectif, tactique, mercato, avancer), « Passer » ou Échap, montré une fois par navigateur
  (clé `cm-tutoriel-vu`, y compris à l'ouverture d'une ancienne sauvegarde), relance par le « ? » en haut
  (PC) ou « Plus › Revoir le tutoriel » (téléphone). Vérifié au navigateur PC + téléphone.
- Ensuite : reste du lot interface (animations, pages stats et historique, sons d'interface avec
  `ui/sons.ts`), à confier à des sous-agents Sonnet.
- Façon de travailler : réponses courtes en français, économiser les tokens, peu de captures, poser la question
  en cas de doute. Le jeu doit rester simple à prendre en main.
