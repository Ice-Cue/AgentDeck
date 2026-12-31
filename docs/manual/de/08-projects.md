[English](../en/08-projects.md) | [Deutsch](../de/08-projects.md)

[← Zur Übersicht](README.md)

# Projekte

Das Panel **Projekte** ist deine Übersicht über alle Ordner im Projektordner (auf dem Server `/home/deck/projekte`, unter Windows meist `P:`). Du siehst auf einen Blick, wo es nicht eingecheckte Änderungen gibt, welche KI-Sitzungen gerade laufen, und legst neue Projekte aus Vorlagen an. Von hier aus lädst du Projekte auch zu GitHub hoch oder archivierst sie.

> **Hinweis:** Löschen gibt es im Projekte-Panel bewusst nicht. Nicht mehr benötigte Projekte **archivierst** du; das lässt sich jederzeit rückgängig machen.

## Das Projekte-Panel

Öffne das Panel **Projekte** über die Bereichsleiste. Oben findest du:

- **Neues Projekt**: legt ein Projekt an (siehe unten).
- **Filtern …**: sucht in Name und Beschreibung.
- **Sortierung**: **Zuletzt geändert** oder **Name**.
- Diagramm-Knopf **Statistik aller Projekte**.
- **Neu laden**.

### Was eine Projektzeile zeigt

- den **Namen** und den **Branch**,
- **… geändert**: Zahl der nicht eingecheckten Änderungen. Ein Klick öffnet die Änderungsansicht für das ganze Projekt (siehe [Dateien und Editor](07-files-and-editor.md)),
- **↑** lokale Commits, die noch nicht hochgeladen sind, **↓** neuere Commits auf dem Server,
- **kein git**, wenn das Projekt kein git-Repo ist,
- **GPU: …**, wenn GPU-Aufträge des Projekts offen sind (Klick öffnet das GPU-Panel, siehe [GPU-Aufträge](11-gpu-jobs.md)),
- **… Arbeitskopien**: Zahl der [Arbeitskopien](#arbeitskopien); ein Klick öffnet sie,
- **… Sitzungen**: laufende Terminals und KI-Sitzungen im Projekt. Darunter stehen sie einzeln; ein Klick öffnet die Sitzung,
- Beschreibung, **geändert vor …** und die verwendete **Vorlage**.

Rechts stehen Knöpfe für **Infos**, **Im Explorer zeigen**, **Shell im Projekt öffnen**, **KI-Sitzung im Projekt …**, **Projekt-Einstellungen** und **Archivieren**.

Mit **Rechtsklick** (am Handy langes Drücken) auf eine Projektzeile öffnest du das Kontextmenü mit allen Aktionen: **Infos …**, **Statistik …**, **Nicht in Gesamtstatistik** bzw. **In Gesamtstatistik mitzählen**, **Im Explorer zeigen**, **Shell im Projekt öffnen**, **KI-Sitzung im Projekt …**, **Änderungen (git) anzeigen**, **Arbeitskopien …**, **Zu GitHub hochladen …**, **Umbenennen …**, **Projekt-Einstellungen …** und **Archivieren …**.

Branch, Änderungen und letzte Änderung liest das Panel regelmäßig neu, solange es sichtbar ist: **Einstellungen → Projekte & Wiki → Projektliste aktualisieren alle** (`projects.refreshSeconds`, Standard: 30 s, 0 = nur von Hand).

> **Tipp:** Die Projekt-Aktionen **Projekt-Infos …**, **Projekt-Statistik …** und **Zu GitHub hochladen …** findest du auch im Explorer: Rechtsklick auf einen Ordner direkt im Stammordner **Projekte**.

## Neues Projekt anlegen

1. Klicke im Projekte-Panel auf **Neues Projekt**.
2. Gib einen **Namen** ein. Erlaubt sind Buchstaben, Ziffern, `-` und `_`, höchstens 64 Zeichen, am Anfang ein Buchstabe oder eine Ziffer. Gibt es den Namen schon (auch im Archiv, Groß-/Kleinschreibung zählt nicht), weist der Dialog darauf hin.
3. Optional: eine **Beschreibung (optional)**. Sie landet in der README und in der Projektliste.
4. Wähle eine **Vorlage** (siehe Tabelle unten). Unter dem Feld steht, was die Vorlage enthält.
5. Optional: Schalte **Blender-Projekt** und/oder **ComfyUI-Projekt** zu. Beide lassen sich mit jeder Vorlage kombinieren.
6. **Regeldatei … anlegen**: legt eine Regeldatei für die KI an (Standard: `CLAUDE.md`). Die anderen Werkzeuge finden diese Regeln beim Start einer Sitzung ebenfalls (siehe *Projektregeln für alle Werkzeuge* in [KI-Sitzungen](04-ai-sessions.md)).
7. **git-Repo anlegen (Branch main, erster Commit)**: richtet git ein und macht gleich den ersten Commit.
8. Klicke auf **Anlegen**. Eine Meldung bestätigt **Projekt „…“ angelegt.**

Immer dabei sind eine `README.md`, eine `.gitignore` (inklusive `.deck-anhaenge/` und `.deck-papierkorb/`), eine `.gitattributes` (Zeilenenden LF, auch wenn du unter Windows über `P:` bearbeitest) und die Projektdatei `.agentdeck.json`. Es wird nie etwas überschrieben.

> **Hinweis:** Schlägt der erste Commit fehl, erscheint eine Warnung, meist weil für git noch kein Name und keine E-Mail eingestellt sind. Das Projekt ist trotzdem angelegt.

### Vorlagen

Die Vorlagen und ihre Beschreibungen zeigt der Dialog so, wie sie hier stehen:

| Vorlage | Inhalt |
|---|---|
| **Leer** | nur README, `.gitignore` und `.gitattributes` |
| **Statische Webseite** | `public/` mit `index.html`, `style.css` und `main.js`, ohne Build-Schritt |
| **Node.js** | `package.json` (ESM) mit `src/index.js` und einem Test über `node --test` |
| **Python** | Paket-Ordner `src/`, Test mit `unittest` in `tests/`, `.venv` wird ignoriert |
| **WordPress-Plugin** | Plugin-Ordner mit Hauptdatei und `readme.txt` |

| Zusatz | Inhalt |
|---|---|
| **Blender-Projekt** | Ordner `blender/`, `skripte/`, `renders/`; Renderings und Sicherungsdateien (`*.blend1`) werden ignoriert. Die Regeldatei bekommt einen Abschnitt zum Rendern über den GPU-Worker. |
| **ComfyUI-Projekt** | Ordner `workflows/`, `eingabe/`, `ausgabe/`; Ergebnisse werden ignoriert. Die Regeldatei bekommt einen Abschnitt zum Erzeugen von Bildern über den GPU-Worker. |

Einstellungen dazu unter **Einstellungen → Projekte & Wiki**:

| Einstellung | Schlüssel | Standard | Wirkung |
|---|---|---|---|
| **Name der Regeldatei** | `projects.rulesFile` | `CLAUDE.md` | `CLAUDE.md (Claude Code)` oder `AGENTS.md (Codex u. a.)` |
| **Regeldatei standardmäßig anlegen** | `projects.rulesByDefault` | an | ob „Regeldatei anlegen“ im Dialog vorausgewählt ist |

**Projekte aus einer KI-Sitzung:** Die KI legt neue Projekte mit dem Befehl `deck-project new <name>` an, nicht von Hand mit `mkdir`. Das Ergebnis ist dasselbe wie mit „Projekt erstellen“: Vorlage, Projektregeln (`CLAUDE.md`), `.agentdeck.json`, `.gitignore` und git. Optionen: `--template leer|webseite|node|python|wordpress-plugin`, `--description <text>`, `--blender`, `--comfyui`, `--no-rules`, `--no-git` (Hilfe: `deck-project --help`, Vorlagen: `deck-project templates`). Die gemeinsamen Regeln der KI-Profile weisen die KI darauf hin.

## Projekt-Infos und Statistik

1. Klicke auf den **Infos**-Knopf einer Projektzeile (oder Rechtsklick → **Infos …**).
2. Das Fenster hat zwei Reiter:
   - **Übersicht**: Codezeilen ohne Kommentare und Leerzeilen, Beschreibung, Ordner, Zahl und Größe der Dateien, letzte Änderung, Vorlage, git-Stand (Branch, Commits, Änderungen, Remote) und eine Tabelle nach Programmiersprachen.
   - **Statistik**: die geschätzte investierte Zeit, aktive Tage und längste Serie, Erstellungsdatum, Zeit **Mit KI**, **Laut git** und **Gemessen**, git-Kennzahlen (Commits, Zeilen, Autoren, am häufigsten geänderte Dateien), die KI-Sitzungen (Anfragen, Tokens, Profile, Modelle) und ein Diagramm **Aktivität je Woche (letzte 26 Wochen)**, umschaltbar **Als Tabelle**.
3. Über **Umbenennen …** im selben Fenster kannst du das Projekt umbenennen.

Wie die Zeit geschätzt wird, erklärt der Text unten im Reiter **Statistik**: Arbeitsblöcke aus KI-Nachrichten, git-Commits und gemessener Aktivität in AgentDeck; Überschneidungen zählen einmal.

**Statistik aller Projekte:** Der Diagramm-Knopf oben im Panel zeigt die Summen über alle Projekte. Die erste Auswertung kann eine Weile dauern. Archivierte Projekte zählen nicht mit. Einzelne Projekte (z. B. Tests oder Kopien) nimmst du per Rechtsklick → **Nicht in Gesamtstatistik** heraus; die Zeile zeigt dann **nicht in Statistik**.

## Umbenennen

1. Rechtsklick auf das Projekt → **Umbenennen …** (oder im Explorer Rechtsklick auf den Projektordner → **Umbenennen …**).
2. Neuen Namen eingeben (gleiche Regeln wie beim Anlegen) und **Umbenennen** wählen.

Beende vorher laufende Sitzungen im Projekt. Einstellungen, Zeiterfassung und GPU-Aufträge ziehen mit. Im Editor offene Dateien zeigen danach noch auf den alten Pfad; schließe und öffne sie neu.

## git-Status und Änderungen

Den git-Stand siehst du direkt in der Projektzeile (Branch, **… geändert**, **↑**, **↓**). Für Details:

- Klick auf **… geändert** oder Rechtsklick → **Änderungen (git) anzeigen** öffnet die Änderungsansicht gegenüber dem letzten Commit.
- Startest du eine KI-Sitzung in einem Projekt mit nicht eingecheckten Änderungen, warnt AgentDeck vorher. Das steuert die Einstellung **Warnung bei offenen git-Änderungen** (`ai.warnGitDirty`, Standard: an), die du auch pro Projekt setzen kannst (siehe unten). Es wird nie automatisch committet.

## Arbeitskopien

Arbeiten zwei KI-Sitzungen gleichzeitig im selben Projekt, überschreiben sie sich leicht gegenseitig Dateien. Eine **Arbeitskopie** löst das: Die Sitzung bekommt einen eigenen Ordner mit eigenem Branch (technisch ein `git worktree`). Im Projektordner ändert sich nichts, bis du das Ergebnis übernimmst.

**Anlegen:** beim Start einer Sitzung **Eigene Arbeitskopie** einschalten (siehe [KI-Sitzungen](04-ai-sessions.md#neue-ki-sitzung-starten)). Voraussetzung ist ein git-Projekt mit mindestens einem Commit; fürs Wiki gibt es keine Arbeitskopien. Immer vorauswählen: **Einstellungen → KI-Sitzungen → Sitzungen → Neue KI-Sitzungen in eigener Arbeitskopie** (`ai.worktreeDefault`), auch je Projekt.

**Übernehmen:** Rechtsklick auf das Projekt → **Arbeitskopien …** (oder auf den Namen der Kopie in der Terminal-Leiste klicken). Je Kopie siehst du neue Commits, nicht eingecheckte Dateien und laufende Sitzungen.

1. **In Projekt übernehmen** klicken. Sind Dateien noch nicht eingecheckt, fragt AgentDeck nach einer Commit-Nachricht und checkt sie ein.
2. Die Änderungen landen im Branch, der im Projektordner gerade ausgecheckt ist. Hochgeladen wird nichts.
3. Danach bietet AgentDeck an, die Kopie zu entfernen.

**Bei Konflikten** (dieselbe Stelle wurde auch im Projektordner geändert) wird nichts übernommen, der Projektordner bleibt unberührt. Klicke auf **Neuen Stand holen** und sag der KI in der Arbeitskopie: „Löse die Merge-Konflikte und checke das Ergebnis ein.“ Danach geht das Übernehmen.

**Entfernen** löscht Ordner und Branch der Kopie. Gibt es dort noch etwas, das nicht übernommen ist, fragt AgentDeck vorher und sagt, was verloren geht. Solange eine Sitzung in der Kopie läuft, lässt sie sich nicht entfernen.

Gut zu wissen:

- Die Kopien liegen im Projektordner unter `.worktrees/<Projekt>/<Name>`. git-Befehle funktionieren dort nur auf dem Server, nicht unter Windows über `P:`.
- Ignorierte Dateien wie `node_modules` oder `.env` sind nicht dabei. Welche die Kopie trotzdem bekommen soll, schreibst du in eine Datei `.worktreeinclude` im Projekt (Schreibweise wie `.gitignore`, z. B. `.env`).
- GPU-Aufträge gehen nur aus dem Projektordner.
- Vor dem Archivieren oder Umbenennen eines Projekts müssen seine Arbeitskopien übernommen oder entfernt sein.

## Zu GitHub hochladen

Mit **Zu GitHub hochladen …** committest du alle Änderungen und schickst sie zu GitHub, ohne ein Terminal zu öffnen. Hat das Projekt noch kein GitHub-Repo, legt AgentDeck auf Wunsch eines an.

**Voraussetzung für neue Repos:** Die GitHub-CLI `gh` muss für den Benutzer `deck` angemeldet sein. Ist sie es nicht, zeigt der Dialog **Die GitHub-CLI ist nicht angemeldet.** Dann öffne ein Terminal und führe `gh auth login` aus, oder trage selbst ein Remote `origin` ein. `gh` wird mit `install.sh --with-dev-tools` installiert (siehe [Installation](02-installation.md)).

1. Rechtsklick auf das Projekt → **Zu GitHub hochladen …**.
2. Der Dialog zeigt den Stand: Branch, verbundenes GitHub-Repo und ob noch Commits hochzuladen sind. Gibt es auf GitHub neuere Commits, hole sie vorher (`git pull`).
3. Bei nicht eingecheckten Änderungen siehst du die Liste der Dateien (**geändert**, **neu**, **gelöscht** …).
   - **Alle Änderungen committen und mit hochladen** ist vorausgewählt.
   - Gib eine **Commit-Nachricht** ein.
4. Hat das Projekt noch kein Repo, erscheint **Neues GitHub-Repo**:
   - **Name** des Repos (vorgeschlagen: der Projektname).
   - **Privat** (Standard) oder **Öffentlich**.
5. Klicke auf den Knopf unten. Er heißt je nach Lage **Repo anlegen und hochladen**, **Committen und hochladen** oder **Hochladen**.
6. Danach zeigt der Dialog **Erledigt**, einen Link **Auf GitHub öffnen** und das Protokoll der git-Befehle. Bei einem Fehler steht dort, was schiefging.

Ist schon alles oben, steht dort **Alles ist schon hochgeladen.**

> **Hinweis:** Sieht eine Datei nach Schlüsseln oder Zugangsdaten aus (z. B. `.env`), warnt der Dialog mit **Achtung:** und blockiert das Hochladen. Trage die Datei am besten in die `.gitignore` ein. Nur wenn du sicher bist, setzt du den Haken **Trotzdem mit hochladen**.

> **Hinweis:** **Öffentlich** heißt: Jeder kann den gesamten Inhalt und die ganze Geschichte des Repos sehen. Prüfe vorher, dass nichts Persönliches drin ist.

## Archivieren und Zurückholen

**Archivieren** verschiebt ein Projekt in den Archiv-Ordner innerhalb des Projektordners. Es wird nichts gelöscht.

1. Klicke auf **Archivieren** in der Projektzeile (oder Rechtsklick → **Archivieren …**).
2. Bestätige mit **Archivieren**.

Laufen im Projekt noch Sitzungen, lehnt AgentDeck das Archivieren ab; beende sie zuerst.

**Zurückholen:**

1. Klappe unten im Panel **Archiv (…)** auf.
2. Klicke beim gewünschten Projekt auf **Zurückholen**.

Der Archiv-Ordner heißt standardmäßig `_archiv`: **Einstellungen → Projekte & Wiki → Archiv-Ordner** (`projects.archiveFolder`). Gibt es schon einen Ordner mit anderer Groß-/Kleinschreibung (z. B. `_Archiv`), wird dieser benutzt. Archivierte Namen gelten weiter als belegt: Ein neues Projekt mit gleichem Namen geht erst, wenn das alte zurückgeholt oder im Archiv umbenannt ist.

## Projekt-Einstellungen

Manche Einstellungen kannst du pro Projekt festlegen. Sie stehen in der Datei `<Projekt>/.agentdeck.json` und haben Vorrang vor den Geräte- und globalen Einstellungen.

1. Klicke auf den Zahnrad-Knopf **Projekt-Einstellungen (.agentdeck.json)** (oder Rechtsklick → **Projekt-Einstellungen …**).
2. Ändere die **Beschreibung** oder einen der Werte. Ohne eigenen Wert steht darunter **übernommen (Gerät/global): …**.
3. **Zurücksetzen** entfernt den Projektwert; dann gilt wieder der Wert von Gerät bzw. global.
4. Klicke auf **Speichern**. Änderungen gelten erst danach.

Derzeit gibt es diese Einstellungen pro Projekt:

| Einstellung | Schlüssel | Standard | Wirkung |
|---|---|---|---|
| **Warnung bei offenen git-Änderungen** | `ai.warnGitDirty` | an | Warnung vor einer KI-Sitzung, wenn es nicht eingecheckte Änderungen gibt |
| **Nicht in die Gesamtstatistik** | `stats.excludeFromTotals` | aus | Projekt zählt in der Statistik aller Projekte nicht mit (wird im Datenordner von AgentDeck gespeichert, nicht im Projekt) |
| **Blender-Aufträge automatisch freigeben** | `gpu.autoApprove.blender` | aus | Blender-Aufträge dieses Projekts laufen ohne Freigabe |
| **ComfyUI-Aufträge automatisch freigeben** | `gpu.autoApprove.comfy` | aus | ComfyUI-Aufträge dieses Projekts laufen ohne Freigabe |

> **Hinweis:** Blender-Aufträge können Python-Skripte auf dem Windows-PC ausführen. Schalte die automatische Freigabe nur für vertrauenswürdige Projekte ein. Mehr in [GPU-Aufträge](11-gpu-jobs.md).

## Test-Server (Popup „Server läuft“)

Startest du in einem Projekt einen Entwicklungs-Server (z. B. `npm run dev` im Terminal oder durch eine KI-Sitzung), zeigt AgentDeck unten rechts ein kleines Fenster **Server läuft** bzw. **… Server laufen**. Je Server siehst du:

- den **Port** und das **Programm**, dahinter den Ordner (meist das Projekt),
- den Zustand, z. B. **offen**, **wird geöffnet …**, **nur lokal** oder **außerhalb des Bereichs**,
- einen Link `<Adresse>:<Port>`, wenn der Server erreichbar ist,
- **Beenden**: beendet den Server nach einer Rückfrage, erst normal, nach 5 s erzwungen. Läuft er in einem Terminal, bleibt das Terminal offen.

Das **×** blendet das Fenster aus, bis ein weiterer Server startet.

> **Tipp:** Steht **nur lokal** da, lauscht der Server nur auf `127.0.0.1` und ist von deinem Rechner aus nicht erreichbar. Starte ihn mit `--host 0.0.0.0` (bzw. `HOST=0.0.0.0`).

Das Fenster schaltest du unter **Einstellungen → System, Updates & Firewall → Firewall → Laufende Server als Popup anzeigen** ab (nur im Modus Expert) (`firewall.serverPopup`, Standard: an, pro Gerät). Dass die Firewall der VM die Ports solcher Server automatisch öffnet, setzt die Installation mit `--with-firewall` voraus; die übrigen Firewall-Einstellungen beschreibt die [Einstellungs-Referenz](14-settings-reference.md).
