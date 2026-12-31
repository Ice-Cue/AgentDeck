[English](../en/04-ai-sessions.md) | [Deutsch](../de/04-ai-sessions.md)

[← Overview](README.md)

# AI sessions

An AI session is a terminal running an AI tool (Claude Code, OpenAI Codex, pi or Google Antigravity). It keeps running on the server in tmux, even when you close the browser or switch devices. This chapter shows how to start, find, stop and resume sessions, how to hand over images and files, and where rules, memory and approvals come from.

You need at least one profile first, see [Profiles and providers](05-profiles-and-providers.md).

## Contents

- [Start a new AI session](#start-a-new-ai-session)
- [Plan mode and thinking level](#plan-mode-and-thinking-level)
- [The “Sessions” panel](#the-sessions-panel)
- [Persistent and on several devices](#persistent-and-on-several-devices)
- [Rename](#rename)
- [Disconnect, stop, restart](#disconnect-stop-restart)
- [Resume a conversation](#resume-a-conversation)
- [Fork a conversation](#fork-a-conversation)
- [Hand work over to another AI](#hand-work-over-to-another-ai)
- [Attach files](#attach-files)
- [Select and copy text](#select-and-copy-text)
- [“Done” and “waiting” notices](#done-and-waiting-notices)
- [Memory and rules](#memory-and-rules)
- [Approvals in auto mode (Claude Code)](#approvals-in-auto-mode-claude-code)
- [Settings at a glance](#settings-at-a-glance)

## Start a new AI session

You can open the **New AI session** dialog in several ways:

- the lightning button (**Quick start**) on the right of the tab bar: starts your favorite AI without a dialog; right-click to change the profile
- **Ctrl+Alt+A** or **New AI session …** in the command palette
- the **New AI session** button in the **Sessions** panel or in an empty terminal panel
- in the explorer, right-click a folder: **Start AI here …** (the folder is then already filled in)
- in the **Projects** panel, on a project: **AI session in project …**
- in the **Profiles** panel, the robot icon **Start AI session** next to a profile

To start a session:

1. Open the dialog (e.g. **Ctrl+Alt+A**).
2. Under **Profile**, choose the account. It is shown as “Provider · profile name”; profiles with an API key carry “(API key)”. If the tool is not installed yet, a notice appears below.
3. Under **Folder**, choose or type the working folder. The list suggests the wiki, the project folder and all projects. It is prefilled with the profile's **Default working folder**, otherwise with the folder from the setting **Start folder for AI sessions** (`ai.defaultCwd`, default: wiki).
4. Optionally turn on **Include wiki**: the AI may then also read and write in the wiki (more in [Profiles and providers](05-profiles-and-providers.md#include-wiki)). If the folder is already inside the wiki, the switch is disabled.
5. In git projects you can turn on **Own working copy**: the session gets a separate folder with its own branch and does not get in the way of other sessions in the same project. More under [Working copies](08-projects.md#working-copies).
6. Click **Start**. The session opens in a terminal panel.

What else can happen when starting:

- **Unsaved changes in the wiki:** if the session has access to the wiki and there are changes there that are not yet saved in git, AgentDeck lists them. **Save and start** saves them as a commit “Manual change – date”; **Cancel** starts nothing. That way the wiki panel afterwards only shows what the AI changed (see [Wiki and memory](10-wiki-and-memory.md)).
- **Uncommitted git changes in the project:** if you start in a git project with uncommitted changes, a notice appears. Nothing is ever committed automatically. To turn it off: `ai.warnGitDirty`.
- **Layout template:** if the profile has a **Layout template when a session starts**, AgentDeck switches to that layout.

> **Tip:** If you would rather start in the project folder than in the wiki, set **Settings → AI sessions → Sessions → Start folder for AI sessions** to “Project folder”. The **Sessions** panel and an empty terminal then also offer a **Wiki session** button that starts directly in the wiki (also in the command palette: **Wiki session …**).

## Plan mode and thinking level

The start dialog has no fields for model, plan mode or thinking level. You set these in the tool itself:

- **Claude Code:** **Shift+Tab** switches the mode. On the phone, the extra keys bar below the terminal has a Shift+Tab key for this.
- **pi:** **Shift+Tab** cycles as in Claude Code: ask for everything → file changes allowed → plan mode → approval off → ask for everything. “Approval off” must be confirmed every time; without confirmation it goes back to “ask for everything”. `/plan` (or Ctrl+Alt+P) only turns plan mode on and off (pi may then only read, writes a numbered plan and asks before carrying it out); `/todos` shows the progress. The thinking level is on **Alt+T** (or `/thinking`). pi starts with the thinking level “high”; you save your own level in the session with **Ctrl+S**. You choose the model with `/model`.
- **Antigravity** starts with the thinking level “high”.

**pi asks before commands:** On its own, pi would run commands and change files without asking. AgentDeck therefore adds the extension “agentdeck-freigabe” to every pi profile. Reading and pure read commands (`ls`, `cat`, `git status` …) run without a question; for everything else a choice appears: **Yes**, **Yes, for this session** (e.g. every `npm test` or all file changes), **No** (the AI stops) or **No, and tell the AI what to do instead**. `/freigabe` or Shift+Tab switches the mode inside a session: ask for everything, file changes allowed, or off (off only after confirming). The default is under **Settings → AI sessions → Sessions → pi: ask before commands and file changes**. It is an aid, not a security boundary: whatever you approve runs with all the rights of the user.

## The “Sessions” panel

The **Sessions** panel (activity bar or command palette) lists all terminal sessions, shells and AI sessions.

- At the top: **New AI session**, possibly **Wiki session**, **New shell**, and the sort order **Newest first**, **Oldest first** or **By account** (grouped by profile, shells under “No account”).
- **Running:** for each session its name, type (AI or Shell), folder, start time and the devices it is currently open on (“open on: …” or “not open anywhere”). Buttons: **Open**, **Rename**, **Stop**. With several sessions there is **Stop all** (with confirmation).
- **Ended:** ended sessions with the reason, e.g. “ended (VM restart)”. Buttons: **Restart (same folder and command)** and **Remove from the list**; with several, **Remove all**.

In the header, **AI active: n** shows how many AI sessions are running. The tab of an AI session has the profile's color and takes the title set by the program (for Claude, the name of the conversation). The bar above the terminal shows the provider and profile, a book icon if the wiki is included, the connection state and the folder.

## Persistent and on several devices

Every session is a tmux session on the server. The terminal in the browser only attaches to it.

- Closing the browser or the panel, switching devices or a dropped connection do **not** end the session. The terminal reconnects by itself.
- A session may be open in several panels and on several devices at the same time. Its size follows the device you are currently using. When you go back from the phone to the PC, the PC gets its full width back as soon as you move the mouse, click or type there.
- In an empty terminal panel you can attach to any running session (“or attach to a running session”). In phone view an empty terminal attaches itself to the session last used on that device (`terminal.autoAttach`, default “In phone view”).
- **Restarting the VM ends all sessions.** An AgentDeck update does not.

## Rename

1. Right-click the session's tab: the name becomes editable right in the tab. **Enter** saves, **Esc** cancels. Alternatively click **Rename** in the **Sessions** panel.
2. If you enter the automatic name again (or leave the field in the tab empty), the session follows the program's title again.

For Claude sessions, AgentDeck also renames the conversation in Claude so the name shows up in `/resume` (`terminal.renameInClaude`, default on, under **Settings → Terminal → Controls**).

## Disconnect, stop, restart

In the bar above the terminal:

- **Disconnect (session keeps running):** the panel shows the selection again; the session keeps running. Closing the panel does the same.
- **Stop session** (red icon): stops all programs in the session, after confirmation. A reply the AI is still writing is cut off.

Once a session has ended, the panel offers **Restart (same folder)**: this starts a **new** session with the same profile and folder. The old conversation is not loaded automatically; see the next section.

## Resume a conversation

The history lives in the tool, not in AgentDeck. To find an old conversation again:

1. Start a new session in the same folder (or use **Restart (same folder)**).
2. Resume in the tool: with Claude Code and Codex using `/resume`. If **Shared session history** is on (default), `/resume` shows the conversations of all profiles of that provider in every profile.
3. Alternatively use the ID from the file `sessions.md` in the wiki, which AgentDeck updates whenever a session starts or ends: `claude --resume <id>`, `codex resume <id>`, `pi --session <id>` or `agy --conversation <id>` in a shell in the same folder.

To continue a running conversation with **another account** of the same provider (e.g. because the quota is running low), use the arrow icon **Continue with another profile** in the terminal bar. This is described in [Quotas and profile switch](06-quotas-and-profile-switch.md).

## Fork a conversation

Want to try a second approach without giving up the first? The fork icon **Fork conversation** in the terminal bar starts a second session that knows the whole conversation so far. The original keeps running unchanged.

1. Wait until the AI has answered at least once, then click the fork icon.
2. **Own working copy** is preselected in git projects so that the two sessions do not change each other's files. **Take uncommitted changes along** also transfers what has not been committed yet.
3. Click **Fork**. If the session has a name, the new one is called “Fork: …”.

| Tool | Fork |
|---|---|
| Claude Code, pi | yes, also into a separate working copy |
| Codex | only in the same folder (Codex checks the saved permissions of the conversation) |
| Antigravity | no, the tool does not offer it |

## Hand work over to another AI

For example: Claude plans, Codex implements, a third session reviews. The paper plane icon **Hand work over to another session** in the terminal bar opens the dialog:

1. **To:** choose a profile for a new session or a running AI session.
2. **Task:** **Implement**, **Review** or **Own instruction**. The text below can be edited.
3. **Content:** filled with the AI's last answer, or with the plan if Claude is in plan mode. For Antigravity it contains the visible screen; shorten it to what matters.
4. Click **Hand over**. The other session starts in the same folder and begins right away. If you like, it gets its **Own working copy**.

A message only goes to a running session if it is idle and has no open question. Otherwise submitting it could accidentally confirm an approval. AgentDeck never hands over on its own; every step is a click by you.

> **Note:** In a new folder, Claude Code, Codex and Antigravity first ask whether you trust it. The message is processed after that.

## Attach files

The AI tools in the terminal read files via their path. AgentDeck therefore uploads your file to the server and inserts the path into the input line, **without Enter**. You add your question and send it yourself.

**Ways:**

- **Paste a screenshot:** e.g. **Win+Shift+S**, then click into the terminal and press **Ctrl+V**. If the clipboard contains text, text is pasted as usual.
- **Drag from your computer:** drag any file (image, PDF, archive, text, code …) onto the terminal; several at once are fine. Folders cannot be dropped, only files.
- **Drag from the explorer or gallery:** drag a file or folder from the explorer (or an image from the gallery) onto the terminal. It is already on the server, so only its path is inserted.
- **Paper clip:** the **Attach a file** icon in the bar above the terminal; several files at once are fine. On the phone the extra keys bar has a key for this (gallery, camera, files).
- **From the explorer:** right-click a file or folder → **Insert into active session**. The file is already on the server; only its path is inserted (for images in the provider's format), into the session you used last.

**What is accepted:** any file. Images (PNG, JPEG, WebP, GIF) up to `attachments.maxMB` (default 20 MB); PDF documents, archives (zip, rar, 7z, tar, gz, bz2, xz, zst, zim) and all other files up to `attachments.archiveMaxMB` (default 200 MB). For images, PDFs and archives the content is checked against the type; a file named `.zip` or `.pdf` with different content is rejected. Larger files go via the explorer.

**What happens:**

1. The file goes into the hidden folder `.deck-anhaenge/` in the session's working folder (name: `attachments.folderName`).
2. For images, AgentDeck first removes image metadata such as location, device and time (`attachments.stripMetadata`, default on). ComfyUI prompt and seed in PNG are kept.
3. The path is inserted into the terminal in the provider's format. Codex does not accept images by path; the image is then only saved and a notice shows the path.
4. A short preview with the size and **Undo** appears at the bottom of the terminal. Undo deletes the file; remove the inserted path from the input yourself.
5. In a git project, AgentDeck asks the first time whether the attachments folder should go into `.gitignore` (**Add**).

**“Attachments” panel:** shows the attachments of a working folder as thumbnails. Attachments belong to the folder, not to a session: all sessions in the same folder share them. The panel follows the session you used last; if sessions run in several folders, you can choose the folder at the top. For each attachment: **Insert path into the terminal again** (into the last used session in that folder) and **Delete**. Several attachments can be marked like in the gallery (check box, Ctrl/Shift+click, dragging a frame, Ctrl+A) and deleted with **Del** or **Delete** after a confirmation. Attachments are deleted permanently, not moved to the trash.

**Cleanup:** a daily timer deletes attachments older than `attachments.retentionDays` days (default 14, 0 = never).

## Select and copy text

- Select with the mouse; the selection stays. Copy with **Ctrl+C** (without a selection Ctrl+C cancels as usual), with **Ctrl+Shift+C** or via right-click → **Copy selection (Ctrl+C)**. Double-click selects a word, triple-click a line.
- If you prefer copying right when you select: **Settings → Terminal → Controls → Copy on select** (`terminal.copyOnSelect`, default off, per device).
- The right-click menu also offers **Copy link** (finds links across several lines), **Paste (Ctrl+Shift+V)**, **Select all** and **Show as text** (the whole history as text, handy on a phone).
- Claude Code, Codex, pi and Antigravity run in AgentDeck in normal terminal mode instead of full screen. A selection can therefore reach beyond the visible area, and the history is kept in tmux.

More about the terminal, including selecting on a phone, is in [The interface](03-interface.md).

## “Done” and “waiting” notices

AgentDeck tells you when an AI has finished a reply (“done”) or needs an approval, choice or answer from you (“waiting”). The message appears at the bottom right with a **Go to session** button, and as a push notification on your phone if you want. If you are looking at the session and typing there, you get no message.

- Claude Code, Codex and pi report via hooks that AgentDeck adds to the profiles the next time a session starts.
- Antigravity has no hooks. AgentDeck reports “waiting” when the session kept working after your last input and then stays silent for a while (`notify.silenceSeconds`, default 20 s).

Setting up and turning off: [Notifications](12-notifications.md).

## Memory and rules

AgentDeck makes sure all tools and profiles see the same rules and the same memory. Everything is under **Settings → AI sessions → Memory and rules**.

**Shared rules (for all profiles):**

- One file, `~/.ai-profiles/gemeinsame-regeln.md`, applies to every session. AgentDeck links it into every profile as the tool's instructions file (e.g. `CLAUDE.md` for Claude Code, `AGENTS.md` for Codex; Antigravity gets it as `GEMINI.md`). A file of your own in the profile is never overwritten.
- To edit: **Profiles** panel → **Shared rules** tab (or **Edit shared rules** in the command palette), change the text, **Save**. Applies to newly started sessions.

**Project rules (per folder):**

- The rules of a project or of the wiki are in its `CLAUDE.md` (or the tool's instructions file).
- **Project rules for all tools** (`ai.linkInstructionFiles`, default on): if a session starts in the wiki or a project and the tool's instructions file is missing, the tool still finds the existing one. Codex reads `CLAUDE.md` through an entry in its `config.toml`, pi reads `CLAUDE.md` on its own. For the others (e.g. Antigravity) AgentDeck creates a small file pointing to it, for Claude Code as the import `@AGENTS.md`. That way all tools read the same project rules. In git projects these files do not end up in commits. Since 0.3.4 AgentDeck no longer creates symlinks, because Windows cannot copy them over the Samba share.

**Shared memory:**

- **Shared memory for all AI tools** (`ai.sharedMemory`, default on): one folder with `MEMORY.md` and one file per fact, shared by all profiles and tools. Claude Code uses it as its automatic memory; the others read `MEMORY.md` according to the shared rules and may write there.
- **Shared memory folder** (`ai.claudeMemoryDir`): empty = `<Vault>/.claude-gedaechtnis`. It then lives in the wiki and is backed up with it.

**Shared session history** (`ai.sharedSessions`, default on): all profiles of a provider (Claude, Codex, Antigravity) store their conversations in a shared folder. That way `/resume` shows all conversations in every profile, and a conversation can be continued with another account. It is set up at the next session start, as soon as no session is running in that profile; existing histories are taken over, nothing is deleted.

**Wiki reminder after commits (Claude Code)** (`ai.wikiReminder`, default on): if something was committed in a project session but the project's wiki page was not updated, a hook reminds Claude once per commit state.

More about the wiki and memory: [Wiki and memory](10-wiki-and-memory.md).

## Approvals in auto mode (Claude Code)

In Claude Code's auto mode, a safety check reviews every action and blocks what looks risky, such as access to unknown servers or domains. With approvals you tell it which servers, domains and workflows are yours and may go through without blocking. AgentDeck writes these lines into the Claude profiles (`autoMode.environment` in their `settings.json`).

Only you enter anything here: Claude sessions cannot reach this page, and saving requires your password.

To set up approvals:

1. Open **Settings → AI sessions** and scroll all the way down to **Approvals (auto mode)**.
2. If it says “Not set up yet”: first click each profile under **Take over from profile:** that already has lines. Otherwise those lines are lost on the first save.
3. Maintain the lines under **For all Claude profiles**: **+ Line** adds an empty line, **Insert snippet …** adds a template (**Cloudflare DNS**, **Own server (read + write)**, **Own server (read only)**, **Wiki/vault**, **Trusted domain**). Replace placeholders such as `<name>` or `<IP>` with your values. One line per approval, without line breaks.
4. Under **Per profile** you can turn off **Use shared list** for a profile and add lines for that profile only. **Preview** shows which lines will be added and which will be removed.
5. At the bottom, enter **Your AgentDeck password** and click **Save and write to profiles**. AgentDeck backs up the affected files first; the folder is shown.
6. The approvals apply from the **next newly started** session. AgentDeck also writes them again every time a Claude session starts.

**Profiles on the Windows PC:** AgentDeck cannot reach Claude profiles on another computer. **Profiles on the Windows PC** shows a ready-made block with the shared list. Click **Copy block**, insert it into that profile's `settings.json` (replace the existing `autoMode` entry) and restart Claude.

> **Note:** Approvals relax the safety check. Only add servers and domains that belong to you, and describe exactly what is allowed.

## Settings at a glance

All under **Settings → AI sessions** unless stated otherwise.

| Setting | Key | Default | Effect |
|---|---|---|---|
| Warn about uncommitted git changes | `ai.warnGitDirty` | on | notice when starting in a git project with uncommitted changes; can also be set per project |
| New AI sessions in their own working copy | `ai.worktreeDefault` | off | “Own working copy” preselected in the start dialog; can also be set per project |
| Favorite AI for quick start | `ai.quickProfile` | not selected | profile the lightning button starts without a dialog |
| Start folder for AI sessions | `ai.defaultCwd` | Wiki | wiki or project folder; the profile's default folder takes precedence |
| Folder for profile configurations | `ai.profilesRoot` | empty = `~/.ai-profiles` | where the profiles' config folders are created |
| Shared memory for all AI tools | `ai.sharedMemory` | on | one memory for all profiles and tools |
| Shared memory folder | `ai.claudeMemoryDir` | empty = `<Vault>/.claude-gedaechtnis` | location of the memory |
| Shared session history … | `ai.sharedSessions` | on | conversations of all profiles of a provider in one folder |
| Project rules for all tools | `ai.linkInstructionFiles` | on | the tool finds the existing rules file (otherwise a pointer file) |
| Wiki reminder after commits (Claude Code) | `ai.wikiReminder` | on | reminder to update the project's wiki page |
| Attachment folder name | `attachments.folderName` | `.deck-anhaenge` | hidden folder for attachments |
| Largest image | `attachments.maxMB` | 20 MB | larger images are rejected |
| Largest archive or PDF | `attachments.archiveMaxMB` | 200 MB | limit for archives and PDFs |
| Remove image metadata | `attachments.stripMetadata` | on | remove Exif, XMP, IPTC and comments |
| Keep attachments | `attachments.retentionDays` | 14 days | a daily timer deletes older attachments, 0 = never |
| Also rename in Claude (**Terminal → Controls**) | `terminal.renameInClaude` | on | renaming also applies to the conversation in Claude |
| Copy on select (**Terminal → Controls**) | `terminal.copyOnSelect` | off | selected text goes to the clipboard immediately |

The settings for quotas and profile switching are in [Quotas and profile switch](06-quotas-and-profile-switch.md); all others in the [Settings reference](14-settings-reference.md).
