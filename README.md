# Aether Engine

Moteur de jeu web **mobile-first** en TypeScript, basé sur **Three.js** (rendu) et **Rapier** (physique WASM).
Il fournit les briques nécessaires pour créer un jeu 3D jouable au doigt sur téléphone, au clavier ou à la manette, avec une démo complète : **Gem Run**.

> Aether est une fondation honnête, pas un équivalent du RAGE de Rockstar : pas d'éditeur, pas de streaming de monde ouvert, pas d'animation squelettique avancée ni de réseau. Tout ça est dans la feuille de route.

## Démarrer

```sh
npm install
npm run dev        # ouvre aussi l'URL réseau : teste directement sur ton téléphone (même Wi-Fi)
npm test           # 14 tests (boucle, ECS, physique, qualité, entrées)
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
| Rendu | `render/Renderer.ts` | WebGL réglé mobile : AgX, sRGB, ombres PCF, DPR plafonné, perte de contexte |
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

`src/demo/GemRunScene.ts` montre un jeu complet : bille physique, sauts avec *coyote time* et tampon de saut (indispensable au tactile), gemmes, chrono, chute et réapparition, caisses dynamiques, ombre qui suit le joueur.

## Budgets mobiles

- DPR plafonné à 1 en palier mobile, 1,5 en équilibré, 2 en ultra.
- Carte d'ombre 1024 px centrée sur le joueur (20 m) en mobile.
- Adaptation : -1 palier sous 38 fps, +1 au-dessus de 57 fps, mesure sur 2 s puis 3 s d'attente.
- Three.js est préchargé avec le menu ; Rapier (≈1,6 Mo gzip, WASM intégré) n'est téléchargé qu'au lancement de la partie.
- Testé en navigateur mobile émulé (390×844, tactile) avec rendu logiciel. **Un test sur vrais appareils reste nécessaire** pour la chauffe, l'autonomie et le ressenti tactile.

## Debug

En développement, `window.__aether` expose `state`, `play()`, `sim(secondes)` et `setQuality(niveau)`.

## Origine

Les modules de qualité adaptative et de boucle fixe viennent du projet Lovable *Mobile Realism Lab* (vitrine de rendu photoréaliste « Aether »), généralisés ici en moteur de jeu.
