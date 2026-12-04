# Feuille de route

## Fait (v0.2)
- [x] Boucle à pas fixe + interpolation, pause en arrière-plan
- [x] ECS typé, bus d'événements, gestionnaire de scènes
- [x] Rendu mobile + qualité adaptative
- [x] Physique Rapier (corps, collisions, raycast)
- [x] Entrées unifiées : tactile, clavier, manette, vibration
- [x] Caméra de suivi, assets glTF/HDR, audio mobile
- [x] Démo jouable Gem Run, tests, CI

## Prochaines étapes
- [ ] Contrôleur de personnage (capsule + `KinematicCharacterController`) et animations glTF (AnimationMixer)
- [ ] Post-traitement par palier (bloom, SMAA) repris de la vitrine Mobile Realism Lab
- [ ] Sauvegarde locale (progression, réglages) et PWA installable hors-ligne
- [ ] Pool d'objets et InstancedMesh pour les décors répétés
- [ ] Chargement de niveaux depuis JSON / glTF avec colliders automatiques
- [ ] Profilage sur appareils réels (Android milieu de gamme, iPhone)
