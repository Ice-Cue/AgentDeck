[English](../en/10-wiki-and-memory.md) | [Deutsch](../de/10-wiki-and-memory.md)

[← Back to the overview](README.md)

# 10 – Wiki and memory

AgentDeck comes with a wiki that the AI maintains for you. You collect sources, ask questions and set the direction. The AI reads, summarizes, links and keeps everything up to date. On top of that there is a **shared memory** that all AI tools share. This chapter explains how the wiki is structured, the **Wiki** panel, the git backup and the related settings.

## The idea: an LLM wiki

The wiki follows Andrej Karpathy's "LLM Wiki" pattern. Instead of searching your raw documents again for every question, the AI builds a **persistent, linked Markdown wiki** and keeps it up to date. It reads new sources once and distributes the knowledge to the right pages: adding cross-references, flagging contradictions, updating summaries.

There are three ways of working:

- **Ingest**: read in a source.
- **Query**: ask the wiki a question. If the answer has value of its own, the AI suggests filing it as a new page.
- **Lint**: health check. The AI looks for contradictions, outdated statements, pages without incoming links, missing cross-references and terms without their own page.

You can read the wiki directly in AgentDeck (explorer, preview, **Wiki** panel) or in **Obsidian** via the network drive (see [Obsidian and network drive](#obsidian-and-network-drive)).

## The wiki template

On a **new installation**, AgentDeck creates a ready-made wiki in the vault folder once at the first start (default `/home/deck/vault`). Depending on the language of the installation, the English or the German template is used. Afterwards the folder is a git repository with a first commit.

You set the name of the wiki during installation (see [Installation](02-installation.md)). It appears as the heading of `CLAUDE.md` and in `.claude/wiki.json`.

> **Note:** Updates never create anything in the wiki, and an existing wiki is never changed. The template only applies if the vault folder is empty on a new installation, and only once. You can turn it off with `wiki.createTemplate` (see [Settings](#settings-in-the-wiki-group)).

### Structure

```
<Wiki>/
├── CLAUDE.md              schema: all the rules by which the AI maintains the wiki
├── index.md               catalog of all wiki pages, one short sentence per page
├── log.md                 log of the current month (append only)
├── log/                   monthly archives of the log
├── Todo.md                open questions and tasks
├── sessions.md            all AI sessions of this wiki (generated automatically)
├── Wiki Overview.base     Obsidian base: pages by status (German template: Wiki-Übersicht.base)
├── raw/                   raw sources, never changed
│   └── assets/            images and attachments from sources
├── wiki/                  belongs to the AI: everything it writes
│   ├── sources/           one page per ingested source
│   ├── entities/          people, places, things, projects, devices
│   └── concepts/          topics, ideas, how-tos
├── .claude-gedaechtnis/   shared memory of all AI tools (MEMORY.md)
├── .claude/               hooks (settings.json), scripts (scripts/), name of the wiki (wiki.json)
├── .obsidian/app.json     attachments go to raw/assets
└── .gitignore
```

The most important files:

- **`CLAUDE.md` (schema)**: the heart of the wiki. It defines how the AI works: language, who owns which folder, file names (Title Case, equal to the `[[Wikilink]]`), the frontmatter of every page, the page format, how contradictions are flagged and the workflows. You can extend the schema together with the AI.
- **`index.md`**: catalog of all pages, grouped by category and topic. The AI reads it first when answering questions.
- **`log.md`**: the wiki's timeline. Every entry starts with `## [YYYY-MM-DD] ingest | …` (or `query`, `lint`). When the month changes, the old month moves to `log/`.
- **`Todo.md`**: sections **Open questions** (need your decision), **Open**, **Deferred**, **Done**. Format: `- [ ] **Title** #topic ➕ created 📅 due — description [[Source]]`, with `#user`/`#ai` for "who is on it". Completed items are checked off and moved, never deleted.
- **`sessions.md`**: every AI session that ran in the wiki (Claude Code, Codex, pi, Antigravity), with date, session ID and title. This way you find an old conversation again, e.g. with `claude --resume <id>` or `codex resume <id>`.

### Hooks in the wiki

The template includes hooks for Claude Code in `.claude/settings.json`. They run when a Claude session in the wiki starts or ends:

- **`update-sessions.mjs`** (at session start and end) regenerates `sessions.md`, sorted by last activity. If a session has its own wiki page, the AI replaces the description with the link; that is kept. Adjustable via text files next to the script in `.claude/scripts/`: `sessions-themen.txt` (topic groups), `sessions-ignore.txt` (hide sessions), `sessions-titles.txt` (fixed titles), `sessions-pfade.txt` (former paths of the wiki after a move).
- **`todo-reminder.mjs`** (at session start) gives the AI a short overview of the open questions and due items from `Todo.md`.

There is no such hook for Codex; new Codex sessions appear in `sessions.md` at the next Claude session start.

> **Tip:** Have you been using AgentDeck for a while and want the template afterwards? Copy the content of `shared/defaults/wiki-vorlage-en/` (on the VM under `/opt/agentdeck/app/shared/defaults/`) into the empty vault yourself and replace `{{name}}` and `{{date}}`.

## Using the wiki for the first time

1. In the wiki panel, click the book icon **Start wiki session …** (or use **Wiki session …** in the command palette).
2. Choose a profile and click **Start**. The session starts directly in the vault.
3. As long as `wiki/` is still empty, the AI briefly explains the principle according to the schema, asks what the wiki should be about and guides you step by step through the first ingest.
4. `Todo.md` already contains the first item for this: **Ingest the first source**.

## Step by step: adding a source to the wiki (ingest)

1. Put the source into the `raw/` folder, e.g. by uploading it in the explorer, via the network drive (`W:\raw`) or with the Obsidian Web Clipper. You can also simply give the AI a path or link.
2. Start a **wiki session** (see above) or use a running one.
3. Tell the AI, for example: "Ingest `raw/<file>`."
4. The AI reads the source completely and briefly discusses the key points with you: where is the focus, what is new? If you explicitly want an unattended batch ingest, this step is skipped.
5. The AI creates `wiki/sources/<Title>.md` with a summary and frontmatter.
6. It updates or creates the affected pages under `wiki/entities/` and `wiki/concepts/`, with cross-references and flagged contradictions. One source can touch 10–15 pages.
7. It adds everything to `index.md` and appends an entry to `log.md`.
8. In `sessions.md` it replaces the description of the current session with the link to the new source page.
9. Finally it tells you which pages are new and which have changed.
10. Check the changes in the wiki panel under **Session changes** and accept them or reset individual ones (see [Accepting or resetting changes](#accepting-or-resetting-the-changes-of-an-ai-session)).

## Step by step: having the wiki updated after your work is done

A completed work session, e.g. on a project, also goes into the wiki. The template calls this "ingest of a work session": there is no raw document, and the discussion step is skipped unless you want it.

1. Start your project session with **Include wiki** turned on (see [Including the wiki in sessions](#including-the-wiki-in-sessions)) so that the AI may write to the wiki.
2. When the work is done (feature finished, bug fixed, decision made), ask the AI: "Update the wiki."
3. The AI creates a source page for the session (`source-type: chat-transcript`, with `session-id` instead of `raw-file`).
4. It updates the affected pages, e.g. the project page under `wiki/entities/`, including `status` and `updated`.
5. It adds to `index.md` and `log.md` and replaces the description in `sessions.md` with the link to the source page.
6. It enters open items from the session in `Todo.md` and checks off completed ones there.
7. Check the result in the wiki panel under **Session changes**.

> **Tip:** So you don't forget, there is the **Wiki reminder after commits** (`ai.wikiReminder`, on by default). For this, AgentDeck adds a stop hook to Claude profiles. If something was committed in a project session but the project's wiki page has not changed since, it reminds Claude once per commit state to update the wiki (or to say briefly why it is not due yet). The hook finds the project's wiki page via the field `wikiPage` in `.agentdeck.json`, via a line such as `Wiki: [[Name]]` in the project's `CLAUDE.md`, or via a page with the folder name.

## The Wiki panel

Open the panel via **Wiki** in the activity bar. At the top there are four tabs and two buttons: the magnifier **Search in wiki** and the book **Start wiki session …**.

While an AI session with wiki access is running, the panel shows the notice **AI is working here – please do not edit via Windows:** with links to the sessions. The header then shows **AI in wiki**.

### Overview

- **Quick access**: buttons for important files (setting `wiki.quickLinks`). If a file is missing, its button is grayed out.
- **Due**: items from `Todo.md` whose due date (📅) is today or earlier.
- **Open questions for you (n)**: the "Open questions" section of `Todo.md`, with a "since" date.
- **Open items (n)**: expandable, the "Open" section with topic tags.
- **Last changed**: the most recently changed notes (number via `wiki.recentCount`).
- **Latest log entries**: the newest entries from `log.md`.

Clicking an item opens the file at the matching line. The overview reloads every 30 seconds, or immediately with the arrow icon.

### Session changes

Here you see, per AI session, what has changed in the wiki since it started. Details in the next section.

### History

The latest commits of the vault (number via `wiki.historyCount`) with time, author, number of files and commit ID. Use **Filter …** to search by subject or author. Clicking a commit expands its files; clicking a file shows the change as a diff.

### Backups

Snapshots of the whole wiki: back up now, compare with today, restore, and copies in other places. See [Backups of the whole wiki](#backups-of-the-whole-wiki).

### Search

The magnifier in the wiki panel or the command **Search in wiki** opens the full-text search.

1. Enter a search term and press Enter.
2. Optional: switch the **Root folder**, enter a **Subfolder (optional)** and a file filter (**Files, e.g. \*.md**).
3. Optional: turn on **Match case**, **Whole word** or **Regular expression**.
4. Matches are grouped by file. A click opens the file in the editor at that line.

The search stops after `files.searchMaxResults` matching lines (default 500, under **Settings → Files, editor & preview**).

## Pre-session backup and git

The vault is a git repository. That way every change made by an AI stays traceable and can be undone individually.

Before every **session with wiki access**, AgentDeck backs up unsaved changes in the vault, e.g. from Obsidian. A session with wiki access is a wiki session, a session with a folder inside the vault, and a session with **Include wiki**.

1. You start such a session.
2. If there are unsaved changes, the dialog **Unsaved changes in the wiki** appears with the list of files.
3. **Save and start** creates the commit "Manuelle Änderung – <date>" and starts the session. **Cancel** starts nothing.
4. AgentDeck records the state at the start (initial state). Afterwards the wiki panel shows exactly the changes of this session.

Files that tools write themselves (setting `wiki.autoFiles`, default `sessions.md`) do not trigger the dialog. If only they have changed, AgentDeck backs them up silently with the commit "Automatisch aktualisiert – …".

> **Note:** Without a git repository in the vault there is neither a pre-session backup nor session changes. The template creates the repository automatically.

## Backups of the whole wiki

In addition to git, AgentDeck backs up the whole wiki including its history to a separate folder, once a day by default. This also helps if the wiki folder or its git history was damaged or deleted. Unchanged files share their space with the previous backup; if nothing has changed, no new one is created.

In the wiki panel under **Backups** or in the settings under **Projects & wiki → Wiki backups**:

- **Back up now** creates a backup right away. Backups made by hand stay until you delete them.
- Clicking a backup shows what is different today: **missing today**, **different today**, **new since then**. You can download or **restore** single files there.
- **Reset the whole wiki to this state** backs up today's state first. The git history is kept, and the reset appears in it as its own commit. It is blocked while an AI session is running in the wiki.
- Each backup shows how much space deleting it frees, with the space of all backups above. If you delete one, the others stay complete; shared files then count towards the remaining one.
- **Download** gives you the whole backup as `.tar.gz`, e.g. for a copy on another computer.

> **Note:** The backups are on the same computer (default: `wiki-sicherungen` in AgentDeck's data folder). Only a copy elsewhere protects against a disk failure (see below). On drives without hard links (e.g. network drives) every backup needs the full space.

### Copies in other places

Under **Copies in other places** AgentDeck automatically uploads every new backup to your own storage: **WebDAV** (e.g. Nextcloud), **SFTP** (e.g. Hetzner Storage Box) or **S3** (e.g. Hetzner, Backblaze, MinIO).

1. **Add destination**, choose the type and enter the credentials. For SFTP, AgentDeck shows the server's fingerprint; compare it with the one published by your provider.
2. AgentDeck checks the connection and sets up the backup. The first time it downloads the programs **restic** and **rclone** (about 45 MB, with checksum).
3. **Write down the backup password** and keep it outside this computer. Without the password nobody can open the copy.

**Google Drive, Dropbox and OneDrive** work as well. Instead of entering credentials you sign in using the browser:

1. For Google, first create your own **client ID** (free, the steps are in the form). rclone's shared ID is being retired in 2026. Publish the app, otherwise the sign-in expires every week. Dropbox and OneDrive do not need this.
2. **Get the sign-in link**, open it and sign in with the provider.
3. The browser then shows a page that does not load. Copy its address and paste it into AgentDeck.

With Google, AgentDeck only sees files it created itself. Keep the client ID and client secret together with the backup password: with a different ID it cannot find the backups again. If a sign-in expires, use **Sign in again** at the destination.

- Everything is encrypted before uploading, so you do not see individual notes at the destination. Only new data is transferred.
- The destination keeps 14 daily, 8 weekly and 12 monthly states. Once a week AgentDeck cleans up there and checks the copy.
- If an upload fails, the reason is shown at the destination; AgentDeck retries every hour. After three failures you get a push notification, if set up.
- **Fetch a backup from there** adds a state to the list above. From there you restore single files or the whole wiki.
- **Computer failed?** Reinstall AgentDeck, add the same destination and enter the backup password under **There is already a backup of mine there**. It also works directly with restic, without AgentDeck.
- Changing credentials: remove the destination and add it again with the backup password. The copies stay in place.

## Accepting or resetting the changes of an AI session

1. Open the wiki panel and switch to the **Session changes** tab.
2. Choose the session at the top. Running sessions have a dot (●). Below it you see the initial state, the pre-backup if there was one, and whether the session is still running.
3. The list shows every changed file as **new**, **changed** or **deleted**. The label **open** means: not committed yet.
4. Click a file (or the **Show changes** icon) to see the diff.
5. Decide per file or for everything:
   - **Accept** or **Accept all** commits pending changes and hides the file.
   - **Reset** or **Reset all** restores the state from the session start after a confirmation and records that as a commit. Everything stays traceable via the history.

> **Note:** Changes you made yourself during the session appear here too.

## Including the wiki in sessions

Even when you work in a project, the AI can still write to the wiki:

1. Start a new AI session (see [AI sessions](04-ai-sessions.md)).
2. Choose a profile and a **Folder**.
3. Turn on **Include wiki** and click **Start**.

AgentDeck then passes the vault as an additional folder (for Claude Code `--add-dir`). Tools without an additional folder option but with extra instructions (e.g. pi) get a note about the wiki folder and its `CLAUDE.md` instead. If a provider supports neither, the switch reads **Include wiki (this provider has no extra folder option)** and the wiki is not included.

> **Tip:** On the profile you can turn on **Include wiki by default** (see [Profiles and providers](05-profiles-and-providers.md)). If the session starts inside the vault anyway, the switch is grayed out.

## Shared memory (MEMORY.md)

All profiles and tools (Claude Code, Codex, pi, Antigravity) share one memory. It holds working rules, your preferences and short references, i.e. whatever should apply in every session. Project knowledge and decisions, on the other hand, belong in the wiki.

- By default the folder is `<vault>/.claude-gedaechtnis`. That makes it part of the wiki, and it is backed up with git.
- The index is `MEMORY.md`: one file with frontmatter per fact, plus one line here: `- [Title](file.md) — short description`.
- AgentDeck creates the folder and `MEMORY.md` when a session starts, if they are missing.
- Claude Code gets the folder as `autoMemoryDirectory` and loads it automatically. According to the shared rules, the other tools read `MEMORY.md` at the start and may write there; AgentDeck passes them the folder as an additional folder if it is not already inside the start folder.

Settings under **Settings → AI sessions**, section **Memory and rules**:

| Setting | Key | Default | Effect |
|---|---|---|---|
| Shared memory for all AI tools | `ai.sharedMemory` | on | Off = every tool keeps its own memory. |
| Shared memory folder | `ai.claudeMemoryDir` | empty | Empty = `<vault>/.claude-gedaechtnis`. |
| Wiki reminder after commits (Claude Code) | `ai.wikiReminder` | on | Stop hook that reminds about the wiki after commits. Off = the entry is removed on the next start. |

## Obsidian and network drive

With the Samba shares, the vault appears on Windows as a drive, usually `W:` (setup see [Network drives and SSH](09-network-drives-and-ssh.md)).

1. Map the network drive `W:` to the share `\\<VM-IP>\wiki`.
2. In Obsidian, open the folder `W:\` as a vault.
3. Watch the AI create pages (graph view, backlinks).

> **Tip:** The Obsidian Web Clipper saves web articles as Markdown directly into `raw/`; thanks to the template, images go to `raw/assets/`. The plugins *Dataview* and *Bases* evaluate the frontmatter; the file `Wiki Overview.base` shows the pages by status.

> **Note:** Do not edit the wiki via Windows while an AI session is working in it. The editor in AgentDeck detects conflicts; Obsidian and other Windows programs do not. Watch for the **AI in wiki** notice in the header.

The drive letter for "Copy Windows path" and clickable Windows paths in the terminal is adjustable: **Settings → Files, editor & preview**, section **Windows drive letters**, **Windows drive for the wiki** (`files.windowsDriveWiki`, default `W:`).

## Settings in the Wiki group

**Settings → Projects & wiki → Wiki**

| Setting | Key | Default | Effect |
|---|---|---|---|
| Create empty wiki from template | `wiki.createTemplate` | on | Only on a new installation: if the vault folder is empty at the first start, AgentDeck creates the ready-made wiki once. |
| Backup before sessions with wiki access | `wiki.backupBeforeSession` | on | Backs up unsaved changes before the session as the commit "Manuelle Änderung – <date>". |
| Back up the wiki automatically | `wiki.snapshots` | daily | Backup of the whole wiki daily, weekly or off. |
| Automatic wiki backups to keep | `wiki.snapshotKeep` | 14 | Older automatic backups are deleted. |
| Folder for wiki backups | `wiki.snapshotDir` | (empty) | Empty = AgentDeck's data folder. |
| Automatically maintained files | `wiki.autoFiles` | `sessions.md` | Files that tools write themselves; they are backed up silently. One line per file, relative to the wiki. |
| Recently changed notes | `wiki.recentCount` | 25 | Number under "Last changed" (5–200, per device). |
| History entries | `wiki.historyCount` | 50 | Number of commits in the "History" tab (10–1000, per device). |
| Quick access | `wiki.quickLinks` | `index.md`, `log.md`, `Todo.md`, `sessions.md`, `CLAUDE.md` | Files that the wiki panel shows as buttons at the top. |

You can also find all settings in the [settings reference](14-settings-reference.md).
