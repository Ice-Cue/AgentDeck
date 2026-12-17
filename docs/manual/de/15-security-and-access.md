[English](../en/15-security-and-access.md) | [Deutsch](../de/15-security-and-access.md) · [← Übersicht](README.md)

# Sicherheit und Zugang

AgentDeck ist eine Shell im Browser: Wer angemeldet ist, führt Befehle aus, startet KI-Sitzungen und kommt an die Zugangsdaten der KI-Konten und die SSH-Schlüssel. Dieses Kapitel zeigt, wie der Zugang geschützt ist und was du selbst einstellst.

> **Hinweis:** Betreibe AgentDeck nur im lokalen Netz – nicht auf einem Rootserver, VPS oder einem anderen Rechner mit öffentlicher IP. Von unterwegs geht es über ein VPN ins Heimnetz (z. B. WireGuard), nie über eine öffentliche Adresse.

## Anmeldung und Passwort

Es gibt **einen** Benutzer mit **einem** Passwort. Das erste Passwort setzt du auf dem Server:

```bash
agentdeck-admin set-password
```

Solange keins gesetzt ist, zeigt die Anmeldeseite genau diesen Befehl an.

**Anmelden:**

1. Öffne die Adresse von AgentDeck (über HTTPS, siehe unten).
2. Gib das **Passwort** ein und klicke auf **Anmelden**.

Eine Anmeldung gilt **12 Stunden**, danach meldest du dich neu an. Die Dauer stellst du unter **Einstellungen → Konto, Geräte & Sicherung → Anmeldung → Gültigkeit einer Anmeldung** ein (`auth.sessionHours`, 0,25–720 h; gilt für neue Anmeldungen). Mit dem Haken **unbegrenzt** daneben (gespeichert als `0`) bleiben Geräte angemeldet, bis man sie abmeldet: Weil Browser eine Anmeldung höchstens 400 Tage gelten lassen, verlängert AgentDeck sie bei jeder Nutzung (höchstens einmal am Tag). Nur ein Gerät, das über ein Jahr nicht benutzt wurde, muss sich neu anmelden. Wer ein entsperrtes Gerät in die Hand bekommt, hat dann dauerhaft Zugriff; einzelne Geräte meldest du unter **Geräte** ab.

Nur für ein einzelnes Gerät geht es auch direkt beim Anmelden: Mit dem Haken **Angemeldet bleiben (unbegrenzt)** im Anmeldefenster bleibt nur dieses Gerät unbegrenzt angemeldet, alle anderen behalten die eingestellte Dauer. Das Gerät merkt sich den Haken für die nächste Anmeldung. Steht die Einstellung schon auf **unbegrenzt**, ist der Haken fest gesetzt.

**Abmelden:** über den Knopf **Abmelden** in der Kopfzeile oder die Befehlspalette. Abmelden trennt auch offene Terminal-Verbindungen; die Sitzungen selbst laufen auf dem Server weiter.

### Schutz gegen Raten

- Nach **5 Fehlversuchen** ist die Adresse, von der sie kamen, für **15 Minuten** gesperrt.
- Nach **20 Fehlversuchen insgesamt** ist die Anmeldung für 15 Minuten gesperrt – außer für Adressen, von denen schon einmal eine Anmeldung gelang. So kann niemand im Netz dich aussperren.
- Während einer Sperre erscheint „Zu viele Fehlversuche. Bitte in … Minuten erneut versuchen.“

### Passwort ändern

1. Öffne **Einstellungen → Konto, Geräte & Sicherung**.
2. Unter **Passwort ändern**: **Aktuelles Passwort** eingeben, dann **Neues Passwort (mind. 12 Zeichen)** und **Neues Passwort wiederholen**.
3. Klicke auf **Passwort ändern**.

Danach sind alle anderen Geräte abgemeldet; dieses bleibt angemeldet. Falsche Eingaben des aktuellen Passworts zählen wie Fehlversuche bei der Anmeldung.

**Passwort vergessen?** Auf dem Server mit `agentdeck-admin set-password` ein neues setzen. Das meldet alle Geräte ab.

## Geräte verwalten

Beim ersten Öffnen in einem Browser fragt AgentDeck **Welches Gerät ist das?**. Layout, Bereichsleiste, Tastenkürzel und Geräte-Einstellungen werden pro Gerät gespeichert.

1. Gib einen **Name** ein, z. B. „Büro-PC“ oder „Handy“.
2. Wähle die **Art**: **Desktop (Docking-Layout)** oder **Handy**.
3. Klicke auf **Neues Gerät anlegen** – oder übernimm ein vorhandenes Gerät aus der Liste darunter.

Die Zuordnung steht nur im Browser. Löschst du die Browserdaten, fragt AgentDeck erneut.

Unter **Einstellungen → Konto, Geräte & Sicherung → Geräte** siehst du alle Geräte mit „zuletzt aktiv“. Je Gerät kannst du:

- die Art zwischen **Desktop** und **Handy** umstellen,
- **Umbenennen**,
- **Diesen Browser zuordnen** (dieser Browser übernimmt das Gerät mit seinem Layout und seinen Einstellungen),
- **Löschen** (Layout, Bereichsleiste, Kürzel und Geräte-Einstellungen des Geräts werden gelöscht).

Der eigene Browser ist mit „dieser Browser“ markiert und lässt sich nicht löschen.

### Alle anderen Geräte abmelden

Hast du dich z. B. an einem fremden Rechner angemeldet:

1. Öffne **Einstellungen → Konto, Geräte & Sicherung**.
2. Klicke unter **Geräte abmelden** auf **Alle anderen Geräte abmelden** und bestätige.

Alle anderen Browser und Handys müssen sich danach neu anmelden. Dieses Gerät bleibt angemeldet; laufende Terminal-Sitzungen laufen weiter. Auf dem Server geht dasselbe mit `agentdeck-admin logout-all` (meldet alle ab).

## HTTPS und Reverse-Proxy

AgentDeck selbst spricht nur HTTP (Standard-Port 8420). Die Anmeldung funktioniert aber **nur über HTTPS**, deshalb ist ein Reverse-Proxy mit HTTPS Pflicht, z. B. Nginx Proxy Manager, Caddy oder Traefik. Wichtig dabei:

- **WebSockets** durchreichen (sonst verbinden die Terminals nicht) und lange Zeitlimits dafür (1 Tag),
- Uploads bis 60 MB erlauben,
- Zugriff nur aus LAN und VPN (Zugriffsliste),
- der Port von AgentDeck ist nur vom Proxy aus erreichbar.

Ohne vertrauenswürdiges Zertifikat (z. B. nur weggeklickte Warnung) klappt zwar die Anmeldung, aber Home-Bildschirm-App (PWA) und Push fehlen. Die Einrichtung Schritt für Schritt steht in [Installation](02-installation.md).

## Firewall in der VM

Mit `install.sh --with-firewall` richtet AgentDeck eine eigene Firewall in der VM ein. Eingehend erlaubt sind dann nur:

- SSH aus den LAN- und WireGuard-Netzen,
- der AgentDeck-Port nur vom Reverse-Proxy,
- SMB (Netzlaufwerke) aus LAN und WireGuard, wenn Samba eingerichtet ist,
- zusätzlich freigegebene Ports und die Ports von Test-Servern (siehe unten).

Alles andere wird verworfen.

### Testmodus und bestätigen

Neue oder geänderte Regeln laufen zuerst im **Testmodus**: Sie gelten sofort, werden aber nach **3 Minuten** automatisch zurückgenommen. So sperrst du dich nicht aus.

1. Nach der Installation bzw. einer Änderung prüfst du innerhalb der 3 Minuten: SSH, die Oberfläche über den Proxy und die Netzlaufwerke.
2. Klappt alles, übernimmst du die Regeln auf dem Server:
   ```bash
   agentdeck-firewall confirm
   ```
3. Erst danach lädt die VM die Regeln auch beim Start.

Weitere Befehle:

```bash
agentdeck-firewall status     # Zustand und Regeln
agentdeck-firewall rollback   # Testmodus sofort abbrechen
agentdeck-firewall off        # bis zum nächsten Laden ausschalten
```

## Test-Server und Ports

Startest du in einem Terminal oder einer KI-Sitzung einen Server (z. B. `npm run dev -- --host` oder `python3 -m http.server 8000`), öffnet AgentDeck dessen Port automatisch für LAN und WireGuard – nie ins Internet. Endet der Server, wird der Port nach kurzer Wartezeit wieder geschlossen.

**Einstellen:** **Einstellungen → System, Updates & Firewall → Firewall** (nur im Modus Expert und nur bei installierter Firewall)

| Einstellung | Schlüssel | Standard |
|---|---|---|
| Ports von Test-Servern automatisch öffnen | `firewall.autoOpen` | An |
| Kleinster Port / Größter Port | `firewall.portMin` / `firewall.portMax` | 3000 / 9999 |
| Nie automatisch öffnen | `firewall.excludePorts` | (leer) |
| Immer offen | `firewall.alwaysOpen` | (leer) |
| Schließen nach | `firewall.closeDelay` | 20 s |
| Laufende Server als Popup anzeigen (je Gerät) | `firewall.serverPopup` | An |
| Meldung beim Öffnen und Schließen (je Gerät) | `firewall.notify` | An |

Darunter zeigt **Zustand**, ob die Firewall aktiv ist und welche Ports offen sind, und **Server von AgentDeck** listet jeden erkannten Server mit Port, Programm und Zustand (**offen**, **nur lokal**, **außerhalb des Bereichs** …), einen Link zum Öffnen im Browser und **Beenden**. SSH, SMB und der Port von AgentDeck werden nie automatisch geöffnet.

**Das Popup „Laufende Server“:** Solange ein Server im Portbereich läuft, zeigt ein Fenster unten rechts Port, Programm, Zustand, Link und **Beenden**. Schließen blendet es aus, bis ein weiterer Server startet. Das Popup gibt es auch ohne Firewall in der VM.

**Server beenden:** **Beenden** fragt nach („Server auf Port … beenden?“), beendet den Server erst normal und nach 5 Sekunden erzwungen. Läuft er in einem Terminal, bleibt das Terminal offen.

> **Tipp:** Server, die nur auf `127.0.0.1` lauschen (z. B. viele `npm run dev`), sind auch mit offenem Port nicht erreichbar. Starte sie mit `--host 0.0.0.0` (bzw. `HOST=0.0.0.0`). Liste und Popup zeigen solche Server als **nur lokal** an.

> **Hinweis:** Liegt vor der VM eine weitere Firewall (z. B. Proxmox), muss sie den Portbereich aus LAN und WireGuard einmalig durchlassen.

## Was KI-Sitzungen dürfen

KI-Sitzungen laufen als Benutzer `deck`, also als derselbe Benutzer wie AgentDeck. Einige Schutzschichten verhindern Versehen und einfache Prompt-Injektionen – gegen eine feindliche KI mit Shell schützen sie nicht.

- **Gesperrte Ordner:** Für Explorer, Editor und Vorschau gesperrt sind u. a. `~/.ssh`, die Profil-Ordner der KI-CLIs, `~/.config/gh`, `~/.git-credentials`, `~/.gnupg` und der Datenordner von AgentDeck.
- **Freigaben (Auto-Modus):** Unter **Einstellungen → KI-Sitzungen → Freigaben (Auto-Modus)** legst du fest, welche Server, Domains und Abläufe die Sicherheitsprüfung des Auto-Modus von Claude durchlässt. Nur du trägst dort etwas ein; Speichern verlangt dein AgentDeck-Passwort. Mehr in [KI-Sitzungen](04-ai-sessions.md).
- **GPU-Aufträge** warten standardmäßig auf deine Freigabe. Automatisches Freigeben lässt sich nur je Projekt über die Oberfläche einschalten. Mehr in [GPU-Aufträge](11-gpu-jobs.md).
- **Updates** werden nur mit gültiger Signatur eingespielt – auch dann, wenn eine KI-Sitzung ins AgentDeck-Repo pushen könnte.

## Lizenz und Name

AgentDeck ist freie Software unter der **GNU Affero General Public License v3.0** (AGPL-3.0). Du darfst es nutzen, selbst hosten, verändern und weitergeben, auch gewerblich. Wer eine veränderte Version weitergibt oder als Netzwerkdienst anbietet, muss deren vollständigen Quellcode unter derselben Lizenz bereitstellen.

Der Name **„AgentDeck“** und das Logo fallen nicht unter die Lizenz: Veränderte Versionen brauchen einen eigenen Namen, Verkauf oder Hosting unter dem Namen AgentDeck nur mit Erlaubnis. Einzelheiten stehen in [TRADEMARKS.md](https://github.com/Ice-Cue/AgentDeck/blob/main/TRADEMARKS.md#deutsch) und [LICENSE](https://github.com/Ice-Cue/AgentDeck/blob/main/LICENSE).

## Siehe auch

- [Einstellungs-Referenz → Konto, Geräte & Sicherung](14-settings-reference.md#konto-geräte--sicherung) und [→ Firewall](14-settings-reference.md#firewall)
- [Fehlerbehebung → Anmeldung klappt nicht](16-troubleshooting.md#anmeldung-klappt-nicht)
