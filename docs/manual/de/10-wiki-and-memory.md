[English](../en/10-wiki-and-memory.md) | [Deutsch](../de/10-wiki-and-memory.md)

[← Zur Übersicht](README.md)

# 10 – Wiki und Gedächtnis

AgentDeck bringt ein Wiki mit, das die KI für dich pflegt. Du sammelst Quellen, stellst Fragen und gibst die Richtung vor. Die KI liest, fasst zusammen, verlinkt und hält alles aktuell. Dazu kommt ein **gemeinsames Gedächtnis**, das alle KI-Werkzeuge teilen. Dieses Kapitel erklärt den Aufbau des Wikis, das **Wiki**-Panel, die Sicherung über git und die passenden Einstellungen.

## Die Idee: ein LLM-Wiki

Das Wiki folgt dem Muster „LLM Wiki“ von Andrej Karpathy. Die KI sucht nicht bei jeder Frage neu in deinen Rohdokumenten. Stattdessen baut sie ein **dauerhaftes, verlinktes Markdown-Wiki** auf und hält es aktuell. Neue Quellen liest sie einmal ein und verteilt das Wissen auf die passenden Seiten: Querverweise ergänzen, Widersprüche markieren, Zusammenfassungen nachziehen.

Es gibt drei Arbeitsweisen:

- **Ingest**: eine Quelle einlesen.
- **Query**: dem Wiki eine Frage stellen. Hat die Antwort eigenen Wert, schlägt die KI vor, sie als neue Seite abzulegen.
- **Lint**: Gesundheitscheck. Die KI sucht Widersprüche, veraltete Aussagen, Seiten ohne eingehende Links, fehlende Querverweise und Begriffe ohne eigene Seite.

Lesen kannst du das Wiki direkt in AgentDeck (Explorer, Vorschau, **Wiki**-Panel) oder in **Obsidian** über das Netzlaufwerk (siehe [Obsidian und Netzlaufwerk](#obsidian-und-netzlaufwerk)).

## Die Wiki-Vorlage

Bei einer **Neuinstallation** legt AgentDeck beim ersten Start einmalig ein fertiges Wiki im Vault-Ordner an (Standard `/home/deck/vault`). Je nach Sprache der Installation kommt die deutsche oder die englische Vorlage zum Einsatz. Danach ist der Ordner ein git-Repository mit einem ersten Commit.

Den Namen des Wikis legst du bei der Installation fest (siehe [Installation](02-installation.md)). Er steht als Überschrift in `CLAUDE.md` und in `.claude/wiki.json`.

> **Hinweis:** Updates legen im Wiki nie etwas an, und ein vorhandenes Wiki wird nie verändert. Die Vorlage greift nur, wenn der Vault-Ordner bei einer Neuinstallation leer ist, und nur ein einziges Mal. Abschalten kannst du sie mit `wiki.createTemplate` (siehe [Einstellungen](#einstellungen-der-gruppe-wiki)).

### Aufbau

```
<Wiki>/
├── CLAUDE.md              Schema: alle Regeln, nach denen die KI das Wiki pflegt
├── index.md               Katalog aller Wiki-Seiten, je Seite ein kurzer Satz
├── log.md                 Protokoll des aktuellen Monats (nur anhängen)
├── log/                   Monatsarchive des Protokolls
├── Todo.md                offene Fragen und Aufgaben
├── sessions.md            alle KI-Sitzungen dieses Wikis (wird automatisch erzeugt)
├── Wiki-Übersicht.base    Obsidian-Base: Seiten nach Status (englische Vorlage: Wiki Overview.base)
├── raw/                   Rohquellen, werden nie verändert
│   └── assets/            Bilder und Anhänge aus Quellen
├── wiki/                  gehört der KI: alles, was sie schreibt
│   ├── sources/           eine Seite je eingelesener Quelle
│   ├── entities/          Personen, Orte, Dinge, Projekte, Geräte
│   └── concepts/          Themen, Ideen, Anleitungen
├── .claude-gedaechtnis/   gemeinsames Gedächtnis aller KI-Werkzeuge (MEMORY.md)
├── .claude/               Hooks (settings.json), Skripte (scripts/), Name des Wikis (wiki.json)
├── .obsidian/app.json     Anhänge landen in raw/assets
└── .gitignore
```

Die wichtigsten Dateien:

- **`CLAUDE.md` (Schema)**: das Herz des Wikis. Es legt fest, wie die KI arbeitet: Sprache, wem welcher Ordner gehört, Dateinamen (Title Case, gleich dem `[[Wikilink]]`), Frontmatter jeder Seite, Seitenformat, wie Widersprüche markiert werden und die Arbeitsabläufe. Du kannst das Schema gemeinsam mit der KI erweitern.
- **`index.md`**: Katalog aller Seiten, nach Kategorie und Thema gruppiert. Die KI liest ihn bei Fragen zuerst.
- **`log.md`**: Zeitleiste des Wikis. Jeder Eintrag beginnt mit `## [JJJJ-MM-TT] ingest | …` (oder `query`, `lint`). Beim Monatswechsel wandert der alte Monat nach `log/`.
- **`Todo.md`**: Abschnitte **Offene Fragen** (brauchen deine Entscheidung), **Offen**, **Zurückgestellt**, **Erledigt**. Format: `- [ ] **Titel** #thema ➕ erstellt 📅 fällig — Beschreibung [[Quelle]]`, mit `#nutzer`/`#ki` für „wer ist dran“. Erledigtes wird abgehakt und verschoben, nie gelöscht.
- **`sessions.md`**: jede KI-Sitzung, die im Wiki lief (Claude Code, Codex, pi, Antigravity), mit Datum, Sitzungs-ID und Titel. So findest du ein altes Gespräch wieder, z. B. mit `claude --resume <id>` oder `codex resume <id>`.

### Hooks im Wiki

Die Vorlage bringt in `.claude/settings.json` Hooks für Claude Code mit. Sie laufen, wenn eine Claude-Sitzung im Wiki startet oder endet:

- **`update-sessions.mjs`** (bei Sitzungsstart und -ende) erzeugt `sessions.md` neu, sortiert nach letzter Aktivität. Hat eine Sitzung eine eigene Wiki-Seite, ersetzt die KI die Beschreibung durch den Link; der bleibt erhalten. Einstellbar über Textdateien neben dem Skript in `.claude/scripts/`: `sessions-themen.txt` (Themengruppen), `sessions-ignore.txt` (Sitzungen ausblenden), `sessions-titles.txt` (feste Titel), `sessions-pfade.txt` (frühere Pfade des Wikis nach einem Umzug).
- **`todo-reminder.mjs`** (bei Sitzungsstart) gibt der KI eine kurze Übersicht der offenen Fragen und fälligen Punkte aus `Todo.md` mit.

Für Codex gibt es keinen solchen Hook; neue Codex-Sitzungen erscheinen beim nächsten Claude-Sitzungsstart in `sessions.md`.

> **Tipp:** Du hast AgentDeck schon länger und willst die Vorlage nachträglich? Kopiere den Inhalt von `shared/defaults/wiki-vorlage/` (auf der VM unter `/opt/agentdeck/app/shared/defaults/`) selbst in den leeren Vault und ersetze `{{name}}` und `{{date}}`.

## Das Wiki zum ersten Mal benutzen

1. Klicke im Wiki-Panel auf das Buch-Symbol **Wiki-Sitzung starten …** (oder in der Befehlspalette **Wiki-Sitzung …**).
2. Wähle ein Profil und klicke auf **Starten**. Die Sitzung startet direkt im Vault.
3. Solange `wiki/` noch leer ist, erklärt die KI laut Schema kurz das Prinzip, fragt, worum es im Wiki gehen soll, und führt dich Schritt für Schritt durch das erste Ingest.
4. In `Todo.md` steht dafür schon der erste Punkt **Erste Quelle einlesen**.

## Schritt für Schritt: eine Quelle ins Wiki aufnehmen (Ingest)

1. Lege die Quelle in den Ordner `raw/`, z. B. per Hochladen im Explorer, über das Netzlaufwerk (`W:\raw`) oder mit dem Obsidian Web Clipper. Du kannst der KI auch einfach einen Pfad oder Link nennen.
2. Starte eine **Wiki-Sitzung** (siehe oben) oder nutze eine laufende.
3. Sag der KI zum Beispiel: „Lies `raw/<datei>` ein.“
4. Die KI liest die Quelle vollständig und bespricht kurz die Kernaussagen mit dir: Worauf liegt der Fokus, was ist neu? Wenn du ausdrücklich ein unbeaufsichtigtes Einlesen mehrerer Quellen willst, entfällt dieser Schritt.
5. Die KI legt `wiki/sources/<Titel>.md` mit Zusammenfassung und Frontmatter an.
6. Sie ergänzt oder erstellt die betroffenen Seiten unter `wiki/entities/` und `wiki/concepts/`, mit Querverweisen und markierten Widersprüchen. Eine Quelle kann 10–15 Seiten berühren.
7. Sie trägt alles in `index.md` ein und hängt einen Eintrag an `log.md` an.
8. In `sessions.md` ersetzt sie die Beschreibung der aktuellen Sitzung durch den Link auf die neue Quellen-Seite.
9. Zum Schluss sagt sie dir, welche Seiten neu sind und welche sich geändert haben.
10. Prüfe die Änderungen im Wiki-Panel unter **Sitzungsänderungen** und übernimm sie oder setze einzelne zurück (siehe [Änderungen übernehmen oder zurücksetzen](#änderungen-einer-ki-sitzung-übernehmen-oder-zurücksetzen)).

## Schritt für Schritt: nach getaner Arbeit das Wiki nachziehen lassen

Auch eine abgeschlossene Arbeitssitzung, z. B. an einem Projekt, kommt ins Wiki. Die Vorlage nennt das „Ingest einer Arbeitssitzung“: Es gibt kein Rohdokument, und das Besprechen entfällt, wenn du nichts anderes willst.

1. Starte deine Projekt-Sitzung mit eingeschaltetem **Wiki einbinden** (siehe [Wiki in Sitzungen einbinden](#wiki-in-sitzungen-einbinden)), damit die KI ins Wiki schreiben darf.
2. Wenn die Arbeit fertig ist (Funktion fertig, Fehler behoben, Entscheidung getroffen), bitte die KI: „Zieh das Wiki nach.“
3. Die KI legt eine Quellen-Seite für die Sitzung an (`source-type: chat-transkript`, mit `session-id` statt `raw-file`).
4. Sie aktualisiert die betroffenen Seiten, z. B. die Projektseite unter `wiki/entities/`, samt `status` und `updated`.
5. Sie ergänzt `index.md` und `log.md` und ersetzt in `sessions.md` die Beschreibung durch den Link auf die Quellen-Seite.
6. Offene Punkte aus der Sitzung trägt sie in `Todo.md` ein, Erledigtes hakt sie dort ab.
7. Prüfe das Ergebnis im Wiki-Panel unter **Sitzungsänderungen**.

> **Tipp:** Damit du das nicht vergisst, gibt es die **Wiki-Erinnerung nach Commits** (`ai.wikiReminder`, Standard an). AgentDeck trägt dafür in Claude-Profilen einen Stop-Hook ein. Wurde in einer Projekt-Sitzung committet, die Wiki-Seite des Projekts seitdem aber nicht geändert, erinnert er Claude einmal je Commit-Stand daran, das Wiki nachzuziehen (oder kurz zu sagen, warum es noch nicht dran ist). Die Wiki-Seite des Projekts findet der Hook über das Feld `wikiPage` in `.agentdeck.json`, über eine Zeile wie `Wiki-Seite: [[Name]]` in der `CLAUDE.md` des Projekts oder über eine Seite mit dem Ordnernamen.

## Das Wiki-Panel

Öffne das Panel über **Wiki** in der Bereichsleiste. Oben gibt es vier Reiter und zwei Knöpfe: die Lupe **Im Wiki suchen** und das Buch **Wiki-Sitzung starten …**.

Läuft gerade eine KI-Sitzung mit Wiki-Zugriff, zeigt das Panel den Hinweis **KI arbeitet hier – bitte nicht über Windows bearbeiten:** mit Links zu den Sitzungen. Die Kopfzeile zeigt dann **KI im Wiki**.

### Übersicht

- **Schnellzugriff**: Knöpfe für wichtige Dateien (Einstellung `wiki.quickLinks`). Fehlt eine Datei, ist der Knopf ausgegraut.
- **Fällig**: Punkte aus `Todo.md`, deren Fälligkeitsdatum (📅) heute oder früher ist.
- **Offene Fragen an dich (n)**: der Abschnitt „Offene Fragen“ aus `Todo.md`, mit „seit“-Datum.
- **Offene Punkte (n)**: aufklappbar, der Abschnitt „Offen“ mit Themen-Tags.
- **Zuletzt geändert**: die zuletzt geänderten Notizen (Anzahl über `wiki.recentCount`).
- **Letzte Log-Einträge**: die jüngsten Einträge aus `log.md`.

Ein Klick auf einen Punkt öffnet die Datei an der passenden Zeile. Die Übersicht lädt sich alle 30 Sekunden neu, mit dem Pfeil-Symbol sofort.

### Sitzungsänderungen

Hier siehst du je KI-Sitzung, was sich seit ihrem Start im Wiki geändert hat. Details im nächsten Abschnitt.

### Verlauf

Die letzten Commits des Vaults (Anzahl über `wiki.historyCount`) mit Zeit, Autor, Anzahl Dateien und Commit-Kennung. Über **Filtern …** suchst du nach Betreff oder Autor. Ein Klick auf einen Commit klappt seine Dateien auf, ein Klick auf eine Datei zeigt die Änderung als Diff.

### Sicherungen

Schnappschüsse des ganzen Wikis: jetzt sichern, mit heute vergleichen, zurückholen und Kopien an anderen Orten. Mehr dazu unter [Sicherungen des ganzen Wikis](#sicherungen-des-ganzen-wikis).

### Suche

Die Lupe im Wiki-Panel oder der Befehl **Im Wiki suchen** öffnet die Volltextsuche.

1. Suchbegriff eingeben und Enter drücken.
2. Optional: **Stammordner** wechseln, **Unterordner (optional)** und einen Dateifilter (**Dateien, z. B. \*.md**) angeben.
3. Optional: **Groß/klein**, **Ganzes Wort** oder **Regulärer Ausdruck** einschalten.
4. Treffer sind nach Datei gruppiert. Ein Klick öffnet die Datei im Editor an der Zeile.

Die Suche bricht nach `files.searchMaxResults` Trefferzeilen ab (Standard 500, unter **Einstellungen → Dateien, Editor & Vorschau**).

## Vorab-Sicherung und git

Der Vault ist ein git-Repository. Damit bleibt jede Änderung einer KI nachvollziehbar und lässt sich einzeln zurücknehmen.

Vor jeder **Sitzung mit Wiki-Zugriff** sichert AgentDeck ungesicherte Änderungen im Vault, z. B. aus Obsidian. Als Sitzung mit Wiki-Zugriff gilt eine Wiki-Sitzung, eine Sitzung mit einem Ordner im Vault und eine Sitzung mit **Wiki einbinden**.

1. Du startest eine solche Sitzung.
2. Gibt es ungesicherte Änderungen, erscheint der Dialog **Ungesicherte Änderungen im Wiki** mit der Liste der Dateien.
3. **Sichern und starten** legt den Commit „Manuelle Änderung – <Datum>“ an und startet die Sitzung. **Abbrechen** startet nichts.
4. AgentDeck merkt sich den Stand beim Start (Startzustand). Das Wiki-Panel zeigt danach genau die Änderungen dieser Sitzung.

Dateien, die Werkzeuge selbst schreiben (Einstellung `wiki.autoFiles`, Standard `sessions.md`), lösen keine Rückfrage aus. Sind nur sie geändert, sichert AgentDeck sie still mit dem Commit „Automatisch aktualisiert – …“.

> **Hinweis:** Ohne git-Repository im Vault gibt es weder Vorab-Sicherung noch Sitzungsänderungen. Die Vorlage legt das Repository automatisch an.

## Sicherungen des ganzen Wikis

Zusätzlich zu git sichert AgentDeck das ganze Wiki samt Verlauf in einen eigenen Ordner, standardmäßig einmal am Tag. Das hilft auch dann, wenn der Wiki-Ordner oder sein git-Verlauf beschädigt oder gelöscht wurde. Unveränderte Dateien teilen sich den Platz mit der Sicherung davor; hat sich nichts geändert, entsteht keine neue.

Im Wiki-Panel unter **Sicherungen** oder in den Einstellungen unter **Projekte & Wiki → Wiki-Sicherungen**:

- **Jetzt sichern** legt sofort eine Sicherung an. Von Hand angelegte bleiben, bis du sie löschst.
- Ein Klick auf eine Sicherung zeigt, was heute anders ist: **fehlt heute**, **heute anders**, **seither neu**. Einzelne Dateien kannst du dort herunterladen oder **zurückholen**.
- **Ganzes Wiki auf diesen Stand zurücksetzen** sichert zuerst den heutigen Stand. Der git-Verlauf bleibt erhalten, das Zurücksetzen erscheint darin als eigener Commit. Solange eine KI-Sitzung im Wiki läuft, ist es gesperrt.
- Bei jeder Sicherung steht, wie viel Platz das Löschen freigibt, darüber der Platz aller zusammen. Löschst du eine, bleiben die anderen vollständig; gemeinsame Dateien zählen dann bei der verbliebenen.
- **Herunterladen** liefert die ganze Sicherung als `.tar.gz`, z. B. für eine Kopie auf einem anderen Rechner.

> **Hinweis:** Die Sicherungen liegen auf demselben Rechner (Standard: `wiki-sicherungen` im Datenordner von AgentDeck). Gegen einen Ausfall der Festplatte hilft nur eine Kopie woanders (siehe unten). Auf Laufwerken ohne harte Verknüpfungen (z. B. Netzlaufwerke) braucht jede Sicherung den vollen Platz.

### Kopien an anderen Orten

Unter **Kopien an anderen Orten** lädt AgentDeck jede neue Sicherung automatisch auf eigenen Speicher hoch: **WebDAV** (z. B. Nextcloud), **SFTP** (z. B. Hetzner Storage Box) oder **S3** (z. B. Hetzner, Backblaze, MinIO).

1. **Ziel hinzufügen**, Art wählen und Zugangsdaten eintragen. Bei SFTP zeigt AgentDeck den Fingerabdruck des Servers; vergleiche ihn mit der Angabe deines Anbieters.
2. AgentDeck prüft die Verbindung und richtet die Sicherung ein. Beim ersten Mal lädt es dafür die Programme **restic** und **rclone** herunter (rund 45 MB, mit Prüfsumme).
3. **Schreib das Sicherungs-Passwort auf** und bewahre es außerhalb dieses Rechners auf. Ohne das Passwort kann niemand die Kopie öffnen.

**Google Drive, Dropbox und OneDrive** gehen auch. Statt Zugangsdaten meldest du dich im Browser an:

1. Bei Google zuerst eine eigene **Client-ID** anlegen (kostenlos, die Schritte stehen im Formular). rclones gemeinsame Kennung wird 2026 abgeschaltet. Veröffentliche die App, sonst läuft die Anmeldung jede Woche ab. Dropbox und OneDrive brauchen das nicht.
2. **Anmelde-Link holen**, öffnen und beim Anbieter anmelden.
3. Danach zeigt der Browser eine Seite, die nicht lädt. Kopiere deren Adresse und füge sie in AgentDeck ein.

Bei Google sieht AgentDeck nur Dateien, die es selbst angelegt hat. Bewahre Client-ID und Client-Secret deshalb zusammen mit dem Sicherungs-Passwort auf: Mit einer anderen Kennung findet es die Sicherungen nicht wieder. Läuft eine Anmeldung ab, hilft **Neu anmelden** am Ziel.

- Alles wird vor dem Hochladen verschlüsselt. Am Ziel siehst du deshalb keine einzelnen Notizen. Übertragen wird nur, was neu ist.
- Am Ziel bleiben 14 Tages-, 8 Wochen- und 12 Monatsstände. Einmal in der Woche räumt AgentDeck dort auf und prüft die Kopie.
- Schlägt das Hochladen fehl, steht der Grund am Ziel; AgentDeck versucht es stündlich wieder. Nach drei Fehlschlägen kommt eine Push-Meldung, falls eingerichtet.
- **Sicherung von dort holen** legt einen Stand in die Liste oben. Von dort holst du einzelne Dateien oder das ganze Wiki zurück.
- **Rechner ausgefallen?** AgentDeck neu installieren, dasselbe Ziel hinzufügen und unter **Dort liegt schon eine Sicherung von mir** das Sicherungs-Passwort eingeben. Ohne AgentDeck geht es auch direkt mit restic.
- Zugangsdaten ändern: Ziel entfernen und mit dem Sicherungs-Passwort neu hinzufügen. Die Kopien bleiben dabei liegen.

## Änderungen einer KI-Sitzung übernehmen oder zurücksetzen

1. Öffne das Wiki-Panel und wechsle zum Reiter **Sitzungsänderungen**.
2. Wähle oben die Sitzung aus. Laufende Sitzungen haben einen Punkt (●). Darunter steht der Startzustand, ggf. die Vorab-Sicherung und ob die Sitzung noch läuft.
3. Die Liste zeigt jede geänderte Datei mit **neu**, **geändert** oder **gelöscht**. Die Markierung **offen** heißt: noch nicht committet.
4. Klicke auf eine Datei (oder das Symbol **Änderungen anzeigen**), um den Diff zu sehen.
5. Entscheide je Datei oder für alles:
   - **Übernehmen** bzw. **Alles übernehmen** committet noch offene Änderungen und blendet die Datei aus.
   - **Zurücksetzen** bzw. **Alles zurücksetzen** stellt nach einer Rückfrage den Stand vom Sitzungsstart wieder her und hält das als Commit fest. Über den Verlauf bleibt alles nachvollziehbar.

> **Hinweis:** Änderungen, die du während der Sitzung selbst gemacht hast, erscheinen hier ebenfalls.

## Wiki in Sitzungen einbinden

Arbeitest du in einem Projekt, kann die KI trotzdem ins Wiki schreiben:

1. Starte eine neue KI-Sitzung (siehe [KI-Sitzungen](04-ai-sessions.md)).
2. Wähle Profil und **Ordner**.
3. Schalte **Wiki einbinden** ein und klicke auf **Starten**.

AgentDeck gibt den Vault dann als Zusatzordner mit (bei Claude Code `--add-dir`). Werkzeuge ohne Zusatzordner, aber mit Zusatzanweisungen (z. B. pi), bekommen stattdessen einen Hinweis auf den Wiki-Ordner und dessen `CLAUDE.md`. Kennt ein Anbieter beides nicht, steht neben dem Schalter **Wiki einbinden (dieser Anbieter kennt keinen Zusatzordner)**, und das Wiki wird nicht eingebunden.

> **Tipp:** Am Profil kannst du **Wiki standardmäßig einbinden** einschalten (siehe [Profile und Anbieter](05-profiles-and-providers.md)). Startet die Sitzung ohnehin im Vault, ist der Schalter ausgegraut.

## Gemeinsames Gedächtnis (MEMORY.md)

Alle Profile und Werkzeuge (Claude Code, Codex, pi, Antigravity) teilen ein Gedächtnis. Dort stehen Arbeitsregeln, deine Vorlieben und kurze Verweise, also das, was in jeder Sitzung gelten soll. Projektwissen und Entscheidungen gehören dagegen ins Wiki.

- Der Ordner liegt standardmäßig in `<Vault>/.claude-gedaechtnis`. Damit ist er Teil des Wikis und wird mit git gesichert.
- Der Index ist `MEMORY.md`: je Fakt eine eigene Datei mit Frontmatter und hier eine Zeile `- [Titel](datei.md) — Kurzbeschreibung`.
- AgentDeck legt Ordner und `MEMORY.md` beim Start einer Sitzung an, falls sie fehlen.
- Claude Code bekommt den Ordner als `autoMemoryDirectory` und lädt ihn automatisch. Die anderen Werkzeuge lesen laut den gemeinsamen Regeln `MEMORY.md` zu Beginn und dürfen dort schreiben; AgentDeck gibt ihnen den Ordner dafür als Zusatzordner mit, wenn er nicht schon im Startordner liegt.

Einstellungen unter **Einstellungen → KI-Sitzungen**, Abschnitt **Gedächtnis und Regeln**:

| Einstellung | Schlüssel | Standard | Wirkung |
|---|---|---|---|
| Gemeinsames Gedächtnis aller KI-Werkzeuge | `ai.sharedMemory` | an | Aus = jedes Werkzeug behält sein eigenes Gedächtnis. |
| Ordner des gemeinsamen Gedächtnisses | `ai.claudeMemoryDir` | leer | Leer = `<Vault>/.claude-gedaechtnis`. |
| Wiki-Erinnerung nach Commits (Claude Code) | `ai.wikiReminder` | an | Stop-Hook, der nach Commits an das Wiki erinnert. Aus = der Eintrag wird beim nächsten Start entfernt. |

## Obsidian und Netzlaufwerk

Mit den Samba-Freigaben erscheint der Vault unter Windows als Laufwerk, üblicherweise `W:` (Einrichtung siehe [Netzlaufwerke und SSH](09-network-drives-and-ssh.md)).

1. Verbinde das Netzlaufwerk `W:` mit der Freigabe `\\<VM-IP>\wiki`.
2. Öffne in Obsidian den Ordner `W:\` als Vault.
3. Sieh zu, wie die KI Seiten anlegt (Graph-Ansicht, Backlinks).

> **Tipp:** Der Obsidian Web Clipper speichert Web-Artikel als Markdown direkt nach `raw/`; Bilder landen über die Vorlage in `raw/assets/`. Die Plugins *Dataview* und *Bases* werten das Frontmatter aus; die Datei `Wiki-Übersicht.base` zeigt die Seiten nach Status.

> **Hinweis:** Bearbeite das Wiki nicht über Windows, solange eine KI-Sitzung darin arbeitet. Der Editor in AgentDeck erkennt Konflikte, Obsidian und andere Windows-Programme nicht. Achte auf den Hinweis **KI im Wiki** in der Kopfzeile.

Der Laufwerksbuchstabe für „Windows-Pfad kopieren“ und anklickbare Windows-Pfade im Terminal ist einstellbar: **Einstellungen → Dateien, Editor & Vorschau**, Abschnitt **Windows-Laufwerksbuchstaben**, **Windows-Laufwerk für das Wiki** (`files.windowsDriveWiki`, Standard `W:`).

## Einstellungen der Gruppe Wiki

**Einstellungen → Projekte & Wiki → Wiki**

| Einstellung | Schlüssel | Standard | Wirkung |
|---|---|---|---|
| Leeres Wiki aus der Vorlage anlegen | `wiki.createTemplate` | an | Nur bei einer Neuinstallation: Ist der Vault-Ordner beim ersten Start leer, legt AgentDeck einmalig das fertige Wiki an. |
| Vorab-Sicherung vor Sitzungen mit Wiki-Zugriff | `wiki.backupBeforeSession` | an | Sichert ungesicherte Änderungen vor der Sitzung als Commit „Manuelle Änderung – <Datum>“. |
| Wiki automatisch sichern | `wiki.snapshots` | täglich | Sicherung des ganzen Wikis täglich, wöchentlich oder aus. |
| Automatische Wiki-Sicherungen behalten | `wiki.snapshotKeep` | 14 | Ältere automatische Sicherungen werden gelöscht. |
| Ordner für Wiki-Sicherungen | `wiki.snapshotDir` | (leer) | Leer = Datenordner von AgentDeck. |
| Automatisch gepflegte Dateien | `wiki.autoFiles` | `sessions.md` | Dateien, die Werkzeuge selbst schreiben; sie werden still mitgesichert. Eine Zeile je Datei, relativ zum Wiki. |
| Zuletzt geänderte Notizen | `wiki.recentCount` | 25 | Anzahl unter „Zuletzt geändert“ (5–200, je Gerät). |
| Einträge im Verlauf | `wiki.historyCount` | 50 | Anzahl Commits im Reiter „Verlauf“ (10–1000, je Gerät). |
| Schnellzugriff | `wiki.quickLinks` | `index.md`, `log.md`, `Todo.md`, `sessions.md`, `CLAUDE.md` | Dateien, die das Wiki-Panel oben als Knöpfe zeigt. |

Alle Einstellungen findest du auch in der [Einstellungsreferenz](14-settings-reference.md).
