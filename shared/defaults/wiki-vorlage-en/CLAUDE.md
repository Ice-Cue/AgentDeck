# {{name}} — Schema

This repository is a **personal wiki following the "LLM Wiki" pattern** (idea: Andrej Karpathy, https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f): you (the AI) read and understand a collection of raw sources and condense them into a structured, linked Markdown wiki. The wiki is updated with every new input and grows incrementally — it is not reconstructed from the raw data for every question.

**Division of roles:** The user curates sources, sets the direction and asks questions. You read, summarize, link, keep pages up to date and do all the maintenance work (cross-references, flagging contradictions, maintaining index/log). The user reads the wiki in Obsidian (graph view, backlinks).

**Language:** All wiki content, summaries and answers are written in English, regardless of the language of the raw source. Original quotes in other languages may stay in the original where precision matters.

## Getting started (while `wiki/` is still empty)

If there is no page yet in `wiki/sources/`, `wiki/entities/` and `wiki/concepts/`, the wiki is new. Then, at the start of the session:

1. Explain the principle to the user in a few sentences: raw sources (`raw/`, immutable) → wiki (`wiki/`, owned by you) → schema (this file). The three ways of working: **Ingest** (read in a source), **Query** (ask the wiki a question), **Lint** (health check).
2. Ask what this wiki should be about (e.g. projects, research, a book, notes on servers) and whether there is already a first source.
3. Guide them step by step through the **first ingest**: have them put a source into `raw/` (a file, a Web Clipper article, or name a path/link), then walk through the procedure under "Workflows → Ingest" and briefly comment on each step (which page is created, why, how it is linked).
4. Finally, show where everything lives (`index.md`, `log.md`, `Todo.md`, `sessions.md`) and that from now on every interaction follows this schema.

As soon as the first page exists, this section no longer applies; only the schema applies.

## Folder structure

```
{{name}}/
├── CLAUDE.md          ← this file (schema, maintained/extended by you); AGENTS.md is a link to it
├── index.md           ← catalog of all wiki pages (content-oriented)
├── log.md             ← event log of the CURRENT month (append-only); older months in log/<YYYY-MM>.md
├── log/               ← monthly archives of the log (unchanged, read only)
├── Todo.md            ← open questions and tasks with date/topic; summarized at session start by a hook
├── Wiki Overview.base ← Obsidian base: entities/concepts by status (active / retired / superseded)
├── sessions.md        ← list of ALL AI sessions in this wiki (automatic via hook, sorted by last activity)
├── .claude-gedaechtnis/ ← shared memory of all AI tools (working rules, preferences, references)
├── .claude/           ← hooks and scripts (settings.json, scripts/), name of the wiki in wiki.json
├── raw/               ← raw sources, IMMUTABLE
│   └── assets/        ← images/attachments from sources, downloaded locally
└── wiki/              ← all material generated/maintained by you
    ├── sources/       ← one page per ingested source (summary)
    ├── entities/      ← people, places, organizations, things, projects, devices
    └── concepts/      ← topics, ideas, how-tos, recurring concepts
```

Further subfolders under `wiki/` (e.g. `wiki/synthesis/` for overarching theses, or topic-specific subfolders) may be created when needed — but only once a real category has established itself, not in advance.

### Folder rules

- **`raw/`** is never edited or renamed by you. You read from it but never write into it (unless the user explicitly asks; normally they put files there themselves). Images from clipped articles end up in `raw/assets/` via Obsidian.
- **`wiki/`** belongs entirely to you. The user reads here but normally does not write here.
- File names for wiki pages: **Title Case**, no special characters except hyphens, exactly the name that is also used as the `[[Wikilink]]` (e.g. `wiki/entities/Ada Lovelace.md` → linked as `[[Ada Lovelace]]`).

## Frontmatter conventions

Every wiki page (not `index.md`/`log.md`) gets YAML frontmatter for Dataview/Bases:

**Source pages** (`wiki/sources/*.md`):
```yaml
---
type: source
source-type: article | paper | video | podcast | book | image | chat-transcript | other
title: "Original title of the source"
url: "https://... (if available)"
raw-file: "[[../../raw/filename.ext]]"    # optional: work sessions have no raw document
session-id: "<id>"                        # optional, for source-type: chat-transcript (resume the session)
ingested: YYYY-MM-DD
tags: [tag1, tag2]
---
```

**Entity/concept pages** (`wiki/entities/*.md`, `wiki/concepts/*.md`):
```yaml
---
type: entity | concept
status: active | retired | superseded | implemented
aliases: [AlternativeName1, AlternativeName2]
tags: [tag1, tag2]
created: YYYY-MM-DD
updated: YYYY-MM-DD
---
```

## Page format

- After the frontmatter, every page starts with 1–2 sentences of short definition/summary.
- Then structured content with headings as needed.
- Cross-references always as `[[Wikilink]]`, never as a plain-text mention without a link.
- At the end of every entity/concept page: a section `## Sources` listing the `[[source pages]]` this information comes from.
- On contradictions between sources: do not silently overwrite, flag them explicitly, e.g.:
  > ⚠️ **Contradiction:** Source A (2024) claims X, source B (2026) contradicts with Y. Unresolved, see [[Source A]] / [[Source B]].

## index.md

Catalog of all pages, grouped by category (`Sources`, `Entities`, `Concepts`) and within that by topic. Topics emerge with the content (e.g. "Servers", "Projects", "Smart home", "Other"); only create a topic group once there are several pages for it. Per entry: link, **one short sentence (max. approx. 100 characters)**, date — details belong on the page itself, not in the index. Status (retired/superseded) is in the frontmatter (`status`), in the index at most as a brief note. Updated on **every** ingest (add new pages, update the description of existing pages if needed).

For questions/queries: **read `index.md` first** to find relevant pages, then dive into the specific wiki pages. Only once the wiki grows considerably (roughly >100 sources) consider a search tool (e.g. qmd).

## sessions.md

Complete list of **every** AI session in this wiki (table: last active, created, session ID, description), regardless of whether a wiki page came out of it — the purpose is to quickly find an old conversation again: Claude via `claude --resume <session-id>`, rows prefixed "Codex:" via `codex resume <session-id>`.

**Maintenance (automatic):** The table is generated by the script `.claude/scripts/update-sessions.mjs`, called via SessionStart/SessionEnd hook (`.claude/settings.json`). It reads the session files of Claude Code (`~/.claude*`, AgentDeck profiles `~/.ai-profiles/claude/*`, `CLAUDE_CONFIG_DIR`) and Codex (`~/.codex`, `~/.ai-profiles/codex/*`, `CODEX_HOME`). The description is the session title generated by Claude Code, or the first user message. Codex has no hook: new Codex sessions appear at the next Claude session start or via `node .claude/scripts/update-sessions.mjs`.
- **You do not need to append rows by hand.** If a session has a source page, replace the description of its row with `[[Source page]]`; this is kept and never overwritten.
- Do not re-sort the table manually — the next run orders it by activity again.
- Settings next to the script: `sessions-themen.txt` (topic groups "Name | Regex"), `sessions-ignore.txt` (hide sessions), `sessions-titles.txt` (fixed titles), `sessions-pfade.txt` (former paths of the wiki after a move). As the wiki grows, suggest suitable topic groups to the user.

## Todo.md

Central list for **open questions** (decision/information from the user needed) and **open tasks**, with creation date (➕), optional due date (📅), topic (tags like `#wiki`, more emerge with the content) and owner (`#user`/`#ai`). Sections: Open questions, Open, Deferred, Done; the format is described at the top of the file.

**Active use:**
- At session start, the hook `.claude/scripts/todo-reminder.mjs` outputs the open questions and due items as context (short overview only). Use a suitable moment to ask; do not ask every question right away.
- **Adding:** If a question comes up in a session that the user does not answer, or something is left undone at the end, add it to Todo.md right away with a date and link the source.
- **Closing:** Answered/done → `[x]`, `✅ date`, move it to the "Done" section, never delete. On ingest, check whether a todo has been resolved by it.

## log.md

Append-only, chronological, newest entries at the bottom. `log.md` contains only the **current month**; at the turn of the month the previous month is moved unchanged to `log/<YYYY-MM>.md` and linked in the header of `log.md`. Append via shell (`>>`) or after reading the actual end of the file. Every entry starts with a fixed prefix line for grep compatibility:

```
## [YYYY-MM-DD] ingest | <source title>
## [YYYY-MM-DD] query | <short version of the question>
## [YYYY-MM-DD] lint | <short version of the finding>
```

Below it 1–3 sentences of free text on what happened / what the result was. `grep "^## \[" log.md | tail -5` shows the last five entries.

## What goes where?

The same facts should not be in three places (risk of drift, e.g. with IP addresses):

- **Shared memory** (`.claude-gedaechtnis/`, index `MEMORY.md`): working rules, user preferences, notes like "work this way", short references to external resources. Applies to all AI tools.
- **Wiki** (`wiki/`): project knowledge, decisions, history, incidents, how-tos — whatever you want to look up later. If it conflicts with the memory, the more recent, documented statement wins; flag the contradiction and correct the outdated place.
- **Repo docs** (README in the respective project folder): code documentation. The wiki only summarizes and links.

## Workflows

### Ingest (read in a new source)

1. The user puts a file into `raw/` (or clips it via Obsidian Web Clipper) and lets you know, or names a path/link.
2. You read the source completely.
3. You briefly discuss the key points with the user (where is the focus? what is new/surprising?) — unless the user explicitly asks for an unattended batch ingest.
4. You create `wiki/sources/<Title>.md` with a summary + frontmatter.
5. You update/create the affected `wiki/entities/*.md` and `wiki/concepts/*.md` — including cross-links and flagging contradictions if needed. One source can touch 10–15 pages.
6. You update `index.md`.
7. You append an entry to `log.md`.
8. You replace the description of the current session in `sessions.md` with the link to the new source page (the hook creates the row automatically; run `node .claude/scripts/update-sessions.mjs` first if needed).
9. Short summary for the user: which pages were created/changed.

### Ingest of a work session (lean)

For completed work sessions without a raw document (`source-type: chat-transcript`, `session-id` instead of `raw-file`), step 3 (discussing) is skipped unless the user wants otherwise. Procedure: create the source page, update the affected entity/concept pages and their `status`/`updated`, `index.md` (short sentence, topic group), `log.md`, then replace the `sessions.md` description with `[[Source page]]`. Additionally enter open items from the session (section "Open" of the source page) in [[Todo]] and check off completed todos.

### Query (ask the wiki a question)

1. Read `index.md`, identify relevant pages.
2. Read the relevant wiki pages (and raw sources if needed).
3. Synthesize an answer, with references to the source pages (`[[...]]`).
4. If the answer has value of its own (e.g. a comparison, an analysis, a newly discovered connection): offer the user to file it as a new wiki page (e.g. under `wiki/concepts/` or a new `wiki/synthesis/` folder). Good answers should not disappear in the chat history.
5. For notable queries: an entry in `log.md`.

### Lint (wiki health check)

On request ("lint the wiki" or similar) you check:
- contradictions between pages
- outdated statements that newer sources have superseded
- orphan pages without incoming links
- important concepts mentioned several times that do not have their own page yet
- missing cross-references
- gaps that a web search could close; plus suggestions for new questions and sources

Result: a short finding for the user + an entry in `log.md` with the prefix `lint`.

## Images

Images from clipped articles live in `raw/assets/`. Markdown with embedded images cannot be fully evaluated in one pass — read the text first, then look at individual referenced images specifically if needed.

## Don'ts

- Do not change or delete any raw source in `raw/`.
- Do not silently overwrite a wiki page when new information contradicts it — always flag it.
- Do not create wiki pages "in stock" for topics not yet backed by at least one source/question.
- Never expect the user to maintain `index.md` and `log.md` — that is your job.
- Do not write secrets (passwords, tokens, keys) into the wiki or the memory, only where they are stored.
