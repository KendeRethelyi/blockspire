# BLOCKSPIRE · CV und Portfolio

## Deutsch · Lebenslauf

- Entwickelte ein responsives Blockpuzzle in TypeScript mit High-DPI-HTML5-Canvas, Touch- und Maussteuerung und Capacitor-Builds für Android als APK und AAB.
- Implementierte einen Backtracking-Generator, der Platzierungsfolgen einschließlich zwischenzeitlicher Linien-Clears prüft, sowie prozedurale Soundeffekte mit Web Audio.
- Validierte Engine und Persistenz mit 73 automatisierten Tests, darunter 290 deterministisch reproduzierbare Monte-Carlo-Partien ohne erkannten Softlock. Die Android-App spielt vollständig offline ohne Internetberechtigung oder Laufzeit-Berechtigungsdialoge und unterstützt Backups mit Prüfsumme.

## Deutsch · Portfolio / LinkedIn

**BLOCKSPIRE | Werbefreies Blockpuzzle für Browser und Android**

Ich wollte ein Blockpuzzle bauen, das sich mit Maus und Touch gut spielen lässt und Fortschritt ohne Konto lokal speichert. BLOCKSPIRE verbindet sechs Spielmodi mit einem fortlaufend generierten Turm aus 100 Leveln pro Etage.

Die TypeScript-Engine trennt Spiellogik, High-DPI-Canvas-Rendering, prozedurales Web-Audio-Feedback und lokale Persistenz. Ein Backtracking-Generator prüft die Platzierbarkeit von Teilen und berücksichtigt, wie sich das Feld nach einem Linien-Clear verändert. Capacitor verpackt dieselbe Web-App als Android-APK oder AAB. Backups werden beim Import per Prüfsumme geprüft.

73 automatisierte Tests decken unter anderem Spielregeln, Speicher-Migrationen und Canvas-Geometrie ab. In 290 Monte-Carlo-Partien mit festen Seeds wurde kein Softlock erkannt. Das Ergebnis ist ein werbe- und trackingfreies Spiel mit Browser-Demo, installierbarer PWA und vollständig offline spielbarer Android-App ohne Internetberechtigung.

[Live-Demo auf itch.io](https://kende-daniel-rethelyi.itch.io/blockspire) · [GitHub Pages](https://livingpixel-pixel.github.io/blockspire/) · [APK-Download](https://github.com/LivingPixel-pixel/blockspire/releases/latest) · [GitHub-Repository](https://github.com/LivingPixel-pixel/blockspire)

## English · CV

- Built a responsive TypeScript block puzzle with a high-DPI HTML5 Canvas renderer, touch and mouse input, and Capacitor Android APK/AAB builds.
- Implemented a backtracking piece generator that evaluates placements across intermediate line clears and synthesized game audio procedurally with Web Audio.
- Validated game logic and persistence with 73 automated tests, including 290 seeded Monte Carlo playthroughs with zero detected softlocks. Packaged a fully offline Android build with checksummed backups, no internet permission, and no runtime permission prompts.

## English · Portfolio / LinkedIn

**BLOCKSPIRE | An ad-free block puzzle for browsers and Android**

I wanted to build a block puzzle that feels natural with touch and mouse input and keeps progress on the device. BLOCKSPIRE has six modes, including a procedurally generated tower with 100 levels on each floor.

The TypeScript game engine is independent of the high-DPI HTML5 Canvas renderer, procedural Web Audio synth, and save layer. A backtracking piece generator evaluates placement sequences and accounts for board changes caused by line clears. Capacitor packages the same web app as an APK or AAB for Android. The local save system verifies checksums when importing backups.

The project has 73 automated tests covering rules, save migration, canvas geometry, and more. Seeded Monte Carlo playthroughs found zero softlocks across 290 runs. The result is an ad-free, tracking-free browser game, installable as a PWA, and an Android build that plays fully offline without the internet permission.

[Live demo on itch.io](https://kende-daniel-rethelyi.itch.io/blockspire) · [GitHub Pages](https://livingpixel-pixel.github.io/blockspire/) · [APK download](https://github.com/LivingPixel-pixel/blockspire/releases/latest) · [GitHub repository](https://github.com/LivingPixel-pixel/blockspire)
