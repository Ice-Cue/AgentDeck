# AgentDeck im Docker-Container

[🇬🇧 English](README.md) | **🇩🇪 Deutsch**

AgentDeck als Docker-Container, z. B. auf einem Raspberry Pi 5 (arm64) oder einem beliebigen Linux-Server (amd64).
Dieser Ordner `docker/` im [AgentDeck-Repo](https://github.com/Ice-Cue/AgentDeck) enthält Dockerfile, compose, Startskript und Update-Helfer. Gebaut wird aus dem Repo selbst; VM-Installation (`install.sh`) und Container nutzen also denselben Code, dieselbe Version und denselben signierten Stand.

Autor: Ice-Cue – https://ice-cue.de

> [!WARNING]
> **Nur im lokalen Netz betreiben – nicht auf einem Rootserver, VPS oder anderen Rechnern mit öffentlicher IP.**
> AgentDeck ist eine Shell im Browser: Wer angemeldet ist, kann auf dem Gerät Befehle ausführen, KI-Sitzungen starten und an die Zugangsdaten der KI-Konten und die SSH-Schlüssel kommen. Dazu läuft der Container im Host-Netz (Port 8420 und Test-Server liegen direkt auf dem Gerät), und mit `WITH_FIREWALL=yes` ändert er die Firewall des **ganzen** Geräts – auf einem Server mit eigener Firewall und anderen Diensten ist das gefährlich.
> Gedacht ist es für ein Gerät im Heimnetz (z. B. Raspberry Pi oder eine VM) hinter einem Reverse-Proxy mit Zugriffsliste nur für LAN und VPN. Zugriff von unterwegs über ein VPN ins Heimnetz (WireGuard, Tailscale/Headscale), nie über eine öffentliche Adresse.

## Was im Container läuft

Ein Container mit `network_mode: host`. supervisord übernimmt die Aufgaben der systemd-Dienste der VM-Installation:

| Programm | Benutzer | entspricht auf der VM |
|---|---|---|
| tmux-Server (alle Terminal-Sitzungen) | deck | agentdeck-tmux.service |
| AgentDeck (Weboberfläche, Port 8420) | deck | agentdeck.service |
| ssh-agent | deck | ssh-agent.socket |
| agentdeck-watch-requests (Firewall-Ports, Samba-Passwort) | root | .path-Units |
| smbd + Melde-Dienst (nur `WITH_SAMBA=yes`) | root / deck | smbd, agentdeck-smbnotify |
| tägliches Aufräumen | deck | agentdeck-cleanup.timer |

tmux läuft als eigenes Programm. Ein Neustart von AgentDeck allein (`supervisorctl restart agentdeck`) beendet also keine Sitzungen. Ein Neustart des **Containers** beendet sie, wie ein Neustart der VM.

## Voraussetzungen

- Docker mit compose-Plugin, Linux-Host (amd64 oder arm64).
- Raspberry Pi: **Pi 5 mit 8 GB**, Raspberry Pi OS 64-bit, Daten auf **SSD** (nicht SD-Karte).
- `git` ab 2.34 (Signaturprüfung der Updates).
- **Ein Reverse-Proxy mit HTTPS** im LAN, z. B. Nginx Proxy Manager, oder ein vergleichbarer (Caddy, Traefik). AgentDeck selbst spricht nur HTTP, die Anmeldung funktioniert aber nur über HTTPS. Einrichtung siehe [HTTPS über einen Reverse-Proxy](#https-über-einen-reverse-proxy-pflicht).
- Ein Gerät im **lokalen Netz**, kein Rootserver (siehe Hinweis oben).
- Auf dem Host höhere inotify-Grenzen (für Explorer, Wiki und Melde-Dienst):
  ```bash
  echo -e 'fs.inotify.max_user_watches=524288\nfs.inotify.max_user_instances=512' | sudo tee /etc/sysctl.d/60-agentdeck.conf
  sudo sysctl --system
  ```

## Installation

```bash
git clone https://github.com/Ice-Cue/AgentDeck.git
cd AgentDeck/docker
./setup.sh                # fragt Adresse, Proxy, Netze, Wiki-Name und Passwort ab, baut (Pi: 10–15 Min.) und startet
```

`setup.sh` installiert bei Bedarf Docker samt compose-Plugin (aus den Paketquellen, sonst mit dem offiziellen Skript von Docker) und setzt die inotify-Grenzen, schreibt die `.env` (Vorlage `.env.example`), fragt den Zweig ab (`main` = normale Versionen, `beta` = Vorabstände), baut, setzt das Passwort der Weboberfläche und richtet den Update-Helfer ein (Updates, Zweig und Version dann in der Oberfläche wählbar); am Ende zeigt es, was im Reverse-Proxy einzutragen ist. Ist schon eine `.env` da, kann sie bleiben. Nur die Fragen ohne Bauen: `./setup.sh --nur-env`.

Von Hand geht es weiterhin so:

```bash
cp .env.example .env
nano .env                 # PUBLIC_URL, TRUST_PROXY, LAN_SUBNETS …
./update.sh               # baut das Image und startet
docker compose exec agentdeck agentdeck-admin set-password
```

Beim ersten Start wird Claude Code nach `/home/deck/.local` installiert und bleibt im Volume erhalten.

Ist der Vault (`daten/home/vault`) beim ersten Start leer, legt AgentDeck dort ein fertiges Wiki an (Schema `CLAUDE.md`, `index.md`, `log.md`, `Todo.md`, Sitzungsliste, Ordner, Hooks, gemeinsames Gedächtnis aller KI-Werkzeuge). Ein vorhandenes Wiki wird nie verändert, auch nicht bei Updates. Aufbau und Arbeitsweise: [README von AgentDeck, Abschnitt „Das Wiki“](https://github.com/Ice-Cue/AgentDeck/blob/main/README.de.md#das-wiki-ein-zweites-gehirn-gepflegt-von-der-ki).

**OpenAI Codex (ChatGPT-Konten):** In der Oberfläche unter Profile → Anbieter installieren, Profil anlegen und am Profil auf „Anmelden“ klicken (Link + Code). Im Container läuft Codex **ohne eigene Sandbox** (`--sandbox danger-full-access`), denn bubblewrap bräuchte dort `seccomp`, `apparmor` und `systempaths=unconfined` und würde damit den ganzen Container schwächen. Die Abgrenzung übernimmt der Container. Codex fragt vor Befehlen nach (`--ask-for-approval on-request`). AgentDeck erkennt den Container an `AGENTDECK_CONTAINER=1` (gesetzt in `rootfs/etc/supervisor/agentdeck.conf`).

Danach den Reverse-Proxy einrichten, siehe nächster Abschnitt. Ohne ihn lässt sich AgentDeck zwar starten, aber niemand kann sich anmelden.

## HTTPS über einen Reverse-Proxy (Pflicht)

AgentDeck spricht selbst nur HTTP auf Port 8420. Das Anmelde-Cookie (`__Host-agentdeck`, `Secure`) setzt der Browser nur über HTTPS, darum muss ein Reverse-Proxy davor, der HTTPS übernimmt. Er muss **WebSockets** durchreichen (Terminals, Live-Kanal) und sollte nur LAN und VPN hereinlassen.

In der `.env` gehören dazu:
- `PUBLIC_URL` – die Adresse im Browser, z. B. `https://agentdeck.example.com` (ohne Pfad).
- `TRUST_PROXY` – die IP, von der der Proxy kommt: Proxy auf einem anderen Rechner = dessen LAN-IP; Proxy auf demselben Gerät im Host-Netz = `127.0.0.1`.

### Variante A: Nginx Proxy Manager (empfohlen, wenn schon vorhanden)

1. **DNS:** Den Namen (z. B. `agentdeck.example.com`) **nur lokal** auflösen, etwa im Pi-hole, AdGuard oder Router, und auf die IP des NPM zeigen lassen. Kein öffentlicher DNS-Eintrag.
2. **Zertifikat:** *SSL Certificates → Add → Let's Encrypt*, „Use a DNS Challenge“, Anbieter z. B. Cloudflare, Zugangsdaten `dns_cloudflare_api_token = <Token>`. Der Token braucht nur „Zone → DNS → Bearbeiten“ für die eine Zone. Let's Encrypt prüft über einen kurzen TXT-Eintrag, eine Portfreigabe ins Internet ist nicht nötig. Tipp: ein Wildcard-Zertifikat `*.example.com` deckt alle internen Namen ab und verrät die einzelnen Namen nicht in den öffentlichen Zertifikats-Logs.
3. **Zugriffsliste:** *Access Lists → Add*: `allow` für das LAN (z. B. `192.168.1.0/24`) und das VPN-Netz, danach `deny all`.
4. **Proxy Host:** *Hosts → Proxy Hosts → Add*
   - Domain `agentdeck.example.com`, Schema `http`, Ziel `<Gerät-IP>`, Port `8420`
   - **Websockets Support an**, Block Common Exploits an, Zugriffsliste wählen
   - Reiter SSL: Zertifikat wählen, Force SSL, HTTP/2 und HSTS an
   - Reiter Advanced:
     ```
     proxy_read_timeout 1d;
     proxy_send_timeout 1d;
     client_max_body_size 60m;
     ```
5. **`.env`:** `PUBLIC_URL=https://agentdeck.example.com`, `TRUST_PROXY=<IP des NPM>`. Mit `WITH_FIREWALL=yes` ist Port 8420 danach nur noch vom NPM aus erreichbar.

### Variante B: ohne NPM – Caddy auf demselben Gerät

Caddy übernimmt HTTPS direkt auf dem Gerät. AgentDeck lauscht dann nur noch lokal, Port 8420 ist aus dem LAN nicht mehr erreichbar.

1. **`.env`:** `BIND=127.0.0.1`, `TRUST_PROXY=127.0.0.1`, `PUBLIC_URL=https://agentdeck.lan` (Name frei wählbar), dann `./update.sh --keep`.
2. **DNS:** `agentdeck.lan` im lokalen DNS (Pi-hole, Router) auf die IP des Geräts zeigen lassen, oder auf jedem Gerät in die `hosts`-Datei eintragen.
3. **Caddy starten** (im Host-Netz, damit es `127.0.0.1:8420` erreicht). Datei `caddy/Caddyfile` neben `compose.yml`:
   ```
   agentdeck.lan {
     tls internal
     reverse_proxy 127.0.0.1:8420
     request_body {
       max_size 60MB
     }
   }
   ```
   ```bash
   docker run -d --name agentdeck-caddy --restart unless-stopped --network host      -v "$PWD/caddy/Caddyfile:/etc/caddy/Caddyfile:ro" -v agentdeck-caddy-data:/data caddy:2
   ```
   Caddy braucht die Ports 80 und 443 auf dem Gerät. WebSockets reicht es ohne weitere Einstellung durch.
4. **Selbst signiertes Zertifikat – so funktioniert es:** `tls internal` erzeugt eine eigene kleine Zertifizierungsstelle (CA) und stellt damit das Zertifikat aus. Browser kennen diese CA nicht und warnen. Darum das Stammzertifikat einmal auf **jedem** Gerät als vertrauenswürdig eintragen:
   ```bash
   docker cp agentdeck-caddy:/data/caddy/pki/authorities/local/root.crt ./agentdeck-ca.crt
   ```
   - Windows: Doppelklick → Zertifikat installieren → Lokaler Computer → „Vertrauenswürdige Stammzertifizierungsstellen“.
   - macOS: Schlüsselbundverwaltung → System → Datei importieren → „Immer vertrauen“.
   - iPhone/iPad: Datei per Mail oder AirDrop öffnen → Einstellungen → Profil installieren → danach Allgemein → Info → Zertifikatsvertrauenseinstellungen → einschalten.
   - Android: Einstellungen → Sicherheit → Verschlüsselung → Zertifikat installieren → CA-Zertifikat.

   Die Warnung nur wegzuklicken reicht für die Anmeldung, aber dann fehlen PWA und Service Worker, und iOS macht Probleme. Der private Schlüssel der CA bleibt im Volume `agentdeck-caddy-data`. Wer ihn hat, könnte für Geräte mit installierter CA beliebige Seiten fälschen – also nie herausgeben.
5. **Ohne Warnung und ohne CA-Installation** geht es nur mit einem echten Zertifikat: einer eigenen Domain mit DNS-Challenge (wie bei Variante A, in Caddy mit einem DNS-Plugin) oder über Tailscale/Headscale mit `tailscale serve`.

Andere Proxys (Traefik, nginx, Apache) gehen genauso: HTTPS, WebSockets durchreichen, Ziel `http://<Gerät>:8420`, lange Timeouts für WebSockets, Uploads bis 60 MB, Zugriff nur aus LAN/VPN.

## Daten

| Ordner auf dem Gerät (Standard) | im Container | Inhalt |
|---|---|---|
| `daten/home` | `/home/deck` | Vault, Projekte, Claude Code, Profile, SSH-Schlüssel |
| `daten/data` | `/var/lib/agentdeck` | Anmeldung, Datenbank, Sitzungsdaten |
| `daten/etc` | `/etc/agentdeck` | `config.json` (bei jedem Start aus `.env` erzeugt) |
| `daten/samba` | `/var/lib/samba` | Samba-Konten |

Die Ordner lassen sich in `.env` mit `HOST_HOME_DIR` usw. verlegen. `DECK_UID`/`DECK_GID` sollten zum Besitzer dieser Ordner passen. Weicht er ab, stellt der Start den Besitz richtig.

## Update

```bash
./update.sh               # neuester Stand des eingecheckten Zweigs, geprüft, Neubau + Neustart (beendet laufende Sitzungen)
./update.sh --keep        # nur neu bauen, Stand behalten (wird ebenfalls geprüft; z. B. nach Änderungen an .env)
./update.sh --ref <commit> [--branch <zweig>]  # genau diesen Stand bauen (nutzt der Host-Helfer für Zweig/Version)
```

**Nur signierte Stände:** `update.sh` übernimmt und baut einen Stand nur, wenn sein Commit mit einem Schlüssel aus `allowed_signers` (Hauptordner des Repos) signiert ist (SSH-Signatur, braucht git ab 2.34). Die Liste stammt aus dem bereits geprüften Stand. Sonst bricht es mit „ABGELEHNT“ ab und ändert nichts am laufenden Container.
- **Warum:** Der Container läuft im Host-Netz mit `NET_ADMIN`. Wer nach GitHub pushen kann, z. B. eine KI-Sitzung mit einem GitHub-Schlüssel, brächte sonst beim nächsten Update eigenen Code auf das Gerät.
- Das Repo **nur mit `./update.sh` aktualisieren, nicht mit `git pull`**. Das Skript prüft den neuen Stand, bevor es ihn übernimmt, und startet dann seine neue Fassung.
- Lokale Änderungen im Repo lehnt es ab, weil der Bau sonst nicht dem geprüften Stand entspricht. `docker/.env` und `docker/daten/` sind davon nicht betroffen (stehen in `.gitignore`).

### Update aus der Oberfläche (optional)

Damit AgentDeck selbst auf neue Versionen hinweist und sich über „Über AgentDeck → Updates → Jetzt einspielen“ aktualisieren lässt, einmalig auf dem Docker-Host:

```bash
sudo ./host/install-host-helper.sh            # einrichten (braucht systemd)
sudo ./host/install-host-helper.sh --remove   # wieder entfernen
```

- Ein Timer sieht alle 6 Stunden nach einer neuen Version (nur `git fetch`, es wird nichts geändert). Gibt es einen neuen, **signierten** Stand, zeigt AgentDeck einen Hinweis mit „Was ist neu?“.
- „Jetzt einspielen“ legt einen Auftrag im Datenordner ab; der Host-Helfer ruft dann `./update.sh` auf (mit derselben Signaturprüfung). Ein Fenster zeigt das Protokoll live, auch während der Container neu gebaut und neu gestartet wird. Laufende Terminal-Sitzungen enden dabei.
- **Zweig und Version wählen:** Unter Einstellungen → System & Updates lässt sich der Zweig (`main` = normale Versionen, `beta` = Vorabstände) und jede veröffentlichte Version ab 0.3.0 auswählen. Der Host-Helfer holt genau diesen Stand und baut ihn nur, wenn er signiert ist.
- Die Helfer laufen als Besitzer dieses Repos (braucht Zugriff auf GitHub und die Gruppe `docker`), in den Units läuft nichts als root. Ergebnis und Protokoll liegen in `HOST_HELPER_DIR` (Standard `./daten/update-helper`), außerhalb aller Container-Volumes; der Container bindet den Ordner nur lesend ein. `HOST_HELPER_DIR` darf nicht in einem der Datenordner liegen.
- **Ältere Helfer** (eingerichtet vor 0.3.0): Gehört das Repo root, erneuern `update.sh` bzw. der Helfer ihre Units beim nächsten Update selbst; sonst zeigt AgentDeck einen Hinweis, und `sudo ./host/install-host-helper.sh` muss einmal von Hand laufen.

## Netzlaufwerke (Samba)

`WITH_SAMBA=yes` startet Samba im Container mit den Freigaben `\\<Gerät>\wiki` (Vault) und `\\<Gerät>\projekte`. Port 445 darf auf dem Gerät nicht von einem anderen Samba belegt sein.

- Ohne `SAMBA_PASSWORD_FILE` wird ein zufälliges Passwort erzeugt. Anzeigen: `docker compose exec agentdeck cat /etc/agentdeck/samba-passwort.txt`. Danach die Datei löschen.
- Später ändern: in AgentDeck unter Einstellungen → Netzlaufwerke.
- Zugriff nur aus `LAN_SUBNETS`/`VPN_SUBNETS`, nur SMB3.

## Firewall

**Standardmäßig aus.** Erst `WITH_FIREWALL=yes` in `.env` lädt die nftables-Tabelle `inet agentdeck`, wie auf der VM. **Sie gilt für das ganze Gerät**: Eingehendes ist gesperrt bis auf
- SSH (Port 22) aus LAN/VPN,
- AgentDeck nur vom Proxy (`TRUST_PROXY`),
- Samba (445) aus LAN/VPN, wenn eingeschaltet,
- `FIREWALL_EXTRA_PORTS` aus LAN/VPN,
- Test-Server, die AgentDeck in Sitzungen erkennt (Einstellungen → Firewall).

Läuft auf dem Gerät noch anderes (Pi-hole, Home Assistant, SSH auf einem anderen Port …), diese Ports in `FIREWALL_EXTRA_PORTS` eintragen. Sonst sind sie gesperrt. Ports veröffentlichter Docker-Container anderer Stacks sind davon nicht betroffen (die laufen über die Forward-Kette).

Die Tabelle wird beim Stoppen des Containers wieder entfernt. Anders als auf der VM gibt es keinen Testmodus mit automatischer Rücknahme. Darum zuerst ohne Firewall einrichten und sie erst zuschalten, wenn alles läuft. Ohne Firewall sind Test-Server wegen des Host-Netzes trotzdem im LAN erreichbar.

## GPU-Worker

Der Worker auf dem Windows-PC verbindet sich per HTTPS mit der `PUBLIC_URL`. Wegen des Host-Netzes sieht AgentDeck die echte Adresse des PCs (über `TRUST_PROXY`). Sie muss in `LAN_SUBNETS`/`VPN_SUBNETS` oder in Einstellungen → GPU → Worker-Netze liegen.

## Nützliche Befehle

```bash
docker compose logs -f                                          # Protokoll aller Dienste
docker compose exec agentdeck supervisorctl -c /etc/supervisor/agentdeck.conf status
docker compose exec agentdeck supervisorctl -c /etc/supervisor/agentdeck.conf restart agentdeck   # Sitzungen bleiben
docker compose exec agentdeck agentdeck-admin --help
docker compose exec -u deck agentdeck bash                      # Shell als deck
```

## Umzug vom früheren Repo AgentDeck-Docker

Vor Version 0.3.0 war die Docker-Variante ein eigenes Repo (AgentDeck-Docker) mit dem Haupt-Repo als Submodul. Eine bestehende Installation zieht einmal um, jederzeit:

```bash
git clone https://github.com/Ice-Cue/AgentDeck.git     # neben den alten Ordner, z. B. ~/AgentDeck
cd AgentDeck/docker
git checkout beta                                      # nur, wenn du den Vorabstand-Zweig (test/beta) genutzt hast
./migrate-from-docker-repo.sh ~/AgentDeck-Docker       # mit sudo, wenn der alte Ordner root gehört
```

Das Skript prüft zuerst die Signatur des neuen Stands mit der Schlüsselliste der **alten** Installation und ändert ohne gültige Signatur nichts. Dann stoppt es den alten Container, verschiebt `.env` und den Ordner `daten/` hierher (andere relative Pfade aus der `.env` werden auf den alten Ort umgeschrieben, absolute bleiben), benennt den alten Ordner in `AgentDeck-Docker.vor-umzug` um (gelöscht wird nichts), baut, startet und richtet den Update-Helfer neu ein (als root von selbst, sonst zeigt es den Befehl). Scheitert der Bau, zeigt es, wie es zurückgeht.

**Mit Claude Code** (oder einem anderen KI-Assistenten) auf dem Docker-Host geht es auch so:

> Zieh meine AgentDeck-Docker-Installation aus `~/AgentDeck-Docker` ins neue Repo um: `https://github.com/Ice-Cue/AgentDeck.git` daneben klonen, dort `docker/migrate-from-docker-repo.sh ~/AgentDeck-Docker` ausführen (bei Bedarf mit sudo) und danach prüfen, dass der Container `agentdeck` gesund ist, die Daten da sind und der Update-Helfer auf den neuen Ordner zeigt (`systemctl cat agentdeck-docker-update-check.service`).

## Lizenz

Copyright (C) 2026 Ice-Cue (https://ice-cue.de)

Die Docker-Variante steht wie AgentDeck selbst unter der **GNU Affero General Public License v3.0** ([LICENSE](../LICENSE)):
nutzen, selbst hosten, verändern und weitergeben, auch gewerblich; wer eine veränderte Version weitergibt oder als
Netzwerkdienst anbietet, muss deren vollständigen Quellcode unter derselben Lizenz veröffentlichen.
Der Name **„AgentDeck“** und das Logo fallen nicht darunter: siehe [TRADEMARKS.md](../TRADEMARKS.md#deutsch).
