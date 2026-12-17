# AgentDeck Desktop (Windows, Linux)

[English](README.md)

Zeigt eine [AgentDeck](../README.de.md)-Instanz in einem eigenen Fenster: keine Adressleiste, keine Tabs, nur die Titelleiste mit Minimieren, Vollbild und Schließen. Gebaut mit [Tauri 2](https://tauri.app) auf dem Browser-Kern des Systems (Windows: WebView2, Linux: WebKitGTK), daher klein (wenige MB). Die App spricht Deutsch und Englisch und richtet sich nach der Sprache des Systems.

## Installieren

Alle Dateien liegen unter **Releases** beim Release **AgentDeck Desktop desktop-v<version>**, außerdem in AgentDeck unter **Einstellungen → Konto & Geräte → Desktop-App**.

**Windows**

1. `AgentDeck_<version>_x64-setup.exe` herunterladen und starten (Installation nur für den eigenen Benutzer, keine Admin-Rechte nötig).
2. Ohne Installation: `AgentDeck-portable.exe` direkt starten.

Windows warnt beim ersten Start evtl. („Unbekannter Herausgeber“), weil die Datei nicht mit einem gekauften Zertifikat signiert ist: *Weitere Informationen → Trotzdem ausführen*.

**Linux** (x86-64, ab Ubuntu 22.04 bzw. Debian 12)

- AppImage ohne Installation: `chmod +x AgentDeck_<version>_amd64.AppImage`, dann starten.
- Fehlt FUSE (Meldung beim Start), `fuse2` bzw. `libfuse2` installieren oder die AppImage mit `--appimage-extract-and-run` starten.
- Debian/Ubuntu als Paket: `sudo apt install ./AgentDeck_<version>_amd64.deb`, danach im Anwendungsmenü unter „AgentDeck“.
- Arch/CachyOS als Paket: die Datei `PKGBUILD` aus dem Release in einen leeren Ordner laden und dort `makepkg -si` ausführen. Sie lädt das .deb, prüft die Prüfsumme und nutzt das WebKitGTK des Systems.
- Nötig ist WebKitGTK 4.1 (`libwebkit2gtk-4.1-0` bzw. `webkit2gtk-4.1`); die Pakete ziehen es selbst nach.

**Danach (alle Systeme)**

1. Beim ersten Start die Adresse der eigenen AgentDeck-Instanz eingeben, z. B. `https://agentdeck.example.de`.
2. Wie im Browser anmelden; die Anmeldung bleibt erhalten.

Ist AgentDeck nur über ein VPN erreichbar (WireGuard, Tailscale …), braucht die App nichts Eigenes dafür: Das VPN muss nur verbunden sein. Läuft der Name der Instanz nur über einen DNS-Server im eigenen Netz, muss das VPN diesen DNS-Server mitgeben (bei WireGuard `DNS = …` im Profil).

## Ohne Desktop (Kiosk, nur Linux)

Auf einem Rechner ohne grafische Oberfläche, also nur mit Textkonsole, startet

```
agentdeck-desktop --kiosk
```

AgentDeck im Vollbild, bedienbar mit Maus und Tastatur. Die App startet sich dafür selbst in [cage](https://github.com/cage-kiosk/cage), einem kleinen Wayland-Compositor für genau ein Fenster. Nötig ist das Paket `cage` (`sudo apt install cage` bzw. `sudo pacman -S cage`). **Strg+Q** beendet die App, dann ist die Konsole zurück. Strg+Alt+F2 … wechselt wie gewohnt auf andere Konsolen.

Ohne Einrichtungsseite die Adresse gleich mitgeben: `agentdeck-desktop --kiosk --url https://agentdeck.example.de`. Mit AppImage statt Paket: `./AgentDeck_<version>_amd64.AppImage --kiosk`. In einer laufenden Desktop-Sitzung macht `--kiosk` das Fenster einfach zum Vollbild ohne Rahmen. Unter Windows geht `--kiosk` ebenfalls, dort ohne cage.

Im Kiosk gehört Strg+Q der App und erreicht das Terminal nicht.

## Schalter

| Schalter | Wirkung |
|---|---|
| `--url <adresse>` | Adresse speichern und öffnen |
| `--setup` | Einrichtungsseite zeigen (Adresse ändern) |
| `--kiosk` | Vollbild ohne Rahmen, Strg+Q beendet; unter Linux ohne Desktop über cage |
| `--version`, `--help` | Version bzw. Hilfe ausgeben (Linux; unter Windows ohne Konsolenausgabe) |

## Bedienung

- **Adresse ändern:** AgentDeck mit dem Schalter `--setup` starten (Windows: Verknüpfung → Eigenschaften → Ziel ergänzen; Linux: im Terminal) oder die Datei `config.json` löschen – Windows: `%APPDATA%\de.ice-cue.agentdeck-desktop\`, Linux: `~/.config/de.ice-cue.agentdeck-desktop/`.
- **Zweiter Start** holt das offene Fenster nach vorn, statt ein zweites zu öffnen.
- Fenstergröße, Position und Maximiert-Zustand werden gemerkt.
- **Updates von AgentDeck** selbst kommen wie gewohnt vom Server; die App muss dafür nicht neu installiert werden.
- Linux: Bleibt das Fenster leer (manche Grafiktreiber unter Wayland), schaltet die App den DMA-BUF-Renderer von WebKitGTK bereits ab. Ist `WEBKIT_DISABLE_DMABUF_RENDERER` selbst gesetzt, gilt dieser Wert.

## Bauen

Gebaut wird auf GitHub Actions (`.github/workflows/desktop.yml`, Windows und Linux):

- Jeder Push auf `main` oder `beta`, der `desktop/` ändert, baut die Dateien für beide Systeme und hängt sie als Artefakte an den Lauf (auch von Hand über *Run workflow*).
- Ein Tag `desktop-v<version>` erzeugt zusätzlich ein Release mit allen Dateien und dem passenden Abschnitt aus `CHANGELOG.md`. Die App hat eigene Tags, damit die Versionsliste von AgentDeck (Tags `v*`) davon unberührt bleibt.
- Linux wird auf Ubuntu 22.04 gebaut, damit die AppImage auch auf älteren Systemen läuft. Die Linux-Einstellungen (AppImage, deb) stehen in `src-tauri/tauri.linux.conf.json`.

Neue Version: `version` in `src-tauri/tauri.conf.json` und `src-tauri/Cargo.toml` erhöhen, Abschnitt (Deutsch und Englisch) in `CHANGELOG.md` ergänzen, committen, Tag `desktop-v<version>` pushen. Die `PKGBUILD` für Arch füllt der Release-Job aus der Vorlage `linux/arch/PKGBUILD` (Version, Prüfsumme des .deb) und hängt sie ans Release.

Lokal in `desktop/`: `npx @tauri-apps/cli@2 icon app-icon.png --output src-tauri/icons`, danach in `src-tauri`: `npx @tauri-apps/cli@2 build`. Nötig sind Rust und unter Windows die Visual-Studio-Build-Tools, unter Linux die Pakete `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libssl-dev patchelf`.
