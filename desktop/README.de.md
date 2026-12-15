# AgentDeck Desktop (Windows)

[English](README.md)

Zeigt eine [AgentDeck](../README.de.md)-Instanz in einem eigenen Fenster: keine Adressleiste, keine Tabs, nur die Titelleiste mit Minimieren, Vollbild und Schließen. Gebaut mit [Tauri 2](https://tauri.app) auf dem in Windows eingebauten Browser-Kern (WebView2), daher klein (wenige MB). Die App spricht Deutsch und Englisch und richtet sich nach der Sprache von Windows.

## Installieren

1. Unter **Releases** beim Release **AgentDeck Desktop desktop-v<version>** die Datei `AgentDeck_<version>_x64-setup.exe` herunterladen und starten (Installation nur für den eigenen Benutzer, keine Admin-Rechte nötig).
2. Beim ersten Start die Adresse der eigenen AgentDeck-Instanz eingeben, z. B. `https://agentdeck.example.de`.
3. Wie im Browser anmelden; die Anmeldung bleibt erhalten.

Ohne Installation: `AgentDeck-portable.exe` aus dem Release direkt starten.

Windows warnt beim ersten Start evtl. („Unbekannter Herausgeber“), weil die Datei nicht mit einem gekauften Zertifikat signiert ist: *Weitere Informationen → Trotzdem ausführen*.

## Bedienung

- **Adresse ändern:** AgentDeck mit dem Schalter `--setup` starten (Verknüpfung → Eigenschaften → Ziel ergänzen) oder die Datei `%APPDATA%\de.ice-cue.agentdeck-desktop\config.json` löschen.
- **Zweiter Start** holt das offene Fenster nach vorn, statt ein zweites zu öffnen.
- Fenstergröße, Position und Maximiert-Zustand werden gemerkt.
- **Updates von AgentDeck** selbst kommen wie gewohnt vom Server; die App muss dafür nicht neu installiert werden.

## Bauen

Gebaut wird auf GitHub Actions (`.github/workflows/desktop.yml`, Windows):

- Jeder Push auf `main` oder `beta`, der `desktop/` ändert, baut die Installation und hängt sie als Artefakt an den Lauf (auch von Hand über *Run workflow*).
- Ein Tag `desktop-v<version>` erzeugt zusätzlich ein Release mit dem passenden Abschnitt aus `CHANGELOG.md`. Die App hat eigene Tags, damit die Versionsliste von AgentDeck (Tags `v*`) davon unberührt bleibt.

Neue Version: `version` in `src-tauri/tauri.conf.json` und `src-tauri/Cargo.toml` erhöhen, Abschnitt (Deutsch und Englisch) in `CHANGELOG.md` ergänzen, committen, Tag `desktop-v<version>` pushen.

Lokal (falls Rust und die Visual-Studio-Build-Tools installiert sind), in `desktop/`: `npx @tauri-apps/cli@2 icon app-icon.png --output src-tauri/icons`, danach in `src-tauri`: `npx @tauri-apps/cli@2 build`.
