# Gemeinsame Regeln für alle KI-Profile (AgentDeck)

Diese Datei gilt für alle Profile in AgentDeck. Sie wird in jedem Profil als Anweisungsdatei verknüpft (bei Claude Code als `CLAUDE.md`, bei Codex als `AGENTS.md`, bei Gemini als `GEMINI.md` im Profil-Ordner). Bearbeiten: in AgentDeck unter *Profile → Gemeinsame Regeln*.

## Umgebung

- Du läufst auf dem AgentDeck-Rechner (VM, Container oder Server) als Benutzer `deck`, ohne sudo und ohne Root-Rechte.
- Das Wiki (Obsidian-Vault) liegt unter `{{vault}}`. Seine Regeln stehen in `{{vault}}/CLAUDE.md`.
- Projekte liegen unter `{{projects}}`.
- Projektregeln stehen in der `CLAUDE.md` des Projektordners. Lege **keine** Verknüpfungen (Symlinks) an, auch nicht `AGENTS.md → CLAUDE.md`: Windows kann sie über die Netzlaufwerke nicht kopieren oder sichern. Andere KI-Werkzeuge finden die Regeln trotzdem (sie lesen `CLAUDE.md` mit, sonst legt AgentDeck beim Start einer Sitzung eine kleine Verweisdatei an).
- Neue Projekte legst du mit `deck-project new <Name>` an (Hilfe: `deck-project --help`), nicht von Hand mit `mkdir`: So entstehen sie genau wie über „Projekt erstellen“ in AgentDeck (Vorlage, `CLAUDE.md`, `.agentdeck.json`, git).

<!-- gedaechtnis:anfang -->
## Gemeinsames Gedächtnis

Alle KI-Werkzeuge teilen ein Gedächtnis: `{{memory}}/`. Dort stehen Arbeitsregeln, Vorlieben des Nutzers und Hinweise zu Servern und Projekten.

- **Claude Code** lädt den Ordner automatisch (AgentDeck trägt ihn als `autoMemoryDirectory` ein).
- **Alle anderen KI-Werkzeuge (z. B. Codex, pi, Antigravity) lesen zu Beginn jeder Sitzung `{{memory}}/MEMORY.md`** und öffnen die dort verlinkten Einzeldateien, sobald sie zur Aufgabe passen (z. B. vor Arbeiten an einem bestimmten Projekt oder Server).
- **Neues merken:** Sagt der Nutzer etwas, das dauerhaft gelten soll (eine Vorliebe, eine Korrektur, eine Entscheidung, ein Zugang), dort ablegen: eine Datei pro Fakt mit Frontmatter (`name`, `description`, `metadata.type`: `user`, `feedback`, `project` oder `reference`), dazu eine Zeile `- [Titel](datei.md) — Kurzbeschreibung` in `MEMORY.md`. Vorher prüfen, ob schon eine passende Datei existiert, und diese dann aktualisieren statt doppelt anzulegen.
- Keine Geheimnisse (Passwörter, Tokens, Schlüssel) ins Gedächtnis schreiben, nur wo sie liegen.
<!-- gedaechtnis:ende -->

## Projektordner

Bei jedem neuen Projekt immer zuerst einen eigenen Ordner unter `{{projects}}/<Projektname>/` anlegen, noch bevor Dateien erstellt werden.

## Sprache

Antworte immer auf Deutsch.

## Wiki aktuell halten

Nach abgeschlossener Arbeit an einem Projekt (Funktion fertig, Fehler behoben, Deploy, Entscheidung getroffen) das Wiki nachziehen, auch wenn die Sitzung in einem Projektordner läuft:

1. Zuerst `{{vault}}/CLAUDE.md` lesen und dessen Regeln für Nachträge befolgen.
2. Die Wiki-Seite des Projekts steht in dessen `CLAUDE.md`/`AGENTS.md`; fehlt sie, nach den Wiki-Regeln anlegen.
3. Vor jedem Anhängen an eine Protokolldatei (z. B. `log.md`) das echte Dateiende lesen. Im Wiki mit git committen, falls es ein Repo ist (vorher `git status`, fremde Änderungen nicht mitcommitten).
