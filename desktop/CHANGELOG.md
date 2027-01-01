# Changelog – AgentDeck Desktop

Releases: Tag `desktop-v<version>` im Repo Ice-Cue/AgentDeck. Jeder Abschnitt enthält Deutsch und Englisch.
Releases: tag `desktop-v<version>` in the Ice-Cue/AgentDeck repo. Each section contains German and English.

## 0.4.2

- Links, die ein neues Fenster öffnen, gehen wieder im Standardbrowser auf. Bisher passierte beim Klick nichts, z. B. bei „Installer herunterladen“.

### English

- Links that open a new window work again and open in the default browser. Until now a click did nothing, e.g. on “Download installer”.

## 0.4.1

- Linux: In der Titelleiste und Taskleiste steht unter Wayland (z. B. KDE Plasma) jetzt das AgentDeck-Symbol statt eines allgemeinen „W“. Das AppImage legt dafür beim Start eine kleine, im Menü unsichtbare Startdatei in `~/.local/share/applications` an.

### English

- Linux: under Wayland (e.g. KDE Plasma) the title bar and taskbar now show the AgentDeck icon instead of a generic “W”. For this, the AppImage creates a small launcher file, hidden from the menu, in `~/.local/share/applications` when it starts.

## 0.4.0

- Neu: Kiosk-Modus mit `--kiosk`. Auf einem Linux-Rechner ohne Desktop (nur Textkonsole) startet die App über cage im Vollbild, bedienbar mit Maus und Tastatur; Strg+Q beendet sie und führt zurück zur Konsole. In einer Desktop-Sitzung und unter Windows wird das Fenster zum Vollbild ohne Rahmen.
- Neu: Schalter `--url <adresse>` (Adresse ohne Einrichtungsseite setzen), `--version` und `--help`.
- Neu für Arch Linux und CachyOS: Das Release enthält eine `PKGBUILD`; `makepkg -si` installiert die App mit dem WebKitGTK des Systems.

### English

- New: kiosk mode with `--kiosk`. On a Linux computer without a desktop (text console only) the app starts via cage in full screen, usable with mouse and keyboard; Ctrl+Q quits and returns to the console. In a desktop session and on Windows the window becomes full screen without a frame.
- New: options `--url <address>` (set the address without the setup page), `--version` and `--help`.
- New for Arch Linux and CachyOS: the release includes a `PKGBUILD`; `makepkg -si` installs the app using the system's WebKitGTK.

## 0.3.0

- Neu: AgentDeck Desktop gibt es jetzt auch für Linux, als AppImage (ohne Installation) und als .deb-Paket für Debian und Ubuntu. Es läuft auf WebKitGTK 4.1, ab Ubuntu 22.04 bzw. Debian 12.
- Die App meldet AgentDeck neben der Version auch das System. Unter Einstellungen → Konto & Geräte → Desktop-App stehen die Downloads für das eigene System oben, und der Update-Hinweis verlinkt die passende Datei.
- Linux: Damit das Fenster unter Wayland und mit manchen Grafiktreibern nicht leer bleibt, schaltet die App den DMA-BUF-Renderer von WebKitGTK ab. Ein selbst gesetztes `WEBKIT_DISABLE_DMABUF_RENDERER` hat Vorrang.

### English

- New: AgentDeck Desktop is now also available for Linux, as an AppImage (no installation) and as a .deb package for Debian and Ubuntu. It runs on WebKitGTK 4.1, Ubuntu 22.04 or Debian 12 and later.
- Besides its version, the app now also tells AgentDeck the system. Settings → Account & devices → Desktop app lists the downloads for your own system first, and the update notice links the matching file.
- Linux: so that the window does not stay empty under Wayland and with some graphics drivers, the app turns off WebKitGTK's DMA-BUF renderer. A `WEBKIT_DISABLE_DMABUF_RENDERER` you set yourself takes precedence.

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
