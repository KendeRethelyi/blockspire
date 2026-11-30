# BLOCKSPIRE v1.1.0 auf itch.io veröffentlichen

## Dateien vorbereiten

| Datei | Verwendung |
| --- | --- |
| `release/BLOCKSPIRE-web-itch.zip` | Browser-Build mit `index.html` auf oberster Ebene |
| `release/BLOCKSPIRE-release.apk` | Signierter Android-Download für die Veröffentlichung |
| `release/BLOCKSPIRE-debug.apk` | Sofort verfügbarer Android-Download für Tests |
| [`store-assets/itch-cover-630x500.png`](store-assets/itch-cover-630x500.png) | Cover, 630 × 500 px |
| [`store-assets/screenshots/`](store-assets/screenshots/) | Vier Screenshots je Sprache, 1080 × 1920 px |

`npm run release:pack` baut und packt die Webversion. `npm run android:apk` baut die Debug-APK. Mit einem konfigurierten Keystore erstellt `npm run android:release-apk` die signierte APK mit R8 und Resource Shrinking. Beim Wechsel zwischen APKs mit unterschiedlichen Signaturen zuerst im Spiel ein Backup exportieren. [Android-Build und Keystore](PLAY_STORE_GUIDE.md)

## Projekteinstellungen und Upload

1. Lege über **Dashboard → Create new project** ein Projekt namens **BLOCKSPIRE** an. Verwende `blockspire` als URL-Kürzel, **Games** als Klassifizierung und **HTML** (HTML5-Spiel) unter **Kind of project**.
2. Lade unter **Uploads** die Datei `release/BLOCKSPIRE-web-itch.zip` hoch. Aktiviere für diese Datei **This file will be played in the browser**.
3. Lade die signierte `release/BLOCKSPIRE-release.apk` oder die `release/BLOCKSPIRE-debug.apk` als zusätzliche Datei hoch. Aktiviere für diese Datei die Plattform **Android** und lass die Browser-Checkbox frei. Benenne eine Debug-APK im Upload als Testversion.
4. Wähle unter **Embed options** für Desktop einen Viewport von **420 × 760 px** und aktiviere bei Bedarf den Vollbildknopf. Für responsives Vollbild wähle **Click to launch in fullscreen**. Aktiviere **Mobile Friendly**.
5. Lade das Cover und die Screenshots hoch, ergänze die Beschreibung und Tags unten und speichere zunächst als **Draft**. Prüfe das Browser-Spiel in der Vorschau auf Desktop und Smartphone sowie den APK-Download. Stelle die Seite anschließend auf **Public**. [HTML5-Upload](https://itch.io/docs/creators/html5) · [Cover und Projekteinrichtung](https://itch.io/docs/creators/getting-started)

Für die Installation als PWA öffne die GitHub-Pages-Demo direkt. Im itch.io-Embed hängt Offline-Caching davon ab, ob der Browser Service Worker für eingebettete Seiten zulässt.

## Upload per Butler

Ersetze `ITCH-USER` durch deinen itch.io-Namen und verwende das URL-Kürzel des angelegten Projekts.

```sh
butler push release/BLOCKSPIRE-web-itch.zip kende-daniel-rethelyi/blockspire:html5 --userversion 1.1.0
butler push release/BLOCKSPIRE-debug.apk kende-daniel-rethelyi/blockspire:android --userversion 1.1.0
```

Mit Keystore kannst du im zweiten Befehl `BLOCKSPIRE-release.apk` verwenden. Setze nach dem ersten Push die Browser-Checkbox in der Projektmaske und prüfe, ob die Android-Datei als APK heruntergeladen wird. Beim direkten Upload über **Uploads** lässt sich die APK auch ohne Butler bereitstellen. [Butler-Kanäle](https://itch.io/docs/butler/pushing.html) · [Einzeldateien mit Butler](https://itch.io/docs/butler/single-files.html)

## Seitenbeschreibung zum Kopieren

### Deutsch

**BLOCKSPIRE ist ein werbefreies Blockpuzzle für Browser und Android.** Ziehe Formen auf ein 8×8-Feld, vervollständige Reihen und Spalten und kombiniere mehrere Clears für höhere Punktzahlen.

Im Turm warten 100 Level pro Etage, mit neuen Aufgaben und einem Finale auf jeder Etage. Spiele eine tägliche Herausforderung, entschärfe Bomben in Blast Rush, sammle Zeitboni in Blitz oder spiele eine ruhige Partie in Zen. Classic ist der Modus für die Highscore-Jagd.

Spiele direkt im Browser oder lade die Android-APK herunter. Die Android-Version ist vollständig offline spielbar. Spielstände bleiben lokal und lassen sich als Backup exportieren. Keine Werbung, kein Tracking, kein Konto. Auf Deutsch und Englisch.

### English

**BLOCKSPIRE is an ad-free block puzzle for browsers and Android.** Drag shapes onto an 8×8 grid, complete rows and columns, and chain clears to build your score.

Climb a tower with 100 levels per floor, each ending in a finale. Try the Daily challenge, defuse bombs in Blast Rush, earn extra time in Blitz, or unwind in Zen. Play Classic to chase a high score.

Play in the browser or download the Android APK. The Android version works fully offline. Progress stays on your device and can be exported as a backup. No ads, tracking, or accounts. Available in English and German.

**Tags** · `puzzle`, `block-puzzle`, `ad-free`, `offline`, `android`, `html5`, `casual`
