[English](../en/02-installation.md) | [Deutsch](../de/02-installation.md)

[← Zur Übersicht des Handbuchs](README.md)

# Installation

AgentDeck lässt sich auf zwei Wegen installieren:

- **Auf einer eigenen VM** mit `install.sh` (Hauptvariante, z. B. unter Proxmox).
- **Als Docker-Container** aus dem Ordner [`docker/`](../../../docker/README.de.md) dieses Repos, z. B. auf einem Raspberry Pi 5 oder einem beliebigen Linux-Server.

Beide nutzen denselben Programmcode. In beiden Fällen brauchst du einen **Reverse-Proxy mit HTTPS** vor AgentDeck – ohne HTTPS funktioniert die Anmeldung nicht.

> **Hinweis:** Betreibe AgentDeck nur im lokalen Netz, nie auf einem Rootserver, VPS oder anderen Rechnern mit öffentlicher IP-Adresse. Von unterwegs gehst du per VPN ins Heimnetz (WireGuard, Tailscale/Headscale).

## Installation auf einer VM

### Voraussetzungen

- Eine VM mit **Ubuntu Server 26.04 LTS** (Hauptziel) oder **Debian 13**. Bei Ubuntu die minimale Installation wählen und nur den OpenSSH-Server aktivieren.
- Empfohlen: zwei Disks – die System-Disk (32 GB) und eine **leere** Daten-Disk. `install.sh` formatiert die Daten-Disk nach Bestätigung und hängt sie als `/home/deck` ein.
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

Vorschlag für die VM unter Proxmox: q35, SCSI-Controller VirtIO SCSI single, QEMU-Agent an, 4 CPU-Kerne vom Typ host, 8 GB RAM ohne Ballooning, VirtIO-Netzwerk. Gib der VM im Router eine feste DHCP-Reservierung.

### install.sh ausführen

1. Hol das Repository auf die VM und starte den Installer als root:
   ```bash
   git clone <repo-url> /usr/local/src/AgentDeck
   cd /usr/local/src/AgentDeck
   sudo ./install/install.sh
   ```
2. **Sprache wählen** (`Deutsch (de) / English (en)`). Der Vorschlag kommt aus der Systemsprache.
3. **Grundeinstellungen beantworten:** Adresse im Browser (`https://…`), IP-Adresse des Reverse-Proxys, Bind-Adresse und Port (Standard `0.0.0.0` und `8420`), LAN- und WireGuard-Netze, Pfad des Vaults (Wiki), **Name des Wikis** und Projektordner.
4. **Daten-Disk bestätigen:** Wird eine leere Disk gefunden, tippst du zum Formatieren `FORMATIEREN` ein (auf Englisch: `FORMAT`).
5. **KI-CLIs auswählen**, z. B. `claude` oder `claude,codex` (`keine` für keine).
6. **Passwort setzen** für die Weboberfläche (mindestens 12 Zeichen).
7. Am Ende zeigt der Installer eine **Zusammenfassung** mit Adresse, Protokolldatei und den **offenen Schritten** (Reverse-Proxy, Firewall).

Erst einmal nur ansehen, was passieren würde, ohne etwas zu ändern:

```bash
sudo ./install/install.sh --dry-run
```

Das Protokoll steht in `/var/log/agentdeck-install.log` und enthält keine Passwörter.

### Optionen

| Option | Bedeutung |
|---|---|
| `--config <datei>` | Grundeinstellungen aus einer Antwortdatei lesen (siehe unten). Die Datei wird nur gelesen, nicht ausgeführt. |
| `--data-disk <gerät>` | Leere Daten-Disk ausdrücklich angeben, z. B. `/dev/sdb`. |
| `--reconfigure` | Grundeinstellungen neu abfragen und `config.json` neu schreiben. |
| `--dry-run` | Nur anzeigen, was passieren würde; nichts ändern. |
| `--yes` | Rückfragen mit dem Vorschlag beantworten. Formatieren braucht trotzdem `FORMAT_DATA_DISK=yes` oder die Eingabe des Bestätigungsworts. |
| `--lang <de\|en>` | Sprache der Installation (und von AgentDeck bei einer Neuinstallation). |
| `--with-samba` | Netzlaufwerke `wiki` und `projekte` (SMB3, nur LAN und WireGuard). Bleibt bei späteren Updates aktiv. |
| `--with-dev-tools` | Werkzeuge für deine Projekte (`node`/`npm`, `gh`, `rsync`, `php`, `jq`, `zip`), git-Grundeinstellungen und ein SSH-Schlüssel für den Benutzer `deck`. Bleibt bei späteren Updates aktiv. |
| `--with-firewall` | Firewall in der VM (nftables). Bleibt bei späteren Updates aktiv. |
| `--with-cli <liste>` | KI-CLIs installieren: `claude`, `codex`, `pi`, `antigravity` (mehrere mit Komma, `keine` = nichts). Ohne Angabe fragt die Erstinstallation nach. |
| `-h`, `--help` | Hilfe anzeigen. |

### Antwortdatei (Installation ohne Rückfragen)

1. Vorlage kopieren und anpassen:
   ```bash
   cp install/install.conf.example /root/agentdeck.conf
   nano /root/agentdeck.conf
   ```
2. Installer damit starten:
   ```bash
   sudo ./install/install.sh --config /root/agentdeck.conf
   ```

Die wichtigsten Schlüssel:

| Schlüssel | Bedeutung |
|---|---|
| `LANG` | `de` oder `en`. Leer = fragen (Vorschlag aus der Systemsprache). |
| `PUBLIC_URL` | Adresse im Browser, z. B. `https://agentdeck.example.com` (ohne Pfad). |
| `TRUST_PROXY` | IP-Adresse des Reverse-Proxys (nur er darf direkt auf den Port). |
| `BIND`, `PORT` | Bind-Adresse und Port, Standard `0.0.0.0` und `8420`. |
| `LAN_SUBNETS`, `VPN_SUBNETS` | Netze, aus denen Zugriff erlaubt ist, z. B. `192.168.1.0/24` und `10.8.0.0/24`. |
| `VAULT_PATH`, `PROJECTS_PATH` | Wiki- und Projektordner (Standard `/home/deck/vault` und `/home/deck/projekte`). |
| `WIKI_NAME` | Name des Wikis (nur bei einer Neuinstallation). |
| `DATA_DISK` | Leer = leere Disk automatisch suchen, `none` = keine Daten-Disk, oder z. B. `/dev/sdb`. |
| `FORMAT_DATA_DISK` | `yes` = ohne Rückfrage formatieren (nur wenn die Disk wirklich leer ist). |
| `TIMEZONE` | Zeitzone der VM, z. B. `Europe/Berlin`. |
| `ENABLE_UNATTENDED` | Automatische Sicherheitsupdates: `yes`, `no` oder `ask`. |
| `WITH_CLI` | Zu installierende KI-CLIs, z. B. `claude` oder `claude,codex`. |
| `PASSWORD_FILE` | Datei mit dem Erstpasswort (siehe unten). |
| `WITH_SAMBA`, `SAMBA_USER`, `SAMBA_PASSWORD_FILE` | Netzlaufwerke (wie `--with-samba`). |
| `WITH_DEV_TOOLS` | Wie `--with-dev-tools`. |
| `WITH_FIREWALL`, `FIREWALL_EXTRA_PORTS` | Wie `--with-firewall`; zusätzliche TCP-Ports für LAN und WireGuard. |

> **Hinweis:** Trag nie Passwörter direkt in die Antwortdatei ein. Nimm dafür `PASSWORD_FILE` und `SAMBA_PASSWORD_FILE`.

### Sprache

- Bei einer **Neuinstallation** gilt die gewählte Sprache (Frage, `--lang` oder `LANG=` in der Antwortdatei) für den Installer, wird Startsprache der Oberfläche und bestimmt, welche **Wiki-Vorlage** angelegt wird (deutsch oder englisch).
- Bei einem **Update** nimmt der Installer die Sprache, die in der Oberfläche eingestellt ist (`ui.language`).
- Die Sprache der Oberfläche kannst du jederzeit ändern, siehe [Erste Schritte](01-getting-started.md#sprache-umstellen).

### Daten-Disk

- Findet `install.sh` genau eine leere Disk, formatiert es sie nach Bestätigung mit ext4 (Label `deck-data`) und hängt sie dauerhaft als `/home/deck` ein. Dort liegen Wiki, Projekte, SSH-Schlüssel und KI-Profile.
- Findet es mehrere leere Disks, passiert nichts – gib die Disk dann mit `--data-disk` oder `DATA_DISK` an.
- Ohne Daten-Disk bleibt `/home/deck` auf der System-Disk. Für Backup und Umzug ist eine eigene Disk besser.
- Eine Disk mit Partitionen, Dateisystem oder eingehängt wird nie angefasst.

### Netzlaufwerke (Samba)

Mit `--with-samba` (oder `WITH_SAMBA=yes`) gibt die VM zwei Ordner für Windows frei:

| Freigabe | Ordner | Vorschlag für das Laufwerk |
|---|---|---|
| `\\<VM-IP>\wiki` | Vault (`/home/deck/vault`) | **W:** |
| `\\<VM-IP>\projekte` | Projekte (`/home/deck/projekte`) | **P:** |

Der Installer fragt nach dem Passwort für den Samba-Benutzer `deck-smb` oder erzeugt ein zufälliges und legt es in `/root/agentdeck-samba-passwort.txt` ab (Datei nach dem Eintragen löschen). Wie du die Laufwerke verbindest: [Netzlaufwerke und SSH](09-network-drives-and-ssh.md).

### Firewall

Mit `--with-firewall` (oder `WITH_FIREWALL=yes`) legt AgentDeck eine eigene nftables-Tabelle in der VM an. Erlaubt sind:

- SSH aus den LAN- und WireGuard-Netzen,
- der Port von AgentDeck nur vom Reverse-Proxy (`TRUST_PROXY`),
- SMB (TCP 445) aus LAN und WireGuard, wenn Samba eingerichtet ist,
- die Ports aus `FIREWALL_EXTRA_PORTS` aus LAN und WireGuard.

Alles andere ist gesperrt. **Neue Regeln laufen zuerst im Testmodus** und werden nach 3 Minuten automatisch zurückgenommen. Prüfe in dieser Zeit SSH, die Oberfläche und die Netzlaufwerke und bestätige dann:

```bash
agentdeck-firewall confirm
```

Mehr zur Firewall und zu automatisch geöffneten Ports für Test-Server: [Sicherheit und Zugriff](15-security-and-access.md).

### KI-CLIs

Die KI-Programme installierst du bei der Installation (Frage oder `--with-cli`) oder später in der Oberfläche unter **Profile → Anbieter**. Sie werden für den Benutzer `deck` ohne Root-Rechte installiert. Siehe [Profile und Anbieter](05-profiles-and-providers.md).

## Installation mit Docker

Die Docker-Variante betreibt AgentDeck in einem Container im Host-Netz. Sie braucht einen Linux-Host (amd64 oder arm64) mit Docker und compose-Plugin; beim Raspberry Pi einen Pi 5 mit 8 GB und einer SSD.

### Einrichten mit setup.sh

1. Repo klonen und in den Ordner `docker/` wechseln:
   ```bash
   git clone https://github.com/Ice-Cue/AgentDeck.git
   cd AgentDeck/docker
   ```
2. Einrichtung starten:
   ```bash
   ./setup.sh
   ```
3. Fragen beantworten: Sprache, Adresse, Proxy, Netze, Name des Wikis, Update-Zweig (`main` = normale Versionen, `beta` = Vorabstände) und Passwort.

`setup.sh` installiert bei Bedarf Docker, setzt die inotify-Grenzen, schreibt die Datei `.env`, baut und startet den Container, setzt das Passwort und richtet den Update-Helfer ein. Am Ende zeigt es, was im Reverse-Proxy einzutragen ist. Mit `./setup.sh --nur-env` stellt es nur die Fragen und schreibt die `.env`, ohne zu bauen.

Die Sprache steht in der `.env` als `AGENTDECK_LANG` (`de` oder `en`).

### Updates mit update.sh

```bash
./update.sh                 # neuester Stand des eingecheckten Zweigs, geprüft, Neubau und Neustart
./update.sh --keep          # nur neu bauen, Stand behalten (z. B. nach Änderungen an der .env)
./update.sh --ref <commit>  # genau diesen Stand bauen
```

`update.sh` übernimmt nur **signierte** Stände. Ein Neubau startet den Container neu und **beendet dabei laufende Terminal-Sitzungen**. Das Repo nur mit `./update.sh` aktualisieren, nicht mit `git pull`.

**Umzug vom früheren Repo AgentDeck-Docker:** Installationen aus dem früheren eigenen Docker-Repo ziehen einmal mit `docker/migrate-from-docker-repo.sh <alter-ordner>` um (Daten und `.env` werden übernommen). Details: [Docker-Anleitung](../../../docker/README.de.md#umzug-vom-früheren-repo-agentdeck-docker).

Für Updates aus der Oberfläche (**Über AgentDeck → Updates → Jetzt einspielen**) richtest du einmal den Update-Helfer auf dem Docker-Host ein:

```bash
sudo ./host/install-host-helper.sh
```

Mehr zu Updates: [Updates und System](13-updates-and-system.md).

## Reverse-Proxy und HTTPS

AgentDeck spricht selbst nur HTTP auf Port 8420. Das Anmelde-Cookie nimmt der Browser nur über HTTPS an, deshalb ist ein Reverse-Proxy mit HTTPS Pflicht. Beispiel mit **Nginx Proxy Manager** (NPM):

1. **DNS:** Den Namen (z. B. `agentdeck.example.com`) **nur lokal** auflösen, etwa im Pi-hole oder Router, und auf den NPM zeigen lassen. Kein öffentlicher DNS-Eintrag.
2. **Zertifikat:** *SSL Certificates → Let's Encrypt* mit DNS-Challenge (z. B. Cloudflare). Eine Portfreigabe ist nicht nötig.
3. **Zugriffsliste:** `allow` für dein LAN- und WireGuard-Netz, danach `deny all`.
4. **Proxy Host:** Ziel `http://<VM-IP>:8420`, **Websockets Support an**, Block Common Exploits an, Zugriffsliste wählen. SSL: Zertifikat wählen, Force SSL, HTTP/2 und HSTS an. Unter *Advanced*:
   ```
   proxy_read_timeout 1d;
   proxy_send_timeout 1d;
   client_max_body_size 60m;
   ```
5. **Firewall:** Port 8420 der VM sollte nur vom Proxy aus erreichbar sein (Proxmox-Firewall oder `--with-firewall`).

**Andere Proxys** (Caddy, Traefik, nginx, Apache) gehen genauso: HTTPS, **WebSockets** durchreichen, Ziel `http://<VM-IP>:8420`, Timeouts von einem Tag für WebSockets, Uploads bis 60 MB, Zugriff nur aus LAN/VPN. `TRUST_PROXY` muss die IP-Adresse sein, von der der Proxy kommt.

**Ohne eigene Domain** geht ein selbst signiertes Zertifikat, z. B. mit Caddy und `tls internal`. Dann installierst du das Stammzertifikat von Caddy auf jedem Gerät als vertrauenswürdig. Die Warnung des Browsers nur wegzuklicken reicht zum Anmelden, aber dann funktionieren die App-Installation (PWA) und Push-Benachrichtigungen nicht. Eine Eine Schritt-für-Schritt-Anleitung steht in der [Docker-Anleitung](../../../docker/README.de.md#variante-b-ohne-npm--caddy-auf-demselben-gerät); für die VM gilt sie genauso.

## Passwort setzen

Es gibt einen Benutzer mit einem Passwort (mindestens 12 Zeichen).

- **Bei der Installation** fragt `install.sh` danach.
- **Ohne Rückfrage:** Passwort in eine Datei mit einer Zeile und Rechten 600 schreiben, `PASSWORD_FILE=/root/pw.txt` in die Antwortdatei eintragen und die Datei danach löschen.
- **Auf dem Server**, jederzeit:
  ```bash
  sudo agentdeck-admin set-password
  ```
  Das meldet alle Geräte ab.
- **In der Oberfläche:** **Einstellungen → Konto, Geräte & Sicherung → Passwort ändern** (braucht das aktuelle Passwort; alle anderen Geräte werden abgemeldet, dieses bleibt angemeldet).
- **Docker:** `docker compose exec agentdeck agentdeck-admin set-password`

Weitere nützliche Befehle:

```bash
agentdeck-admin logout-all     # alle Geräte abmelden
agentdeck-admin check-config   # Konfiguration prüfen
agentdeck-admin status         # kurzer Zustand
```

## Neuinstallation oder Update

`install.sh` erkennt eine vorhandene Installation (Konfiguration und Programmordner vorhanden) und arbeitet dann im **Update-Modus**:

- Es sichert `/etc/agentdeck` und `/var/lib/agentdeck` nach `/var/backups/agentdeck/` (die letzten 10 Sicherungen bleiben). Die [Wiki-Sicherungen](10-wiki-and-memory.md#sicherungen-des-ganzen-wikis) sind darin nicht enthalten, sie sind selbst schon Kopien.
- Es überspringt erledigte Schritte, behält die Grundeinstellungen (außer mit `--reconfigure`) und aktualisiert Programm und Abhängigkeiten.
- Es startet den Dienst erst nach Rückfrage neu. Laufende Terminal-Sitzungen bleiben erhalten.
- Startet die neue Version nicht, wird die vorherige automatisch wiederhergestellt.

Der übliche Weg für Updates ist `sudo agentdeck-deploy` oder die Oberfläche (**Über AgentDeck → Updates**). Eingespielt werden nur Stände mit gültiger Signatur. Details: [Updates und System](13-updates-and-system.md).

Nur eine **Neuinstallation** (leerer Datenordner ohne Datenbank und Passwort) fragt nach Sprache und Name des Wikis und legt die Wiki-Vorlage an.

## Die Wiki-Vorlage

Bei einer Neuinstallation legt AgentDeck beim ersten Start im leeren Vault-Ordner ein fertiges Wiki an: die Regeldatei `CLAUDE.md`, `index.md`, `log.md`, `Todo.md`, die Sitzungsliste, Ordner, Hooks und das gemeinsame Gedächtnis aller KI-Werkzeuge, als git-Repository. Hast du Englisch gewählt, kommt die **englische Wiki-Vorlage** zum Einsatz.

- Updates legen im Wiki **nie** etwas an und ändern dort nichts – auch nicht in einem leeren Vault-Ordner.
- Liegt im Vault-Ordner schon etwas, wird nichts angelegt.
- Abschalten kannst du die Vorlage unter **Einstellungen → Projekte & Wiki → Wiki → Leeres Wiki aus der Vorlage anlegen** (`wiki.createTemplate`, Standard an).
- **Vorlage nachträglich:** Inhalt von `/opt/agentdeck/app/shared/defaults/wiki-vorlage/` (englisch: `wiki-vorlage-en/`) in den leeren Vault kopieren und `{{name}}` und `{{date}}` ersetzen.

Mehr zum Wiki: [Wiki und Gedächtnis](10-wiki-and-memory.md).

## Deinstallieren

```bash
sudo ./install/uninstall.sh           # Dienst und Programm entfernen, Daten bleiben
sudo ./install/uninstall.sh --purge   # zusätzlich /etc/agentdeck, /var/lib/agentdeck und Sicherungen
```

Der Benutzer `deck` und `/home/deck` (Wiki, Projekte, SSH-Schlüssel, KI-Profile) werden nie gelöscht.
