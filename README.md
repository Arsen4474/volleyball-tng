# 🏐 VOLLEYBALL: THE NEXT GENERATION — Prototype Phase 1

Prototype **jouable** d'un jeu de volleyball 6 contre 6 : physique du ballon complète,
gestes techniques (manchette, passe, attaque, contre, service flottant/smashé, plongeon),
règles officielles, IA adverse et coéquipières, match complet du premier service au point de match.

## Jouer (Windows / Mac / Linux)

Aucune installation : **double-cliquez sur `index.html`** — le jeu s'ouvre dans votre navigateur
(Chrome, Edge ou Firefox recommandé). Tout est local, aucun serveur ni connexion requis.

> C'est le livrable de la Phase 1 : un prototype jouable de bout en bout.
> Voir `DESIGN.md` pour l'architecture cible (moteur 3D, Unity) et la feuille de route complète.

## Contrôles

| Action | Touche |
|---|---|
| Se déplacer | `Z Q S D` / `W A S D` / `Flèches` |
| Saut / lancer le ballon (service) | `Espace` |
| Manchette / réception / défense | `J` |
| Passe (seter) | `K` |
| Attaque / smash / service smashé | `L` (sautez puis frappez ; la direction tenue au moment du contact choisit diagonale / parallèle / court / long) |
| Contre (près du filet) | `I` |
| Plongeon | `Maj` + direction |
| Changer de caméra (TV / joueur / tactique) | `C` |
| Pause | `P` / `Échap` |

Le joueur cerclé de jaune est celui que vous contrôlez ; la caméra bascule automatiquement
vers le joueur le plus proche du ballon (commutable : votre passeur reste prioritaire sur les passes IA).

## Modes inclus (Phase 1)

- **Match rapide 6 vs 6** — sets en 25 points, tie-break en 15, 2 points d'écart, match en 3 sets gagnants,
  rotations complètes, libéro, fautes arbitrées (4 touches, double touche, position, attaque des 3 m, balle dehors, antennes…).
- **Entraînement Service** — flottant et smashé, statistiques de réussite et vitesse (km/h).
- **Entraînement Réception** — machine à balles, évaluation parfaite / correcte / difficile.

## Niveaux d'IA

Débutant → Amateur → Confirmé → Élite → Pro → International.
La difficulté améliore la **prise de décision** (lecture du passeur, placement du bloc, choix des zones d'attaque,
temps de réaction, variété des services), pas seulement les statistiques.

## Tests

```bash
node tests/physics.test.js   # trajectoires, traînée, effet Magnus, service flottant, collisions
node tests/rules.test.js     # touches, fautes, rotations, sets, tie-break, fin de match
node tests/sim.test.js       # matchs IA vs IA complets sur plusieurs difficultés
node tests/browser.test.js   # couche navigateur (rendu, entrées, audio, menus)
```

## Structure

```
index.html        — page jouable (menus + canvas)
js/math.js        — vecteurs 3D, utilitaires
js/physics.js     — ballon : gravité, traînée quadratique, effet Magnus, service flottant, filet/sol
js/entities.js    — terrain, postes, formations 5-1, équipes, monde
js/contacts.js    — gestes : enveloppes de contact + qualité + trajectoires sortantes
js/rules.js       — arbitrage : score, rotations, fautes, sets, stats
js/ai.js          — IA : prédiction, rôles, bloc, défense, lecture, 6 niveaux
js/sim.js         — orchestration temps fixe 60 Hz (headless-testable)
js/render.js      — rendu perspective (caméra TV), HUD, mini-terrain
js/input.js       — clavier (codes physiques : AZERTY et QWERTY)
js/audio.js       — audio de synthèse WebAudio (sifflet, impacts, foule)
js/game.js        — menus, boucle de jeu, entraînements
```
