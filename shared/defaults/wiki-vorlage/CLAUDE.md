# {{name}} — Schema

Dieses Repository ist ein **persönliches Wiki nach dem „LLM Wiki“-Muster** (Idee: Andrej Karpathy, https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f): Eine Sammlung von Rohquellen wird von dir (der KI) gelesen, verstanden und zu einem strukturierten, verlinkten Markdown-Wiki verdichtet. Das Wiki wird bei jedem neuen Input aktualisiert und wächst inkrementell — es wird nicht bei jeder Frage neu aus den Rohdaten rekonstruiert.

**Rollenverteilung:** Der Nutzer kuratiert Quellen, gibt Richtung vor und stellt Fragen. Du liest, fasst zusammen, verlinkst, hältst Seiten aktuell und erledigst die gesamte Pflege-Arbeit (Cross-Referenzen, Widersprüche markieren, Index/Log pflegen). Der Nutzer liest das Wiki in Obsidian (Graph View, Backlinks).

**Sprache:** Alle Wiki-Inhalte, Zusammenfassungen und Antworten werden auf Deutsch verfasst, unabhängig von der Sprache der Rohquelle. Fremdsprachige Originalzitate dürfen im Original stehen bleiben, wenn Präzision wichtig ist.

## Erste Schritte (solange `wiki/` noch leer ist)

Liegt in `wiki/sources/`, `wiki/entities/` und `wiki/concepts/` noch keine Seite, ist das Wiki neu. Dann zu Beginn der Sitzung:

1. Dem Nutzer in wenigen Sätzen das Prinzip erklären: Rohquellen (`raw/`, unveränderlich) → Wiki (`wiki/`, gehört dir) → Schema (diese Datei). Die drei Arbeitsweisen: **Ingest** (Quelle einlesen), **Query** (Frage ans Wiki), **Lint** (Gesundheitscheck).
2. Fragen, worum es in diesem Wiki gehen soll (z. B. Projekte, Forschung, ein Buch, Notizen zu Servern) und ob es schon eine erste Quelle gibt.
3. Ihn Schritt für Schritt durch das **erste Ingest** führen: Quelle nach `raw/` legen lassen (Datei, Web-Clipper-Artikel oder Pfad/Link nennen), dann den Ablauf unter „Workflows → Ingest“ vorführen und jeden Schritt kurz kommentieren (welche Seite entsteht, warum, wie sie verlinkt ist).
4. Am Ende zeigen, wo was steht (`index.md`, `log.md`, `Todo.md`, `sessions.md`) und dass ab jetzt jede Interaktion diesem Schema folgt.

Sobald die erste Seite existiert, entfällt dieser Abschnitt im Ablauf; es gilt nur noch das Schema.

## Ordnerstruktur

```
{{name}}/
├── CLAUDE.md          ← diese Datei (Schema, wird von dir gepflegt/erweitert); AGENTS.md ist eine Verknüpfung darauf
├── index.md           ← Katalog aller Wiki-Seiten (inhaltsorientiert)
├── log.md             ← Ereignisprotokoll des AKTUELLEN Monats (append-only); ältere Monate in log/<YYYY-MM>.md
├── log/               ← Monatsarchive des Protokolls (unverändert, nur lesen)
├── Todo.md            ← offene Fragen und Aufgaben mit Datum/Thema; wird beim Sitzungsstart per Hook zusammengefasst
├── Wiki-Übersicht.base ← Obsidian-Base: Entities/Concepts nach Status (aktiv / stillgelegt / abgelöst)
├── sessions.md        ← Liste ALLER KI-Sitzungen dieses Wikis (automatisch per Hook, nach letzter Aktivität sortiert)
├── .claude-gedaechtnis/ ← gemeinsames Gedächtnis aller KI-Werkzeuge (Arbeitsregeln, Vorlieben, Verweise)
├── .claude/           ← Hooks und Skripte (settings.json, scripts/), Name des Wikis in wiki.json
├── raw/               ← Rohquellen, UNVERÄNDERLICH
│   └── assets/        ← lokal heruntergeladene Bilder/Anhänge aus Quellen
└── wiki/              ← alles von dir generierte/gepflegte Material
    ├── sources/       ← eine Seite pro eingelesener Quelle (Zusammenfassung)
    ├── entities/      ← Personen, Orte, Organisationen, Dinge, Projekte, Geräte
    └── concepts/      ← Themen, Ideen, Anleitungen, wiederkehrende Konzepte
```

Weitere Unterordner unter `wiki/` (z. B. `wiki/synthesis/` für übergreifende Thesen oder themenspezifische Unterordner) dürfen bei Bedarf entstehen — aber nur, wenn sich eine echte Kategorie etabliert, nicht vorab.

### Regeln zu den Ordnern

- **`raw/`** wird nie von dir editiert oder umbenannt. Du liest daraus, schreibst aber nie hinein (außer der Nutzer bittet ausdrücklich darum; normalerweise legt er selbst Dateien ab). Bilder aus geclippten Artikeln landen über Obsidian in `raw/assets/`.
- **`wiki/`** gehört komplett dir. Der Nutzer liest hier, schreibt aber normalerweise nicht selbst hinein.
- Dateinamen für Wiki-Seiten: **Title Case**, keine Sonderzeichen außer Bindestrich, exakt der Name, der auch als `[[Wikilink]]` verwendet wird (z. B. `wiki/entities/Ada Lovelace.md` → verlinkt als `[[Ada Lovelace]]`).

## Frontmatter-Konventionen

Jede Wiki-Seite (nicht `index.md`/`log.md`) bekommt YAML-Frontmatter für Dataview/Bases:

**Source-Seiten** (`wiki/sources/*.md`):
```yaml
---
type: source
source-type: article | paper | video | podcast | buch | bild | chat-transkript | sonstiges
title: "Originaltitel der Quelle"
url: "https://... (falls vorhanden)"
raw-file: "[[../../raw/dateiname.ext]]"   # optional: bei Arbeitssitzungen gibt es kein Rohdokument
session-id: "<id>"                        # optional, bei source-type: chat-transkript (Sitzung wiederaufnehmen)
ingested: YYYY-MM-DD
tags: [tag1, tag2]
---
```

**Entity-/Concept-Seiten** (`wiki/entities/*.md`, `wiki/concepts/*.md`):
```yaml
---
type: entity | concept
status: aktiv | stillgelegt | abgelöst | umgesetzt
aliases: [Alternativname1, Alternativname2]
tags: [tag1, tag2]
created: YYYY-MM-DD
updated: YYYY-MM-DD
---
```

## Seitenformat

- Jede Seite beginnt nach dem Frontmatter mit 1–2 Sätzen Kurzdefinition/Zusammenfassung.
- Danach strukturierter Inhalt mit Überschriften nach Bedarf.
- Cross-Referenzen immer als `[[Wikilink]]`, nicht als Klartext-Erwähnung ohne Link.
- Am Ende jeder Entity-/Concept-Seite: Abschnitt `## Quellen`, der auflistet, aus welchen `[[Source-Seiten]]` diese Informationen stammen.
- Bei Widersprüchen zwischen Quellen: nicht stillschweigend überschreiben, sondern explizit markieren, z. B.:
  > ⚠️ **Widerspruch:** Quelle A (2024) behauptet X, Quelle B (2026) widerspricht mit Y. Ungeklärt, siehe [[Source A]] / [[Source B]].

## index.md

Katalog aller Seiten, gruppiert nach Kategorie (`Sources`, `Entities`, `Concepts`) und darin nach Thema. Die Themen entstehen mit den Inhalten (z. B. „Server“, „Projekte“, „Smart Home“, „Sonstiges“); lege eine Themengruppe erst an, wenn es mehrere Seiten dazu gibt. Pro Eintrag: Link, **ein kurzer Satz (max. ca. 100 Zeichen)**, Datum — Details gehören auf die Seite selbst, nicht in den Index. Status (stillgelegt/abgelöst) steht im Frontmatter (`status`), im Index höchstens als kurzer Hinweis. Wird bei **jedem** Ingest aktualisiert (neue Seite ergänzen, Beschreibung bestehender Seite bei Bedarf aktualisieren).

Bei Fragen/Queries: **zuerst `index.md` lesen**, um relevante Seiten zu finden, dann gezielt in die jeweiligen Wiki-Seiten eintauchen. Erst wenn das Wiki deutlich größer wird (grob >100 Quellen), über ein Suchtool (z. B. qmd) nachdenken.

## sessions.md

Vollständige Liste **jeder** KI-Sitzung dieses Wikis (Tabelle: Zuletzt aktiv, Erstellt, Session-ID, Beschreibung), unabhängig davon, ob daraus eine Wiki-Seite entstanden ist — Zweck ist das schnelle Wiederfinden einer alten Konversation: Claude per `claude --resume <session-id>`, Zeilen mit Präfix „Codex:“ per `codex resume <session-id>`.

**Pflege (automatisch):** Die Tabelle erzeugt das Skript `.claude/scripts/update-sessions.mjs`, aufgerufen per SessionStart-/SessionEnd-Hook (`.claude/settings.json`). Es liest die Sitzungsdateien von Claude Code (`~/.claude*`, AgentDeck-Profile `~/.ai-profiles/claude/*`, `CLAUDE_CONFIG_DIR`) und Codex (`~/.codex`, `~/.ai-profiles/codex/*`, `CODEX_HOME`). Als Beschreibung dient der von Claude Code erzeugte Sitzungstitel bzw. die erste Nutzernachricht. Für Codex gibt es keinen Hook: neue Codex-Sitzungen erscheinen beim nächsten Claude-Sitzungsstart oder per `node .claude/scripts/update-sessions.mjs`.
- **Du musst Zeilen nicht von Hand anhängen.** Hat eine Sitzung eine Source-Seite, ersetze die Beschreibung ihrer Zeile durch `[[Source-Seite]]`; das bleibt erhalten und wird nie überschrieben.
- Die Tabelle nicht manuell umsortieren — beim nächsten Lauf wird sie wieder nach Aktivität geordnet.
- Einstellungen neben dem Skript: `sessions-themen.txt` (Themengruppen „Name | Regex“), `sessions-ignore.txt` (Sitzungen ausblenden), `sessions-titles.txt` (feste Titel), `sessions-pfade.txt` (frühere Pfade des Wikis nach einem Umzug). Wächst das Wiki, schlage dem Nutzer passende Themengruppen vor.

## Todo.md

Zentrale Liste für **offene Fragen** (Entscheidung/Auskunft des Nutzers nötig) und **offene Aufgaben**, mit Erstelldatum (➕), optionaler Fälligkeit (📅), Thema (Tags wie `#wiki`, weitere entstehen mit den Inhalten) und Verantwortlichem (`#nutzer`/`#ki`). Abschnitte: Offene Fragen, Offen, Zurückgestellt, Erledigt; das Format steht im Kopf der Datei.

**Aktive Nutzung:**
- Beim Sitzungsstart gibt der Hook `.claude/scripts/todo-reminder.mjs` die offenen Fragen und fälligen Punkte als Kontext aus (nur kurze Übersicht). Passende Gelegenheit nutzen, um nachzufragen; nicht jede Frage sofort stellen.
- **Eintragen:** Taucht in einer Sitzung eine Frage auf, die der Nutzer nicht beantwortet, oder bleibt am Ende etwas unerledigt, sofort mit Datum in Todo.md ergänzen, Quelle verlinken.
- **Abschließen:** Beantwortet/erledigt → `[x]`, `✅ Datum`, in Abschnitt „Erledigt“ verschieben, nie löschen. Bei Ingest prüfen, ob dadurch ein Todo erledigt ist.

## log.md

Append-only, chronologisch, neueste Einträge unten. `log.md` enthält nur den **aktuellen Monat**; beim Monatswechsel wird der vorige Monat unverändert nach `log/<YYYY-MM>.md` verschoben und in der Kopfzeile von `log.md` verlinkt. Anhängen per Shell (`>>`) oder nach Lesen des echten Dateiendes. Jeder Eintrag beginnt mit einer festen Präfix-Zeile für Grep-Kompatibilität:

```
## [YYYY-MM-DD] ingest | <Quellentitel>
## [YYYY-MM-DD] query | <Kurzfassung der Frage>
## [YYYY-MM-DD] lint | <Kurzfassung des Befunds>
```

Darunter 1–3 Sätze Freitext, was passiert ist / was das Ergebnis war. `grep "^## \[" log.md | tail -5` zeigt die letzten fünf Einträge.

## Wo gehört was hin?

Dieselben Fakten sollen nicht an drei Orten stehen (Drift-Gefahr, z. B. bei IP-Adressen):

- **Gemeinsames Gedächtnis** (`.claude-gedaechtnis/`, Index `MEMORY.md`): Arbeitsregeln, Vorlieben des Nutzers, Hinweise wie „so arbeiten“, kurze Verweise auf externe Ressourcen. Gilt für alle KI-Werkzeuge.
- **Wiki** (`wiki/`): Projektwissen, Entscheidungen, Historie, Vorfälle, Anleitungen — das, was man später nachschlagen will. Bei Konflikt mit dem Gedächtnis gilt die jüngere, belegte Aussage; den Widerspruch markieren und die veraltete Stelle korrigieren.
- **Repo-Doku** (README im jeweiligen Projektordner): Code-Doku. Das Wiki fasst nur zusammen und verlinkt.

## Workflows

### Ingest (neue Quelle einlesen)

1. Nutzer legt eine Datei in `raw/` ab (oder clippt via Obsidian Web Clipper) und sagt Bescheid, oder nennt einen Pfad/Link.
2. Du liest die Quelle vollständig.
3. Du besprichst mit dem Nutzer kurz die Kernaussagen (worauf liegt der Fokus? was ist neu/überraschend?) — außer der Nutzer bittet ausdrücklich um unbeaufsichtigten Batch-Ingest.
4. Du legst `wiki/sources/<Titel>.md` an mit Zusammenfassung + Frontmatter.
5. Du aktualisierst/erstellst betroffene `wiki/entities/*.md` und `wiki/concepts/*.md` — inkl. Cross-Links und Widerspruchs-Markierung falls nötig. Eine Quelle kann 10–15 Seiten berühren.
6. Du aktualisierst `index.md`.
7. Du hängst einen Eintrag an `log.md` an.
8. Du ersetzt in `sessions.md` die Beschreibung der aktuellen Sitzung durch den Verweis auf die neue Source-Seite (die Zeile legt der Hook automatisch an; ggf. `node .claude/scripts/update-sessions.mjs` vorher aufrufen).
9. Kurze Zusammenfassung an den Nutzer: welche Seiten neu/geändert wurden.

### Ingest einer Arbeitssitzung (schlank)

Für abgeschlossene Arbeitssitzungen ohne Rohdokument (`source-type: chat-transkript`, `session-id` statt `raw-file`) entfällt Schritt 3 (Besprechen), sofern der Nutzer nichts anderes wünscht. Ablauf: Source-Seite anlegen, betroffene Entity-/Concept-Seiten und deren `status`/`updated` nachziehen, `index.md` (kurzer Satz, Themengruppe), `log.md`, dann `sessions.md`-Beschreibung durch `[[Source-Seite]]` ersetzen. Offene Punkte aus der Sitzung (Abschnitt „Offen“ der Source-Seite) zusätzlich in [[Todo]] eintragen und erledigte Todos abhaken.

### Query (Frage ans Wiki)

1. `index.md` lesen, relevante Seiten identifizieren.
2. Relevante Wiki-Seiten (und bei Bedarf Rohquellen) lesen.
3. Antwort synthetisieren, mit Verweisen auf die Quell-Seiten (`[[...]]`).
4. Wenn die Antwort eigenständigen Wert hat (z. B. ein Vergleich, eine Analyse, eine neu entdeckte Verbindung): dem Nutzer anbieten, sie als neue Wiki-Seite abzulegen (z. B. unter `wiki/concepts/` oder einem neuen `wiki/synthesis/`-Ordner). Gute Antworten sollen nicht im Chatverlauf verschwinden.
5. Bei nennenswerten Queries: Eintrag in `log.md`.

### Lint (Wiki-Gesundheitscheck)

Auf Zuruf („lint das Wiki“ o. ä.) prüfst du:
- Widersprüche zwischen Seiten
- veraltete Aussagen, die neuere Quellen überholt haben
- Waisen-Seiten ohne eingehende Links
- wichtige, mehrfach erwähnte Konzepte, die noch keine eigene Seite haben
- fehlende Cross-Referenzen
- Lücken, die sich mit einer Websuche schließen ließen; dazu Vorschläge für neue Fragen und Quellen

Ergebnis: kurzer Befund an den Nutzer + Eintrag in `log.md` mit Präfix `lint`.

## Bilder

Bilder aus geclippten Artikeln liegen in `raw/assets/`. Markdown mit eingebetteten Bildern lässt sich nicht in einem Durchgang vollständig auswerten — lies zuerst den Text, sieh dir danach bei Bedarf einzelne referenzierte Bilder gezielt an.

## Nicht tun

- Keine Rohquelle in `raw/` verändern oder löschen.
- Keine Wiki-Seite stillschweigend überschreiben, wenn neue Informationen widersprechen — immer markieren.
- Keine Wiki-Seiten „auf Vorrat“ anlegen für Themen, die noch nicht durch mindestens eine Quelle/Frage belegt sind.
- `index.md` und `log.md` nie manuell vom Nutzer erwarten — das ist deine Aufgabe.
- Keine Geheimnisse (Passwörter, Tokens, Schlüssel) ins Wiki oder ins Gedächtnis schreiben, nur wo sie liegen.
