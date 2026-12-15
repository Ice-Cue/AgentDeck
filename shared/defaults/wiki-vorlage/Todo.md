# Todo

Zentrale Liste für offene Punkte und offene Fragen. Wird aktiv gepflegt: Beim **Sitzungsstart** zeigt ein Hook die offenen Fragen und fälligen Punkte (`.claude/scripts/todo-reminder.mjs`). Die KI trägt offene Fragen und unerledigte Enden aus Sitzungen hier ein, sobald sie auftauchen.

## Format

`- [ ] **Titel** #thema ➕ erstellt 📅 fällig (optional) — Kurzbeschreibung, Verweis [[Quelle]]`

- **Offene Fragen:** braucht eine Entscheidung oder Auskunft des Nutzers.
- **Offen:** konkrete Aufgabe (Nutzer oder KI), `#nutzer` oder `#ki` im Tag, wer dran ist.
- **Zurückgestellt:** bewusst nicht jetzt, mit Grund.
- **Erledigt:** `[x]`, mit `✅ Datum`; Punkt dorthin verschieben, nichts löschen.
- **Verworfen:** `[-]`, mit `❌ Datum`; ebenfalls unter Erledigt ablegen (nicht mehr relevant, ohne Umsetzung).
- Datumsformat `YYYY-MM-DD`. Themen-Tags entstehen mit den Inhalten (z. B. `#wiki`, `#server`, `#projekt-name`).
- Kompatibel zur Tasks-Syntax von Obsidian (➕ 📅 ✅), falls das Plugin später genutzt wird.

## Offene Fragen

## Offen

- [ ] **Erste Quelle einlesen** #wiki #nutzer ➕ {{date}} — eine Datei nach `raw/` legen (oder einen Artikel per Obsidian Web Clipper speichern) und die KI bitten, sie einzulesen; siehe „Erste Schritte“ in [[CLAUDE|CLAUDE.md]].

## Zurückgestellt

## Erledigt
