# BLOCKSPIRE auf Android und Google Play

## APK jetzt auf dem Handy installieren

1. Übertrage [`release/BLOCKSPIRE-debug.apk`](release/BLOCKSPIRE-debug.apk) auf dein Android-Handy (Android 7.0 oder neuer).
2. Öffne die Datei in der Dateien-App. Wenn Android nachfragt, erlaube der verwendeten App vorübergehend **Unbekannte Apps installieren**.
3. Tippe auf **Installieren** und öffne BLOCKSPIRE. Die App startet und spielt offline. Du kannst der Dateien-App die Installationsberechtigung anschließend wieder entziehen.

Die Debug-APK und die spätere Play-Version verwenden unterschiedliche Signaturen. Für den Wechsel zur Play-Version deinstalliere zuerst die Debug-App. Dabei gehen ihre lokalen Spielstände verloren.

## Entwicklungsumgebung

Verwende Node.js 22 oder neuer, JDK 21 und Android SDK Platform 36. Der Gradle-Wrapper lädt die benötigten Build Tools bei Bedarf nach. Passe die folgenden Windows-Pfade an deine Installation an.

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
npm ci
```

`npm run android:sync` baut die Web-Dateien und synchronisiert das Android-Projekt. `npm run android:apk` baut und kopiert die Debug-APK nach `release/BLOCKSPIRE-debug.apk`.

Falls auf Windows noch Node.js 20 voreingestellt ist, kannst du die Android-Skripte vorübergehend mit Node.js 22 aus dem npm-Cache starten, etwa mit `npm exec --yes --package=node@22 -c 'npm run android:apk'`.

## Upload-Schlüssel erstellen

Erzeuge im Projektordner einen eigenen Schlüssel. `keytool` fragt die Passwörter interaktiv ab.

```powershell
& "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -v -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 -keystore android/blockspire-upload.jks -alias blockspire-upload
Copy-Item android/keystore.properties.example android/keystore.properties
```

Trage in `android/keystore.properties` die beiden Passwörter ein und passe bei Bedarf `storeFile` und `keyAlias` an. Relative Schlüsselpfade beginnen in `android/`. Verwende in Windows-Pfaden `/` und verdopple wörtliche Backslashes in Java-Properties-Werten. Sichere den Upload-Schlüssel und die Passwörter getrennt vom Repository. [Android Developers · App-Signierung](https://developer.android.com/studio/publish/app-signing)

## Signiertes App Bundle bauen

```powershell
npm run android:aab
& "$env:JAVA_HOME\bin\jarsigner.exe" -verify android/app/build/outputs/bundle/release/app-release.aab
```

Das Skript baut `android/app/build/outputs/bundle/release/app-release.aab` mit R8, Resource Shrinking und dem konfigurierten Upload-Schlüssel. Lade das signierte AAB in Play Console hoch. Version **1.1.0** verwendet `versionCode 2`, `versionName "1.1.0"` und die Paket-ID `com.blockspire.puzzle`. Erhöhe für jeden späteren Upload `versionCode` in `android/app/build.gradle`.

Ein direkter Gradle-Build mit `bundleRelease` ohne konfigurierten Upload-Schlüssel erzeugt ein unsigniertes AAB. Baue für den Upload ein signiertes Bundle mit `npm run android:aab`.

Auf Android 13 und neuer kann der Launcher das adaptive App-Symbol über seine monochrome Ebene in Material-You-Farben darstellen. Das Spiel folgt der Ausrichtung des Geräts und nutzt auf breiten Tablets im Querformat das zweispaltige Spiellayout.

## Grafiken für den Store-Eintrag

Die fertigen PNGs liegen unter [`store-assets/`](store-assets/). Lade die Dateien im Bereich **Grafiken** des Store-Eintrags hoch. [Google Play · Anforderungen an Vorschau-Assets](https://support.google.com/googleplay/android-developer/answer/9866151)

| Datei | Abmessungen | Verwendung |
| --- | --- | --- |
| [`icon-512.png`](store-assets/icon-512.png) | 512 × 512 px | Store-Symbol |
| [`feature-graphic-1024x500.png`](store-assets/feature-graphic-1024x500.png) | 1024 × 500 px | Feature-Grafik |
| [`screenshots/de/`](store-assets/screenshots/de/) und [`screenshots/en/`](store-assets/screenshots/en/) | je 1080 × 1920 px | Je vier Telefon-Screenshots für den deutschen und englischen Eintrag in der Reihenfolge Startseite, Turm, Spielfeld und Statistik |

Baue die Grafiken bei Änderungen mit `npm run store:assets` neu. Der Generator erstellt auch die PWA-Icons, baut die App und zeigt einen Beispielspielstand im lokalen Chrome. Falls Chrome an einem anderen Ort liegt, setze `CHROME_PATH` auf die ausführbare Datei.

## Play Console

- Lege das Spiel an und vervollständige den Store-Eintrag mit Beschreibung, Symbol, Feature-Grafik, Screenshots und Entwicklerkontakt.
- Aktiviere Play App Signing und lade das mit deinem Upload-Schlüssel signierte AAB zunächst für einen internen Test hoch. Das Projekt kompiliert und zielt auf API 36. [Ziel-API-Anforderungen](https://support.google.com/googleplay/android-developer/answer/11926878)
- Veröffentliche den Inhalt von [`PRIVACY_POLICY.md`](PRIVACY_POLICY.md) auf einer öffentlichen, weltweit erreichbaren Webseite. Ergänze dort eine direkte Kontaktmöglichkeit und hinterlege die URL in Play Console. Der Text ist auch innerhalb der App unter **Einstellungen → Datenschutzerklärung** zugänglich. [Google Play · Nutzerdaten](https://support.google.com/googleplay/android-developer/answer/10144311)
- Gib bei **Datensicherheit** an, dass keine Daten erhoben oder weitergegeben werden. Wähle bei **Werbung** **Nein** und gib bei **App-Zugriff** an, dass das Spiel ohne Anmeldung zugänglich ist. [Google Play · App-Inhalte](https://support.google.com/googleplay/android-developer/answer/9859455)
- Fülle den IARC-Fragebogen wahrheitsgemäß aus. Für dieses Blockpuzzle sind **USK ab 0** und **ESRB Everyone** die angestrebten Einstufungen. IARC vergibt die tatsächliche Einstufung regional. Die Zielgruppe gibst du separat an. [Google Play · App-Inhalte](https://support.google.com/googleplay/android-developer/answer/9859455)
- Falls dein persönliches Entwicklerkonto nach dem 13. November 2023 erstellt wurde, plane vor der Produktionsfreigabe den vorgeschriebenen geschlossenen Test mit mindestens 12 durchgehend angemeldeten Testern für 14 Tage ein. [Google Play · Testanforderungen](https://support.google.com/googleplay/android-developer/answer/14151465)
