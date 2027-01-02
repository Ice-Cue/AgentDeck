[English](../en/09-network-drives-and-ssh.md) | [Deutsch](../de/09-network-drives-and-ssh.md)

[← Zur Übersicht](README.md)

# Netzlaufwerke und SSH

Dieses Kapitel beschreibt zwei Wege, AgentDeck mit anderen Rechnern zu verbinden:

- **Netzlaufwerke unter Windows (Samba):** Wiki und Projekte erscheinen auf deinem Windows-PC als Laufwerke, z. B. `W:` und `P:`. So öffnest du dein Wiki in Obsidian oder bearbeitest Projektdateien mit deinen gewohnten Programmen.
- **SSH-Hosts und -Schlüssel:** AgentDeck verbindet sich mit anderen Servern. Du öffnest dort eine Shell, siehst ihre Ordner im Explorer und verwaltest deine SSH-Schlüssel, ohne die Kommandozeile zu brauchen.

## Netzlaufwerke unter Windows (Samba)

### Voraussetzung

Die Freigaben richtet die Installation ein, wenn du `install.sh --with-samba` verwendest (siehe [Installation](02-installation.md)). Es gibt zwei Freigaben:

| Freigabe | Ordner auf dem Server | Vorschlag unter Windows |
|---|---|---|
| `\\<VM-IP>\wiki` | Vault (`/home/deck/vault`) | `W:` |
| `\\<VM-IP>\projekte` | Projekte (`/home/deck/projekte`) | `P:` |

Angemeldet wird mit einem eigenen Samba-Benutzer, standardmäßig `deck-smb`. Das Passwort fragt `install.sh` ab oder erzeugt eines.

> **Hinweis:** Zugriff gibt es nur aus dem LAN und dem WireGuard-Netz, und nur per SMB3.

### Die Seite „Netzlaufwerke“

Alles, was du für Windows brauchst, zeigt AgentDeck unter **Einstellungen → Dateien, Editor & Vorschau**, ganz unten im Abschnitt **Netzlaufwerke**:

- den **Benutzer** (z. B. `deck-smb`),
- das **Passwort**, verdeckt: Das Auge zeigt es an, daneben lässt es sich kopieren,
- je Freigabe den Laufwerksbuchstaben, die Windows-Adresse `\\<VM-IP>\<freigabe>` und den Ordner auf dem Server,
- unter **Unter Windows verbinden** die fertigen Befehle zum Kopieren,
- den Bereich **Passwort ändern**.

Sind keine Freigaben eingerichtet, steht dort **Auf dem Server sind keine Freigaben eingerichtet.** mit dem Hinweis auf `install.sh --with-samba`.

Die Laufwerksbuchstaben in den Befehlen kommen aus den Einstellungen **Windows-Laufwerk für das Wiki** (`files.windowsDriveWiki`, Standard: `W:`) und **Windows-Laufwerk für die Projekte** (`files.windowsDriveProjects`, Standard: `P:`) im Abschnitt **Windows-Laufwerksbuchstaben** derselben Seite. Stell sie zuerst so ein, wie du die Laufwerke haben willst.

### Laufwerke verbinden – Schritt für Schritt

1. Öffne **Einstellungen → Dateien, Editor & Vorschau** und scrolle zu **Netzlaufwerke**.
2. Klicke unter **Unter Windows verbinden** auf **Befehle kopieren**. Die Befehle sehen so aus (mit der IP deiner VM und deinen Laufwerksbuchstaben):

   ```
   cmdkey /add:192.168.1.50 /user:deck-smb /pass
   net use W: \\192.168.1.50\wiki /persistent:yes
   net use P: \\192.168.1.50\projekte /persistent:yes
   ```

3. Öffne auf dem Windows-PC **PowerShell** oder die **Eingabeaufforderung**, und zwar **nicht** „Als Administrator“. Laufwerke, die als Administrator verbunden werden, sieht der Windows-Explorer nicht.
4. Füge die Befehle ein und führe sie aus.
5. `cmdkey` fragt einmal nach dem **Samba-Passwort** und speichert es in der Windows-Anmeldeinformationsverwaltung.
6. Die `net use`-Befehle verbinden die Laufwerke. Durch `/persistent:yes` verbindet Windows sie nach jedem Neustart selbst wieder.
7. Prüfen kannst du den gespeicherten Eintrag mit `cmdkey /list:<VM-IP>`.

> **Tipp:** Verwende die IP-Adresse der VM, nicht den Domainnamen von AgentDeck. Der Name zeigt meist auf den Reverse-Proxy, nicht auf die VM.

> **Hinweis:** Bearbeite Dateien über Windows nur, wenn keine KI-Sitzung im selben Ordner arbeitet. Der Editor in AgentDeck erkennt Konflikte, Windows-Programme und Obsidian nicht.

### Fehler „Systemfehler 1219“ und schon verbundene Laufwerke

Windows erlaubt pro Server nur **eine** Anmeldung. Deshalb verbinden die Befehle die Laufwerke ohne `/user:` und nehmen die Anmeldung aus `cmdkey`.

- **Laufwerke sind schon verbunden** (z. B. noch von früher mit `/user:`): Trenne sie vorher, für jedes Laufwerk:

  ```
  net use W: /delete
  net use P: /delete
  ```

- **Es kommt „Systemfehler 1219“:** Es besteht noch eine alte Verbindung zum Server.
  1. Zeige alle Verbindungen mit `net use` an.
  2. Trenne die Verbindungen zur VM mit `net use <Laufwerk oder Adresse> /delete`.
  3. Führe dann die Befehle von oben erneut aus.

- **Laufwerke sind nach dem Anmelden kurz „getrennt“** und verbinden sich erst beim Anklicken: Windows wartet beim Start nicht auf das Netzwerk. Abhilfe schafft die Gruppenrichtlinie „Beim Neustart des Computers und bei der Anmeldung immer auf das Netzwerk warten“.

Weitere Fehlerbilder findest du unter [Fehlerbehebung](16-troubleshooting.md).

### Samba-Passwort ändern

1. Öffne **Einstellungen → Dateien, Editor & Vorschau → Netzlaufwerke**.
2. Gib unter **Passwort ändern** ein **Neues Passwort (mind. 12 Zeichen)** ein (höchstens 128 Zeichen) und **Wiederholen**.
3. Klicke auf **Passwort ändern**. AgentDeck meldet, ob es geklappt hat.
4. Erneuere danach das gespeicherte Passwort in Windows. Führe dazu den `cmdkey`-Befehl noch einmal aus (er überschreibt den alten Eintrag):

   ```
   cmdkey /add:<VM-IP> /user:deck-smb /pass
   ```

   Oder bearbeite den Eintrag mit der VM-IP unter **Anmeldeinformationsverwaltung → Windows-Anmeldeinformationen**.

### Samba-Passwort anzeigen

Samba selbst kennt nur eine Prüfsumme. AgentDeck legt das Passwort deshalb beim Setzen zusätzlich auf dem Server ab (`/etc/agentdeck/samba-user.cred`, lesbar für root und `deck`, also auch für KI-Sitzungen). Nimm keines, das du auch woanders benutzt.

Steht dort **Nicht gespeichert**, stammt das Passwort aus einer älteren Version oder von `smbpasswd`. Setze es unter **Passwort ändern** einmal neu; es darf auch das bisherige sein, dann ändert sich in Windows nichts. Änderst du es später von Hand mit `smbpasswd`, zeigt AgentDeck weiter das alte.

> **Hinweis:** Steht dort **Der Helfer zum Ändern fehlt noch.**, führe `install.sh` einmal erneut aus. Erst dann lässt sich das Passwort hier ändern.

## SSH-Hosts und -Schlüssel

AgentDeck hat zwei Panels für SSH, beide erreichbar über die Bereichsleiste (Untermenü **Server**, nur im Modus Expert):

- **SSH-Schlüssel**: Schlüssel im Ordner `~/.ssh` des Benutzers auf der VM und der ssh-agent.
- **SSH-Hosts**: Server, mit denen sich AgentDeck verbinden soll.

AgentDeck zeigt private Schlüssel nie an und speichert keine Passphrasen. Passphrasen gibst du immer selbst in einem Terminal ein.

### Einen SSH-Schlüssel erzeugen

1. Öffne das Panel **SSH-Schlüssel** und klicke auf **Neuer Schlüssel**.
2. **Name der Datei in ~/.ssh**: Vorschlag ist `id_ed25519_agentdeck`. Erlaubt sind Buchstaben, Ziffern, Punkt, Minus und Unterstrich.
3. **Typ**: **Ed25519 (empfohlen)**, **RSA 4096 (für alte Server)** oder **ECDSA P-521**.
4. Optional: **Kommentar (optional)**.
5. Klicke auf **Erzeugen**. Es öffnet sich ein Terminal; gib dort die **Passphrase** zweimal ein.

### Schlüssel verwalten und den ssh-agent nutzen

Oben im Panel siehst du, ob der **ssh-agent** läuft und wie viele Schlüssel geladen sind. Läuft er nicht, startest du ihn mit **Starten**.

Je Schlüssel zeigt die Liste Typ, Fingerabdruck und Kommentar sowie Kennzeichen:

- **im Agent**: der Schlüssel ist geladen,
- **mit Passphrase** bzw. **ohne Passphrase** (Warnung: wer die Datei bekommt, kann den Schlüssel sofort benutzen),
- **nur öffentlich**: hier liegt nur der öffentliche Teil,
- **benutzt von …**: Hosts, die diesen Schlüssel verwenden.

Die Knöpfe je Schlüssel:

| Knopf | Wirkung |
|---|---|
| **Öffentlichen Schlüssel kopieren** | z. B. zum Eintragen bei GitHub oder einem Server |
| **In den ssh-agent laden** | lädt den Schlüssel; bei einer Passphrase öffnet sich ein Terminal zur Eingabe |
| **Aus dem ssh-agent entfernen** | entlädt den Schlüssel |
| **Löschen (in den Papierkorb)** | verschiebt beide Dateien nach `~/.ssh/papierkorb/` und entfernt den Schlüssel aus dem Agent |

Wie lange ein Schlüssel nach dem Laden im Agent bleibt, wählst du oben bei **Im Agent:** (**unbegrenzt**, **1 Stunde**, **8 Stunden**, **24 Stunden**). **Alle entladen** entfernt alle Schlüssel aus dem Agent.

> **Hinweis:** Beim Löschen behalten Server, auf denen der öffentliche Schlüssel eingetragen ist, diesen weiter. Entferne ihn dort bei Bedarf selbst.

### Einen SSH-Host anlegen

1. Öffne das Panel **SSH-Hosts** und klicke auf **Neuer Host**.
2. Fülle die Felder aus:
   - **Name (für „ssh <name>“)**: Kurzname, z. B. `server1`. Unter diesem Namen funktioniert auch `ssh server1` in jedem Terminal.
   - **Anzeigename (optional)**.
   - **Adresse (HostName)**: IP oder Domain.
   - **Port** (leer = 22) und **Benutzer** (Vorschlag: `root`).
   - **Schlüssel**: ein Schlüssel aus dem Panel **SSH-Schlüssel** oder **automatisch (ssh-agent / Standard)**.
   - **Sprung-Host (ProxyJump, optional)**: ein anderer Host, über den die Verbindung läuft.
   - **Ordner auf dem Host für den Explorer (einer je Zeile)**, z. B. `/srv/app` (siehe unten).
   - **Startordner für Sitzungen (optional)**: wo die SSH-Shell startet (Standard: `~`).
   - **Notiz**.
3. Klicke auf **Speichern**. AgentDeck testet die Verbindung gleich danach.

Die Hosts schreibt AgentDeck in die Datei `~/.ssh/agentdeck_hosts` und bindet sie in `~/.ssh/config` ein.

**Hosts aus `~/.ssh/config` übernehmen:** Hosts, die schon in deiner `~/.ssh/config` stehen, listet das Panel unter **In ~/.ssh/config gefunden**. Mit **Übernehmen** erscheinen sie in AgentDeck; Adresse, Benutzer und Schlüssel bleiben dann in `~/.ssh/config` und werden dort geändert.

### Verbindung testen und Host vertrauen

1. Klicke in der Host-Zeile auf **Verbindung testen**.
2. Klappt es, steht dort **Verbunden (… ms)**.
3. Ist der Host noch **unbekannt**, zeigt AgentDeck seine Fingerabdrücke an:
   1. Vergleiche den Fingerabdruck mit dem echten Wert, z. B. aus der Anzeige deines Anbieters oder auf dem Server mit `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`.
   2. Setze den Haken beim passenden Schlüssel.
   3. Klicke auf **Geprüft, vertrauen**. Der Schlüssel wird in `known_hosts` eingetragen, danach wird erneut getestet.

Mögliche Fehlermeldungen beim Test:

- **Anmeldung abgelehnt**: Der Schlüssel ist nicht im ssh-agent geladen oder noch nicht auf dem Host eingetragen.
- **Keine Verbindung zum Host**: Adresse, Port oder Firewall prüfen.
- **Der Schlüssel des Hosts hat sich geändert**: Das kann ein Angriff sein oder ein neu installierter Server. AgentDeck ändert `known_hosts` in diesem Fall nicht; prüfe die Lage und entferne den alten Eintrag selbst (`ssh-keygen -R <host>`).
- Hinter einem Sprung-Host lassen sich die Fingerabdrücke nicht abfragen. Verbinde dich dann einmal im Terminal mit `ssh <name>`.

### Schlüssel auf den Host bringen (ssh-copy-id)

1. Klicke in der Host-Zeile auf **Schlüssel eintragen (ssh-copy-id)**.
2. Wähle den Schlüssel aus.
3. Es öffnet sich ein Terminal. `ssh-copy-id` fragt dort einmalig nach dem **Passwort des Hosts**.

Danach meldet sich AgentDeck mit dem Schlüssel an. Ist der Schlüssel mit einer Passphrase geschützt, lade ihn vorher in den ssh-agent.

### SSH-Terminal

Klicke in der Host-Zeile auf **Shell auf dem Host öffnen**. Es öffnet sich ein Terminal mit dem Titel `SSH · <Name>`, das im **Startordner für Sitzungen** beginnt. Wie alle Terminals in AgentDeck läuft es dauerhaft weiter, auch wenn du den Browser schließt (siehe [KI-Sitzungen](04-ai-sessions.md) und [Die Oberfläche](03-interface.md)).

Den Host entfernst du mit **Entfernen**. Bei von AgentDeck angelegten Hosts verschwindet der Eintrag auch aus `~/.ssh/agentdeck_hosts`; bei übernommenen Hosts bleibt der Eintrag in `~/.ssh/config`. `known_hosts` und Schlüssel bleiben in beiden Fällen.

### Entfernte Ordner im Explorer (SFTP)

Ordner, die du beim Host unter **Ordner auf dem Host für den Explorer** einträgst, erscheinen im Explorer als eigene Stammordner, z. B. `server1 · app`. Neben dem Namen steht statt **lokal** der Name des Hosts. AgentDeck greift über **SFTP** darauf zu.

Du kannst dort fast alles wie mit lokalen Dateien tun: öffnen, bearbeiten und speichern, Vorschau, hochladen, herunterladen, neue Dateien und Ordner anlegen, umbenennen und in den Papierkorb verschieben (der Papierkorb liegt dann im entfernten Stammordner). **Shell hier öffnen** öffnet eine SSH-Shell in genau diesem Ordner.

Einschränkungen:

- **KI hier starten …** gibt es für SSH-Ordner nicht; KI-Sitzungen laufen nur auf der VM.
- git-Markierungen, die Änderungsansicht und die Suche funktionieren nur für Ordner auf der VM.
- Entfernte Ordner werden nicht live überwacht; nutze **Neu laden**.

Für die Anmeldung braucht AgentDeck einen Schlüssel im **ssh-agent** oder eine Schlüsseldatei **ohne Passphrase**, und der Host muss bereits als vertraut bestätigt sein (siehe oben). Sonst erscheint beim Aufklappen eine Fehlermeldung, z. B. **Der Host … ist noch unbekannt.**

> **Tipp:** Lädt ein entfernter Ordner nicht, teste den Host zuerst im Panel **SSH-Hosts** mit **Verbindung testen**. Die Meldung dort sagt meist genau, was fehlt.
