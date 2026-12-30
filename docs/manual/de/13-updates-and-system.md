[English](../en/13-updates-and-system.md) | [Deutsch](../de/13-updates-and-system.md) · [← Übersicht](README.md)

# Updates und System

AgentDeck hält sich selbst aktuell: Neue Versionen erkennst und spielst du direkt aus der Oberfläche ein, ebenso die Systempakete der VM. Dieses Kapitel erklärt außerdem „Über AgentDeck“, „Fehler melden“ und die Sprache der Oberfläche.

## Neue Versionen erkennen

AgentDeck sieht **alle 6 Stunden** selbst auf GitHub nach. Liegt ein neuer, **signierter** Stand vor, erscheint unten ein Hinweis, z. B. „Neue Version 0.3.1 verfügbar“, mit drei Knöpfen:

- **Was ist neu?** öffnet das Fenster **Updates** mit den Neuerungen.
- **Jetzt einspielen** startet das Update (mit Rückfrage).
- **Später** blendet den Hinweis für diese Version aus.

Am Eintrag **Über AgentDeck** (ganz unten in der Bereichsleiste) zeigt zusätzlich ein Punkt an, dass ein Update bereitliegt.

> **Hinweis:** Eingespielt wird nur ein Stand mit gültiger Signatur. Steht bei einer Version „(nicht signiert, wird nicht eingespielt)“, bietet AgentDeck sie nicht an.

## Das Fenster „Updates“

So öffnest du es:

1. Klicke in der Bereichsleiste ganz unten auf **Über AgentDeck** (am Handy unter **Mehr**).
2. Klicke in der Zeile **Updates** auf den Link („aktuell – Details“ bzw. „Version … verfügbar – Details“).

Das Fenster zeigt:

- **Läuft** – die laufende Version und den Zweig.
- **Zweig** – welcher Zweig geprüft wird (ändern unter **Einstellungen → System, Updates & Firewall**).
- **Auf GitHub** – die neueste Version dort und ihr Datum.
- **Geprüft** – wann zuletzt nachgesehen wurde (automatisch alle 6 Stunden).
- Bei einer neuen Version die Liste der Neuerungen je Version.
- **Protokoll des letzten Einspielens** zum Aufklappen.

Knöpfe: **Jetzt prüfen** sieht sofort nach, **Jetzt einspielen** startet das Update, **Schließen** schließt das Fenster.

## Ein Update einspielen

1. Klicke auf **Jetzt einspielen** (im Hinweis unten, im Fenster **Updates** oder unter **Einstellungen → System, Updates & Firewall**).
2. Bestätige die Rückfrage mit **Einspielen**. Sie nennt Version und Zweig und sagt, was passiert:
   - **VM-Installation:** AgentDeck lädt den signierten Stand von GitHub, richtet ihn ein und startet neu – meist in unter einer Minute, mit neuer Claude- oder Codex-Version einige Minuten länger. **Laufende Terminal-Sitzungen bleiben erhalten.**
   - **Docker:** Der Docker-Host holt den signierten Stand, baut den Container neu und startet ihn (je nach Rechner 5–15 Minuten). **Laufende Terminal-Sitzungen enden dabei.**
3. Das Fenster **Update läuft …** zeigt das Protokoll live, einen Fortschrittsbalken mit Prozent, den aktuellen Schritt und die geschätzte Restzeit. Die Schätzung richtet sich nach der Dauer des letzten Updates; beim ersten Mal ist sie noch grob.
4. Während AgentDeck neu startet, steht dort „AgentDeck startet neu – Verbindung kurz unterbrochen, das Protokoll läuft weiter …“.
5. Am Ende erscheint **Update abgeschlossen** mit „Version … läuft. Bitte die Seite neu laden.“ Klicke auf **Neu laden**.

> **Tipp:** Du kannst das Fenster schließen; das Update läuft auch ohne weiter. Solange es läuft, zeigt AgentDeck unten „Ein Update wird gerade eingespielt.“ mit **Protokoll ansehen** – auch auf anderen Geräten.

Schlägt ein Update fehl, steht dort **Update fehlgeschlagen**: Die bisherige Version läuft weiter, Details stehen im Protokoll. Startet die neue Version nach dem Einspielen nicht, stellt die Installation die vorige automatisch wieder her.

Nach einem Update weist AgentDeck in anderen offenen Browsern mit „AgentDeck wurde aktualisiert (… → …). Neu laden, um die neue Version zu nutzen.“ darauf hin. Beim ersten Öffnen der neuen Version erscheint einmal „Neu in Version …“ mit einem Link auf **Was ist neu?**.

## Update-Zweig und Version wählen

Unter **Einstellungen → System, Updates & Firewall → AgentDeck-Updates** legst du fest, was geprüft und eingespielt wird.

**Zweig wechseln:**

1. Wähle bei **Zweig**:
   - **main – normale Versionen** oder
   - **beta – Vorabstand zum Testen** (Versionen wie `0.3.1-beta.2`; vor 0.3.0 hieß der Zweig `test`).
2. AgentDeck prüft sofort den gewählten Zweig. Danach erscheint dessen Stand zum Einspielen, z. B. „Zweig beta einspielen“.
3. Klicke auf den Knopf und bestätige.

Geprüft und eingespielt wird nur der gewählte Zweig, auch bei der automatischen Prüfung alle 6 Stunden. Zurück auf **main** geht auch dann, wenn das eine ältere Version bedeutet (mit Hinweis in der Rückfrage).

**Eine bestimmte Version einspielen:**

1. Wähle bei **Version wählen** eine Version aus der Liste („– bestimmte Version –“). Vorabstände sind mit „Beta“ markiert, die laufende mit „läuft“.
2. Klicke auf **Einspielen** und bestätige.

Auch ältere Versionen sind möglich; Funktionen, die danach dazukamen, fehlen dann. Zur Auswahl stehen alle veröffentlichten Versionen ab **0.3.0**. Ist die Liste leer, holt **Jetzt prüfen** sie von GitHub.

## Docker-Updates (Host-Helfer)

In der Docker-Variante übernimmt ein Helfer auf dem Docker-Host das Update. Er wird einmal im Ordner `docker/` eingerichtet:

```bash
sudo ./host/install-host-helper.sh
```

- Fehlt der Helfer, steht unter **Einstellungen → System, Updates & Firewall** „Hier wird nicht über die Oberfläche aktualisiert (z. B. im Docker-Container: update.sh)“.
- Ist der Helfer zu alt für die Wahl von Zweig und Version, sagt die Seite, was zu tun ist: im Ordner `docker/` einmal `./update.sh` und danach `sudo ./host/install-host-helper.sh` ausführen.

## Was ist neu?

Das Fenster **Was ist neu?** listet die Änderungen jeder Version, die neueste zuerst; die laufende Version ist mit „läuft“ markiert. Du öffnest es über **Über AgentDeck → Was ist neu?** oder über den Hinweis nach einem Update. Die Einträge erscheinen in der gewählten Sprache.

## Systempakete der VM (apt)

Unter **Einstellungen → System, Updates & Firewall → Systempakete (apt)** aktualisierst du das Betriebssystem der VM, ohne dich per SSH anzumelden.

1. Die Seite zeigt, wie viele Updates verfügbar sind, davon wie viele Sicherheitsupdates, und von wann die Paketlisten stammen.
2. Klicke auf **Paketlisten holen** (apt update), um die Listen aufzufrischen.
3. Die Tabelle zeigt **Paket**, **Installiert**, **Neu** und **Quelle**; Sicherheitsupdates haben ein Schild-Symbol. Bei mehr als 10 Paketen hilft das Feld **Pakete filtern …**.
4. Klicke auf **Alle aktualisieren** und bestätige. AgentDeck holt zuerst die Paketlisten und spielt dann alle verfügbaren Updates ein (apt upgrade, es wird nichts entfernt).
5. Das **Protokoll** läuft live mit.

Dienste werden dabei nicht automatisch neu gestartet, Terminal-Sitzungen laufen weiter.

> **Hinweis:** Fehlt auf dem Server der nötige Helfer, steht dort „Der Helfer für Systempakete fehlt noch (wird beim nächsten Einspielen von AgentDeck eingerichtet)“. Die Liste ist trotzdem aktuell.

## Neustart der VM

Verlangt ein Systemupdate einen Neustart, steht in der Kopfzeile **Neustart ausstehend**.

1. Klicke auf **Neustart ausstehend** – es öffnet sich **Einstellungen → System, Updates & Firewall**.
2. Unter **Neustart der VM** siehst du, welche Pakete den Neustart auslösen und wie viele Terminal-Sitzungen dabei enden.
3. Klicke auf **VM jetzt neu starten …** und bestätige mit **Neu starten**.

AgentDeck ist dabei etwa eine Minute nicht erreichbar und verbindet sich danach von selbst. **Laufende Terminal- und KI-Sitzungen werden beendet; ungesicherte Änderungen im Editor gehen verloren.** Der Knopf erscheint nur, wenn ein Update den Neustart wirklich verlangt, und ist gesperrt, solange eine Paketaktualisierung läuft.

## Über AgentDeck

Der feste letzte Eintrag der Bereichsleiste (am Handy im Menü **Mehr**) öffnet **Über AgentDeck** mit:

- **Version** und dem Link **Was ist neu?**
- **Updates** – Zustand und Link ins Fenster **Updates**
- **Stand** (genaue Revision) und **Eingespielt** (Datum)
- **Lizenz** (AGPL-3.0) und **Quellcode**
- **Server** (Name des Rechners)
- Credits und Links, dazu die Knöpfe **Fehler melden**, „Buy me a Coffee“ und **Schließen**

## Fehler melden

Mit **Fehler melden** meldest du einen Fehler oder eine Idee als GitHub-Issue. AgentDeck bereitet die Meldung vor und öffnet die GitHub-Seite; abgeschickt wird dort. AgentDeck lädt selbst nichts hoch und braucht keinen GitHub-Zugang.

**Öffnen:** über **Über AgentDeck → Fehler melden**, die Befehlspalette („Fehler melden …“) oder das Rechtsklick-Menü im Terminal.

1. Wähle **Fehler** oder **Idee / Wunsch**.
2. Gib einen **Titel** ein („Kurz: was ist passiert?“) und eine **Beschreibung** („Was hast du gemacht, was ist passiert, was hättest du erwartet?“).
3. Unter **Technische Angaben (werden ins Formular übernommen)** wählst du, ob **Version, Browser, Gerät** und **Letzte Fehler im Browser** mitgehen. Die eigene Adresse, IP-Adressen und Benutzernamen in Pfaden werden dabei unkenntlich gemacht.
4. **Auf GitHub öffnen** öffnet das Formular des Ziel-Repos vorausgefüllt in einem neuen Tab (Anmeldung bei GitHub nötig). Dort prüfst du alles, ziehst bei Bedarf **Bilder oder Videos** ins Textfeld und schickst die Meldung ab.

Das Ziel stellst du unter **Einstellungen → System, Updates & Firewall → Fehler melden** ein (`bugs.repo`, Standard `Ice-Cue/AgentDeck`). Ein anderes Repo braucht die Issue-Formulare `fehler.yml` und `idee.yml` aus `.github/ISSUE_TEMPLATE`, sonst erscheint ein leeres Formular.

> **Hinweis:** Meldungen im AgentDeck-Repo sind öffentlich. Keine Passwörter, Schlüssel oder privaten Adressen eintragen, und Bilder vorher ansehen.

## Sprache

AgentDeck gibt es auf **Deutsch** und **Englisch**.

1. Öffne **Einstellungen → Darstellung & Layout → Sprache**.
2. Wähle oben bei **Änderungen gelten für**, ob die Sprache nur für **Dieses Gerät** oder für **Alle Geräte** gelten soll.
3. Wähle **Deutsch** oder **English**. Die Seite lädt danach neu.

Global gesetzt gilt die Sprache auch für Meldungen des Servers ohne Gerät, etwa Benachrichtigungen. Auch die Befehle `deck` und `agentdeck-admin` sowie **Was ist neu?** folgen der gewählten Sprache. Bei einer Neuinstallation fragt die Einrichtung nach der Sprache; sie gilt dann als Startsprache. Bestehende Installationen bleiben auf Deutsch, bis du umstellst.

## Speicherplatz aufräumen

Ein Klick auf **HD** in der Mitte der Kopfzeile (oder **Speicherplatz** in Bereichsleiste und Befehlspalette) öffnet die Übersicht. Beim ersten Öffnen sucht AgentDeck von selbst, danach mit **Neu suchen**.

- **Gefahrlos löschbar:** `node_modules` und Python-Umgebungen in Projekten, bekannte Zwischenspeicher (npm, pip, Gradle, Go, Playwright …) und der Papierkorb. Haken setzen, **löschen**. Pakete holst du mit `npm ci` bzw. `npm install` zurück; Zwischenspeicher füllen sich bei Bedarf von selbst. Nur der Inhalt des Papierkorbs ist danach endgültig weg.
- AgentDeck prüft vor dem Löschen noch einmal und lässt stehen, was in git eingecheckt ist, wozu die Paketliste fehlt oder womit gerade ein Programm auf dem Server arbeitet. Programme, die über das Netzlaufwerk auf einem anderen Rechner laufen, erkennt es nicht.
- **Größte Ordner** und **Größte Dateien** zeigen den Rest. Im Wiki und in Projekten kannst du Einträge im Explorer zeigen oder in den Papierkorb legen; Platz wird erst frei, wenn du ihn leerst. Alles andere wird nur angezeigt.

## Siehe auch

- [Installation](02-installation.md) – Updates auf dem Server mit `sudo agentdeck-deploy` und Signaturprüfung
- [Einstellungs-Referenz](14-settings-reference.md#system-updates--firewall)
- [Fehlerbehebung → Update hängt oder schlägt fehl](16-troubleshooting.md#update-hängt-oder-schlägt-fehl)
