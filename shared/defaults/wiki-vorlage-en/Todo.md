# Todo

Central list for open items and open questions. Actively maintained: at **session start** a hook shows the open questions and due items (`.claude/scripts/todo-reminder.mjs`). The AI enters open questions and loose ends from sessions here as soon as they come up.

## Format

`- [ ] **Title** #topic ➕ created 📅 due (optional) — short description, reference [[Source]]`

- **Open questions:** needs a decision or information from the user.
- **Open:** concrete task (user or AI), `#user` or `#ai` in the tag, whoever is on it.
- **Deferred:** deliberately not now, with a reason.
- **Done:** `[x]`, with `✅ date`; move the item there, delete nothing.
- **Dropped:** `[-]`, with `❌ date`; also file under Done (no longer relevant, not implemented).
- Date format `YYYY-MM-DD`. Topic tags emerge with the content (e.g. `#wiki`, `#server`, `#project-name`).
- Compatible with the Obsidian Tasks syntax (➕ 📅 ✅), in case the plugin is used later.

## Open questions

## Open

- [ ] **Ingest the first source** #wiki #user ➕ {{date}} — put a file into `raw/` (or save an article with the Obsidian Web Clipper) and ask the AI to ingest it; see "Getting started" in [[CLAUDE|CLAUDE.md]].

## Deferred

## Done
