# Feuille de route

## Fait (v0.2)
- [x] Boucle à pas fixe + interpolation, pause en arrière-plan
- [x] ECS typé, bus d'événements, gestionnaire de scènes
- [x] Rendu mobile + qualité adaptative
- [x] Physique Rapier (corps, collisions, raycast)
- [x] Entrées unifiées : tactile, clavier, manette, vibration
- [x] Caméra de suivi, assets glTF/HDR, audio mobile
- [x] Démo jouable Gem Run, tests, CI

## Fait (v0.3)
- [x] Post-traitement photoréaliste par palier (N8AO, bloom, AgX, SMAA, vignette)
- [x] Ciel HDR + éclairage par image, textures PBR
- [x] Contrôleur de personnage Rapier + robot animé (Animator)
- [x] APK Android automatique (Capacitor + GitHub Actions)

## Prochaines étapes
- [ ] APK signé (release) prêt pour le Play Store
- [ ] Plein écran immersif et verrouillage d'orientation natifs
- [ ] Sauvegarde locale (progression, réglages) et PWA installable hors-ligne
- [ ] Pool d'objets et InstancedMesh pour les décors répétés
- [ ] Chargement de niveaux depuis JSON / glTF avec colliders automatiques
- [ ] Profilage sur appareils réels (Android milieu de gamme, iPhone)
