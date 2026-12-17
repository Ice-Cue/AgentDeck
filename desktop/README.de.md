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
- Oder als Paket: `sudo apt install ./AgentDeck_<version>_amd64.deb`, danach im Anwendungsmenü unter „AgentDeck“.
- Nötig ist WebKitGTK 4.1 (`libwebkit2gtk-4.1-0`); das .deb-Paket zieht es selbst nach.

**Danach (alle Systeme)**

1. Beim ersten Start die Adresse der eigenen AgentDeck-Instanz eingeben, z. B. `https://agentdeck.example.de`.
2. Wie im Browser anmelden; die Anmeldung bleibt erhalten.

Ist AgentDeck nur über ein VPN erreichbar (WireGuard, Tailscale …), braucht die App nichts Eigenes dafür: Das VPN muss nur verbunden sein. Läuft der Name der Instanz nur über einen DNS-Server im eigenen Netz, muss das VPN diesen DNS-Server mitgeben (bei WireGuard `DNS = …` im Profil).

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

Neue Version: `version` in `src-tauri/tauri.conf.json` und `src-tauri/Cargo.toml` erhöhen, Abschnitt (Deutsch und Englisch) in `CHANGELOG.md` ergänzen, committen, Tag `desktop-v<version>` pushen.

Lokal in `desktop/`: `npx @tauri-apps/cli@2 icon app-icon.png --output src-tauri/icons`, danach in `src-tauri`: `npx @tauri-apps/cli@2 build`. Nötig sind Rust und unter Windows die Visual-Studio-Build-Tools, unter Linux die Pakete `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libssl-dev patchelf`.
