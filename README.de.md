<p align="center">
  <img src="web/public/icon.svg" width="96" alt="AgentDeck logo">
</p>

<h1 align="center">AgentDeck</h1>

<p align="center">Selbst gehostete Weboberfläche für Claude Code, Codex, pi und andere KI-Coding-CLIs.<br>Die Terminals laufen weiter, wenn du das Gerät wechselst oder die Verbindung abreißt.</p>

<p align="center">
  <img src="docs/images/screenshot-ai-session.png" alt="Claude Code bei der Arbeit in AgentDeck: links die Sitzung, rechts die geänderte Datei, live aktualisiert" width="900">
</p>

[🇬🇧 English](README.md) | **🇩🇪 Deutsch**

📖 **[Handbuch](docs/manual/de/README.md)** – jede Funktion Schritt für Schritt erklärt.

AgentDeck ist eine schlanke, selbst gehostete Weboberfläche für KI-Coding-CLIs wie Claude Code, Codex, pi und die Google Antigravity CLI. Sie läuft auf einer VM oder in einem Proxmox-Container im Heimnetz (Installation mit `install.sh`) oder als Docker-Container (siehe [docker/](docker/README.de.md)); die Terminals überstehen Gerätewechsel und Verbindungsabbrüche. Erreichbar sein soll sie nur aus dem LAN und über VPN.

> **Stand: Version 0.3 (Dezember 2026), beim Autor täglich im Einsatz.** Enthalten sind:
> - Login, Dienst, Installation mit Rückfall, Konfiguration und dauerhafte Terminals über tmux
> - KI-Sitzungen (Claude Code, Codex, pi für eigene Modelle, Google Antigravity) mit mehreren Kontoprofilen und Freigaben (Auto-Modus)
> - Bilder, PDFs und Archive ins Terminal, Explorer, Vorschau, Editor, Galerie und Änderungsansicht
> - Projekte, Wiki-Pflege, GPU-Aufträge über einen Windows-Worker (Blender, ComfyUI)
> - SSH-Schlüssel und -Hosts samt Shell und Explorer auf den Hosts
> - Netzlaufwerke (Samba), Firewall in der VM, Handy-Ansicht und PWA
> - Docker-Variante (amd64/arm64, z. B. Raspberry Pi 5), Oberfläche auf Deutsch und Englisch
>
> Die Installation ist auf frischen Ubuntu-26.04-VMs und Proxmox-Containern getestet. AgentDeck ist ein Ein-Personen-Projekt: Issues sind willkommen, siehe [Mitmachen](CONTRIBUTING.md).

> [!WARNING]
> **Nur im lokalen Netz betreiben – nicht auf einem Rootserver, VPS oder anderen Rechnern mit öffentlicher IP.**
> AgentDeck ist eine Shell im Browser: Wer angemeldet ist, führt Befehle aus, startet KI-Sitzungen und kommt an die Zugangsdaten der KI-Konten und die SSH-Schlüssel. Ein einzelnes Passwort ist dafür im offenen Internet zu wenig, und die Firewall-Funktion (`--with-firewall`) übernimmt die Firewall des ganzen Rechners.
> Gedacht ist AgentDeck für eine VM oder ein Gerät im Heimnetz hinter einem Reverse-Proxy (Nginx Proxy Manager oder vergleichbar) mit Zugriffsliste nur für LAN und VPN. Von unterwegs geht es über ein VPN ins Heimnetz (WireGuard, Tailscale/Headscale), nie über eine öffentliche Adresse.

## Bildschirmfotos

<table>
  <tr>
    <td width="66%" valign="top"><b>Wiki als gemeinsames Gedächtnis:</b> Die KI hakt den Punkt auf der Projektseite ab.<br><br><img src="docs/images/screenshot-wiki.png" alt="Wiki-Seite in der Vorschau, von der KI aktualisiert"></td>
    <td valign="top"><b>Dieselbe Sitzung am Handy:</b> überall weitermachen.<br><br><img src="docs/images/screenshot-phone.png" alt="Die laufende Claude-Sitzung in der Handy-Ansicht"></td>
  </tr>
</table>

## Inhalt

- [Voraussetzungen](#voraussetzungen)
- [Installation](#installation)
- [Update](#update)
- [Deinstallation](#deinstallation)
- [HTTPS über Nginx Proxy Manager (oder vergleichbar)](#https-über-nginx-proxy-manager-oder-vergleichbar)
- [Terminals](#terminals)
- [KI-Sitzungen und Profile](#ki-sitzungen-und-profile)
- [Bilder und Screenshots ins Terminal](#bilder-und-screenshots-ins-terminal)
- [Dateien: Explorer, Vorschau, Editor](#dateien-explorer-vorschau-editor)
- [Projekte](#projekte)
- [Das Wiki: ein zweites Gehirn, gepflegt von der KI](#das-wiki-ein-zweites-gehirn-gepflegt-von-der-ki)
- [Wiki: Sicherung, Sitzungsänderungen, Suche](#wiki-sicherung-sitzungsänderungen-suche)
- [GPU-Aufträge und Worker](#gpu-aufträge-und-worker)
- [Desktop-App für Windows](#desktop-app-für-windows)
- [Netzlaufwerke unter Windows (Samba)](#netzlaufwerke-unter-windows-samba)
- [Oberfläche anpassen](#oberfläche-anpassen)
- [Erweitern: neue Einstellung, neues Panel](#erweitern-neue-einstellung-neues-panel)
- [Firewall in der VM](#firewall-in-der-vm)
- [Verwaltung auf dem Server](#verwaltung-auf-dem-server)
- [Nutzungsbedingungen der KI-Anbieter](#nutzungsbedingungen-der-ki-anbieter)
- [Sicherheit](#sicherheit)
- [Aufbau](#aufbau)
- [Mitmachen und Sicherheitslücken melden](#mitmachen-und-sicherheitslücken-melden)
- [Lizenz](#lizenz)

## Voraussetzungen

- VM mit **Ubuntu Server 26.04 LTS** (Hauptziel) oder **Debian 13**. Bei Ubuntu die minimale Installation wählen und im Installer nur den OpenSSH-Server aktivieren.
- Empfohlen sind zwei Disks: die System-Disk (32 GB) und eine **leere** Daten-Disk. install.sh formatiert die Daten-Disk nach Rückfrage und hängt sie als `/home/deck` ein.
- Internetzugang zu `nodejs.org`, `registry.npmjs.org` und `github.com`.

**Größe der VM** (gemessen an einer laufenden Installation: System und AgentDeck brauchen ca. 0,6 GB RAM, jede laufende KI-Sitzung ca. 0,2–0,5 GB, dazu kommt, was die KI startet, z. B. Builds oder Test-Server; ein Update baut kurz mit ca. 1–1,5 GB):

| | Minimum | Empfohlen | Viele Sitzungen |
|---|---|---|---|
| Einsatz | 1–2 KI-Sitzungen gleichzeitig | 3–5 Sitzungen, Builds nebenbei | 6+ Sitzungen, große Builds |
| CPU-Kerne (Typ host) | 2 | 4 | 6–8 |
| RAM (ohne Ballooning) | 4 GB + 2 GB Swap | 8 GB + 4 GB Swap | 12–16 GB |
| System-Disk | 20 GB | 32 GB | 32 GB |
| Daten-Disk (`/home/deck`) | 20 GB | 50 GB | 100 GB und mehr, je nach Projekten |

Eine GPU braucht die VM nicht: Blender und ComfyUI laufen über den GPU-Worker auf einem anderen Rechner.

**Proxmox-Container (CT) statt VM:** `install.sh` läuft auch in einem Proxmox-CT (getestet mit Ubuntu 26.04, samt Samba, Firewall, Claude Code und Codex). Größen wie oben, dazu:
- **unprivilegiert** und mit `nesting=1` (Optionen → Features), nie privilegiert
- statt der Daten-Disk einen **Mount-Point** für `/home/deck` anlegen (Ressourcen → Hinzufügen → Mount-Point); `install.sh` erkennt ihn und formatiert nichts
- die inotify-Grenzen gelten im CT nur lesend: auf dem **Proxmox-Host** `fs.inotify.max_user_watches=524288` und `fs.inotify.max_user_instances=512` setzen, falls `install.sh` warnt
- Ein CT teilt sich den Kernel mit dem Host und ist deshalb schwächer abgeschottet als eine VM. AgentDeck ist eine Shell im Browser mit KI-Sitzungen – wer die beste Trennung vom Host will, nimmt die VM.

### VM in Proxmox anlegen

1. ISO für Ubuntu Server 26.04 LTS herunterladen und die SHA256 mit der zugehörigen `SHA256SUMS` vergleichen. Danach unter *local → ISO Images* hochladen.
2. *Create VM*:
   - System: q35, SeaBIOS (oder OVMF mit EFI-Disk), SCSI-Controller **VirtIO SCSI single**, **Qemu Agent** an
   - Disks: scsi0 mit 32 GB und scsi1 als Daten-Disk, beide mit Discard und IO thread
   - CPU: 4 Kerne, Typ **host**
   - RAM: 8 GB (mindestens 4 GB), Ballooning aus
   - Netzwerk: VirtIO an der LAN-Bridge
3. Ubuntu-Installer:
   - „Ubuntu Server (minimized)“
   - Speicher: „Gesamte Festplatte verwenden“, **nur scsi0**, ohne LVM
   - nur OpenSSH-Server, keine Snaps
4. Am Router eine feste DHCP-Reservierung für die VM anlegen.

## Installation

```bash
git clone https://github.com/Ice-Cue/AgentDeck.git /usr/local/src/AgentDeck
cd /usr/local/src/AgentDeck
sudo ./install/install.sh            # interaktiv
sudo ./install/install.sh --dry-run  # nur anzeigen, nichts ändern
```

Mit Antwortdatei ohne Rückfragen (Vorlage: `install/install.conf.example`):

```bash
cp install/install.conf.example /root/agentdeck.conf   # anpassen
sudo ./install/install.sh --config /root/agentdeck.conf
```

| Option | Bedeutung |
|---|---|
| `--config <datei>` | Grundeinstellungen aus einer Antwortdatei. Die Datei wird nur gelesen, nicht ausgeführt. |
| `--data-disk /dev/sdb` | Leere Daten-Disk ausdrücklich angeben |
| `--reconfigure` | Grundeinstellungen neu abfragen |
| `--lang de\|en` | Sprache der Installation und bei einer Neuinstallation von AgentDeck |
| `--dry-run` | Probelauf ohne Änderungen |
| `--yes` | Rückfragen mit dem Vorschlag beantworten. Zum Formatieren braucht es trotzdem `FORMAT_DATA_DISK=yes` oder die Eingabe `FORMATIEREN`. |
| `--with-samba` | Netzlaufwerke `wiki` und `projekte`, siehe [Netzlaufwerke unter Windows](#netzlaufwerke-unter-windows-samba) |
| `--with-dev-tools` | Werkzeuge für die Projekte (`node`/`npm`, `gh`, `rsync`, `php`, `jq`, `zip`), git-Grundeinstellungen und ein eigener SSH-Schlüssel für deck (wird nie überschrieben; auf Servern und bei GitHub trägt ihn der Mensch ein). Bleibt bei Updates aktiv |
| `--with-firewall` | Firewall in der VM, siehe [Firewall in der VM](#firewall-in-der-vm). Bleibt bei Updates aktiv |
| `--with-cli <liste>` | KI-CLIs installieren, z. B. `claude`; `keine` = nichts. Ohne Angabe fragt die Erstinstallation. |

**Was install.sh macht:**
1. System, Speicher und Internetzugang prüfen.
2. Pakete per apt installieren, keine Snaps.
3. Automatische Sicherheitsupdates prüfen (ohne automatischen Neustart).
4. Den QEMU-Gast-Agent starten.
5. **Node.js 26 LTS** von nodejs.org installieren. Geprüft werden die GPG-Signatur der Prüfsummenliste (Release-Schlüssel aus `nodejs/release-keys`) und die SHA-256 des Archivs. Ziel ist `/opt/agentdeck/node`.
6. Die Daten-Disk einrichten.
7. Den Benutzer `deck` **ohne sudo** anlegen, mit Lingering.
8. Die Ordner anlegen.
9. Die inotify-Grenzen anheben.
10. `/etc/agentdeck/config.json` erzeugen.
11. Die App als `deck` bauen (`npm ci`, Build) und nach `/opt/agentdeck/app` legen. Der Code gehört root, damit der Dienst ihn nicht verändern kann.
12. Den systemd-Dienst `agentdeck` einrichten.
13. Das Erstpasswort setzen.
14. Den Dienst starten und prüfen, ob er antwortet.

Das Protokoll liegt unter `/var/log/agentdeck-install.log` und enthält keine Passwörter.

**Erstpasswort ohne Rückfrage:** `PASSWORD_FILE=/root/pw.txt` in der Antwortdatei setzen. Die Datei enthält eine Zeile und muss die Rechte 600 haben. Danach die Datei löschen.

## Update

```bash
sudo agentdeck-deploy
```

**Aus der Oberfläche:** AgentDeck sieht alle 6 Stunden nach einer neuen Version (`agentdeck-update-check.timer`, nur `git fetch`) und zeigt bei einem neuen, signierten Stand einen Hinweis mit „Was ist neu?“. „Über AgentDeck → Updates → Jetzt einspielen“ startet `agentdeck-deploy` über einen Auftrag (`agentdeck-update-install.path`); ein Fenster zeigt das Protokoll live, auch über den Neustart hinweg. Für die Docker-Variante richtet `docker/host/install-host-helper.sh` dasselbe auf dem Host ein.

`agentdeck-deploy` holt den neuen Stand nach `/usr/local/src/AgentDeck`, prüft die **Signatur des Commits** und startet erst dann `install.sh` (abbruchsicher über `systemd-run`, mit `/root/agentdeck.conf`, falls vorhanden). Ein Stand ohne gültige Signatur wird nicht eingespielt.

- **Warum:** `deck` – und damit jede KI-Sitzung – hat oft einen GitHub-Schlüssel und könnte in das Repo pushen, aus dem die Installation aktualisiert (z. B. deinen Fork). `install.sh` läuft als root; ohne Prüfung würde ein solcher Stand beim nächsten Update mit root-Rechten ausgeführt.
- **Signier-Schlüssel:** Bei der ersten Installation übernimmt `install.sh` den öffentlichen Signier-Schlüssel des Projekts aus `allowed_signers` im Repo nach `/etc/agentdeck/allowed_signers` (Besitzer root). Fingerabdruck zum Prüfen: `SHA256:/r2Ao55WPPfSRpemAygOY1fYg9CA7sdGdxIXFRLp6YQ` (ED25519). Eine vorhandene Datei wird nie überschrieben.
- **Eigener Fork:** eigenen Signier-Schlüssel anlegen (`ssh-keygen -t ed25519 -f ~/.ssh/agentdeck_signing`, dann `git config gpg.format ssh`, `git config user.signingkey ~/.ssh/agentdeck_signing.pub`, `git config commit.gpgsign true`), in `allowed_signers` des Forks und in `/etc/agentdeck/allowed_signers` der VM eintragen. Den privaten Signier-Schlüssel nie auf die VM kopieren.

Ein erneuter Lauf erkennt die Installation und arbeitet dann so:
- Er sichert `/etc/agentdeck` und `/var/lib/agentdeck` nach `/var/backups/agentdeck/` (die letzten 10 Sicherungen bleiben).
- Erledigte Schritte überspringt er, Code und Abhängigkeiten aktualisiert er.
- Den Dienst startet er erst nach Rückfrage neu.

Die vorige Programmversion bleibt als `/opt/agentdeck/app.vorher` liegen.

## Deinstallation

```bash
sudo ./install/uninstall.sh            # Dienst und Programm entfernen, Daten bleiben
sudo ./install/uninstall.sh --purge    # zusätzlich /etc/agentdeck, /var/lib/agentdeck, Sicherungen
```

Auch mit `--purge` werden der Benutzer `deck` und `/home/deck` nie gelöscht. Dort liegen Vault, Projekte, `~/.ssh` und `~/.ai-profiles`.

## HTTPS über Nginx Proxy Manager (oder vergleichbar)

AgentDeck selbst spricht nur HTTP. Die Anmeldung funktioniert aber nur über HTTPS (Cookie `__Host-agentdeck` mit `Secure`), darum ist ein **Reverse-Proxy mit HTTPS Pflicht**. Hier die Einrichtung mit dem Nginx Proxy Manager (NPM) im LAN:

1. **DNS:** Der Name, z. B. `agentdeck.example.com`, wird **nur lokal** aufgelöst, etwa im Pi-hole, und zeigt auf den NPM. Einen öffentlichen DNS-Eintrag gibt es nicht.
2. **Zertifikat:** *SSL-Zertifikate → Let's Encrypt via DNS*, Anbieter Cloudflare. Der API-Token braucht nur das Recht „Zone → DNS → Bearbeiten“ für die eine Zone. Der NPM legt dafür kurz einen TXT-Eintrag an, eine Portfreigabe ist nicht nötig.
3. **Zugriffsliste:** `allow` für LAN- und WireGuard-Netz, danach `deny all`.
4. **Proxy Host:**
   - `http://<VM-IP>:8420`, **Websockets Support an**, Exploits blockieren an, Zugriffsliste wählen
   - SSL: Zertifikat wählen, Force SSL, HTTP/2 und HSTS an
   - Unter *Advanced* eintragen:
     ```
     proxy_read_timeout 1d;
     proxy_send_timeout 1d;
     client_max_body_size 60m;
     ```
5. **Firewall:** Port 8420 der VM ist nur vom NPM aus erreichbar. Mit der Proxmox-Firewall geht das so: Regel `in / ACCEPT / tcp / Quelle <NPM-IP> / Zielport 8420`.

**Vergleichbare Proxys** (Caddy, Traefik, nginx, Apache) gehen genauso: HTTPS, **WebSockets durchreichen**, Ziel `http://<VM-IP>:8420`, lange Timeouts für WebSockets (1 Tag), Uploads bis 60 MB, Zugriff nur aus LAN/VPN. `TRUST_PROXY` bei der Installation ist die IP, von der der Proxy kommt.

**Ohne eigene Domain** bleibt ein selbst signiertes Zertifikat, z. B. mit Caddy und `tls internal` direkt auf der VM. Dann das Stammzertifikat der Caddy-CA auf jedem Gerät als vertrauenswürdig installieren. Nur die Warnung wegzuklicken reicht zwar für die Anmeldung, aber PWA und Service Worker fehlen dann. Schritt für Schritt (mit CA-Installation für Windows, macOS, iPhone, Android) steht das in der [Docker-Anleitung](docker/README.de.md#variante-b-ohne-npm--caddy-auf-demselben-gerät); für die VM gilt es genauso, mit Caddy als Paket (`apt install caddy`) und `/etc/caddy/Caddyfile`.

## Terminals

Jede Terminal-Sitzung ist eine **tmux-Sitzung auf dem Server**. Das Browser-Terminal (xterm.js) hängt sich nur daran. Browser schließen, Gerät wechseln, Panel schließen oder eine abgerissene Verbindung beenden die Sitzung deshalb nicht. Das Terminal verbindet sich von selbst neu; tmux zeichnet den Bildschirm dabei neu.

- **Aufbau:**
  - Der tmux-Server läuft als **eigener Benutzerdienst** von `deck` (`agentdeck-tmux`, Socket `/var/lib/agentdeck/tmux/tmux.sock`, Konfiguration `/etc/agentdeck/tmux.conf`).
  - Ein Neustart oder Update von AgentDeck beendet keine Sitzungen; install.sh startet diesen Dienst nie neu.
  - Die Shells laufen auch nicht unter der systemd-Härtung des Web-Dienstes, sondern als normale Prozesse von `deck`.
  - **Ein Neustart der VM beendet alle Sitzungen.** Sie erscheinen dann als „beendet (VM-Neustart)“ und lassen sich mit „Neu starten“ im gleichen Ordner wieder öffnen.
- **Bedienung:**
  - Ein Terminal-Panel ohne Sitzung bietet „Neue Shell“ oder eine laufende Sitzung zum Anhängen an.
  - Das Panel *Sitzungen* listet alle Sitzungen mit Ordner, Startzeit und den Geräten, auf denen sie gerade offen sind.
  - Bewusst beendet wird eine Sitzung nur über den roten Knopf, mit Bestätigung.
  - Strg+Alt+N öffnet eine neue Shell.
- **Mehrere Geräte an einer Sitzung:** Eine Sitzung darf in mehreren Panels und auf mehreren Geräten gleichzeitig offen sein. tmux nutzt `window-size latest`: Das Fenster hat die Größe des Geräts, auf dem zuletzt getippt wurde, die anderen zeigen denselben Inhalt (ggf. mit Rand oder abgeschnitten). Nach dem Wechsel aufs Handy passt sich die Sitzung also dem Handy an und beim Zurückwechseln wieder dem PC.
- **Kopieren und Einfügen:**
  - Mit der Maus markierter Text bleibt markiert; **Strg+C** kopiert ihn in die Zwischenablage (tmux kopiert per OSC 52). Ohne Markierung geht Strg+C wie gewohnt an das Programm. Wer sofortiges Kopieren beim Markieren möchte: *Einstellungen → Terminal → Kopieren bei Markierung*.
  - „c to copy“ in Claude funktioniert ebenfalls (tmux `allow-passthrough`).
  - **Rechtsklick → „Link kopieren“** findet Links auch über mehrere Zeilen.
  - **Strg+Umschalt+C** kopiert eine Markierung des Browser-Terminals.
  - **Strg+V** bzw. Strg+Umschalt+V fügt ein. Abschaltbar; dann geht Strg+V an das Programm.
  - Rechtsklick öffnet ein Menü.
  - Links sind anklickbar.
- **Maus und Verlauf:** Standardmäßig ist die tmux-Maus an. Das Mausrad blättert dann im Verlauf der Sitzung (bis 50 000 Zeilen, einstellbar). Mit der Maus markierter Text bleibt stehen und wird mit Strg+C kopiert (siehe oben). Mit Umschalt markiert man im Browser-Terminal selbst. Die tmux-Maus lässt sich unter *Einstellungen → Terminal* abschalten.
- **Tastenkürzel:** Im Terminal gehen Strg+Buchstabe, Alt+Taste, Tab und Esc an die Shell. Globale Kürzel greifen dort nur mit Strg+Umschalt, Strg+Alt oder einer Funktionstaste.
- **Einstellungen:** Schrift, Größe, Zeilenhöhe (leer bzw. 0 = aus dem Theme), Cursorform und Blinken unter *Einstellungen → Terminal → Darstellung*; Scrollback, Kopieren bei Markierung, Strg+V, Shell, Startordner, Verlauf und Maus in tmux unter *Einstellungen → Terminal*.
- **Auf dem Server:**
  ```bash
  systemctl --user -M deck@ status agentdeck-tmux        # Zustand des tmux-Dienstes
  sudo -u deck tmux -S /var/lib/agentdeck/tmux/tmux.sock ls   # Sitzungen anzeigen
  ```

## KI-Sitzungen und Profile

- **Anbieter:** Die Vorlagen sind Daten (`shared/defaults/providers.json`) und unter *Profile → Anbieter* bearbeitbar. Felder: Befehl, Config-Variable, API-Schlüssel-Variable, Option für Zusatzordner, Anweisungsdatei, Bildformat, Hinweise, Farbe, aktiv. Eigene Anbieter lassen sich hinzufügen, mitgelieferte anpassen und auf das Original zurücksetzen.
- **Installieren:** Unter *Profile → Anbieter* gibt es „Installieren / Aktualisieren / Entfernen“; beim ersten `install.sh` folgt eine Auswahl, sonst geht es mit `install.sh --with-cli claude`.
  - Installiert wird **pro Benutzer `deck`, ohne Root** nach `~/.local`.
  - Claude Code kommt über den offiziellen Download. Geprüft werden die GPG-Signatur des `manifest.json` gegen den Anthropic-Schlüssel (Fingerabdruck `31DDDE24DDFAB679F42D7BD2BAA929FF1A7ECACE`) und die SHA-256 der Binärdatei.
  - Der Update-Kanal (stable/latest) steht unter *Einstellungen → KI-Sitzungen* und wird auch in jedes Profil eingetragen.
- **Geprüfte Anbieter:**

  | Anbieter | Stand |
  |---|---|
  | Claude Code | **geprüft (2026-11-18):** Installationsweg, `CLAUDE_CONFIG_DIR` (auch `.claude.json` mit dem Login liegt im Profilordner), `--add-dir`, `CLAUDE.md`, Login ohne Browser (Link + Code), Bild per Pfad |
  | OpenAI Codex | **geprüft (2026-12-01):** Installation, Anmeldung mit ChatGPT-Konto und Sitzungen funktionieren; vollständiges GitHub-Release-Paket (`codex-package-<arch>-unknown-linux-musl.tar.gz`, SHA-256 gegen die `digest`-Angabe von GitHub) nach `~/.local/share/codex/releases/<version>-<ziel>`, `current`-Verweis und `~/.local/bin/codex` als Symlink darauf (die einzelne Programmdatei reicht nicht: der Hintergrund-Server von Codex braucht das Paket); Start mit `--no-alt-screen` (läuft im normalen Verlauf wie Claude Code; im Vollbildmodus fängt Codex die Maus ab und Markieren ginge nur mit Shift), `CODEX_HOME` pro Profil (`auth.json` mit dem ChatGPT-Login liegt im Profilordner), `--add-dir`, `AGENTS.md`; Anmeldung über den Knopf „Anmelden“ am Profil (`codex login --device-auth`, Link + Code); Sandbox über `bubblewrap` aus den Paketquellen (Ubuntu erlaubt Namespaces dafür per AppArmor-Profil `bwrap-userns-restrict`). Im Docker-Container (`AGENTDECK_CONTAINER=1`) hängt AgentDeck stattdessen `containerArgs` an: `--sandbox danger-full-access --ask-for-approval on-request`, der Container ist dort die Sandbox (bis 0.2.56 `-c approval_policy="untrusted"`; das lehnt Codex seit Version 0.177 ab und beendet sich sofort) |
  | pi | **geprüft (2026-12-13):** mit Qwen auf einem selbst gehosteten llama.cpp-kompatiblen Server getestet; Coding-Agent für eigene Modelle per API (OpenAI-kompatible Server wie llama.cpp, Ollama, vLLM, OpenRouter) und Abos per `/login`. npm-Paket `@earendil-works/pi-coding-agent` mit dem npm von AgentDeck nach `~/.local/share/pi/releases/<version>` (Prüfsumme aus der Registry, `npm audit signatures`, keine Installationsskripte), `current`-Verweis, `~/.local/bin/pi` als Startskript mit festem Node-Pfad (Updates nur über AgentDeck). `PI_CODING_AGENT_DIR` pro Profil; dort `models.json` mit den eigenen Endpunkten, bearbeitbar am Profil (Knopf „Modelle“), sonst Vorlage `shared/defaults/pi-models.json`. AgentDeck setzt `tuiMode: "regular"` in `settings.json` des Profils, wenn nichts eingetragen ist (im Vollbild fängt pi die Maus ab). `AGENTS.md`, Bild per `@pfad`. pi kennt keinen Zusatzordner (`--add-dir`), darf aber ohnehin überall lesen und schreiben; „Wiki einbinden“ übergibt deshalb über das Anbieterfeld `contextArg` (`--append-system-prompt`) einen Hinweis auf den Wiki-Ordner und die `CLAUDE.md` des Wikis. **Achtung:** pi fragt vor Befehlen und Dateiänderungen nicht nach und läuft mit allen Rechten von deck. |
  | Google Antigravity CLI | **geprüft (2026-12-14):** Anmeldung mit Google-Konto auf der VM, Sitzungen, Anmeldung bleibt nach Neustart erhalten (ohne Schlüsselbund speichert agy das Token in `~/.gemini/antigravity-cli/antigravity-oauth-token-unified`; dafür braucht der Prozess `XDG_RUNTIME_DIR` wie in den AgentDeck-Terminals). Nachfolger der Gemini CLI (die seit 18.06.2026 kein kostenloses Kontingent mehr hat). Offizielles Paket wie im Installer von Google: Manifest `…run.app/manifests/linux_<arch>[_musl].json`, Paket aus `storage.googleapis.com/antigravity-public/`, SHA-512 gegen das Manifest (keine Signatur), nach `~/.local/share/agy/releases/<version>`, `~/.local/bin/agy` als Startskript mit `AGY_CLI_DISABLE_AUTO_UPDATE=true` (Updates nur über AgentDeck). agy kennt keinen Ordner pro Profil: Anmeldung, Verlauf und Einstellungen liegen in `~/.gemini`, alle Profile teilen ein Google-Konto. Anmeldung über „Anmelden“ (`agy login --no-browser`, Link + Code). AgentDeck setzt `altScreenMode: "never"` in `~/.gemini/antigravity-cli/settings.json` und verknüpft die gemeinsamen Regeln als `~/.gemini/GEMINI.md` (nur wenn nichts vorhanden), Start mit `--effort high`, `--add-dir`, `AGENTS.md`. Plan-Modus eingebaut (`--mode plan`). |

- **Profile:** Name, Anbieter, Farbe, Anmeldeart (Login im Terminal oder API-Schlüssel), Config-Ordner (Standard `~/.ai-profiles/<anbieter>/<name>`), Standardordner, „Wiki einbinden“, Layout-Vorlage beim Start. Jedes Profil hat seinen eigenen Login und Verlauf; mehrere laufen gleichzeitig.
- **API-Schlüssel:**
  - Sie liegen als einzelne Dateien mit Rechten 600 in `/var/lib/agentdeck/secrets/`.
  - Angezeigt werden sie nur maskiert, gesetzt nur beim Start einer Sitzung als Umgebungsvariable.
  - In tmux sind sie für den Benutzer `deck` sichtbar (`tmux show-environment`).
  - Eine zusätzliche Verschlüsselung mit einem Schlüssel auf demselben Server brächte kaum Schutz und wird bewusst nicht vorgetäuscht.
- **Neue KI-Sitzung** (Roboter-Symbol, Strg+Alt+A):
  - Profil und Ordner wählen. Der Standard ist das **Wiki**; einstellbar unter *Einstellungen → KI-Sitzungen*.
  - „Wiki einbinden“ übergibt den Vault per `--add-dir`.
  - Hat ein git-Projekt offene Änderungen, gibt es einen Hinweis; committet wird nie automatisch.
  - Gestartet wird über eine Login-Shell, die Argumente bleiben dabei getrennt.
- **Gemeinsame Regeln:** `~/.ai-profiles/gemeinsame-regeln.md` gilt für alle Profile. Die Datei wird in jedem Profil als Anweisungsdatei des Anbieters verknüpft (Claude: `CLAUDE.md`, Codex: `AGENTS.md`, Gemini: `GEMINI.md` im Profilordner) und lässt sich unter *Profile → Gemeinsame Regeln* bzw. über das Symbol in der Leiste bearbeiten. Eine eigene Datei im Profil wird nie überschrieben. Beim ersten Anlegen setzt AgentDeck die Pfade von Vault, Projekten und Gedächtnis ein (Vorlage `shared/defaults/shared-rules.md`).
- **Gemeinsames Gedächtnis aller KI-Werkzeuge** (Standard an, `ai.sharedMemory`):
  - Ordner: `<Vault>/.claude-gedaechtnis` (oder `ai.claudeMemoryDir`). AgentDeck legt ihn samt `MEMORY.md` beim Start einer Sitzung an; er liegt im Wiki und wird mit ihm gesichert.
  - Claude Code bekommt ihn als `autoMemoryDirectory` in der `settings.json` des Profils.
  - Codex und andere lesen laut den gemeinsamen Regeln zu Beginn `MEMORY.md` und legen Neues dort ab. Damit sie dort ohne Nachfrage schreiben dürfen, übergibt AgentDeck den Ordner per `--add-dir`, wenn er nicht schon im Startordner liegt.
- **Gemeinsamer Sitzungsverlauf aller Profile eines Anbieters** (Standard an, `ai.sharedSessions`; Anbieterfeld `sessionsDir`):
  - Claude: `projects` im Profilordner wird eine Verknüpfung auf `~/.ai-profiles/claude-sitzungen`. Codex: `sessions` → `~/.ai-profiles/codex-sitzungen`. Damit zeigt `/resume` in jedem Profil alle Sitzungen, und `claude --resume <id>` bzw. `codex resume <id>` klappt auch mit einem anderen Konto.
  - Eingerichtet wird das beim Start einer Sitzung, und nur wenn in dem Profil gerade kein Prozess des Werkzeugs läuft. Sonst kommt ein Hinweis, und der nächste Start holt es nach.
  - Vorhandene Verläufe werden in den gemeinsamen Ordner kopiert. Bei Doppelten gewinnt die neuere Datei, gelöscht wird nichts. Der alte Ordner bleibt als `projects.vor-teilung-<Datum>` bzw. `sessions.vor-teilung-<Datum>` liegen und kann später gelöscht werden.
  - Codex mit geteiltem Verlauf: Das Kontingent je Profil merkt AgentDeck nach jeder Runde in `<Profil>/agentdeck-usage.json` (die Rollout-Dateien gehören dann zu verschiedenen Konten).
- **Antigravity: eigenes Google-Konto je Profil** (Anbieterfeld `profileHome`): agy kennt keine Config-Variable und legt alles in `~/.gemini` ab. Jede Sitzung (und „Anmelden“, „Kontingente“) läuft darum mit `HOME=<Profil>/home`. Dort liegt ein eigener `.gemini`-Ordner, alles andere aus dem echten Home ist verknüpft (bei jedem Start aufgefrischt), damit SSH, git und Programme wie gewohnt funktionieren. Das erste Profil übernimmt das bisherige `~/.gemini` per Verknüpfung (Merkdatei `<Profil-Stammordner>/antigravity-standardkonto`), weitere melden sich selbst an. Code: `server/src/ai/profile-home.ts`.
- **Profilwechsel bei knappem Kontingent** (vorher [Nutzungsbedingungen der KI-Anbieter](#nutzungsbedingungen-der-ki-anbieter) beachten; `ai.autoSwitch`: aus / nachfragen / automatisch, Standard aus; Schwellen `ai.autoSwitchThreshold` für 5 Stunden/Tag und `ai.autoSwitchThresholdLong` für Woche/Monat, je 90 %):
  - Erreicht ein Kontingentfenster des Kontos einer laufenden Sitzung die Schwelle, setzt AgentDeck das Gespräch mit einem anderen Profil desselben Anbieters fort (Anbieterfeld `resumeArgs`, z. B. `--resume {id}` bzw. `resume {id}`). Ziel ist das Profil ohne knappes Fenster mit dem niedrigsten Verbrauch; noch nie benutzte zuletzt. Ein Fenster, dessen Zurücksetzen vorbei ist, zählt als frei.
  - Automatisch nur, wenn die KI fertig ist (Hook „fertig“ mit Sitzungs-ID, `cli/notify.ts`) und seitdem nichts eingegeben wurde. Erst wird die alte Sitzung beendet, dann die neue gestartet; endet die neue innerhalb von 15 s, nimmt AgentDeck das Gespräch mit dem alten Profil wieder auf. Je Sitzung höchstens ein Wechsel in 10 Minuten.
  - „Nachfragen“ zeigt in der Sitzung eine Leiste mit Knopf. Von Hand geht es jederzeit über das Wechsel-Symbol in der Terminal-Leiste (`POST /api/ai/sessions/:id/switch`).
  - Claude, Codex und Antigravity; pi (kein Abo-Kontingent) bleibt außen vor. Antigravity hat keine Hooks: „fertig“ kommt aus der Stille-Erkennung, die Gesprächs-ID aus `history.jsonl` im Home des Profils; zeigt das Terminal eine offene Rückfrage, wird nicht gewechselt. Code: `server/src/ai/auto-switch.ts`, Test: `node --test tools/autoswitch-test.ts`.
- **Projektregeln für alle Werkzeuge** (`ai.linkInstructionFiles`, Standard an): Startet eine Sitzung in Wiki oder Projekt und fehlt die Anweisungsdatei des Werkzeugs, findet das Werkzeug trotzdem die vorhandene: Codex liest `CLAUDE.md` über `project_doc_fallback_filenames` in seiner `config.toml`, pi liest `CLAUDE.md` von sich aus. Für die übrigen (z. B. Antigravity) legt AgentDeck eine kleine echte Datei mit einem Verweis an (bei Claude Code als Import `@AGENTS.md`), die nicht in git-Commits landet. Seit 0.3.4 ohne Verknüpfungen: Windows kann sie über die Samba-Freigabe nicht kopieren (Issue #3).
- **Tab und Kopfzeile:** Der Tab übernimmt den Fenstertitel des Programms (bei Claude der Name der Sitzung) und zeigt die Profilfarbe; darunter stehen Anbieter, Profil und Wiki-Symbol. In der Kopfzeile steht „KI aktiv: n“.

## Bilder und Screenshots ins Terminal

- **Wege:**
  - **Win+Umschalt+S**, dann ins Terminal klicken und **Strg+V**.
  - Bilddateien aufs Terminal ziehen.
  - Knopf „Bild anhängen“ in der Leiste über dem Terminal.

  Enthält die Zwischenablage Text, wird ganz normal Text eingefügt.
- **Ablage:**
  - Das Bild landet unter `<Arbeitsordner>/.deck-anhaenge/` (Ordnername einstellbar) mit vom Server erzeugtem Namen wie `screenshot-2026-11-18-001500-01.png`.
  - Angenommen werden nur PNG, JPEG, WebP und GIF, geprüft am Dateikopf, höchstens 20 MB.
  - In git-Projekten fragt AgentDeck einmal, ob `.deck-anhaenge/` in die `.gitignore` soll.
- **Einfügen:**
  - Ins Terminal kommt nur der Pfad im Format des Anbieters (Claude: `{pfad}`), mit Leerzeichen und **ohne Enter**.
  - Eine Vorschau zeigt Größe und „Rückgängig“; das löscht die Datei, den eingefügten Pfad entfernt man selbst.
- **Panel *Anhänge*:** Bilder einer Sitzung als Miniaturen, Pfad erneut einfügen, löschen.
- **Aufräumen:** Der Timer `agentdeck-cleanup.timer` löscht täglich Anhänge, die älter als 14 Tage sind (einstellbar, 0 = nie), und alte Papierkorb-Einträge.
- **EXIF-Daten** aus JPEGs werden nicht entfernt. Dafür bräuchte es eine Zusatzbibliothek.

## Dateien: Explorer, Vorschau, Editor

- **Stammordner:**
  - **Wiki** (Vault) und **Projekte** sind immer da und hervorgehoben. Weitere Ordner trägst du unter *Einstellungen → Dateien, Editor & Vorschau* ein; sie müssen unter `/home/deck/` liegen.
  - Jeder Pfad wird auf dem Server aufgelöst (realpath) und muss im Stammordner bleiben.
  - Symlinks, die hinausführen, sind sichtbar (kursiv), lassen sich aber nicht öffnen.
  - Am Stammordner steht das **Ziel** („lokal“ oder der SSH-Host). Ordner auf SSH-Hosts (Panel „SSH-Hosts“, Feld „Ordner“) laufen über SFTP.
- **Gesperrt und unsichtbar:**
  - private SSH-Schlüssel, erkannt am Namen *und* am Inhalt
  - `~/.ssh`, der Profil-Ordner (`~/.ai-profiles`), `/var/lib/agentdeck` und `/etc/agentdeck`
- **Baum:**
  - Ordner werden erst beim Aufklappen geladen.
  - Namen wie `node_modules`, `.git`, `.obsidian` sind ausgeblendet; die Liste ist einstellbar, das Augen-Symbol blendet sie ein.
  - Projekte zeigen Branch und die Zahl der Änderungen.
  - Bedienung: Pfeiltasten, Eingabe, Kontextmenü-Taste. Ein Klick auf eine Datei öffnet sie im Editor, Bilder in der Vorschau.
- **Live:**
  - Aufgeklappte Ordner werden überwacht (chokidar), Änderungen erscheinen sofort.
  - Ordner mit mehr als 2000 Einträgen (einstellbar) werden nicht überwacht; dort hilft „Aktualisieren“.
- **Hochladen und Herunterladen:**
  - Dateien auf einen Ordner ziehen oder „Hochladen …“ im Kontextmenü, höchstens 50 MB (einstellbar).
  - Vorhandene Dateien werden nur nach Rückfrage überschrieben.
- **Kontextmenü:**
  - Rechtsklick, am Handy Langdruck.
  - Einträge: Editor, Vorschau, KI hier starten, Shell hier öffnen, neue Datei/neuer Ordner, Umbenennen, Papierkorb, Pfad bzw. Windows-Pfad kopieren (Laufwerke W:/P: einstellbar), Herunterladen, Hochladen, Bild in die aktive Sitzung einfügen, Galerie, git-Änderungen.
  - Reihenfolge und Auswahl: Einstellung „Kontextmenü“.
- **Papierkorb:** Löschen verschiebt nach `<Stammordner>/.deck-papierkorb/<Datum>/…`. Der tägliche Timer `agentdeck-cleanup` löscht Einträge, die älter als 30 Tage sind (*Einstellungen → Dateien, Editor & Vorschau → Papierkorb*, 0 = nie). Von Hand: `agentdeck-admin cleanup-trash`.
- **Vorschau:**
  - Markdown mit Obsidian-Syntax:
    - Wikilinks mit Alias und Überschrift; nicht auflösbare sind rot.
    - Einbettungen `![[…]]` bis Tiefe 2
    - Callouts, Frontmatter als Tabelle, #Tags, ==Markierung==, Aufgaben
    - Rückverweise (per ripgrep)
  - Code mit Zeilennummern und Hervorhebung (Shiki).
  - Bilder; bei PNG die Metadaten (Seed, Prompt, Modell von ComfyUI bzw. A1111).
  - Dateien über 2 MB oder Binärdateien nur mit Hinweis, Bilder bis 20 MB.
  - Die Vorschau lädt bei Änderungen automatisch neu und folgt auf Wunsch dem Editor (Ketten-Symbol).
- **Editor (CodeMirror 6):**
  - Tabs, Suchen/Ersetzen (Strg+F), Mehrfachcursor (Strg+Klick, Alt+Ziehen), Zeilenumbruch umschaltbar
  - `.editorconfig` (Einrückung, Zeilenende, abschließende Leerzeichen, letzte Leerzeile)
  - Markdown-Vorschau daneben, `[[` schlägt Notizen vor; Sprachen werden bei Bedarf geladen.
  - **Speichern (Strg+S) mit Versionsprüfung:** Hat sich die Datei inzwischen geändert (z. B. durch eine KI-Sitzung), bietet der Editor „Unterschiede ansehen“, „Neu laden“ oder „Überschreiben“ an.
  - Änderungen von außen werden ohne eigene Änderungen automatisch übernommen, sonst erscheint ein Hinweis mit „Vergleichen“.
  - Läuft eine KI-Sitzung im Ordner der Datei, zeigt der Editor „KI arbeitet hier“.
- **Galerie:** Bilder eines Ordners, neueste zuerst. Ein Klick öffnet die Großansicht mit Metadaten, Pfeiltasten blättern.
- **Änderungen:** git-Diff einer Datei gegenüber dem letzten Commit, bei Speicherkonflikten der Vergleich „Platte ↔ eigene Fassung“.

## Projekte

Das Panel **Projekte** listet alle Ordner im Projektordner (`/home/deck/projekte`; unter Windows z. B. `P:`, wenn per Samba verbunden).

- **Je Projekt:** Branch, Zahl der nicht eingecheckten Änderungen, ungepushte (↑) und neuere entfernte Commits (↓), letzte Änderung, laufende Sitzungen (Klick öffnet sie). Knöpfe: im Explorer zeigen, Shell, KI-Sitzung, Projekt-Einstellungen, Archivieren.
- **Neues Projekt:** Name nur aus Buchstaben, Ziffern, `-` und `_`. Vorlagen stehen in `shared/defaults/project-templates.json` (leer, statische Webseite, Node.js, Python, WordPress-Plugin), dazu die Optionen Blender- und ComfyUI-Projekt. Immer dabei: README, `.gitignore` (inkl. `.deck-anhaenge/`, `.deck-papierkorb/`), `.gitattributes` mit LF, `.agentdeck.json`; optional die Regeldatei (Vorlage `shared/defaults/project-rules.md`, Name per Einstellung) und `git init` mit erstem Commit. Es wird nie etwas überschrieben, auch nicht bei gleichem Namen in anderer Groß-/Kleinschreibung.
- **Archivieren** verschiebt ein Projekt in den Archiv-Ordner (Einstellung, Standard `_archiv`; eine vorhandene Schreibweise wie `_Archiv` wird übernommen). Mit laufenden Sitzungen geht das nicht. „Zurückholen“ macht es rückgängig. Löschen gibt es in der App bewusst nicht.
- **Projekt-Einstellungen** stehen in `<projekt>/.agentdeck.json` (`description`, `template`, `created`, `settings`). Sie haben Vorrang vor Gerät und global; derzeit gilt das für die Einstellungen mit Ebene „Projekt“ (z. B. „Warnung bei offenen git-Änderungen“). Unbekannte Felder der Datei bleiben beim Speichern erhalten.

## Das Wiki: ein zweites Gehirn, gepflegt von der KI

AgentDeck bringt ein fertiges Wiki mit. Es folgt dem Muster **„LLM Wiki“** von Andrej Karpathy ([Ideendatei](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f)) und ergänzt es um Aufgabenliste, Sitzungsliste, Protokoll-Archiv und ein gemeinsames Gedächtnis aller KI-Werkzeuge.

**Die Idee:** Statt dass die KI bei jeder Frage wieder die Rohdokumente durchsucht (wie bei RAG/NotebookLM), baut sie ein **dauerhaftes, verlinktes Wiki** auf und hält es aktuell. Neue Quellen liest sie ein, fasst sie zusammen und verteilt das Wissen auf die passenden Seiten: Querverweise ergänzen, Widersprüche markieren, Zusammenfassungen nachziehen. Das Wissen wird einmal verdichtet und dann gepflegt, nicht jedes Mal neu zusammengesucht. Du sammelst Quellen, stellst Fragen und gibst die Richtung vor; die KI erledigt das Zusammenfassen, Verlinken und Aufräumen. Gelesen wird in **Obsidian** (Graph-Ansicht, Rückverweise), unter Windows über das Netzlaufwerk `W:` (siehe [Samba](#netzlaufwerke-unter-windows-samba)), oder direkt in AgentDeck (Explorer, Vorschau, Panel **Wiki**).

### Was AgentDeck anlegt

Bei einer **Neuinstallation** legt AgentDeck beim ersten Start einmalig das komplette Gerüst aus der Vorlage `shared/defaults/wiki-vorlage/` im Vault-Ordner (Standard `/home/deck/vault`) an, macht daraus ein git-Repository mit einem ersten Commit und merkt sich das (`/var/lib/agentdeck/wiki-vorlage.done`). Voraussetzung: Der Vault-Ordner ist leer.

> **Updates legen im Wiki nie etwas an, ein vorhandenes Wiki wird nie angefasst.**
> - Als Neuinstallation gilt nur ein völlig neuer Datenordner (noch ohne Datenbank und Passwort); dann legen `install.sh` bzw. das Docker-Startskript die Merkdatei `wiki-vorlage.neu` an. Bei einem Update (`agentdeck-deploy`, `install.sh`, Docker-`update.sh`) fehlt sie, und AgentDeck legt nichts an – auch nicht in einen leeren Vault-Ordner.
> - Liegt im Vault schon irgendetwas, passiert ebenfalls nichts.
> - Danach wird nie wieder geprüft, auch nicht, wenn der Ordner später leer erscheint (z. B. Daten-Disk nicht eingehängt).
> - Ausschalten lässt sich die Vorlage unter *Einstellungen → Projekte & Wiki → Wiki* („Leeres Wiki aus der Vorlage anlegen“).
>
> Wer AgentDeck schon nutzt und die Vorlage nachträglich will: den Inhalt von `shared/defaults/wiki-vorlage/` (auf der VM `/opt/agentdeck/app/shared/defaults/wiki-vorlage/`) selbst in den leeren Vault kopieren und `{{name}}`/`{{date}}` ersetzen.

Den **Namen des Wikis** legst du bei der Installation fest: `install.sh` fragt bei einer Neuinstallation danach (Antwortdatei: `WIKI_NAME=…`), in der Docker-Variante steht er als `WIKI_NAME` in der `.env` (Standard „Wiki“). Er erscheint als Überschrift der `CLAUDE.md`, in `.claude/wiki.json` und in den Meldungen der Hooks (z. B. „Todo.md (Mein Wiki): 2 offene Fragen …“). **Später umbenennen** geht nur von Hand, AgentDeck ändert das Wiki nie: in `.claude/wiki.json` den Wert `name` und die erste Zeile der `CLAUDE.md` („# <Name> — Schema“) anpassen.

### Ordnerstruktur

```
vault/
├── CLAUDE.md              Schema: alle Regeln, nach denen die KI das Wiki pflegt (von dir und der KI erweiterbar)
├── index.md               Katalog aller Wiki-Seiten, nach Kategorie und Thema, je Seite ein kurzer Satz
├── log.md                 Protokoll des aktuellen Monats (nur anhängen), Einträge "## [Datum] ingest|query|lint | Titel"
├── log/                   Monatsarchive des Protokolls (log/2026-11.md …)
├── Todo.md                offene Fragen an dich und offene Aufgaben, mit Datum, Thema und wer dran ist
├── sessions.md            alle KI-Sitzungen dieses Wikis zum Wiederaufnehmen (wird automatisch erzeugt)
├── Wiki-Übersicht.base    Obsidian-Base: Seiten nach Status (aktiv / stillgelegt / abgelöst / umgesetzt)
├── raw/                   Rohquellen: Artikel, PDFs, Notizen, Exporte – die KI liest nur, ändert nie
│   └── assets/            Bilder und Anhänge (Ziel des Obsidian Web Clippers)
├── wiki/                  gehört der KI: alles, was sie schreibt und pflegt
│   ├── sources/           eine Seite je eingelesener Quelle (Zusammenfassung, Herkunft, Datum)
│   ├── entities/          Dinge mit Namen: Personen, Orte, Organisationen, Projekte, Geräte, Server
│   └── concepts/          Themen, Ideen, Anleitungen, Abläufe, wiederkehrende Muster
├── .claude-gedaechtnis/   gemeinsames Gedächtnis aller KI-Werkzeuge (MEMORY.md + eine Datei je Fakt)
├── .claude/
│   ├── settings.json      Hooks: Sitzungsliste und Todo-Erinnerung bei jedem Claude-Start
│   ├── wiki.json          Name des Wikis
│   └── scripts/           update-sessions.mjs, todo-reminder.mjs, wiki-reminder.mjs und ihre Einstellungsdateien
├── .obsidian/app.json     Anhänge landen in raw/assets
└── .gitignore             Obsidian-Arbeitsstand, Papierkorb, AgentDeck-Anhänge, *.bak
```

Weitere Ordner unter `wiki/` (z. B. `wiki/synthesis/` für übergreifende Auswertungen) legt die KI erst an, wenn sich eine echte Kategorie ergibt.

### Die Dateien im Einzelnen

- **`CLAUDE.md` (Schema)** – das Herzstück. Es legt fest, wie die KI arbeitet: Sprache (Deutsch), wem welcher Ordner gehört, Dateinamen (Title Case, gleich dem `[[Wikilink]]`), Frontmatter jeder Seite (`type`, `status`, `tags`, `created`/`updated`, bei Quellen `source-type`, `url`, `raw-file`), Seitenformat (Kurzdefinition oben, Abschnitt `## Quellen` unten), wie Widersprüche markiert werden (⚠️ statt stillschweigend überschreiben), was ins Wiki, ins Gedächtnis oder in die Projekt-README gehört, und die Arbeitsabläufe unten. Ihr erweitert das Schema gemeinsam, sobald sich etwas bewährt.
- **`index.md`** – der Einstieg für die KI: Vor jeder Antwort liest sie zuerst den Index und springt dann in die passenden Seiten. Bis etwa 100 Quellen reicht das ohne Suchmaschine.
- **`log.md`** – Zeitachse des Wikis. Jeder Eintrag beginnt mit `## [JJJJ-MM-TT] ingest | …` (oder `query`, `lint`), damit sich das Protokoll mit einfachen Werkzeugen auswerten lässt (`grep "^## \[" log.md | tail -5`). Am Monatsende wandert der Monat nach `log/`.
- **`Todo.md`** – offene Fragen (brauchen deine Entscheidung) und offene Aufgaben, Format `- [ ] **Titel** #thema ➕ Datum 📅 fällig — Beschreibung [[Quelle]]`, mit `#nutzer`/`#ki` für „wer ist dran“. Erledigtes wird abgehakt und nach „Erledigt“ verschoben, nie gelöscht. Beim Start jeder Claude-Sitzung meldet ein Hook die offenen Fragen und fälligen Punkte, das Panel **Wiki** zeigt sie ebenfalls.
- **`sessions.md`** – jede KI-Sitzung, die im Wiki lief (Claude Code, Codex, pi und Antigravity; die drei letzten mit Präfix „Codex:“, „pi:“, „Antigravity:“), mit Datum, Session-ID und Titel; so findest du ein altes Gespräch wieder (`claude --resume <id>`, `codex resume <id>`, `pi --session <id>`, `agy --conversation <id>`). Antigravity-Gespräche liest das Skript aus `~/.gemini/antigravity-cli/conversation_summaries.db` (braucht `node:sqlite`, ab Node 22.13 ohne Schalter). Das Skript `.claude/scripts/update-sessions.mjs` erzeugt die Datei bei jedem Sitzungsstart und -ende neu. Hat eine Sitzung eine Wiki-Seite bekommen, ersetzt die KI die Beschreibung durch den Link darauf; das bleibt erhalten. Einstellbar über Textdateien in `.claude/scripts/`:
  - `sessions-themen.txt` – Themengruppen, je Zeile `Name | Suchmuster` (z. B. `Server | Docker|Backup|DNS`); ohne Einträge gibt es eine Tabelle.
  - `sessions-ignore.txt` – Sitzungen ausblenden, `sessions-titles.txt` – feste Titel, `sessions-pfade.txt` – frühere Pfade des Wikis nach einem Umzug.
- **`Wiki-Übersicht.base`** – Tabelle in Obsidian über alle Entity- und Concept-Seiten, gefiltert nach `status` (aktiv, stillgelegt/abgelöst, zuletzt geändert).
- **`.claude-gedaechtnis/`** – das gemeinsame Gedächtnis (siehe [KI-Sitzungen](#ki-sitzungen-und-profile)): Vorlieben und Arbeitsregeln, die für jede Sitzung gelten. Es liegt im Wiki und wird mit ihm in git gesichert.

### Die drei Arbeitsweisen

1. **Ingest – eine Quelle einlesen.** Datei nach `raw/` legen (Explorer, das Samba-Laufwerk, z. B. `W:\raw`, oder Obsidian Web Clipper) und der KI sagen: „Lies `raw/…` ein.“ Sie liest die Quelle, bespricht kurz die Kernaussagen mit dir, legt `wiki/sources/<Titel>.md` an, aktualisiert oder erstellt die betroffenen Seiten in `entities/` und `concepts/` (oft 10–15 Seiten), trägt alles in `index.md` ein und schreibt einen Eintrag in `log.md`. Auch eine abgeschlossene Arbeitssitzung (z. B. an einem Projekt) wird so festgehalten, dann ohne Rohdokument.
2. **Query – eine Frage stellen.** Die KI liest den Index, dann die passenden Seiten, und antwortet mit Verweisen. Hat die Antwort eigenen Wert (ein Vergleich, eine Analyse), schlägt sie vor, sie als neue Seite abzulegen – gute Antworten sollen nicht im Chatverlauf verschwinden.
3. **Lint – Gesundheitscheck.** „Lint das Wiki“: Die KI sucht Widersprüche, veraltete Aussagen, Seiten ohne eingehende Links, häufig erwähnte Begriffe ohne eigene Seite und fehlende Querverweise und schlägt neue Fragen und Quellen vor.

### Erste Schritte

1. KI-Sitzung im Wiki starten (Roboter-Symbol, Ordner „Wiki“). Solange `wiki/` leer ist, erklärt die KI laut Schema kurz das Prinzip, fragt, worum es im Wiki gehen soll, und führt dich Schritt für Schritt durch das erste Einlesen.
2. Erste Quelle nach `raw/` legen und einlesen lassen. In `Todo.md` steht dafür schon der erste Punkt.
3. In Obsidian den Vault-Ordner (z. B. das Samba-Laufwerk `W:\`) als Vault öffnen und zusehen, wie die Seiten entstehen (Graph-Ansicht).

**Tipps:** Obsidian Web Clipper speichert Webartikel als Markdown direkt nach `raw/`; „Anhänge für aktuelle Datei herunterladen“ holt Bilder nach `raw/assets/`. Die Plugins *Dataview* und *Bases* werten das Frontmatter aus, *Marp* macht aus Wiki-Inhalten Folien. Das Wiki ist ein git-Repository – jede Änderung bleibt nachvollziehbar und lässt sich zurücknehmen (siehe nächster Abschnitt).

## Wiki: Sicherung, Sitzungsänderungen, Suche

Der Vault (`/home/deck/vault`; unter Windows z. B. `W:` per Samba) ist ein git-Repository. AgentDeck nutzt das, damit sich jede Änderung einer KI nachvollziehen und einzeln zurücknehmen lässt.

- **Vorab-Sicherung:** Vor jeder KI-Sitzung im Wiki oder mit „Wiki einbinden“ zeigt AgentDeck ungesicherte Änderungen im Vault (z. B. aus Obsidian) und sichert sie als Commit „Manuelle Änderung – <Datum>“. „Abbrechen“ startet nichts. Einstellung „Vorab-Sicherung vor Sitzungen mit Wiki-Zugriff“ (Standard an).
- **Sicherungen des ganzen Wikis** (Panel **Wiki** → Reiter „Sicherungen“ oder *Einstellungen → Projekte & Wiki*): täglicher Schnappschuss samt git-Verlauf, Unverändertes braucht keinen zusätzlichen Platz. Einzelne Dateien oder das ganze Wiki lassen sich zurückholen. Auf Wunsch gehen die Sicherungen verschlüsselt an andere Orte: WebDAV (z. B. Nextcloud), SFTP, S3, Google Drive, Dropbox oder OneDrive (restic und rclone). Das Sicherungs-Passwort außerhalb des Rechners aufbewahren.
- **Sitzungsänderungen** (Panel **Wiki** → Reiter „Sitzungsänderungen“): AgentDeck merkt sich je Sitzung den Startzustand (Commit) in `/var/lib/agentdeck/wiki-sessions.json` und zeigt alle Dateien, die sich seitdem geändert haben – committet oder nicht, neu, geändert oder gelöscht. Klick zeigt den Diff. **Übernehmen** committet noch offene Änderungen und blendet die Datei aus; **Zurücksetzen** stellt den Stand vom Sitzungsstart wieder her und hält das als Commit fest; beides einzeln oder für alles. Änderungen, die du während der Sitzung selbst machst, erscheinen hier ebenfalls.
- **Verlauf:** die letzten Commits des Vaults mit Dateien und Diff je Datei.
- **Übersicht:** Schnellzugriff (Einstellung `wiki.quickLinks`), fällige Punkte und offene Fragen aus `Todo.md` (Klick springt zur Zeile), zuletzt geänderte Notizen, letzte Einträge aus `log.md`.
- **„KI arbeitet hier“:** Läuft eine KI-Sitzung mit Wiki-Zugriff, zeigen Kopfzeile („KI im Wiki“), Wiki-Panel, Editor und Vorschau einen Hinweis. Dann bitte nicht gleichzeitig über Windows im Wiki bearbeiten.
- **Suche** (Panel **Suche**, Befehle „Im Wiki suchen“ / „In Projekten suchen“): Volltextsuche mit `rg` in einem Stammordner oder Unterordner, wahlweise Groß/klein, ganzes Wort, regulärer Ausdruck und Dateifilter (`*.md`). Ausgeblendete Ordner und gesperrte Dateien (private Schlüssel, auch per Inhaltsprüfung) erscheinen nie. Klick öffnet die Datei im Editor an der Zeile.
- **Wiki-Hooks:** `sessions.md` und die Todo-Erinnerung erzeugen die Node-Skripte `.claude/scripts/update-sessions.mjs` und `todo-reminder.mjs` im Vault; sie laufen am PC und auf der VM gleich (Node von PATH, sonst `/opt/agentdeck/node`).
- **Wiki-Erinnerung nach Commits:** Mit der Einstellung `ai.wikiReminder` (Standard an) trägt AgentDeck beim Start einer Claude-Sitzung einen Stop-Hook in die `settings.json` des Profils ein (`.claude/scripts/wiki-reminder.mjs` im Vault). Wurde in der Sitzung in einem Projekt committet und die Wiki-Seite des Projekts seitdem nicht geändert, erinnert er Claude einmal je Commit-Stand daran, das Wiki nachzuziehen – oder kurz zu sagen, warum es noch nicht dran ist (z. B. Abnahme offen). Die Wiki-Seite findet er über `wikiPage` in `.agentdeck.json`, den Eintrag „Wiki-Seite:“ in der `CLAUDE.md` des Projekts oder eine Seite mit dem Ordnernamen.

## GPU-Aufträge und Worker

Blender und ComfyUI laufen auf dem Windows-PC mit der Grafikkarte. Dort fragt ein kleiner PowerShell-Worker AgentDeck regelmäßig nach Aufträgen (Pull-Prinzip). Der PC öffnet keinen Port, ComfyUI bleibt auf `127.0.0.1`.

- **Warteschlange** (Panel **GPU-Aufträge**, SQLite in der AgentDeck-Datenbank):
  - Gemeinsam für Blender, ComfyUI und Videoschnitt. Es läuft immer nur ein Auftrag.
  - Ablauf: *wartet auf Freigabe* → *freigegeben* → *läuft* → *fertig* / *Fehler* / *abgebrochen*, oder *abgelehnt*.
  - Freigegebene Aufträge laufen in der Reihenfolge der Freigabe und lassen sich mit ↑/↓ umsortieren.
- **Freigabe:**
  - Jeder neue Auftrag wartet auf Freigabe. „Prüfen“ zeigt die Parameter und die Eingaben farbig: Skripte als Python, Workflows als JSON.
  - Beim Freigeben speichert AgentDeck die SHA-256-Prüfsummen aller Eingaben. Ändert sich danach eine Eingabe, endet der Auftrag mit „Eingabe nach Freigabe geändert“. Geprüft wird beim Abholen auf dem Server und vor dem Start noch einmal im Worker.
  - **Automatische Freigabe** ist pro Projekt und Art einschaltbar, in den Projekt-Einstellungen unter `gpu.autoApprove.blender` bzw. `gpu.autoApprove.comfy`. Standard ist aus. Blender-Skripte laufen dann ungesehen auf dem PC.
- **Videoschnitt (ab Worker 0.17):** ffmpeg auf dem PC rechnet einen Schnittplan aus dem Projekt (`deck-video cut <plan.json>`): Kamerafahrten über Fotos, Bildfolgen, Einblendungen, Überblendungen, Verkleinern. Nur feste Schritte, keine eigenen Befehle; der Worker prüft jeden Aufruf selbst noch einmal. Keine automatische Freigabe je Projekt. Format: [Handbuch](docs/manual/de/11-gpu-jobs.md#videoschnitt).
- **Abbrechen:** Ein noch nicht gestarteter Auftrag endet sofort. Bei einem laufenden Auftrag bekommt der Worker das Signal mit dem nächsten Herzschlag.
- **Eingaben:** nur Dateien innerhalb des Projekts. Geprüft wird per realpath; Symlinks nach außen, `..` und absolute Pfade werden abgelehnt.
- **Testauftrag:** „Testauftrag“ im Panel meldet Blender-Version, ComfyUI-Status und ob das Projektlaufwerk verbunden ist.

### Worker-Token

- Im GPU-Panel unter „Worker einrichten → Neues Token“ erzeugen. Das Token wird **nur einmal angezeigt**, AgentDeck speichert nur seinen SHA-256-Hash. Widerrufen geht jederzeit; danach lehnt AgentDeck jede Anfrage mit diesem Token ab.
- Das Token berechtigt nur zu den Pfaden `/api/worker/*` (Herzschlag, Auftrag holen, Log, Ergebnis). Der Login-Cookie gilt dort nicht, das Token dagegen nirgends sonst.
- Die Worker-Pfade sind nur aus erlaubten Netzen erreichbar. Standard sind die LAN- und VPN-Netze aus `/etc/agentdeck/config.json`, anpassbar über die Einstellung `gpu.workerNetworks`. Hinter dem Proxy zählt die echte Adresse aus `X-Forwarded-For`; Voraussetzung ist, dass der Proxy in `trustProxy` steht.
- Einstellungen (Gruppe „GPU-Aufträge“): Abfrageintervall (Standard 10 s, der Worker übernimmt es), Offline-Grenze (45 s), erlaubte Netze, Zahl der angezeigten beendeten Aufträge.

### Worker auf dem Windows-PC einrichten

Es braucht nur PowerShell 5.1, keine Adminrechte und keine Installation von Programmen. Alles steckt in **einer** Datei, `worker/AgentDeck-Worker.ps1`: ohne Schalter läuft der Worker, `-Install` richtet ein, `-Uninstall` entfernt. Sie lässt sich im GPU-Panel herunterladen.

1. Im GPU-Panel ein Token erzeugen.
2. `AgentDeck-Worker.ps1` herunterladen. Am einfachsten: **Rechtsklick → „Mit PowerShell ausführen“** (ein Doppelklick öffnet unter Windows absichtlich nur den Editor). Ist noch nichts eingerichtet, startet die Datei dann selbst die Einrichtung und lässt das Fenster am Ende offen. Alternativ im Download-Ordner in PowerShell:
   ```powershell
   Unblock-File .\AgentDeck-Worker.ps1
   powershell -ExecutionPolicy Bypass -File .\AgentDeck-Worker.ps1 -Install
   ```
   Das Skript zeigt zuerst, was es tun wird. `-DryRun` schreibt nichts, `-NoTask` legt keine geplante Aufgabe an.
3. Es fragt ab: AgentDeck-Adresse, Laufwerk der Projekte (`P:`), Pfad zu `blender.exe` (Vorschlag aus Desktop oder Programme), Pfad zu `ffmpeg.exe` (Vorschlag aus dem Suchpfad, leer = kein Videoschnitt), ComfyUI-Adresse (nur `127.0.0.1`/`localhost`), ComfyUI-Ausgabeordner (aus dem laufenden ComfyUI gelesen oder der Standard von Comfy Desktop), ob ComfyUI bei Bedarf selbst gestartet werden soll (nur wenn eine Comfy-Desktop-Installation gefunden wird) und nach wie vielen Minuten ohne Auftrag es wieder beendet wird, Abfrageintervall und das Token (Eingabe unsichtbar).
4. Es legt `%LOCALAPPDATA%\AgentDeck-Worker\` an: eine Kopie von sich selbst, `config.json`, das Token als `token.dat` (DPAPI, nur für diesen Windows-Benutzer lesbar) und später `worker.log`. Dann testet es die Verbindung mit einem Herzschlag.
5. Zum Schluss legt es die geplante Aufgabe **AgentDeck-Worker** an (bei Anmeldung, nur der eigene Benutzer, ohne erhöhte Rechte; so ist `P:` verbunden und die GPU des Benutzers nutzbar) und eine Startmenü-Verknüpfung „AgentDeck-Worker“.

**Fenster und Infobereich:** Der Worker zeigt ein kleines Fenster: Status (verbunden, arbeitet, pausiert, keine Verbindung), AgentDeck-Adresse, letzter Kontakt, Blender-Version, ComfyUI erreichbar, Projektlaufwerk verbunden, aktueller Auftrag, erledigte Aufträge, letzter Fehler und die letzten Log-Zeilen; Knöpfe Pausieren (holt keine neuen Aufträge, meldet sich weiter), Jetzt prüfen, AgentDeck öffnen, Log-Ordner, Beenden. **Schließen (X) blendet das Fenster nur aus**; der Worker läuft weiter, sein farbiges Symbol sitzt im Infobereich unten rechts (Doppelklick öffnet, Rechtsklick: Öffnen, Pausieren, AgentDeck öffnen, Log-Ordner, Beenden). Bei der Anmeldung startet er nur mit dem Symbol; die Startmenü-Verknüpfung öffnet das Fenster bzw. holt es nach vorn (es läuft immer nur ein Worker je Benutzer). Ohne Fenster: `-Console`.

Entfernen: `powershell -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\AgentDeck-Worker\AgentDeck-Worker.ps1" -Uninstall`. Das beendet den Worker, löscht die Aufgabe und den Ordner. Danach das Token im Panel widerrufen.

**ComfyUI bei Bedarf (ab Worker 0.13):** Kommt ein ComfyUI-Auftrag und ist kein ComfyUI erreichbar, startet der Worker den ComfyUI-Server der Comfy-Desktop-Installation selbst, ohne Oberfläche und nur auf `127.0.0.1` (Python, Modelle, Erweiterungen und Ordner wie in Comfy Desktop; Pfade aus `%APPDATA%\Comfy Desktop\installations.json`). Der erste Auftrag dauert dadurch etwa 20–60 s länger. Nach `comfyIdleMinutes` ohne Auftrag (Standard 10) beendet er ihn wieder, ebenso vor Blender-Aufträgen (Grafikspeicher), beim Start von Comfy Desktop und beim Beenden des Workers. Läuft Comfy Desktop, nutzt er dessen ComfyUI, auch wenn es wegen eines Portkonflikts auf einen anderen Port ausgewichen ist. Log des Servers: `comfy-server.log` / `comfy-server-fehler.log` im Worker-Ordner. Abschalten: `"comfyAutostart": false` in `config.json` (oder bei `-Install` verneinen). Das GPU-Panel zeigt dann „ComfyUI: aus, startet bei Bedarf“.

Der Worker startet nur `blender.exe`, `ffmpeg.exe` und den ComfyUI-Server der Comfy-Desktop-Installation und spricht ComfyUI nur auf `127.0.0.1` an. Er aktualisiert sich nie selbst. Nach einem AgentDeck-Update mit neuer Worker-Version die neue Datei herunterladen und mit `-Install` erneut ausführen; Werte und Token werden als Vorschlag übernommen.

**Grafikkarte für Blender (ab Worker 0.14):** Beim Start (und wenn sich `blender.exe` ändert) fragt der Worker Blender, mit welchen Grafikkarten es rendern kann (OptiX, CUDA, HIP, oneAPI, Metal), und meldet sie. Das GPU-Panel zeigt die Liste. Steht **Einstellungen → GPU-Aufträge → Render-Gerät für Blender (Cycles)** auf „Automatisch“ (Standard), nimmt AgentDeck das schnellste Verfahren: OptiX vor CUDA (NVIDIA; OptiX ab GTX 900, am schnellsten mit RTX), HIP (AMD), oneAPI (Intel Arc). Ohne Karte oder mit einem älteren Worker gilt die Einstellung in Blender. Der Worker spricht Deutsch und Englisch (`-Lang de|en`, sonst die Sprache von Windows).

## Desktop-App für Windows

`desktop/` enthält **AgentDeck Desktop**, eine kleine App für Windows und Linux (Tauri 2; WebView2 bzw. WebKitGTK), die AgentDeck in einem eigenen Fenster ohne Adressleiste und Tabs zeigt. Sie fragt beim ersten Start nach der Adresse, behält die Anmeldung und spricht Deutsch und Englisch. Downloads unter *Releases* (Tags `desktop-v*`) und direkt in AgentDeck unter **Einstellungen → Konto, Geräte & Sicherung → Desktop-App**; dort zeigt die App auch ihre Version, und AgentDeck weist auf eine neuere hin (ab App 0.2.2). Bauen und Einzelheiten: [desktop/README.de.md](desktop/README.de.md).

## Netzlaufwerke unter Windows (Samba)

Mit `install.sh --with-samba` (oder `WITH_SAMBA=yes` in der Antwortdatei) gibt die VM zwei Ordner frei. Spätere Updates behalten die Freigaben bei.

| Freigabe | Ordner | Vorschlag unter Windows |
|---|---|---|
| `\\<VM-IP>\wiki` | Vault (`/home/deck/vault`) | **W:** |
| `\\<VM-IP>\projekte` | Projekte (`/home/deck/projekte`) | **P:** |

- **Zugang:** eigener Samba-Benutzer `deck-smb` (Systemkonto ohne Login). Alle Dateien werden trotzdem als `deck` angelegt, KI-Sitzungen und Windows sehen also dieselben Rechte.
  - Das Passwort fragt install.sh ab oder erzeugt es zufällig. Ein zufälliges steht in `/root/agentdeck-samba-passwort.txt`; die Datei nach dem Eintragen in Windows löschen. Anzeigen lässt es sich auch unter Einstellungen → Netzlaufwerke (gespeichert in `/etc/agentdeck/samba-user.cred`, `root:deck` 0640).
  - Ändern: `smbpasswd deck-smb`
- **Sicherheit:** nur SMB3, kein NetBIOS, keine Gäste, Zugriff nur aus den LAN- und WireGuard-Netzen der Konfiguration. Die Firewall (Proxmox oder `--with-firewall`) muss TCP 445 aus diesen Netzen erlauben.
- **Ausführungsrechte (getestet 2026-11-21):** Bearbeiten an Ort und Stelle (die meisten Editoren, Obsidian) und Anhängen behalten `+x`. Verloren geht es bei Programmen, die eine neue Datei schreiben und über die alte umbenennen (z. B. „Safe Write“ von JetBrains), und bei neu unter Windows angelegten Dateien (dort gilt `create mask = 0664`). Dann auf der VM `chmod +x <datei>`; in git-Projekten zeigt `git status` die Änderung des Modus an. Zum *Starten* von Windows aus (z. B. eine auf der VM gebaute `.exe`) braucht es `+x` nicht: Die Freigaben setzen `acl allow execute always = yes`.
- **Verknüpfungen (Symlinks):** Windows sieht sie über die Freigabe als Analysepunkt (Reparse-Punkt). Öffnen geht, Kopieren, Abgleich und Sicherung scheitern daran (WinError 2). AgentDeck legt in Wiki und Projekten deshalb seit 0.3.4 keine an. Ältere Projekte haben noch `AGENTS.md → CLAUDE.md`: auf der VM mit `git rm AGENTS.md` (bzw. `rm AGENTS.md` ohne git) entfernen, Codex und pi finden `CLAUDE.md` auch so.
- **Sichtbarkeit:** `.obsidian` und `.git` bleiben sichtbar (Obsidian braucht sie). `.deck-anhaenge` und `.deck-papierkorb` sind als versteckt markiert. `.ssh` und `.ai-profiles` sind gesperrt.
- **Melde-Dienst `agentdeck-smbnotify`:** Samba meldet Änderungen, die direkt auf dem Server passieren (KI-Sitzungen, AgentDeck), nur für den obersten Ordner einer Freigabe. Obsidian und der Windows-Explorer würden Änderungen in Unterordnern deshalb nicht sehen. Der Dienst beobachtet den Vault (W:) und den Projektordner (P:) und schaltet bei jeder Änderung über SMB kurz das Archiv-Attribut um (`smbclient`, eigenes Konto `deck-notify`, Zugang in `/etc/agentdeck/smbnotify.cred`). Samba meldet die Änderung dann an Obsidian, meist nach ein bis zwei Sekunden. Aus `.git` nur Objekte, Refs, HEAD und Index; `.obsidian`, `node_modules`, `.venv`/`venv`, `__pycache__`, Papierkorb und Anhänge werden nicht gemeldet.
- **Konfiguration:** `/etc/samba/agentdeck-global.conf` und `/etc/samba/agentdeck-shares.conf`. `smb.conf` enthält nur zwei markierte Include-Zeilen und wird vorher nach `/var/backups/agentdeck/` gesichert. `uninstall.sh` entfernt die Freigaben wieder, Samba selbst bleibt.

**Laufwerke verbinden** (Windows 11):

1. Explorer → *Dieser PC* → *…* → *Netzlaufwerk verbinden*.
2. Laufwerk `W:`, Ordner `\\192.168.1.50\wiki`.
3. Haken bei *Verbindung bei Anmeldung wiederherstellen* und *Verbindung mit anderen Anmeldeinformationen herstellen*.
4. Benutzer `deck-smb` und das Passwort eingeben, *Anmeldedaten speichern* anhaken.
5. Dasselbe mit `P:` und `\\192.168.1.50\projekte`.

Die IP-Adresse statt des Namens verwenden: `agentdeck.example.com` zeigt auf den Reverse-Proxy, nicht auf die VM.

**Regel:** Über Windows nur bearbeiten, wenn keine KI-Sitzung im selben Ordner arbeitet. Der Editor in AgentDeck erkennt Konflikte, Obsidian und andere Windows-Programme nicht.

## Oberfläche anpassen

Alles, was sich anpassen lässt, sind Daten (JSON) und wird beim Laden gegen ein Schema geprüft. Ungültige Werte werden durch den Standard ersetzt und oben als Hinweis angezeigt; die App stürzt dadurch nie ab.

- **Gerät:** Beim ersten Öffnen in einem Browser wählst du ein Gerät, z. B. „Büro-PC“ oder „Handy“. Layout, Bereichsleiste, Tastenkürzel und Geräte-Einstellungen gelten je Gerät. Gespeichert wird auf dem Server unter `/var/lib/agentdeck/config/`, im Browser liegt zusätzlich ein Zwischenstand für den schnellen Start.
- **Layout:**
  - Panels lassen sich an Tabs ziehen und links, rechts, oben, unten oder als Tab andocken.
  - **Doppelklick auf einen Tab** maximiert, ein zweiter Doppelklick stellt wieder her. Dasselbe geht mit Strg+Umschalt+Eingabe.
  - Die Knöpfe rechts in der Gruppe: einklappen, maximieren, in ein eigenes Fenster lösen (Pop-out).
  - Der letzte Zustand wird automatisch gemerkt.
- **Vorlagen:** Über das Layout-Symbol oben oder *Einstellungen → Darstellung & Layout → Layout-Vorlagen*. Mitgeliefert sind „Nur KI“, „KI + Editor“, „Arbeitsbereich“, „Review“, „GPU“ und „Handy“. Die eigene Vorlage speichert man über „Aktuelles Layout speichern“. Vorlagen lassen sich umbenennen, löschen, als Standard setzen (Stern), exportieren und importieren. Die Kürzel Strg+Umschalt+1 bis 5 wechseln zwischen den mitgelieferten Vorlagen.
- **Bereichsleiste:** Reihenfolge und Untermenüs änderst du unter *Einstellungen → Darstellung & Layout → Leisten bearbeiten* (per Ziehen dort; in der Leiste selbst bewusst nicht, damit nichts versehentlich verrutscht). Position (links, rechts, oben, unten), Beschriftung und Sichtbarkeit der Einträge stehen unter *Einstellungen → Darstellung & Layout* (Bereichsleiste, „Leisten bearbeiten“), ebenso die Statusanzeigen der Kopfzeile.
- **Befehlspalette:** Strg+Umschalt+P oder F1. Darüber erreichst du alle Aktionen, Panels und Layout-Vorlagen. In Firefox öffnet Strg+Umschalt+P ein privates Fenster; dort F1 benutzen.
- **Tastenkürzel:** *Einstellungen → Tastenkürzel*: „+ Kürzel“ anklicken und die Tasten drücken. Konflikte und Kürzel, die der Browser oder das Terminal selbst nutzt, werden markiert. Im Terminal-Fokus gehen Strg+Buchstabe, Alt+Taste, Tab und Esc an die Shell; globale Kürzel brauchen dort Strg+Umschalt, Strg+Alt oder eine Funktionstaste. Strg+Alt mit Ziffern oder Buchstaben, die mit AltGr ein Zeichen ergeben (z. B. @, €, µ, ²), sind auf deutschen Tastaturen nicht belegt.
- **Hell/Dunkel:** Das Sonne-/Mond-Symbol oben wechselt zwischen Dunkel, Hell und „wie das System“. Welches Theme in welchem Modus gilt, stellst du unter *Einstellungen → Darstellung & Layout* ein.
- **Themes:** *Einstellungen → Darstellung & Layout → Themes bearbeiten*: Ein mitgeliefertes Theme duplizieren und dann anpassen. Einstellbar sind Farben, Schriften und Schriftgrößen (getrennt für Oberfläche, Editor und Terminal), Zeilenhöhe, Dichte und Eckenradius. Themes lassen sich exportieren und importieren.
- **Einstellungen:** Die Reiter werden aus dem Schema erzeugt. Es gibt eine Suche, geänderte Werte sind markiert, und man kann einzeln oder je Gruppe zurücksetzen. Die Rangfolge ist Projekt > Gerät > alle Geräte > Standard; woher ein Wert stammt, steht neben dem Namen. Unter „JSON“ lassen sich alle Werte direkt bearbeiten, beim Speichern wird geprüft.
- **Export/Import:** *Einstellungen → Konto, Geräte & Sicherung* schreibt eine Datei mit allen Einstellungen, Vorlagen, Themes, Geräten und Kürzeln. Passwörter und Schlüssel sind nie enthalten. Ein Import ersetzt alles und führt nichts aus.

## Erweitern: neue Einstellung, neues Panel

- **Neue Einstellung:**
  1. Einen Eintrag in `shared/src/settings.ts` (`SETTINGS`) anlegen: Schlüssel, Typ, Standard, Gruppe, Beschreibung, Gültigkeit (`global` / `device` / `project`), ggf. min/max/Optionen.
  2. An der Stelle, die ihn braucht, mit `useSetting("schlüssel")` bzw. `getSetting(...)` lesen.

  Die Einstellungsseite muss man nicht anpassen.
- **Neues Panel:**
  1. Einen Eintrag in `shared/src/panels.ts` anlegen (ID, Titel, Symbol, mehrfach erlaubt).
  2. Die Komponente in `web/src/registry/panels.tsx` eintragen.

  Bereichsleiste, Befehlspalette und Layouts finden es dann automatisch.
- **Neue Aktion:** Einen Eintrag in `web/src/registry/actions.ts` anlegen. Ein Standard-Kürzel kommt optional in `shared/defaults/ui.json`.
- **Mitgelieferte Vorlagen, Themes, Leisten:** `shared/defaults/*.json`.

## Firewall in der VM

`install.sh --with-firewall` (bzw. `WITH_FIREWALL=yes`) legt eine eigene nftables-Tabelle `inet agentdeck` an. Andere Tabellen (z. B. von Docker) und `/etc/nftables.conf` bleiben unberührt. Eingehend erlaubt sind:

- SSH aus den LAN- und WireGuard-Netzen
- der AgentDeck-Port nur vom Reverse-Proxy (`TRUST_PROXY`)
- SMB (TCP 445) aus LAN und WireGuard, wenn Samba eingerichtet ist
- `FIREWALL_EXTRA_PORTS` (TCP) aus LAN und WireGuard, z. B. für Entwicklungs-Server
- ICMP, DHCP-Antworten, Loopback und bestehende Verbindungen

Alles andere wird verworfen; Broadcast und Multicast (z. B. von Smart-Home-Geräten) still, der Rest (begrenzt) mit `agentdeck-drop` im Journal protokolliert: `journalctl -k -g agentdeck-drop`.

**Testmodus:** Neue oder geänderte Regeln gelten sofort, werden aber nach 3 Minuten automatisch zurückgenommen. In dieser Zeit SSH, die Oberfläche und die Netzlaufwerke prüfen und dann `agentdeck-firewall confirm` ausführen. Erst danach lädt der Dienst `agentdeck-firewall` die Regeln auch beim Start.

```bash
agentdeck-firewall status     # Zustand und Regeln
agentdeck-firewall confirm    # Testmodus übernehmen
agentdeck-firewall rollback   # Testmodus sofort abbrechen
agentdeck-firewall off        # bis zum nächsten Laden ausschalten
```

Die Proxmox-Firewall kann zusätzlich aktiv bleiben.

### Ports von Test-Servern automatisch öffnen

Startet ein Programm von AgentDeck (Terminal, KI-Sitzung, also Benutzer `deck`) einen Server, öffnet die Firewall dessen Port für LAN und WireGuard; endet der Server, wird der Port nach einer kurzen Wartezeit wieder geschlossen. Eingestellt wird das unter **Einstellungen → System, Updates & Firewall → Firewall** (`firewall.autoOpen`, Portbereich `firewall.portMin`/`portMax`, Standard 3000–9999, Ausnahmen, „Immer offen“, Wartezeit, Meldungen). Dort steht auch, welche Server gerade laufen, ob ihr Port offen ist, und ein Link zum Öffnen.

- **Ablauf:** AgentDeck liest alle 3 s `/proc/net/tcp(6)` (nur Sockets von `deck`) und legt die gewünschte Port-Liste in `/var/lib/agentdeck/requests/firewall-ports.req` ab. Die path-Unit `agentdeck-firewall-ports.path` startet den Root-Helfer `agentdeck-firewall-ports`, der **nur** das nftables-Set `devports` füllt und das Ergebnis nach `/var/lib/agentdeck-helper/firewall-ports.status` schreibt (Ordner von root, für `deck` nur lesbar). Erlaubt sind TCP-Ports ab 1024, höchstens 64, nie die Ports der festen Regeln (SSH, SMB, AgentDeck, `FIREWALL_EXTRA_PORTS`).
- **Popup:** Solange ein Server im Portbereich läuft (auch nur lokal), zeigt ein Fenster unten rechts Port, Programm, Zustand, Link und „Beenden“ (`firewall.serverPopup`, pro Gerät). Schließen blendet es aus, bis ein weiterer Server startet. Das geht auch ohne Firewall in der VM.
- **Beenden:** Jeder erkannte Server hat in der Liste einen Knopf „Beenden“ (mit Rückfrage). AgentDeck beendet nur Prozesse von `deck`, die genau diesen Port belegen (bei Kindprozessen alle), erst mit SIGTERM, nach 5 s mit SIGKILL; AgentDeck selbst ist ausgenommen (`POST /api/firewall/kill`).
- **Nur lokal:** Server, die nur auf `127.0.0.1` lauschen (Vite, viele `npm run dev`), sind auch mit offenem Port nicht erreichbar. Mit `--host 0.0.0.0` bzw. `--host` starten; die Einstellungsseite weist darauf hin.
- **Proxmox:** Eine Firewall vor der VM muss den Portbereich aus LAN und WireGuard einmalig durchlassen (z. B. Regel TCP 3000:9999 für 192.168.1.0/24 und 10.8.0.0/24); die Feinsteuerung übernimmt dann die VM.
- Nach jedem Laden der Regeln (Start, `confirm`, `rollback`) trägt `agentdeck-firewall` die Ports erneut ein. Die erste Installation mit dieser Funktion ändert die Regeln und braucht daher einmal `agentdeck-firewall confirm`.

## Verwaltung auf dem Server

Das Passwort der Oberfläche lässt sich auch unter **Einstellungen → Konto, Geräte & Sicherung** ändern (mit dem aktuellen Passwort; alle anderen Geräte werden abgemeldet, dieses bleibt angemeldet). Dort gibt es auch „Alle anderen Geräte abmelden“.

```bash
agentdeck-admin set-password     # Passwort ändern (meldet alle Geräte ab)
agentdeck-admin logout-all       # alle Geräte abmelden
agentdeck-admin check-config     # Konfiguration prüfen
agentdeck-admin status
systemctl status agentdeck
journalctl -u agentdeck -f
```

## Nutzungsbedingungen der KI-Anbieter

AgentDeck startet nur die offiziellen, unveränderten Kommandozeilen-Werkzeuge (Claude Code, Codex, Antigravity, pi). Die Anmeldung läuft im Werkzeug selbst; AgentDeck liest, speichert und überträgt die Anmelde-Tokens nicht. Es gelten weiter die Bedingungen des jeweiligen Anbieters, für Claude die [Consumer Terms](https://www.anthropic.com/legal/consumer-terms) und [Claude Code: Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance):

- Jede Person meldet sich mit **ihrem eigenen** Konto an. Ein Konto oder eine AgentDeck-Instanz mit angemeldeten Konten nicht mit anderen teilen.
- Abos (z. B. Claude Pro/Max) sind für die übliche Nutzung durch eine Person gedacht. Mehrere Konten zu nutzen, um Kontingentgrenzen zu umgehen, kann gegen die Bedingungen verstoßen und zur Sperre der Konten führen. Der Profilwechsel (`ai.autoSwitch`) ist standardmäßig aus; nur mit eigenen Konten und auf eigene Verantwortung nutzen.
- Für automatisierten oder unbeaufsichtigten Betrieb erwarten die Anbieter einen API-Schlüssel statt eines Abos.

## Sicherheit

- **Login:**
  - Es gibt einen Benutzer. Sein Passwort ist als argon2id-Hash gespeichert, berechnet mit dem in Node eingebauten `crypto.argon2`.
  - Das Erstpasswort wird nur über die Kommandozeile auf dem Server gesetzt.
- **Sitzungs-Cookie:**
  - Name `__Host-agentdeck`, mit `HttpOnly`, `Secure` und `SameSite=Strict`, gültig 12 h.
  - In der Datenbank steht nur ein Hash des Tokens.
- **Schutz gegen Raten:**
  - Nach 5 Fehlversuchen ist die Absender-IP für 15 Minuten gesperrt.
  - Nach 20 Fehlversuchen insgesamt ist der Login für 15 Minuten gesperrt, außer für Adressen, von denen schon einmal eine Anmeldung gelang. So kann niemand im Netz den Besitzer aussperren.
  - Zusätzlich greift ein Rate-Limit.
- **Herkunftsprüfung:** Zustandsändernde Anfragen und WebSockets brauchen einen erlaubten `Origin`, WebSockets zusätzlich eine gültige Sitzung. Ausnahme sind die Worker-Pfade `/api/worker/*`: Sie verlangen statt Cookie und Origin ein Worker-Token (Bearer, nur als Hash gespeichert) und eine Adresse aus LAN/VPN.
  - Geprüft wird am Muster der gefundenen Route, noch bevor ein Body eingelesen wird. Umkodierte Pfade wie `/%61pi/…` landen deshalb nicht ungeprüft bei einer API-Route (Test: `node --test tools/auth-test.ts`).
  - Abmelden, „Alle abmelden“ und ein Passwortwechsel trennen auch offene Terminal-Verbindungen.
- **Betriebsrechte:**
  - Der Dienst läuft als `deck` ohne sudo und mit systemd-Härtung (u. a. `NoNewPrivileges`, `ProtectSystem=strict`).
  - Der Programmcode gehört root.
  - root arbeitet nie in Ordnern von `deck` so, dass ein Symlink dort wirken könnte: install.sh legt Ordner im Bereich von `deck` als `deck` an. Die Root-Helfer (Firewall-Ports, Samba-Passwort) lesen Aufträge über einen geprüften Deskriptor und schreiben ihre Rückmeldung nach `/var/lib/agentdeck-helper` (root:deck 0750).
- **KI-Sitzungen und Freigaben:**
  - `gpu.autoApprove.*` setzt nur die Oberfläche; gespeichert wird es im Datenordner (`project-protected.json`), nicht in der `.agentdeck.json` des Projekts, die jede KI im Projekt schreiben kann.
  - `deck-blender`/`deck-comfy` belegen ihre Sitzung mit `AGENTDECK_SESSION_KEY` (HMAC). Eine fremde Sitzungs-ID allein reicht nicht für „alle Aufträge dieser Sitzung freigeben“.
  - „Freigeben“ im Prüfen-Dialog gilt nur für genau den angezeigten Stand der Eingaben. Wurde danach getauscht, lehnt der Server ab.
  - Grenze: KI-Sitzungen laufen als `deck`, also als derselbe Benutzer wie der Dienst. Eine KI, die gezielt die Dateien im Datenordner ändert, umgeht diese Schutzschichten. Sie schützen vor Versehen und einfachen Prompt-Injektionen, nicht vor einer feindlichen KI mit Shell.
- **Dateien:**
  - Gesperrt sind neben `~/.ssh` auch Profil-Ordner der KI-CLIs, `~/.config/gh`, `~/.git-credentials`, `~/.netrc`, `~/.gnupg`, der Datenordner und `/etc/agentdeck`, jeweils auch als echter Pfad.
  - Die HTML-Ansicht (`/view/…`) liefert nur Dateien, deren echter Pfad im Ordner der HTML-Datei liegt; ein Link gilt höchstens 12 Stunden.
  - Die Zwischenablage darf ein Programm im Terminal (OSC 52) nur kurz nach einer Eingabe in diesem Terminal setzen.
- **Content-Security-Policy:**
  - Skripte nur vom eigenen Server.
  - Styles nur vom eigenen Server oder mit der Einmal-Nonce der jeweiligen Seite (nötig für Editor und Docking).
  - Keine Einbettung in fremde Seiten.
- **Update mit Rückfall:** Startet die neue Version nach einem Update nicht, stellt install.sh automatisch die vorige wieder her.
- **Bind-Adresse:** Beim Start mit `0.0.0.0` erscheint eine Warnung. Den Port deshalb per Firewall auf den Proxy beschränken.

## Aufbau

```
install/   install.sh, uninstall.sh, lib/ (eine Datei pro Thema, os_ubuntu.sh/os_debian.sh), templates/
server/    Fastify-Server in TypeScript, läuft direkt mit Node 26 (ohne Build-Schritt)
shared/    zod-Schemas und Typen für Server und Browser
web/       React + Vite
worker/    GPU-Worker für Windows (PowerShell 5.1): AgentDeck-Worker.ps1 (Worker, -Install, -Uninstall)
desktop/   AgentDeck Desktop: App für Windows und Linux (Tauri 2), gebaut von .github/workflows/desktop.yml
tools/     Test-Instanz, Headless-UI-Tests, Modultests (z. B. node --test tools/gpu-test.ts)
docker/    Docker-Variante: Dockerfile, compose, setup.sh, update.sh, Host-Helfer (siehe docker/README.de.md)
docs/      Benutzerhandbuch auf Deutsch und Englisch
```

Laufzeit:
- `/opt/agentdeck/{node,app}`: Programm
- `/etc/agentdeck/config.json`: Konfiguration
- `/var/lib/agentdeck`: Datenbank und Passwort-Hash
- `/home/deck`: Daten-Disk

## Mitmachen und Sicherheitslücken melden

- **Fehler und Ideen:** als GitHub-Issue, auch direkt aus AgentDeck (Über AgentDeck → Fehler melden). Deutsch oder Englisch.
- **Pull Requests** werden nicht angenommen, siehe [CONTRIBUTING.md](CONTRIBUTING.md).
- **Sicherheitslücken** bitte vertraulich melden, nie als öffentliches Issue: [SECURITY.md](SECURITY.md).

## Lizenz

Copyright (C) 2026 Ice-Cue (https://ice-cue.de)

AgentDeck ist freie Software unter der **GNU Affero General Public License v3.0 only** (AGPL-3.0-only, [LICENSE](LICENSE)). Kurz gesagt:
Du darfst es nutzen, selbst hosten, verändern und weitergeben, auch gewerblich. Wer aber eine veränderte Version
weitergibt oder als Netzwerkdienst anbietet, muss deren vollständigen Quellcode unter derselben Lizenz bereitstellen.

Der Name **„AgentDeck“** und das Logo fallen nicht unter die Lizenz: Veränderte Versionen brauchen einen eigenen Namen,
und Verkauf oder Hosting unter dem Namen AgentDeck nur mit Erlaubnis. Einzelheiten: [TRADEMARKS.md](TRADEMARKS.md#deutsch).
