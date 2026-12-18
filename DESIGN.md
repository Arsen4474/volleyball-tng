# VOLLEYBALL: THE NEXT GENERATION — Document de conception & feuille de route

## 1. Choix du moteur — justification

**Phase 1 (ce dépôt) : prototype Web auto-contenu (Canvas 2D + projection perspective).**
Pourquoi : le prototype est immédiatement jouable partout (double-clic sur `index.html`, aucun
build), testable automatiquement de bout en bout (moteur headless sous Node), et isole la
logique de simulation (physique, arbitrage, IA) de la présentation. C'est exactement la couche
qui détermine si le jeu est bon ; elle est réutilisable telle quelle.

**Phase 2+ : Unity (rendu 3D, Windows .exe).**
Pourquoi Unity plutôt qu'Unreal pour ce projet :
- Accès natif à la pile requise : PhysX pour les corps, `CharacterController`, Timeline,
  Cinemachine (caméras TV), NavMesh, et surtout **Mecanim** (machines à états + blend trees +
  IK) pour les centaines de transitions d'animation exigées.
- Build Windows .exe en un clic, scalabilité sur machines modestes (URP).
- Écosystème sportif éprouvé ; itération gameplay rapide (recharge de scripts).

Unreal est supérieur en rendu photoréaliste hors de la boîte mais plus lourd pour un gameplay
de sport très réactif à petites équipes ; la physique du ballon reste, dans les deux cas,
**une simulation dédiée** (voir §3) — jamais le moteur brut seul.

## 2. Architecture logicielle

Systèmes modulaires, un fichier = un système, aucun code monolithique :

| Module | Responsabilité |
|---|---|
| `math.js` | vecteurs 3D, bruit gaussien, utilitaires |
| `physics.js` | ballon : gravité, traînée quadratique, effet Magnus, flottement, collisions filet/sol, résolution de tir balistique |
| `entities.js` | terrain réglementaire, postes, formation 5-1, rotations, équipes, monde |
| `contacts.js` | enveloppes de contact par geste, modèle de qualité (placement, timing, fatigue, vitesse), trajectoires sortantes, fautes à l'impact |
| `rules.js` | arbitrage complet : décompte des touches, fautes, score, rotations, sets/tie-break, stats |
| `ai.js` | prédiction de trajectoire, assignation des rôles, passeur IA, attaquants, bloc, défense, lecture, 6 niveaux |
| `sim.js` | orchestration à pas fixe 60 Hz — **100 % headless** (testable sans écran) |
| `render.js`, `input.js`, `audio.js`, `game.js` | présentation : rendu perspective, clavier, audio de synthèse, menus/boucle |

Principe clé : **la simulation ne dépend jamais du rendu ni du DOM.** C'est ce qui permet les
tests automatiques de matchs entiers (IA contre IA) et, plus tard, le multijoueur (la même
simulation tourne de part et d'autre) et les replays (ré-enregistrement des entrées).

## 3. Physique du ballon (implémentée)

- Intégration semi-implicite à pas fixe, 3 sous-pas/frame.
- Traînée quadratique : `a = -k·|v|·v` avec k = ½·ρ·Cx·A/m ≈ 0,035 (ballon réel : 270 g, Ø 21 cm).
- **Effet Magnus** : `a = k_m·(ω×v)` — le smash lifté plonge, le service flottant ne tourne pas.
- **Service flottant** : rotation nulle + forces latérales basse fréquence irrégulières
  (déviation de dernière seconde, non prédite par l'IA — c'est voulu).
- Aucune trajectoire prédéfinie : chaque geste résout une **vitesse initiale** vers une cible
  (itérations sur simulateur, la traînée est donc toujours respectée), puis l'erreur de qualité
  décale la cible. Une réception manquée envoie réellement la balle à un mauvais endroit.
- Collisions : plan du filet (rebond amorti, rafale d'antennes détectée hors des antennes),
  sol avec rebond/friction, sortie de court et passage sous le filet détectés et arbitrés.

## 4. Modèle de qualité des gestes (implémenté)

Chaque contact calcule `q = compétence − pénalité_déplacement − pénalité_fatigue − pénalité_timing + bruit`.
`q` pilote : la précision de la cible (écart type ∝ 1−q), la puissance, la classification
statistique (réception parfaite/positive/négative), et les fautes (smash net, dehors).
Conséquence de conception : **une mauvaise réception modifie réellement la construction** —
le passeur doit courir, la passe est plus lisible, l'attaque moins tranchante.

## 5. IA (implémentée en Phase 1, extensible)

- Prédiction : simulation du ballon (avec effets), échantillonnage, choix d'un point
  d'interception atteignable (marge temps-distance), replis en plongeon.
- Machine par phases : réception (priorité libéro/arrière) → relance passeur (tempo haut /
  rapide / décalé selon qualité de réception) → attaque (choix de l'attaquant, zone visée la
  plus loin des défenseurs, feintes) ; en défense : lecture du passeur adverse (probabilité par
  niveau), placement du bloc sur l'attaquant pressenti, répartition des défenseurs.
- 6 niveaux qui agissent sur : erreur de placement, temps de réaction, probabilité de lecture,
  bruit de décision, agressivité du service — **pas seulement sur les stats**.
- Prévu Phase 2 : analyse des habitudes du joueur (cartes de tendances déjà collectées :
  `world.tendencies`), bloc qui apprend, adversaire qui exploite les réceptions faibles.

## 6. Règles officielles (implémentées)

Sets à 25 (tie-break 15), deux points d'écart, match en 3 sets gagnants, 3 touches max,
double touche interdite (sauf après contre), contre non compté comme touche, faute de position
vérifiée au service, rotation réglementaire à chaque changement de service, libéro (remplace
les centraux en zone arrière, interdit de service/attaque/contre), attaque des 3 mètres pour
les zone arrière, balle dedans/dehors, antennes, passage sous le filet, service à reprendre
après un lancer raté.

## 7. Feuille de route

- **Phase 1 — Prototype jouable (livré ici)** : terrain, filet, ballon physique, 6 c 6,
  service/réception/passe/attaque/contre/plongeon, arbitrage, score, match complet,
  IA 6 niveaux, 3 caméras, HUD, audio, 2 entraînements, tests automatiques.
- **Phase 2 — Gameplay avancé (Unity)** : modèles/animations 3D (Mecanim + IK), combinaisons
  complètes du passeur (tempos, blocs rapides, décalages), feintes du passeur, bloc à 2/3 avec
  fermeture d'angles, IA apprenant les habitudes, gamepad, personnalisation des règles.
- **Phase 3 — Immersion** : 5 environnements (gymnase → arena), public dynamique réactif,
  comments audio (banques), réalisation TV (gros plans, ralentis, replays), acoustique par salle.
- **Phase 4 — Modes** : carrière (progression, transferts, contrats, équipe nationale),
  tournois, championnat, création de tournoi, multijoueur local puis en ligne (simulation
  déterministe à pas fixe déjà en place).
- **Phase 5 — Polissage** : optimisation, équilibrage, accessibilité, build Windows signé.

## 8. Ce que ce prototype prouve

- Le cycle complet réception → passe → attaque → bloc → défense fonctionne avec une physique
  non scriptée et produit des échanges crédibles (vérifié par matchs IA vs IA automatiques :
  points, aces, contres, fautes arbitrées, sets et matchs se terminent seuls).
- La qualité de réception dégrade réellement l'attaque suivante.
- L'arbitrage officiel est exhaustif et testé unitairement.
