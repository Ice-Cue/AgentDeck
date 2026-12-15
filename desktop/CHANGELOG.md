# Changelog – AgentDeck Desktop

Releases: Tag `desktop-v<version>` im Repo Ice-Cue/AgentDeck. Jeder Abschnitt enthält Deutsch und Englisch.
Releases: tag `desktop-v<version>` in the Ice-Cue/AgentDeck repo. Each section contains German and English.

## 0.2.2

- Die App meldet AgentDeck ihre Version. Unter Einstellungen → Konto & Geräte → Desktop-App (Windows) steht dann, welche Version du nutzt, und AgentDeck weist auf eine neuere hin (mit Download des Installers).

### English

- The app tells AgentDeck its version. Settings → Account & devices → Desktop app (Windows) then shows which version you use, and AgentDeck points out a newer one (with a download of the installer).

## 0.2.1

- Externe Links öffnen jetzt im Standardbrowser von Windows statt in einem Fenster der App, z. B. Links aus dem Terminal, „Über AgentDeck“, GitHub und Test-Server aus dem Popup „Server läuft“. Seiten der eigenen AgentDeck-Adresse, auch Popout-Fenster, bleiben in der App.

### English

- External links now open in the Windows default browser instead of a window of the app, e.g. links from the terminal, “About AgentDeck”, GitHub and test servers from the “Server running” popup. Pages of your own AgentDeck address, including popout windows, stay in the app.

## 0.2.0

- Die App ist jetzt Teil des AgentDeck-Repos (Ordner `desktop/`) und wird dort gebaut; das bisherige Repo AgentDeck-Desktop wird nicht mehr weitergeführt.
- Neu auf Englisch: Einrichtungsseite, Fehlermeldungen und Installation folgen der Sprache von Windows (Deutsch, sonst Englisch).
- Die Datei ohne Installation heißt jetzt `AgentDeck-portable.exe`.

### English

- The app is now part of the AgentDeck repository (folder `desktop/`) and is built there; the former AgentDeck-Desktop repository is no longer maintained.
- New in English: the setup page, error messages and the installer follow the Windows language (German, otherwise English).
- The file that runs without installation is now called `AgentDeck-portable.exe`.

## 0.1.1

- Dateien lassen sich ins Fenster ziehen (Bilder, PDFs und Archive ins Terminal, Dateien auf einen Ordner im Explorer). Bisher hat die App das Ablegen abgefangen.
- Die Oberfläche lässt sich nicht mehr versehentlich vergrößern oder verschieben: Zoomen mit Strg+Mausrad, Strg+Plus/Minus und mit zwei Fingern auf dem Touchpad ist abgeschaltet.

### English

- Files can be dragged into the window (images, PDFs and archives into the terminal, files onto a folder in the explorer). Before, the app intercepted the drop.
- The interface can no longer be enlarged or shifted by accident: zooming with Ctrl+mouse wheel, Ctrl+Plus/Minus and two fingers on the touchpad is turned off.

## 0.1.0

- Erste Fassung: AgentDeck in einem eigenen Windows-Fenster, ohne Adressleiste und Tabs; nur die Titelleiste mit Minimieren, Vollbild und Schließen.
- Beim ersten Start wird nach der AgentDeck-Adresse gefragt; ändern lässt sie sich mit `--setup`.
- Anmeldung, Fenstergröße und -position bleiben erhalten; ein zweiter Start holt das offene Fenster nach vorn.

### English

- First version: AgentDeck in its own Windows window, without address bar and tabs; only the title bar with minimize, full screen and close.
- On first start the app asks for the AgentDeck address; change it with `--setup`.
- Sign-in, window size and position are kept; a second start brings the open window to the front.
