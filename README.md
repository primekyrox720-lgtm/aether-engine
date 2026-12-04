# Aether Engine

Moteur de jeu web **mobile-first** en TypeScript, basé sur **Three.js** (rendu) et **Rapier** (physique WASM).
Il fournit les briques nécessaires pour créer un jeu 3D jouable au doigt sur téléphone, au clavier ou à la manette, avec une démo complète : **Gem Run**.

> Aether est une fondation honnête, pas un équivalent du RAGE de Rockstar : pas d'éditeur, pas de streaming de monde ouvert, pas d'animation squelettique avancée ni de réseau. Tout ça est dans la feuille de route.

## 📱 Installer la démo sur Android

Chaque push sur `main` construit automatiquement l'APK (GitHub Actions → *Android APK*).
Télécharge `aether-gem-run.apk` depuis la release **apk-latest** du dépôt, puis autorise l'installation depuis des sources inconnues.
C'est une version *debug* (non signée pour le Play Store), idéale pour tester.

## Démarrer

```sh
npm install
npm run dev        # ouvre aussi l'URL réseau : teste directement sur ton téléphone (même Wi-Fi)
npm test           # tests (boucle, ECS, physique, qualité, entrées)
npm run build      # vérification des types + build de production
```

## Ce que fait le moteur

| Système | Fichier | Rôle |
|---|---|---|
| Moteur | `src/engine/core/Engine.ts` | Boucle `requestAnimationFrame`, pas fixe 60 Hz, pause auto en arrière-plan, stats, `simulate()` |
| Boucle fixe | `core/FixedStepLoop.ts` | Simulation déterministe + facteur d'interpolation `alpha` |
| ECS | `ecs/World.ts` | Entités, composants typés, requêtes, systèmes, destruction différée, hooks |
| Événements | `core/EventBus.ts` | Bus typé (`quality:change`, `scene:ready`, `frame:stats`…) |
| Scènes | `scene/SceneManager.ts` | Niveaux/menus asynchrones avec `enter / fixedUpdate / update / exit` |
| Rendu | `render/Renderer.ts` | WebGL réglé mobile : sRGB, ombres PCF, DPR plafonné, perte de contexte, stats multi-passes |
| Post-traitement | `render/PostFX.ts` | Pipeline photoréaliste HDR : N8AO, bloom mipmap, tone mapping AgX, vignette, SMAA (selon le palier) |
| Animation | `animation/Animator.ts` | AnimationMixer avec fondus enchaînés et animations uniques |
| Personnage | `physics/CharacterController.ts` | Capsule Rapier cinématique : pentes, marches, collage au sol, poussée d'objets, coyote time, tampon de saut |
| Qualité | `render/quality.ts` | Paliers mobile / équilibré / ultra, détection appareil, adaptation selon les FPS |
| Physique | `physics/Physics.ts` | Rapier : corps, colliders, collisions, raycast, interpolation de rendu |
| Entrées | `input/Input.ts` | Clavier, manette, joystick tactile flottant, boutons tactiles, vibration |
| Caméra | `camera/FollowCamera.ts` | Suivi 3e personne amorti, FOV adapté au portrait |
| Assets | `assets/Assets.ts` | glTF, textures, HDR→PMREM, cache, progression, libération GPU |
| Audio | `audio/Audio.ts` | Déverrouillage mobile, sons en cache, bips synthétiques |

## Créer un jeu en 30 lignes

```ts
import * as THREE from "three";
import { Engine, initPhysics, Physics, RAPIER, type GameScene } from "./engine";

class MonNiveau implements GameScene {
  name = "niveau-1";
  private physics!: Physics;

  async enter(engine: Engine) {
    await initPhysics();
    this.physics = new Physics();
    this.physics.bindLifecycle(engine.ecs);
    engine.ecs.addSystem(this.physics.system());

    engine.scene.add(new THREE.HemisphereLight(0xffffff, 0x333333, 2));
    const cube = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    cube.position.y = 5;
    engine.scene.add(cube);
    this.physics.addBody(engine.ecs, engine.ecs.create(),
      RAPIER.RigidBodyDesc.dynamic(), RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), cube);
  }

  update(dt: number, alpha: number) {
    // lire engine.input.move / engine.input.pressed("jump") ici
  }
}

const engine = new Engine({ container: document.getElementById("game")! });
engine.input.enableTouchJoystick(document.getElementById("touch-zone")!);
engine.start(new MonNiveau());
```

`src/demo/GemRunScene.ts` montre un jeu complet : robot animé (repos, marche, course, saut, danse de victoire) qui suit la caméra, décor en béton PBR éclairé par un ciel HDR, gemmes iridescentes lumineuses, caisses à pousser, chrono, chute et réapparition.

Pour activer le rendu photoréaliste dans ton jeu : `engine.renderer.enablePostFX(true)` puis `scene.environment = await engine.assets.environment("/hdr/ciel.hdr", engine.renderer.three)`.

## Rendu par palier

| Palier | DPR | Ombres | Occlusion (N8AO) | Bloom | SMAA |
|---|---|---|---|---|---|
| Mobile | 1 | 1024 px | non | oui | non |
| Équilibré | 1,5 | 2048 px | demi-résolution | oui | oui |
| Ultra | 2 | 4096 px | pleine résolution | oui | oui |

## Budgets mobiles

- DPR plafonné à 1 en palier mobile, 1,5 en équilibré, 2 en ultra.
- Carte d'ombre centrée sur le joueur (20 m en mobile).
- Changer de palier recompile les shaders du post-traitement : un court à-coup est possible au moment du changement.
- Adaptation : -1 palier sous 38 fps, +1 au-dessus de 57 fps, mesure sur 2 s puis 3 s d'attente.
- Three.js est préchargé avec le menu ; Rapier (≈1,6 Mo gzip, WASM intégré) n'est téléchargé qu'au lancement de la partie.
- Testé en navigateur mobile émulé (390×844, tactile) avec rendu logiciel. **Un test sur vrais appareils reste nécessaire** pour la chauffe, l'autonomie et le ressenti tactile.

## Debug

En développement, `window.__aether` expose `state`, `play()`, `sim(secondes)` et `setQuality(niveau)`.

## Origine

Assets : voir `CREDITS.md` (tout en CC0). Les modules de qualité adaptative et de boucle fixe viennent du projet Lovable *Mobile Realism Lab* (vitrine de rendu photoréaliste « Aether »), généralisés ici en moteur de jeu.
