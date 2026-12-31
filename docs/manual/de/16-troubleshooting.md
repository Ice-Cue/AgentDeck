[English](../en/16-troubleshooting.md) | [Deutsch](../de/16-troubleshooting.md) · [← Übersicht](README.md)

# Fehlerbehebung

Hier findest du häufige Probleme mit ihrer Lösung. Die Meldungen in „Anführungszeichen“ sind genau die Texte, die AgentDeck anzeigt. Hilft nichts davon, melde den Fehler (siehe [ganz unten](#fehler-melden)).

## Anmeldung klappt nicht

**„Es ist noch kein Passwort eingerichtet.“**
Es wurde noch kein Passwort gesetzt. Auf dem Server ausführen:

```bash
agentdeck-admin set-password
```

**„Falsches Passwort.“**
Groß-/Kleinschreibung und Tastaturbelegung prüfen. Passwort vergessen? Auf dem Server mit `agentdeck-admin set-password` ein neues setzen (meldet alle Geräte ab).

**„Zu viele Fehlversuche. Bitte in … Minuten erneut versuchen.“**
Nach 5 Fehlversuchen ist deine Adresse 15 Minuten gesperrt, nach 20 Fehlversuchen insgesamt die ganze Anmeldung (außer für Adressen, von denen schon einmal eine Anmeldung gelang). Warte die angezeigte Zeit ab. Auch falsche Eingaben beim Passwortwechsel zählen als Fehlversuche.

**Das Passwort stimmt, die Anmeldung klappt trotzdem nicht.**
Die Anmeldung funktioniert nur über **HTTPS**. Rufe AgentDeck über die Adresse des Reverse-Proxys mit `https://` auf, nicht direkt über `http://<VM-IP>:8420`. Siehe [Sicherheit und Zugang](15-security-and-access.md#https-und-reverse-proxy).

**„Sitzung abgelaufen“ oder plötzlich abgemeldet.**
Eine Anmeldung gilt 12 Stunden (`auth.sessionHours`), mit dem Haken **unbegrenzt** (oder **Angemeldet bleiben** beim Anmelden) bis zur Abmeldung. Außerdem melden ein Passwortwechsel, **Alle anderen Geräte abmelden** und `agentdeck-admin logout-all` andere Geräte ab. Einfach neu anmelden; laufende Terminal-Sitzungen bleiben erhalten.

**„Server nicht erreichbar.“**
AgentDeck selbst oder der Weg dorthin ist nicht erreichbar. Auf dem Server den Dienst prüfen:

```bash
systemctl status agentdeck
journalctl -u agentdeck -f
```

## Terminal verbindet nicht

**In der Kopfzeile steht „Getrennt“, im Terminal „getrennt · neuer Versuch in … s“.**
Die Verbindung ist abgebrochen. AgentDeck verbindet sich mit wachsendem Abstand selbst neu, höchstens alle 30 Sekunden (fest eingestellt). Die Sitzung läuft auf dem Server in tmux weiter; nach dem Neuverbinden ist alles wieder da.

**Das Terminal verbindet nie, die übrige Oberfläche geht aber.**
Meist reicht der Reverse-Proxy keine WebSockets durch. Im Proxy **WebSockets** einschalten und lange Zeitlimits setzen (1 Tag). Siehe [Sicherheit und Zugang](15-security-and-access.md#https-und-reverse-proxy).

**„Der tmux-Dienst läuft nicht.“**
Auf dem Server starten:

```bash
systemctl --user -M deck@ start agentdeck-tmux
```

**Kopfzeile zeigt „Abgemeldet“.**
Die Anmeldung ist abgelaufen oder wurde beendet – siehe [Anmeldung klappt nicht](#anmeldung-klappt-nicht).

## Netzlaufwerk: Systemfehler 1219 und getrennte Laufwerke

Die passenden Befehle für Windows stehen unter **Einstellungen → Dateien, Editor & Vorschau → Netzlaufwerke**.

**„Systemfehler 1219“ beim Verbinden.**
Es besteht noch eine alte Verbindung zum Server, oft mit einem anderen Benutzer.

1. In PowerShell oder der Eingabeaufforderung `net use` ausführen – das zeigt alle Verbindungen.
2. Alte Verbindungen zum Server trennen: `net use X: /delete` für jedes Laufwerk (X durch den Buchstaben ersetzen).
3. Danach die Befehle aus **Netzlaufwerke** (Knopf **Befehle kopieren**) erneut ausführen. Sie speichern das Samba-Passwort zuerst mit `cmdkey` und verbinden die Laufwerke dann ohne Benutzerangabe – so kommt der Fehler nicht wieder.

**Laufwerke sind nach jedem Neustart getrennt.**
Windows hat das Passwort nicht behalten. Laufwerke trennen und mit den aktuellen Befehlen aus **Netzlaufwerke** neu verbinden; `cmdkey` speichert das Passwort dauerhaft. Prüfen mit `cmdkey /list:<VM-IP>`.

**Laufwerke tauchen im Explorer nicht auf.**
Die Befehle **nicht** „Als Administrator“ ausführen – solche Laufwerke sieht der Windows-Explorer nicht.

**Laufwerke sind nach dem Anmelden kurz „getrennt“ und verbinden sich erst beim Anklicken.**
Windows wartet nicht auf das Netzwerk. Abhilfe ist die Gruppenrichtlinie „Beim Neustart des Computers und bei der Anmeldung immer auf das Netzwerk warten“.

**„Auf dem Server sind keine Freigaben eingerichtet.“**
Samba wurde bei der Installation nicht eingerichtet (`install.sh --with-samba`). Siehe [Netzlaufwerke und SSH](09-network-drives-and-ssh.md).

## Netzlaufwerk: Datei lässt sich öffnen, aber nicht kopieren

Meist ist es eine **Verknüpfung (Symlink)**, oft `AGENTS.md` in Projekten aus der Zeit vor 0.3.4. Windows sieht sie über die Samba-Freigabe als Analysepunkt: Öffnen geht, Kopieren, Abgleich und Sicherung brechen mit „Das System kann die angegebene Datei nicht finden“ (WinError 2) ab.

- Auf der VM finden: `find /home/deck/projekte /home/deck/vault -maxdepth 2 -name AGENTS.md -type l`
- Entfernen: im Projektordner `git rm AGENTS.md` und committen (ohne git: `rm AGENTS.md`). Codex und pi finden `CLAUDE.md` auch ohne diese Datei, Antigravity bekommt beim nächsten Start eine kleine echte Datei mit einem Verweis.

## Update hängt oder schlägt fehl

**Das Update-Fenster scheint stehen zu bleiben.**
Manche Schritte dauern lange, etwa wenn Claude Code neu geladen wird (oft einige Minuten) oder die Oberfläche gebaut wird. Bei Docker dauert ein Update 5–15 Minuten. Das Fenster kannst du schließen; das Update läuft weiter. Unten bietet AgentDeck dann **Protokoll ansehen** an.

**„AgentDeck startet neu – Verbindung kurz unterbrochen …“**
Das ist normal. Das Protokoll läuft weiter, sobald AgentDeck wieder da ist.

**„Update fehlgeschlagen“**
Die bisherige Version läuft weiter. Die Ursache steht im Protokoll (im Fenster **Updates** unter **Protokoll des letzten Einspielens**). Startet eine neue Version nach dem Einspielen nicht, stellt die Installation die vorige automatisch wieder her.

**„Die Prüfung dauert ungewöhnlich lange (über 45 s).“**
Kurz warten und **Jetzt prüfen** noch einmal klicken.

**„(nicht signiert, wird nicht eingespielt)“** oder **„Es liegt keine neue, signierte Version vor.“**
AgentDeck spielt nur Stände mit gültiger Signatur ein. Warte auf den nächsten signierten Stand.

**„Ein Update läuft bereits.“**
Ein anderes Gerät hat schon ein Update gestartet. Über **Protokoll ansehen** kannst du zuschauen.

**„Der Update-Helfer ist nicht installiert (install.sh erneut ausführen).“**
Auf dem Server `install.sh` noch einmal ausführen (siehe [Installation](02-installation.md)).

**Docker: „Hier wird nicht über die Oberfläche aktualisiert …“ oder der Hinweis, der Update-Helfer sei zu alt.**
Im Ordner `docker/` einmal `./update.sh` und danach `sudo ./host/install-host-helper.sh` ausführen.

**Nach dem Update sieht alles noch alt aus.**
Der Browser hat noch den alten Stand geladen. Auf **Neu laden** im Hinweis „AgentDeck wurde aktualisiert …“ klicken oder die Seite neu laden.

## Benachrichtigungen kommen nicht

1. **Hauptschalter prüfen:** **Einstellungen → Benachrichtigungen** – „Benachrichtigen, wenn eine KI fertig ist oder wartet“ sowie „Bei „fertig““ und „Bei „wartet auf dich““ müssen an sein.
2. **Sitzung neu starten:** Claude Code, Codex und pi bekommen die nötigen Hooks erst beim **nächsten Start einer Sitzung**. Eine Sitzung, die schon vorher lief, meldet sich nicht.
3. **Du bist gerade dran:** Wer die Sitzung vor sich hat und dort tippt, bekommt bewusst keine Meldung.
4. **Push testen:** Unter **Einstellungen → Benachrichtigungen** auf **Testmeldung senden** klicken. Kommt die nicht an, liegt es am Push selbst:
   - **„Dieser Browser unterstützt hier kein Web Push (nötig: HTTPS und Service-Worker).“** – AgentDeck läuft nicht über HTTPS mit einem Zertifikat, dem das Gerät vertraut.
   - **„Am iPhone/iPad geht Push nur in der App vom Home-Bildschirm …“** – AgentDeck über **Teilen → Zum Home-Bildschirm** hinzufügen und Push dort einrichten (iOS 16.4 oder neuer).
   - **„Benachrichtigungen sind für AgentDeck im Browser blockiert.“** – in den Website-Einstellungen des Browsers erlauben und die Seite neu laden.
   - **„Für dieses Gerät ist kein Push eingerichtet.“** – auf diesem Gerät **Push auf diesem Gerät aktivieren**.
5. **Antigravity:** Hier meldet AgentDeck „wartet“ erst, wenn die Sitzung eine Weile still ist (`notify.silenceSeconds`, Standard 20 s).
6. **Kein Popup:** Prüfe **Popup in AgentDeck (dieses Gerät)** – die Einstellung gilt je Gerät.

Mehr in [Benachrichtigungen](12-notifications.md).

## KI-CLI nicht angemeldet oder nicht installiert

**Beim Start einer Sitzung: „„…“ ist nicht installiert.“**
Das Programm des Anbieters fehlt. Im Panel **Profile** beim Anbieter auf **Installieren** klicken. Siehe [Profile und Anbieter](05-profiles-and-providers.md).

**Die KI verlangt eine Anmeldung oder meldet, dass sie nicht angemeldet ist.**
Jedes Profil hat seine eigene Anmeldung. Im Panel **Profile** beim Profil auf das Anmelde-Symbol klicken („Anmelden (öffnet ein Terminal mit Link und Code)“): Link im Browser öffnen, anmelden und den angezeigten Code ins Terminal einfügen.

**Antigravity: „Das Profil „…“ ist bei Google noch nicht angemeldet.“**
Zuerst unter **Profile** beim Profil auf **Anmelden** klicken und mit dem gewünschten Google-Konto anmelden. Die Anmeldung im Begrüßungsbildschirm von Antigravity selbst klappt in AgentDeck nicht.

**GitHub: „Die GitHub-CLI (gh) ist für den Benutzer deck nicht angemeldet …“**
In einem Terminal `gh auth login` ausführen.

## Kontingent leer

**Ein Konto hat sein Kontingent (5 Stunden, Woche oder Monat) verbraucht.**
Im Panel **Kontingente** siehst du je Konto den Verbrauch und wann es zurückgesetzt wird. Hast du mehrere Profile desselben Anbieters, kann AgentDeck das Gespräch mit einem freien Profil fortsetzen: **Einstellungen → KI-Sitzungen → Kontingente → Profil wechseln, wenn ein Kontingent knapp wird** auf **Nachfragen** oder **Automatisch** stellen. Siehe [Kontingente und Profilwechsel](06-quotas-and-profile-switch.md).

**„Kein anderes Profil dieses Anbieters mit freiem Kontingent.“** bzw. **„Alle anderen Konten sind ebenfalls knapp, es wird nicht gewechselt.“**
Alle Konten sind knapp. Die Leiste in der Sitzung zeigt, wann wieder eins frei wird.

**„Dafür muss der gemeinsame Sitzungsverlauf eingeschaltet sein …“**
Unter **Einstellungen → KI-Sitzungen → Gedächtnis und Regeln** den gemeinsamen Sitzungsverlauf einschalten (`ai.sharedSessions`).

**Im Panel „Kontingente“ steht „Noch keine Angabe …“.**
Die Werte erscheinen erst nach der nächsten Sitzung bzw. Antwort mit diesem Profil. „Claude Code meldet für dieses Konto keine Kontingente (z. B. API-Schlüssel statt Abo).“ heißt: Das Konto hat kein Abo-Kontingent.

## Test-Server nicht erreichbar

- **„nur lokal“:** Der Server lauscht nur auf `127.0.0.1`. Mit `--host 0.0.0.0` (bzw. `HOST=0.0.0.0`) starten.
- **„außerhalb des Bereichs“:** Der Port liegt nicht im eingestellten Bereich (Standard 3000–9999). Bereich anpassen oder den Port unter **Immer offen** eintragen.
- **„Nicht eingerichtet: Firewall und Helfer fehlen (install.sh --with-firewall).“** – Die Firewall in der VM ist nicht eingerichtet. Ohne sie sind die Ports ohnehin offen, falls keine andere Firewall davor liegt.
- **Eine Firewall vor der VM** (z. B. Proxmox) muss den Portbereich aus LAN und WireGuard durchlassen.

Siehe [Sicherheit und Zugang](15-security-and-access.md#test-server-und-ports).

## Festplatte voll

Klick in der Kopfzeile auf **HD**. Das Panel **Speicherplatz** zeigt gefahrlos Löschbares (Pakete, Zwischenspeicher, Papierkorb) und die größten Ordner und Dateien. Siehe [Speicherplatz aufräumen](13-updates-and-system.md#speicherplatz-aufräumen). Systempakete und Protokolle außerhalb des Home-Ordners räumt AgentDeck nicht auf.

## Wiki-Sicherung wird nicht hochgeladen

Der Grund steht im Wiki-Panel unter **Sicherungen** direkt am Ziel. AgentDeck versucht es stündlich wieder, mit **Jetzt hochladen** sofort.

- **„Nextcloud lässt dein normales Passwort hier nicht zu“**: In Nextcloud unter **Einstellungen → Sicherheit** ein App-Passwort anlegen und das verwenden. Mit Zwei-Faktor-Anmeldung geht nur das.
- **„Die Anmeldung ist abgelaufen oder wurde widerrufen“** (Google Drive, Dropbox, OneDrive): am Ziel auf **Neu anmelden** klicken. Passiert das bei Google jede Woche, ist die eigene App noch im Testmodus; veröffentliche sie in der Google-Konsole.
- **„In diesem Ordner liegt schon eine Sicherung“**: das Sicherungs-Passwort dieser Sicherung eingeben oder einen anderen Ordner wählen.
- **„Der Schlüssel des Servers hat sich geändert“** (SFTP): beim Anbieter nachsehen, ob der Server umgezogen ist. Erst dann das Ziel entfernen und neu hinzufügen, mit demselben Sicherungs-Passwort.
- **Sicherungs-Passwort verloren:** Solange AgentDeck läuft, zeigt es das Schlüssel-Symbol am Ziel. Danach kommt niemand mehr an die Kopie.

## Hinweise zur Konfiguration

Oben erscheint „… Hinweise zur Konfiguration“: Ein gespeicherter Wert war ungültig (z. B. von Hand in einer Datei geändert). AgentDeck hat dafür den Standard eingesetzt und läuft normal weiter. Prüfe die genannte Einstellung unter **Einstellungen** und setze sie neu. Siehe [Einstellungs-Referenz](14-settings-reference.md).

## „Neustart ausstehend“ in der Kopfzeile

Ein Systemupdate verlangt einen Neustart der VM. Klicke auf die Anzeige und starte die VM unter **Einstellungen → System, Updates & Firewall** neu, wenn es passt – laufende Terminal- und KI-Sitzungen enden dabei. Siehe [Updates und System](13-updates-and-system.md#neustart-der-vm).

## Fehler melden

Findest du keine Lösung, schick eine Meldung: **Über AgentDeck → Fehler melden** (auch über die Befehlspalette oder das Rechtsklick-Menü im Terminal). Lass **Version, Browser, Gerät** und **Letzte Fehler im Browser** mitschicken. Siehe [Updates und System → Fehler melden](13-updates-and-system.md#fehler-melden).
