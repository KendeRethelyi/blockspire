# BLOCKSPIRE

![BLOCKSPIRE — 100% ad-free block puzzle, 100 levels per floor, six modes](store-assets/feature-graphic-1024x500.png)

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-8-119EFF?logo=capacitor&logoColor=white)
![Android](https://img.shields.io/badge/Android-7.0%2B-34A853?logo=android&logoColor=white)
![100% ad-free](https://img.shields.io/badge/100%25-ad--free-147D64)
![73 tests](https://img.shields.io/badge/tests-73-6474C8)

BLOCKSPIRE is a drag-and-drop block puzzle for browsers and Android. Place pieces on an 8×8 board, clear rows and columns, and climb a tower with 100 levels per floor. The game is available in English and German.

_Ein werbefreies Blockpuzzle für Browser und Android mit lokalem Spielstand._

**Live demo** · [GitHub Pages](https://GITHUB-USER.github.io/blockspire/) · [itch.io](https://ITCH-USER.itch.io/blockspire)

**Android APK** · [GitHub Releases](https://github.com/GITHUB-USER/blockspire/releases/latest)

<!-- Replace GITHUB-USER and ITCH-USER with the publishing accounts. -->

## Screenshots

| Six modes | Tower progression | Floor finale | Local records |
| --- | --- | --- | --- |
| ![English home screen](store-assets/screenshots/en/01-home.png) | ![Tower level selection](store-assets/screenshots/en/02-tower.png) | ![Floor 4 finale in play](store-assets/screenshots/en/03-gameplay.png) | ![Stats and records](store-assets/screenshots/en/04-stats.png) |

## Features

- **Six modes.** Classic, Tower, Daily, Blast Rush, Blitz, and Zen. Tower generates an unbounded sequence of 100-level floors. Daily uses seeded, date-based challenges.
- **Eight tile types.** Standard blocks and seven special types add gem targets, ice, crates, bombs, locks, blasters, and stone.
- **Solvability-aware trays.** The generator uses bounded backtracking to check placement sequences, accounting for line clears between moves.
- **Procedural Web Audio.** Synthesized cues respond to placement, clears, timers, and special tiles. Android adds optional haptic feedback.
- **Offline by design.** Android bundles the game locally without the `INTERNET` permission. The PWA caches the game after its initial load where service workers are supported. Saves stay on the device and can be exported and imported as checksummed backups. The game has zero ads and zero tracking.

## Architecture

| Module | Responsibility |
| --- | --- |
| [`src/engine/`](src/engine/) | Board rules, seeded generation, game modes, and progression |
| [`src/renderer/`](src/renderer/) | High-DPI HTML5 Canvas, touch geometry, and particle effects |
| [`src/audio/`](src/audio/) | Web Audio oscillators, envelopes, and procedural noise |
| [`src/storage/`](src/storage/) | Local progress, migrations, and checksum-verified backups |
| [`android/`](android/) | Capacitor host, native integration, and Gradle APK/AAB builds |

## Validation

The suite has **73 tests**, including **290 seeded Monte Carlo playthroughs with zero detected softlocks**. The simulator checks legal moves, objective supply, and terminal states across representative Tower levels and all seven Daily archetypes, plus Classic, Blast Rush, and Blitz. The suite also covers save migration, backup validation, and canvas geometry. [Simulation suite](src/engine/__tests__/simulation.test.ts)

## Quick start

Use Node.js 22 and npm.

```sh
npm ci
npm run dev
```

Run the CI checks and preview the production build.

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

## Release builds

| Command | Output |
| --- | --- |
| `npm run release:pack` | `release/BLOCKSPIRE-web-itch.zip` |
| `npm run android:apk` | `release/BLOCKSPIRE-debug.apk` |
| `npm run android:release-apk` | `release/BLOCKSPIRE-release.apk` with R8 and resource shrinking |
| `npm run android:aab` | `android/app/build/outputs/bundle/release/app-release.aab` |
| `npm run store:assets` | Store graphics, screenshots, and PWA icons |

Android builds need JDK 21 and Android SDK Platform 36. Configure a keystore for the release APK and AAB. Asset generation needs Chrome or Chromium. [Android build and signing guide](PLAY_STORE_GUIDE.md) · [itch.io upload guide](ITCH_RELEASE_GUIDE.md)

CI checks pushes and pull requests to `main`. In the GitHub repository, set **Settings → Pages → Source** to **GitHub Actions**. Subsequent pushes to `main` run the checks and publish `dist/`. Use **Actions → Deploy GitHub Pages → Run workflow** for the first deployment if the repository was pushed before Pages was enabled. Attach the APK and itch.io ZIP to the `v1.1.0` GitHub Release. [GitHub Pages setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## License

[MIT](LICENSE)
