[English](../en/04-ai-sessions.md) | [Deutsch](../de/04-ai-sessions.md)

[← Übersicht](README.md)

# KI-Sitzungen

Eine KI-Sitzung ist ein Terminal, in dem ein KI-Werkzeug läuft (Claude Code, OpenAI Codex, pi oder Google Antigravity). Sie läuft auf dem Server in tmux weiter, auch wenn du den Browser schließt oder das Gerät wechselst. Dieses Kapitel zeigt, wie du Sitzungen startest, wiederfindest, beendest und fortsetzt, wie du Bilder und Dateien übergibst und wo Regeln, Gedächtnis und Freigaben herkommen.

Voraussetzung ist mindestens ein Profil, siehe [Profile und Anbieter](05-profiles-and-providers.md).

## Inhalt

- [Neue KI-Sitzung starten](#neue-ki-sitzung-starten)
- [Plan-Modus und Denkstufe](#plan-modus-und-denkstufe)
- [Das Panel „Sitzungen“](#das-panel-sitzungen)
- [Dauerhaft und auf mehreren Geräten](#dauerhaft-und-auf-mehreren-geräten)
- [Umbenennen](#umbenennen)
- [Trennen, beenden, neu starten](#trennen-beenden-neu-starten)
- [Ein Gespräch fortsetzen](#ein-gespräch-fortsetzen)
- [Gespräch abzweigen](#gespräch-abzweigen)
- [Arbeit an eine andere KI übergeben](#arbeit-an-eine-andere-ki-übergeben)
- [Dateien anhängen](#dateien-anhängen)
- [Text markieren und kopieren](#text-markieren-und-kopieren)
- [Hinweise „fertig“ und „wartet“](#hinweise-fertig-und-wartet)
- [Gedächtnis und Regeln](#gedächtnis-und-regeln)
- [Freigaben im Auto-Modus (Claude Code)](#freigaben-im-auto-modus-claude-code)
- [Einstellungen im Überblick](#einstellungen-im-überblick)

## Neue KI-Sitzung starten

Den Dialog **Neue KI-Sitzung** erreichst du auf mehreren Wegen:

- der Blitz-Knopf (**Schnellstart**) rechts in der Tab-Leiste: startet deine Lieblings-KI ohne Dialog; Rechtsklick wechselt das Profil
- **Strg+Alt+A** oder in der Befehlspalette **Neue KI-Sitzung …**
- im Panel **Sitzungen** oder in einem leeren Terminal-Panel der Knopf **Neue KI-Sitzung**
- im Explorer per Rechtsklick auf einen Ordner: **KI hier starten …** (der Ordner ist dann schon eingetragen)
- im Panel **Projekte** beim Projekt: **KI-Sitzung im Projekt …**
- im Panel **Profile** das Roboter-Symbol **KI-Sitzung starten** beim Profil

So startest du eine Sitzung:

1. Dialog öffnen (z. B. **Strg+Alt+A**).
2. Unter **Profil** das Konto wählen. Angezeigt wird „Anbieter · Profilname“, bei Profilen mit API-Schlüssel mit dem Zusatz „(API-Schlüssel)“. Ist das Werkzeug noch nicht installiert, steht darunter ein Hinweis.
3. Unter **Ordner** den Arbeitsordner wählen oder eintippen. Die Liste schlägt das Wiki, den Projektordner und alle Projekte vor. Vorbelegt ist der **Standard-Arbeitsordner** des Profils, sonst der Ordner aus der Einstellung **Startordner für KI-Sitzungen** (`ai.defaultCwd`, Standard: Wiki).
4. Optional **Wiki einbinden** einschalten: Die KI darf dann zusätzlich im Wiki lesen und schreiben (mehr dazu in [Profile und Anbieter](05-profiles-and-providers.md#wiki-einbinden)). Liegt der Ordner schon im Wiki, ist der Schalter gesperrt.
5. In git-Projekten optional **Eigene Arbeitskopie** einschalten: Die Sitzung bekommt einen eigenen Ordner mit eigenem Branch und kommt anderen Sitzungen im selben Projekt nicht in die Quere. Mehr dazu unter [Arbeitskopien](08-projects.md#arbeitskopien).
6. **Starten** klicken. Die Sitzung öffnet sich in einem Terminal-Panel.

Was beim Start noch passieren kann:

- **Ungesicherte Änderungen im Wiki:** Hat die Sitzung Zugriff auf das Wiki und gibt es dort Änderungen, die noch nicht in git gesichert sind, zeigt AgentDeck sie an. **Sichern und starten** sichert sie als Commit „Manuelle Änderung – Datum“, **Abbrechen** startet nichts. So zeigt das Wiki-Panel danach nur, was die KI geändert hat (siehe [Wiki und Gedächtnis](10-wiki-and-memory.md)).
- **Offene git-Änderungen im Projekt:** Startest du in einem git-Projekt mit nicht eingecheckten Änderungen, erscheint ein Hinweis. Es wird nie automatisch committet. Abschalten: `ai.warnGitDirty`.
- **Layout-Vorlage:** Hat das Profil eine **Layout-Vorlage beim Start einer Sitzung**, wechselt AgentDeck auf dieses Layout.

> **Tipp:** Startest du lieber im Projektordner als im Wiki, stell **Einstellungen → KI-Sitzungen → Sitzungen → Startordner für KI-Sitzungen** auf „Projektordner“. Dann gibt es im Panel **Sitzungen** und im leeren Terminal zusätzlich den Knopf **Wiki-Sitzung**, der direkt im Wiki startet (auch über die Befehlspalette: **Wiki-Sitzung …**).

## Plan-Modus und Denkstufe

Der Startdialog hat keine eigenen Felder für Modell, Plan-Modus oder Denkstufe. Das stellst du im Werkzeug selbst ein:

- **Claude Code:** **Umschalt+Tab** wechselt den Modus. Am Handy gibt es dafür die Taste Umschalt+Tab in der Zusatz-Tastenleiste unter dem Terminal.
- **pi:** **Umschalt+Tab** schaltet wie bei Claude Code reihum: alles fragen → Dateiänderungen frei → Plan-Modus → Freigabe aus → alles fragen. „Freigabe aus“ musst du jedes Mal eigens bestätigen; ohne Bestätigung geht es zurück auf „alles fragen“. `/plan` (oder Strg+Alt+P) schaltet nur den Plan-Modus ein und aus (pi darf dann nur lesen, schreibt einen nummerierten Plan und fragt vor dem Ausführen); `/todos` zeigt den Fortschritt. Die Denkstufe liegt auf **Alt+T** (oder `/thinking`). pi startet mit der Denkstufe „high“; eine eigene Stufe speicherst du in der Sitzung mit **Strg+S**. Das Modell wählst du mit `/model`.
- **Antigravity** startet mit der Denkstufe „high“.

**pi fragt vor Befehlen nach:** pi selbst würde Befehle und Dateiänderungen ohne Rückfrage ausführen. AgentDeck legt deshalb in jedes pi-Profil die Erweiterung „agentdeck-freigabe“. Lesen und reine Lesebefehle (`ls`, `cat`, `git status` …) laufen ohne Frage, für alles andere erscheint eine Auswahl: **Ja**, **Ja, für diese Sitzung** (z. B. alle `npm test` oder alle Dateiänderungen), **Nein** (die KI hält an) oder **Nein, mit Hinweis an die KI**. Mit `/freigabe` oder Umschalt+Tab schaltest du in der Sitzung um: alles fragen, Dateiänderungen frei oder aus (aus nur nach Bestätigung). Die Vorgabe steht unter **Einstellungen → KI-Sitzungen → Sitzungen → pi: Rückfrage vor Befehlen und Dateiänderungen**. Sie ist eine Bedienhilfe und keine Sicherheitsgrenze: Was du freigibst, läuft mit allen Rechten des Benutzers.

## Das Panel „Sitzungen“

Das Panel **Sitzungen** (Bereichsleiste oder Befehlspalette) listet alle Terminal-Sitzungen, Shells und KI-Sitzungen.

- Oben: **Neue KI-Sitzung**, ggf. **Wiki-Sitzung**, **Neue Shell** und die Sortierung **Neueste zuerst**, **Älteste zuerst** oder **Nach Konto** (gruppiert nach Profil, Shells unter „Ohne Konto“).
- **Laufend:** je Sitzung Name, Art (KI oder Shell), Ordner, Startzeit und auf welchen Geräten sie gerade offen ist („offen auf: …“ bzw. „nirgends geöffnet“). Knöpfe: **Öffnen**, **Umbenennen**, **Beenden**. Bei mehreren Sitzungen gibt es **Alle beenden** (mit Rückfrage).
- **Beendet:** beendete Sitzungen mit dem Grund, z. B. „beendet (VM-Neustart)“. Knöpfe: **Neu starten (gleicher Ordner und Befehl)** und **Aus der Liste entfernen**; bei mehreren **Alle entfernen**.

In der Kopfzeile zeigt **KI aktiv: n**, wie viele KI-Sitzungen gerade laufen. Der Reiter einer KI-Sitzung trägt die Farbe des Profils und übernimmt den Titel, den das Programm setzt (bei Claude den Namen der Unterhaltung). Die Leiste über dem Terminal zeigt Anbieter und Profil, ein Buch-Symbol, wenn das Wiki eingebunden ist, den Verbindungszustand und den Ordner.

## Dauerhaft und auf mehreren Geräten

Jede Sitzung ist eine tmux-Sitzung auf dem Server. Das Terminal im Browser hängt sich nur daran.

- Browser schließen, Panel schließen, Gerät wechseln oder eine abgerissene Verbindung beenden die Sitzung **nicht**. Das Terminal verbindet sich von selbst neu.
- Eine Sitzung darf in mehreren Panels und auf mehreren Geräten gleichzeitig offen sein. Die Größe richtet sich nach dem Gerät, das du gerade benutzt. Wechselst du vom Handy zurück zum PC, bekommt der PC seine volle Breite zurück, sobald du dort die Maus bewegst, klickst oder tippst.
- In einem leeren Terminal-Panel kannst du dich an jede laufende Sitzung hängen („oder an eine laufende Sitzung anhängen“). In der Handy-Ansicht hängt sich ein leeres Terminal selbst an die zuletzt benutzte Sitzung (`terminal.autoAttach`, Standard „In der Handy-Ansicht“).
- **Ein Neustart der VM beendet alle Sitzungen.** Ein Update von AgentDeck dagegen nicht.

## Umbenennen

1. Rechtsklick auf den Reiter der Sitzung: Der Name wird direkt im Reiter bearbeitbar. **Enter** speichert, **Esc** bricht ab. Alternativ im Panel **Sitzungen** auf **Umbenennen** klicken.
2. Gibst du den automatischen Namen wieder ein (oder lässt das Feld im Reiter leer), folgt die Sitzung wieder dem Titel des Programms.

Bei Claude-Sitzungen benennt AgentDeck auch die Unterhaltung in Claude um, damit der Name in `/resume` erscheint (`terminal.renameInClaude`, Standard an, unter **Einstellungen → Terminal → Bedienung**).

## Trennen, beenden, neu starten

In der Leiste über dem Terminal:

- **Trennen (Sitzung läuft weiter):** Das Panel zeigt wieder die Auswahl, die Sitzung läuft weiter. Dasselbe passiert, wenn du das Panel schließt.
- **Sitzung beenden** (rotes Symbol): beendet alle Programme in der Sitzung, nach Rückfrage. Eine laufende Antwort der KI bricht dabei ab.

Ist eine Sitzung beendet, zeigt das Panel **Neu starten (gleicher Ordner)**: Das startet eine **neue** Sitzung mit demselben Profil und Ordner. Das alte Gespräch ist dabei nicht automatisch geladen, siehe nächster Abschnitt.

## Ein Gespräch fortsetzen

Der Verlauf liegt im Werkzeug, nicht in AgentDeck. So findest du ein altes Gespräch wieder:

1. Neue Sitzung im selben Ordner starten (oder **Neu starten (gleicher Ordner)**).
2. Im Werkzeug fortsetzen: bei Claude Code und Codex mit `/resume`. Ist **Gemeinsamer Sitzungsverlauf** an (Standard), zeigt `/resume` in jedem Profil eines Anbieters die Gespräche aller Profile dieses Anbieters.
3. Alternativ mit der ID aus der Datei `sessions.md` im Wiki, die AgentDeck bei jedem Sitzungsstart und -ende aktualisiert: `claude --resume <id>`, `codex resume <id>`, `pi --session <id>` oder `agy --conversation <id>` in einer Shell im selben Ordner.

Ein laufendes Gespräch mit einem **anderen Konto** desselben Anbieters fortsetzen (z. B. weil das Kontingent knapp ist): Pfeil-Symbol **Mit anderem Profil fortsetzen** in der Terminal-Leiste. Das ist in [Kontingente und Profilwechsel](06-quotas-and-profile-switch.md) beschrieben.

## Gespräch abzweigen

Du willst einen zweiten Weg ausprobieren, ohne den ersten aufzugeben? Das Gabel-Symbol **Gespräch abzweigen** in der Terminal-Leiste startet eine zweite Sitzung, die den ganzen bisherigen Verlauf kennt. Das Original läuft unverändert weiter.

1. Warten, bis die KI mindestens einmal geantwortet hat, dann auf das Gabel-Symbol klicken.
2. **Eigene Arbeitskopie** ist in git-Projekten vorausgewählt, damit sich beide Sitzungen nicht gegenseitig Dateien ändern. **Nicht eingecheckte Änderungen mitnehmen** überträgt auch, was noch nicht committet ist.
3. **Abzweigen** klicken. Hat die Sitzung einen Namen, heißt die neue „Abzweig: …“.

| Werkzeug | Abzweigen |
|---|---|
| Claude Code, pi | ja, auch in eine eigene Arbeitskopie |
| Codex | nur im selben Ordner (Codex prüft die gespeicherten Rechte des Gesprächs) |
| Antigravity | nein, das Werkzeug bietet es nicht an |

## Arbeit an eine andere KI übergeben

Zum Beispiel: Claude plant, Codex setzt um, eine dritte Sitzung prüft. Das Papierflieger-Symbol **Arbeit an eine andere Sitzung übergeben** in der Terminal-Leiste öffnet den Dialog:

1. **An:** ein Profil für eine neue Sitzung oder eine laufende KI-Sitzung wählen.
2. **Aufgabe:** **Umsetzen**, **Prüfen** oder **Eigene Anweisung**. Der Text darunter lässt sich ändern.
3. **Inhalt:** vorbelegt mit der letzten Antwort der KI, bei Claude im Plan-Modus mit dem Plan. Bei Antigravity steht dort der sichtbare Bildschirm; kürze ihn auf das Wesentliche.
4. **Übergeben** klicken. Die andere Sitzung startet im selben Ordner und beginnt sofort. Auf Wunsch bekommt sie eine **Eigene Arbeitskopie**.

An eine laufende Sitzung geht die Nachricht nur, wenn sie gerade nichts tut und keine Frage offen ist. Sonst könnte das Absenden aus Versehen eine Freigabe bestätigen. AgentDeck übergibt nie von selbst, jeder Schritt ist ein Klick von dir.

> **Hinweis:** Claude Code, Codex und Antigravity fragen in einem neuen Ordner zuerst, ob du ihm vertraust. Die Nachricht wird danach bearbeitet.

## Dateien anhängen

Die KI-Werkzeuge im Terminal lesen Dateien über ihren Pfad. AgentDeck lädt deine Datei deshalb auf den Server und fügt den Pfad in die Eingabezeile ein, **ohne Enter**. Du schreibst deine Frage dazu und schickst sie selbst ab.

**Wege:**

- **Screenshot einfügen:** z. B. **Win+Umschalt+S**, dann ins Terminal klicken und **Strg+V**. Enthält die Zwischenablage Text, wird ganz normal Text eingefügt.
- **Vom PC ziehen:** beliebige Datei (Bild, PDF, Archiv, Text, Code …) aufs Terminal ziehen; mehrere auf einmal gehen. Ordner lassen sich nicht ablegen, nur Dateien.
- **Aus Explorer oder Galerie ziehen:** Datei oder Ordner aus dem Explorer (oder ein Bild aus der Galerie) aufs Terminal ziehen. Sie liegt schon auf dem Server, eingefügt wird nur ihr Pfad.
- **Büroklammer:** Symbol **Datei anhängen** in der Leiste über dem Terminal; mehrere Dateien auf einmal gehen. Am Handy gibt es dafür eine Taste in der Zusatz-Tastenleiste (Galerie, Kamera, Dateien).
- **Aus dem Explorer:** Rechtsklick auf eine Datei oder einen Ordner → **In aktive Sitzung einfügen**. Die Datei liegt schon auf dem Server; eingefügt wird nur ihr Pfad (bei Bildern im Format des Anbieters), in die zuletzt benutzte Sitzung.

**Was angenommen wird:** jede Datei. Bilder (PNG, JPEG, WebP, GIF) bis `attachments.maxMB` (Standard 20 MB); PDF-Dokumente, Archive (zip, rar, 7z, tar, gz, bz2, xz, zst, zim) und alle anderen Dateien bis `attachments.archiveMaxMB` (Standard 200 MB). Bei Bildern, PDFs und Archiven wird der Inhalt geprüft; eine Datei mit Endung `.zip` oder `.pdf` und anderem Inhalt wird abgelehnt. Größere Dateien gehen über den Explorer.

**Was dabei passiert:**

1. Die Datei landet im Arbeitsordner der Sitzung im versteckten Ordner `.deck-anhaenge/` (Name: `attachments.folderName`).
2. Bei Bildern entfernt AgentDeck vorher Bildinfos wie Aufnahmeort, Gerät und Zeit (`attachments.stripMetadata`, Standard an). Prompt und Seed von ComfyUI in PNG bleiben erhalten.
3. Ins Terminal kommt der Pfad im Format des Anbieters. Codex nimmt keine Bilder per Pfad an; das Bild wird dann nur gespeichert, und ein Hinweis nennt den Pfad.
4. Unten im Terminal erscheint kurz eine Vorschau mit Größe und **Rückgängig**. Rückgängig löscht die Datei; den eingefügten Pfad entfernst du selbst aus der Eingabe.
5. In einem git-Projekt fragt AgentDeck beim ersten Mal, ob der Anhang-Ordner in die `.gitignore` soll (**Eintragen**).

**Panel „Anhänge“:** zeigt die Anhänge eines Arbeitsordners als Miniaturen. Anhänge gehören zum Ordner, nicht zur Sitzung: Alle Sitzungen im selben Ordner teilen sie. Das Panel folgt der zuletzt benutzten Sitzung; laufen Sitzungen in mehreren Ordnern, wählst du oben den Ordner. Je Anhang: **Pfad erneut ins Terminal einfügen** (in die zuletzt benutzte Sitzung dieses Ordners) und **Löschen**. Mehrere Anhänge lassen sich wie in der Galerie markieren (Häkchen-Kästchen, Strg/Umschalt+Klick, Rahmen ziehen, Strg+A) und mit **Entf** oder **Löschen** nach Rückfrage löschen. Anhänge werden endgültig gelöscht, nicht in den Papierkorb verschoben.

**Aufräumen:** Ein täglicher Timer löscht Anhänge, die älter als `attachments.retentionDays` Tage sind (Standard 14, 0 = nie).

## Text markieren und kopieren

- Mit der Maus markieren; die Markierung bleibt stehen. Kopieren mit **Strg+C** (ohne Markierung bricht Strg+C wie gewohnt ab), mit **Strg+Umschalt+C** oder per Rechtsklick → **Markierung kopieren (Strg+C)**. Doppelklick markiert ein Wort, Dreifachklick eine Zeile.
- Wer lieber sofort beim Markieren kopiert: **Einstellungen → Terminal → Bedienung → Kopieren bei Markierung** (`terminal.copyOnSelect`, Standard aus, je Gerät).
- Rechtsklick bietet außerdem **Link kopieren** (findet Links auch über mehrere Zeilen), **Einfügen (Strg+Umschalt+V)**, **Alles auswählen** und **Als Text anzeigen** (der ganze Verlauf als Text, praktisch am Handy).
- Claude Code, Codex, pi und Antigravity laufen in AgentDeck im normalen Terminalmodus statt im Vollbild. Dadurch reicht eine Markierung auch über den sichtbaren Bereich hinaus, und der Verlauf bleibt in tmux erhalten.

Mehr zum Terminal, auch zum Markieren am Handy, steht in [Die Oberfläche](03-interface.md).

## Hinweise „fertig“ und „wartet“

AgentDeck meldet, wenn eine KI eine Antwort abgeschlossen hat („fertig“) oder eine Freigabe, Auswahl oder Antwort von dir braucht („wartet“). Die Meldung erscheint unten rechts mit dem Knopf **Zur Sitzung** und auf Wunsch als Push aufs Handy. Wer die Sitzung gerade vor sich hat und dort tippt, bekommt keine Meldung.

- Claude Code, Codex und pi melden sich über Hooks, die AgentDeck beim nächsten Start einer Sitzung in die Profile einträgt.
- Antigravity hat keine Hooks. AgentDeck meldet „wartet“, wenn die Sitzung nach deiner letzten Eingabe gearbeitet hat und dann eine Weile still ist (`notify.silenceSeconds`, Standard 20 s).

Einrichten und abschalten: [Benachrichtigungen](12-notifications.md).

## Gedächtnis und Regeln

AgentDeck sorgt dafür, dass alle Werkzeuge und Profile dieselben Regeln und dasselbe Gedächtnis sehen. Alles steht unter **Einstellungen → KI-Sitzungen → Gedächtnis und Regeln**.

**Gemeinsame Regeln (für alle Profile):**

- Eine Datei, `~/.ai-profiles/gemeinsame-regeln.md`, gilt für jede Sitzung. AgentDeck verknüpft sie in jedem Profil als Anweisungsdatei des Werkzeugs (z. B. `CLAUDE.md` bei Claude Code, `AGENTS.md` bei Codex; Antigravity bekommt sie als `GEMINI.md`). Eine eigene Datei im Profil wird nie überschrieben.
- Bearbeiten: Panel **Profile** → Reiter **Gemeinsame Regeln** (oder Befehlspalette **Gemeinsame Regeln bearbeiten**), Text ändern, **Speichern**. Gilt für neu gestartete Sitzungen.

**Projektregeln (je Ordner):**

- Die Regeln eines Projekts oder des Wikis stehen in dessen `CLAUDE.md` (bzw. der Anweisungsdatei des Werkzeugs).
- **Projektregeln für alle Werkzeuge** (`ai.linkInstructionFiles`, Standard an): Startet eine Sitzung im Wiki oder in einem Projekt und fehlt die Anweisungsdatei des Werkzeugs, findet es trotzdem die vorhandene. Codex liest `CLAUDE.md` über einen Eintrag in seiner `config.toml`, pi liest `CLAUDE.md` von sich aus. Für die übrigen (z. B. Antigravity) legt AgentDeck eine kleine Datei mit einem Verweis an, bei Claude Code als Import `@AGENTS.md`. So lesen alle Werkzeuge dieselben Projektregeln. Diese Dateien landen in git-Projekten nicht in Commits. Verknüpfungen legt AgentDeck seit 0.3.4 nicht mehr an, weil Windows sie über die Samba-Freigabe nicht kopieren kann.

**Gemeinsames Gedächtnis:**

- **Gemeinsames Gedächtnis aller KI-Werkzeuge** (`ai.sharedMemory`, Standard an): ein Ordner mit `MEMORY.md` und einer Datei je Fakt, gemeinsam für alle Profile und Werkzeuge. Claude Code nutzt ihn als sein automatisches Gedächtnis, die anderen lesen laut gemeinsamen Regeln `MEMORY.md` und dürfen dort schreiben.
- **Ordner des gemeinsamen Gedächtnisses** (`ai.claudeMemoryDir`): leer = `<Vault>/.claude-gedaechtnis`. Er liegt dann im Wiki und wird mit ihm gesichert.

**Gemeinsamer Sitzungsverlauf** (`ai.sharedSessions`, Standard an): Alle Profile eines Anbieters (Claude, Codex, Antigravity) legen ihre Gespräche in einem gemeinsamen Ordner ab. So zeigt `/resume` in jedem Profil alle Gespräche, und ein Gespräch lässt sich mit einem anderen Konto fortsetzen. Eingerichtet wird das beim nächsten Sitzungsstart, sobald in dem Profil keine Sitzung mehr läuft; vorhandene Verläufe werden übernommen, gelöscht wird nichts.

**Wiki-Erinnerung nach Commits (Claude Code)** (`ai.wikiReminder`, Standard an): Wurde in einer Projekt-Sitzung committet, die Wiki-Seite des Projekts aber nicht nachgezogen, erinnert ein Hook Claude einmal je Commit-Stand daran.

Mehr zum Wiki und zum Gedächtnis: [Wiki und Gedächtnis](10-wiki-and-memory.md).

## Freigaben im Auto-Modus (Claude Code)

Im Auto-Modus von Claude Code prüft eine Sicherheitsprüfung jede Aktion und blockiert, was riskant aussieht, etwa Zugriffe auf fremde Server oder Domains. Mit Freigaben sagst du ihr, welche Server, Domains und Abläufe dir gehören und ohne Blockieren durchgehen dürfen. AgentDeck schreibt diese Zeilen in die Claude-Profile (`autoMode.environment` in deren `settings.json`).

Nur du trägst hier etwas ein: Claude-Sitzungen kommen an diese Seite nicht heran, Speichern verlangt dein Passwort.

So richtest du Freigaben ein:

1. **Einstellungen → KI-Sitzungen** öffnen und ganz nach unten zu **Freigaben (Auto-Modus)** scrollen.
2. Steht dort „Noch nicht eingerichtet“: Zuerst bei **Aus Profil übernehmen:** auf jedes Profil klicken, das schon Zeilen hat. Sonst gehen diese Zeilen beim ersten Speichern verloren.
3. Unter **Für alle Claude-Profile** Zeilen pflegen: **+ Zeile** für eine leere Zeile oder **Baustein einfügen …** für eine Vorlage (**Cloudflare-DNS**, **Eigener Server (lesen + schreiben)**, **Eigener Server (nur lesen)**, **Wiki/Vault**, **Vertraute Domain**). Platzhalter wie `<name>` oder `<IP>` ersetzt du durch deine Werte. Eine Zeile pro Freigabe, ohne Zeilenumbrüche.
4. Unter **Je Profil** kannst du für ein Profil **Gemeinsame Liste verwenden** abschalten und zusätzliche Zeilen nur für dieses Profil eintragen. **Vorschau** zeigt, welche Zeilen neu dazukommen und welche entfallen.
5. Unten **Dein AgentDeck-Passwort** eingeben und **Speichern und in Profile schreiben** klicken. Vorher sichert AgentDeck die betroffenen Dateien; der Ordner wird angezeigt.
6. Die Freigaben gelten ab der **nächsten neu gestarteten** Sitzung. AgentDeck trägt sie außerdem bei jedem Start einer Claude-Sitzung erneut ein.

**Profile auf dem Windows-PC:** An Claude-Profile auf einem anderen Rechner kommt AgentDeck nicht heran. Unter **Profile auf dem Windows-PC** steht ein fertiger Block mit der gemeinsamen Liste. **Block kopieren**, in die `settings.json` des Profils dort einsetzen (vorhandenen `autoMode`-Eintrag ersetzen) und Claude neu starten.

> **Hinweis:** Freigaben lockern die Sicherheitsprüfung. Trag nur Server und Domains ein, die dir gehören, und beschreib genau, was erlaubt ist.

## Einstellungen im Überblick

Alle unter **Einstellungen → KI-Sitzungen**, sofern nicht anders genannt.

| Einstellung | Schlüssel | Standard | Wirkung |
|---|---|---|---|
| Warnung bei offenen git-Änderungen | `ai.warnGitDirty` | an | Hinweis beim Start in einem git-Projekt mit offenen Änderungen; auch je Projekt einstellbar |
| Neue KI-Sitzungen in eigener Arbeitskopie | `ai.worktreeDefault` | aus | „Eigene Arbeitskopie“ im Startdialog vorausgewählt; auch je Projekt einstellbar |
| Lieblings-KI für den Schnellstart | `ai.quickProfile` | nicht gewählt | Profil, das der Blitz-Knopf ohne Dialog startet |
| Startordner für KI-Sitzungen | `ai.defaultCwd` | Wiki | Wiki oder Projektordner; der Standard-Ordner im Profil hat Vorrang |
| Ordner für Profil-Konfigurationen | `ai.profilesRoot` | leer = `~/.ai-profiles` | wo die Config-Ordner der Profile entstehen |
| Gemeinsames Gedächtnis aller KI-Werkzeuge | `ai.sharedMemory` | an | ein Gedächtnis für alle Profile und Werkzeuge |
| Ordner des gemeinsamen Gedächtnisses | `ai.claudeMemoryDir` | leer = `<Vault>/.claude-gedaechtnis` | Ort des Gedächtnisses |
| Gemeinsamer Sitzungsverlauf … | `ai.sharedSessions` | an | Gespräche aller Profile eines Anbieters in einem Ordner |
| Projektregeln für alle Werkzeuge | `ai.linkInstructionFiles` | an | Werkzeug findet die vorhandene Regeldatei (sonst Verweisdatei) |
| Wiki-Erinnerung nach Commits (Claude Code) | `ai.wikiReminder` | an | Erinnerung, die Wiki-Seite des Projekts nachzuziehen |
| Name des Anhang-Ordners | `attachments.folderName` | `.deck-anhaenge` | versteckter Ordner für Anhänge |
| Größtes Bild | `attachments.maxMB` | 20 MB | größere Bilder werden abgelehnt |
| Größtes Archiv oder PDF | `attachments.archiveMaxMB` | 200 MB | Grenze für Archive und PDFs |
| Bildinfos entfernen | `attachments.stripMetadata` | an | Exif, XMP, IPTC und Kommentare entfernen |
| Anhänge aufbewahren | `attachments.retentionDays` | 14 Tage | ältere Anhänge löscht ein täglicher Timer, 0 = nie |
| Umbenennen auch in Claude (**Terminal → Bedienung**) | `terminal.renameInClaude` | an | Umbenennen gilt auch für die Unterhaltung in Claude |
| Kopieren bei Markierung (**Terminal → Bedienung**) | `terminal.copyOnSelect` | aus | markierter Text sofort in die Zwischenablage |

Die Einstellungen zu Kontingenten und Profilwechsel stehen in [Kontingente und Profilwechsel](06-quotas-and-profile-switch.md), alle übrigen in der [Einstellungs-Referenz](14-settings-reference.md).
