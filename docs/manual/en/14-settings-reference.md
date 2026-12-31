[English](../en/14-settings-reference.md) | [Deutsch](../de/14-settings-reference.md) · [← Overview](README.md)

# Settings reference

This chapter lists every AgentDeck setting: how the settings page is organized, how the levels work together and – for each group – all settings with key, default value and effect. The tables match the settings schema of the interface; texts and order are the same as on the page.

## Opening the settings

1. Click **Settings** in the activity bar – or open the command palette (Ctrl+Shift+P or F1) and choose the **Settings** panel. Settings open as a window over the workspace at full height; close it with X or Esc. To put them into an area as a tab, use the area's plus button (**Open in this area**).
2. The groups are listed on the left (e.g. **Appearance & layout**, **AI sessions**, **System, updates & firewall**). A click shows the group's settings, ordered by subheadings, followed by the group's embedded views (e.g. themes or devices).
3. Each row shows name, description, the key (e.g. `ui.language`) and which levels it applies to: “applies to all devices”, “global or per device” or “global, per device or per project”.

Changed values are highlighted; a badge next to the name tells you where the value comes from (**All devices** or **This device**).

## Basic and Expert

At the very top of the left column sits the **Basic | Expert** switch (`ui.mode`, per device). You can also switch via the command palette with **Toggle Basic/Expert**.

- **Basic** shows only the most important settings. The **GPU jobs** and **Keyboard shortcuts** groups and the **Firewall** section are hidden. At the bottom of each group you see how many more settings there are (“N more settings are available in Expert mode”), with a link to switch. The activity bar and panels get leaner too (see [Interface](03-interface.md#basic-and-expert)).
- **Expert** shows everything.
- Search still finds all settings in Basic; those from Expert are marked **Expert**.
- New installations and new devices start in **Basic**. Devices that already existed before the update to 0.3.6 were switched to **Expert** once.

Regardless of the mode, some settings only appear when they currently have an effect: the custom divider color only with “Custom color”, the thresholds for profile switching only when switching is on, the notification details only when notifications are on, the firewall details only with “Open ports of test servers automatically”, and the memory folder only when shared memory is on. The **Phone** section only appears on phones (always in Expert). The tables below list all settings, including those only visible in Expert.

## Levels: this device, all devices, project

Every browser is assigned to a **device** in AgentDeck (e.g. “Office PC” or “Phone”, see [Security and access](15-security-and-access.md#managing-devices)). A value can be set on three levels. The most specific one wins:

**Project > device > all devices (global) > default**

- **This device:** applies only to the browser assigned to this device – handy e.g. for a smaller terminal font on your phone.
- **All devices:** applies everywhere no device value is set.
- **Project:** some settings can also be set per project (column “Level” = project). This is not done on the settings page but in the **Projects** panel via **Project settings …**. Values there apply only to that project and take precedence over device and global (see [Projects](08-projects.md)).

At the top of the page, **Changes apply to** lets you choose between **This device** and **All devices**. If a setting may only be set globally (level “global”), “This device” shows the note “saved globally” – it then still applies to all devices.

The **Level** column in the tables below names the most specific level on which a setting may be set:

| Level | Meaning |
|---|---|
| global | only for all devices together |
| device | for all devices or per device |
| project | for all devices, per device or per project |

## Searching

The **Search settings …** field at the top left searches names, descriptions and keys of all groups – in English and German at the same time. Matches appear as a list and can be changed right there. Clicking a group ends the search. If nothing matches, you see “No setting found.”

## Changing values

- **Switches** show **On** or **Off** and take effect immediately.
- **Numbers** are applied with Enter or when you leave the field. If a value is outside the allowed range, a warning appears (e.g. “at most 80”) and the old value stays.
- **Lists** have one entry per line.
- **Paths** must be absolute (start with `/`); empty usually means “program default”.

## Resetting

1. **One setting:** Click the round arrow to the right of the value (“Reset on this level”). It only removes the value of the selected level (**This device** or **All devices**); the next level then applies. If the button is grayed out, there is no value of its own on this level.
2. **A whole group:** **Reset group** at the top right removes all of the group's values on the selected level.

## Export, import and JSON

Two views sit at the end of the **Account, devices & backup** group.

**Export / import** – one file with all settings, layout templates, themes, devices including layout, activity bar and keyboard shortcuts, e.g. for a backup or moving to a new system. Passwords, API keys and SSH keys are never included.

1. **Export** downloads the file (also available in the command palette: “Export all settings”).
2. **Import …** lets you pick a file. After the prompt “Import settings?”, all settings, layout templates, themes and devices are **replaced** by the contents of the file.
3. Importing only checks and saves, nothing is executed. AgentDeck lists invalid parts under “Import notices:”.

> **Tip:** Export first so you can go back.

**JSON (all settings as text)** – all set values of both levels in an editor, in the form `{ "global": {…}, "device": {…} }`. “global” applies to all devices, “device” only to this device.

1. Edit the values. A missing key means: no value of its own (the default then applies).
2. **Save** checks everything against the schema. Unknown or invalid values are rejected and nothing is saved.
3. **Reload** discards your changes in the editor and shows the saved state.

> **Note:** Values that are invalid when loading (e.g. changed by hand in a file) are replaced by AgentDeck with the default, and a configuration notice appears at the top.

## All groups and settings

The **Default** column shows the value that applies as long as nothing is set. For numbers, the allowed range is at the end of the description.

[Appearance & layout](#appearance--layout) · [Terminal](#terminal) · [AI sessions](#ai-sessions) · [Files, editor & preview](#files-editor--preview) · [Projects & wiki](#projects--wiki) · [GPU jobs](#gpu-jobs) · [Notifications](#notifications) · [System, updates & firewall](#system-updates--firewall) · [Keyboard shortcuts](#keyboard-shortcuts) · [Account, devices & backup](#account-devices--backup)

### Appearance & layout

#### Language

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Language | `ui.language` | Deutsch | device | Language of the interface. Set globally, it also applies to server messages without a device (e.g. notifications). The page reloads after switching. *Choices: Deutsch / English.* |

> **Note:** On a fresh installation, setup asks for the language and sets it as the global start language; without an entry, German applies. More in [Updates and system](13-updates-and-system.md#language).

#### Mode

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Basic or Expert | `ui.mode` | Basic | device | “Basic” shows only the most important settings, panels and activity bar entries. “Expert” shows everything. Applies per device. Not shown in the list but as a switch at the top left of the settings (see [Basic and Expert](#basic-and-expert)). *Choices: Basic / Expert.* |

#### Colors and theme

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Light or dark mode | `ui.colorMode` | Dark | device | “System” follows the operating system setting and switches automatically. *Choices: Dark / Light / System.* |
| Theme in dark mode | `ui.theme.dark` | Dark | device | Colors, fonts and spacing in dark mode. Custom themes under “Appearance”. |
| Theme in light mode | `ui.theme.light` | Light | device | Colors, fonts and spacing in light mode. |
| Code colors in the preview | `preview.codeTheme` | Automatic | device | “Automatic” follows light/dark. *Choices: Automatic / GitHub dark / GitHub light / One Dark Pro / Nord.* |

#### Activity bar

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Activity bar position | `ui.activityBar.position` | Left | device | Where the bar with areas and layouts sits. *Choices: Left / Right / Top / Bottom.* |
| Activity bar labels | `ui.activityBar.labels` | Icons only | device | Icons only or icon with text. *Choices: Icons only / Icon and text.* |

#### Dividers

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Divider color | `ui.sash.color` | Subtle gray | device | Bars between the areas (drag them to resize). While hovering and dragging they always use the accent color. *Choices: Subtle gray / Theme accent color / Custom color.* |
| Custom divider color | `ui.sash.customColor` | `#7f8794` | device | Applies when “Custom color” is chosen under “Divider color”. |
| Divider thickness | `ui.sash.width` | 2 px | device | Visible thickness of the line. The area you grab stays the same size. *(range 1–8 px)* |

#### Layout

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Preview follows editor | `ui.coupling.previewFollowsEditor` | On | device | The preview automatically shows the file that is active in the editor. |
| Explorer follows active file | `ui.coupling.explorerFollowsFile` | On | device | The explorer expands the folder of the active file and highlights it. |
| Restore last layout | `layout.restoreLast` | On | device | On opening, load the last used state of this device instead of the default template. |
| Layout button in the header | `layout.headerTemplate` | Open the list | device | The layout button at the top right applies this template with one click; a right-click opens the list of all templates. You can also set it there with the pin. Without a template, a click opens the list. |
| Lock layout | `layout.locked` | Off | device | Areas keep their size and cannot be closed, collapsed or detached. Tabs inside them can still be opened and closed. Also switchable at the top right next to search (lock). |

The layout is saved 1.5 seconds after the last change (fixed value).

#### Phone

This section only appears on phones; in Expert mode always.

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Extra top spacing (iPhone) | `ui.topInsetExtra` | 0 px | device | Pixels between the status bar and the header. Helps when iOS still lays its blur effect over the header. *(range 0–80 px)* |
| Phone view | `ui.mobileLayout` | Automatic (device type) | device | One panel in full screen with navigation at the bottom (the first 5 activity bar entries and “More”). “Automatic”: on devices of type phone. *Choices: Automatic (device type) / Always / Never.* |
| Extra keys layout | `terminal.extraKeysOrder` | (empty) | device | Order of the keys (one label per line); hidden with a leading “-”. Empty = default. Easier under “Edit bars” (further down) by dragging. |
| Extra keys | `terminal.extraKeys` | Automatic | device | Bar with Esc, Tab, Shift+Tab, Ctrl+C, arrows, Enter and image below the terminal. “Automatic” shows it on phones and touch devices. *Choices: Automatic / Always / Never.* |

**Also in this group:** Below the settings you find **Edit bars (activity bar, extra keys, header)** – order, visibility and submenus of the activity bar, the extra keys below the terminal and the status indicators in the header, sorted by dragging or with the arrows – and **Edit themes**: copy a built-in theme with **Duplicate**, then adjust colors, fonts (interface, editor, terminal), line height, **Density** and **Corner radius**; themes can also be exported and imported – and **Layout templates**: apply templates, **Save current layout …**, rename, overwrite, delete, use the star to **Set as default** (separately for desktop and phone), export and import. More in [Interface](03-interface.md). In Basic, only **Edit bars** is shown.

### Terminal

#### Appearance

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Font | `terminal.fontFamily` | (empty) | device | Font list for terminals, e.g. "JetBrains Mono", monospace. Empty = font from the theme. |
| Font size | `terminal.fontSize` | 0 px | device | 0 = size from the theme. Applies only to this device, e.g. smaller on the phone than on the PC. *(range 0–32 px)* |
| Line height | `terminal.lineHeight` | 0 | device | 0 = line height from the theme, otherwise 1 to 2 (e.g. 1.2). Below 1 is not possible in the terminal; for smaller text on the phone, reduce the font size. *(range 0–2)* |
| Cursor shape | `terminal.cursorStyle` | Block | device | Shape of the cursor in the terminal. *Choices: Block / Underline / Bar.* |
| Cursor blinks | `terminal.cursorBlink` | On | device | – |

#### Controls

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Scrollback in the browser | `terminal.scrollback` | 5,000 lines | device | Lines the terminal panel buffers itself. The session history is kept by tmux (see “History in tmux”). *(range 500–100,000 lines)* |
| Copy on select | `terminal.copyOnSelect` | Off | device | Selected text is copied to the clipboard immediately. |
| Ctrl+V pastes | `terminal.ctrlVPaste` | On | device | Off: Ctrl+V goes to the program in the terminal (then Ctrl+Shift+V to paste). |
| Empty terminal connects by itself | `terminal.autoAttach` | In phone view | device | A newly opened, empty terminal panel attaches to the session last used on this device if it is still running. After “Detach” the selection stays. *Choices: In phone view / Always / Never.* |
| Also rename in Claude | `terminal.renameInClaude` | On | global | When you rename a Claude session (right-click on the tab or under Sessions), the conversation in Claude gets the name too (shows up in /resume). If Claude's input line is empty, via /rename (then also immediately in Claude's display), otherwise directly in the session history. |

After a connection loss the terminal reconnects at growing intervals, at most every 30 seconds (fixed value).

#### Shell and tmux

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Shell | `terminal.shell` | `/bin/bash` | global | Shell for “New shell”. It is started as a login shell. |
| Start folder | `terminal.defaultCwd` | (empty) | global | Folder for new shells. Empty = project folder. |
| History in tmux | `tmux.historyLimit` | 50,000 lines | global | Lines each terminal session keeps on the server. Applies to new windows/sessions. *(range 1,000–1,000,000 lines)* |
| Mouse in tmux | `tmux.mouse` | On | global | On: the mouse wheel scrolls through the session history. Select text then while holding Shift. |
| Selection color | `tmux.selectionBg` | `#b9d4f7` | global | Background of the selection when selecting with the mouse. Applies to all devices and immediately in running sessions too. |
| Text color in the selection | `tmux.selectionFg` | `#1d2129` | global | Text color inside the selection. Make sure it contrasts well with the selection color. |

### AI sessions

#### Sessions

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Warn about uncommitted git changes | `ai.warnGitDirty` | On | project | Before an AI session in a git project, show whether there are uncommitted changes (nothing is committed automatically). |
| New AI sessions in their own working copy | `ai.worktreeDefault` | Off | project | In the “New AI session” dialog, “Own working copy” is then preselected in git projects: the session works in a separate folder with its own branch and does not get in the way of other sessions in the same project. You bring the result back under Projects → Working copies. |
| pi: ask before commands and file changes | `ai.piApproval` | Ask for commands and file changes | global | On its own, pi never asks before running commands or changing files, not even for ssh to other servers. AgentDeck therefore adds the extension “agentdeck-freigabe” to every pi profile: reading and pure read commands (ls, cat, git status …) stay free, everything else shows a choice of “Yes”, “Yes, for this session” and “No”. Inside a session, /freigabe switches the mode. Applies from the next start of a pi session. *Choices: Ask for commands and file changes / File changes allowed, ask for commands / Off (pi never asks).* |
| Start folder for AI sessions | `ai.defaultCwd` | Wiki (Obsidian vault) | global | Where new AI sessions start by default. A default folder in the profile takes precedence; the folder can be changed in the dialog at any time. *Choices: Wiki (Obsidian vault) / Project folder.* |
| Favorite AI for quick start | `ai.quickProfile` | Not selected | device | The lightning button on the right of the tab bar starts this profile right away, without a dialog, in the profile's default folder or the start folder for AI sessions. Right-click the button to change the profile. If nothing is selected, the button asks on the first click. |
| Claude Code update channel | `ai.claudeChannel` | stable | global | “stable” is about a week old and skips versions with major bugs; “latest” brings every version immediately. *Choices: stable / latest.* |
| Folder for profile configurations | `ai.profilesRoot` | (empty) | global | The profiles' config folders are created here (per provider and profile). Empty = ~/.ai-profiles. |

#### Memory and rules

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Shared memory for all AI tools | `ai.sharedMemory` | On | global | All profiles and tools (Claude Code, Codex, pi, Antigravity) share one memory. Claude Code gets the folder as autoMemoryDirectory; the others read MEMORY.md according to the shared rules and may write there. Off = each tool keeps its own memory. |
| Shared memory folder | `ai.claudeMemoryDir` | (empty) | global | Empty = &lt;Vault&gt;/.claude-gedaechtnis (so it lives in the wiki and is backed up with it). Created when a session starts, including MEMORY.md. |
| Shared session history for all profiles of a provider (Claude, Codex, Antigravity) | `ai.sharedSessions` | On | global | All profiles (accounts) of a provider store their conversations in a shared folder (&lt;profile root folder&gt;/claude-sitzungen, codex-sitzungen or antigravity-sitzungen). That way /resume shows all sessions in every profile, and a conversation can be continued with another account (required for automatic profile switching). It is set up the next time a session starts, as soon as no session is running in the profile. Existing histories are taken over; the old folder remains as projects.vor-teilung-&lt;date&gt; (Claude) or sessions.vor-teilung-&lt;date&gt; (Codex). Off = new profiles keep their own history; already linked ones stay linked. |
| Project rules for all tools (CLAUDE.md / AGENTS.md / GEMINI.md) | `ai.linkInstructionFiles` | On | global | If an AI session starts in the wiki or a project and the tool's instructions file is missing, the tool still finds the existing one: Codex reads CLAUDE.md through an entry in its config.toml, pi reads CLAUDE.md on its own. For the others (e.g. Antigravity) AgentDeck creates a small file pointing to it (for Claude Code as the import @AGENTS.md); in git projects it does not end up in commits. No symlinks, so Windows can copy the files normally over the Samba share. |
| Wiki reminder after commits (Claude Code) | `ai.wikiReminder` | On | global | Adds a stop hook to Claude profiles (script .claude/scripts/wiki-reminder.mjs in the vault): if something was committed in a project session but the project's wiki page has not changed since, it reminds Claude once per commit state to update the wiki. Off = the entry is removed on the next start. |

#### Attachments (images, PDFs, archives)

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Attachment folder name | `attachments.folderName` | `.deck-anhaenge` | global | Hidden subfolder in the session's working folder where pasted images, PDFs and archives end up. |
| Largest image | `attachments.maxMB` | 20 MB | global | Larger images are rejected. *(range 1–50 MB)* |
| Largest file (archive, PDF, other) | `attachments.archiveMaxMB` | 200 MB | global | Archives (zip, rar, 7z, tar, gz, bz2, xz, zst, zim), PDF documents and other files that you drop into the terminal or attach with the paper clip. Please upload larger ones via the explorer. *(range 1–500 MB)* |
| Remove image metadata | `attachments.stripMetadata` | On | global | On upload, remove Exif (including location/GPS, device, time), XMP, IPTC and comments from JPEG, PNG and WebP. The image itself stays unchanged and the rotation is kept; ComfyUI prompt/seed in PNG are kept. |
| Keep attachments | `attachments.retentionDays` | 14 days | global | A daily timer deletes older attachments. 0 = never delete. *(range 0–3,650 days)* |

#### Quotas

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Track Claude quotas (status line) | `usage.claudeStatusline` | On | global | Claude Code reports its quotas (5 hours, 7 days) only to the status line. For this, AgentDeck adds its own status line script to the Claude profiles, which records the values for the “Quotas” panel and keeps showing the profile's previous status line unchanged. Off = the previous status line is restored the next time a session starts. |
| Switch profile when a quota runs low | `ai.autoSwitch` | Off | global | If the account of a running session has almost used up a quota (5 hours, week or month), AgentDeck continues the conversation with another profile of the same provider that still has quota left (e.g. claude1 → claude2). The history is fully preserved. It only switches when the AI has just finished and nothing has been typed since, never in the middle of a reply. Works for Claude, Codex and Antigravity (each Antigravity profile has its own Google account); pi has no subscription quota. Requirement: shared session history (AI sessions → Memory and rules); AgentDeck adds the necessary hooks the next time a session starts. “Ask” shows a bar with a button in the session. Note: the providers only allow ordinary use by one person. Using further accounts to get around quota limits may violate their terms of use and can get the accounts suspended. Only with your own accounts and at your own risk. *Choices: Off / Ask / Automatic.* |
| Threshold for short windows (5 hours, day) | `ai.autoSwitchThreshold` | 90 % | global | The profile is switched once this much of a short quota window is used. *(range 50–99 %)* |
| Threshold for long windows (week, month) | `ai.autoSwitchThresholdLong` | 90 % | global | The profile is switched once this much of a weekly or monthly quota is used. The account is then left out until this window resets. *(range 50–99 %)* |

**Also in this group:** At the end of the group is **Approvals (auto mode)**: lines that AgentDeck writes into the Claude profiles so that the auto mode safety check lets the servers, domains and workflows named there through. Saving requires your AgentDeck password. See [AI sessions](04-ai-sessions.md).

### Files, editor & preview

#### Explorer

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Additional root folders | `files.extraRoots` | (empty) | global | Additional folders in the explorer (absolute paths under the app user's home folder). Wiki and project folder are always there. |
| Hidden names | `files.hiddenPatterns` | `node_modules`, `.git`, `.obsidian`, `.venv`, `.deck-anhaenge`, `.deck-papierkorb` | global | Files and folders with these names are hidden by the explorer (wildcards \* and ? allowed). They can be shown in the explorer. |
| Show hidden items | `files.showHidden` | Off | device | Also shows entries that match a hide pattern (dimmed). |
| Largest upload | `files.uploadMaxMB` | 50 MB | global | Larger files are rejected on upload. *(range 1–2,048 MB)* |
| Maximum entries shown per folder | `files.listMaxEntries` | 5,000 | global | Very large folders are truncated (with a notice). *(range 100–100,000)* |
| Refresh git status every | `files.gitRefreshSeconds` | 30 s | device | Branch and changes of the projects are re-read at this interval while the explorer is visible. 0 = only on changes. *(range 0–3,600 s)* |
| Context menu | `files.contextMenu` | 29 entries | device | Entries and order of the explorer context menu (action IDs, “-” = separator). Entries that don't fit are left out automatically per file. |
| Long press for the context menu | `files.longPressMs` | 500 ms | device | How long you have to press an entry on the phone. *(range 250–2,000 ms)* |
| Search: maximum results | `files.searchMaxResults` | 500 | device | The search (rg) stops after this many matching lines; at most 50 per file. *(range 50–10,000)* |

Folders with more than 2,000 entries are not watched live (then only “Refresh”; fixed value).

#### Editor

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Line wrap | `editor.lineWrap` | Off | device | Wrap long lines in the editor. For Markdown, “Line wrap in Markdown” applies. |
| Line wrap in Markdown | `editor.lineWrapMarkdown` | On | device | – |
| Reload files changed externally | `editor.autoReload` | On | device | Without unsaved changes of your own, the file is reloaded automatically; otherwise a notice appears. |
| Markdown preview next to the editor | `editor.markdownPreview` | Off | device | Initial value; can be toggled in the editor at any time. |

#### Preview

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Largest text file | `preview.maxMB` | 2 MB | global | Preview and editor show larger files only with a notice (can still be opened on request). *(range 0.1–20 MB)* |
| Largest image in the preview | `preview.imageMaxMB` | 20 MB | global | – *(range 1–200 MB)* |
| Depth of embedded notes | `preview.embedDepth` | 2 | global | How deeply nested ![[note]] embeds are resolved. *(range 0–5)* |
| Scripts in HTML views | `preview.htmlScripts` | On | device | HTML files run isolated (own origin, no access to AgentDeck or the sign-in). Off: display only, no scripts. |

You set the code colors in the preview under **Appearance & layout → Colors and theme**.

#### Trash

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Trash folder name | `editor.trashFolder` | `.deck-papierkorb` | global | Deleted files end up in this folder in the root folder (subfolder with date and time). |
| Keep trash | `editor.trashRetentionDays` | 30 days | global | The daily cleanup timer permanently deletes older trash entries. 0 = never delete automatically. *(range 0–3,650 days)* |

#### Windows drive letters

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Windows drive for the wiki | `files.windowsDriveWiki` | `W:` | device | For “Copy Windows path” and clickable Windows paths in the terminal (Samba share “wiki”). |
| Windows drive for the projects | `files.windowsDriveProjects` | `P:` | device | For “Copy Windows path” and clickable Windows paths in the terminal (Samba share “projekte”). |

**Also in this group:** After “Windows drive letters” comes **Network drives**: commands for connecting on Windows and the Samba password. See [Network drives and SSH](09-network-drives-and-ssh.md).

### Projects & wiki

#### Projects

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Exclude from overall statistics | `stats.excludeFromTotals` | Off | project | This project is not counted in the statistics of all projects (e.g. tests, copies, third-party projects). Stored in AgentDeck's data folder, not in the project. |
| Archive folder | `projects.archiveFolder` | `_archiv` | global | Subfolder in the project folder that “Archive” moves a project into. If a folder with different capitalization already exists (e.g. \_Archiv), that one is used. |
| Rules file name | `projects.rulesFile` | CLAUDE.md (Claude Code) | global | File name of the optional rules file for new projects (template: shared/defaults/project-rules.md). *Choices: CLAUDE.md (Claude Code) / AGENTS.md (Codex and others).* |
| Create rules file by default | `projects.rulesByDefault` | On | global | In the “New project” dialog, “Create rules file” is preselected. |
| Refresh project list every | `projects.refreshSeconds` | 30 s | device | Branch, changes and last modification are re-read at this interval while the panel is visible. 0 = manually only. *(range 0–3,600 s)* |

#### Wiki

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Create empty wiki from template | `wiki.createTemplate` | On | global | Only on a fresh installation: if the vault folder is empty on first start, AgentDeck creates a ready-made wiki once (schema CLAUDE.md, index.md, log.md, Todo.md, sessions.md, folders, hooks, shared memory, git). Updates never create anything in the wiki, and an existing wiki is never changed. |
| Backup before sessions with wiki access | `wiki.backupBeforeSession` | On | global | Before every AI session in the wiki or with “Include wiki”, unsaved changes in the vault are shown and backed up as a commit “Manuelle Änderung – &lt;date&gt;”. Afterwards the wiki panel shows exactly the session's changes. |
| Automatically maintained files | `wiki.autoFiles` | `sessions.md` | global | Files in the wiki that tools write themselves (e.g. sessions.md via hook). Their changes are silently backed up before a session (“Automatisch aktualisiert – …”) and don't trigger a prompt. Paths relative to the wiki, one line per file. |
| Recently changed notes | `wiki.recentCount` | 25 | device | This many notes are shown by the wiki panel under “Recently changed”. *(range 5–200)* |
| History entries | `wiki.historyCount` | 50 | device | This many commits are shown in the wiki panel history. *(range 10–1,000)* |
| Quick access | `wiki.quickLinks` | `index.md`, `log.md`, `Todo.md`, `sessions.md`, `CLAUDE.md` | global | Files in the vault (path relative to the vault) that the wiki panel shows as buttons at the top. |

#### Wiki backups

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Back up the wiki automatically | `wiki.snapshots` | Daily | global | Backs up the whole wiki including its git history to a separate folder. Unchanged files take no extra space; without changes no new backup is created. View and restore right below or in the wiki panel under “Backups”. *Choices: Daily / Weekly / Off.* |
| Automatic wiki backups to keep | `wiki.snapshotKeep` | 14 | global | This many automatic backups are kept, older ones are deleted. Backups made by hand stay until you delete them. *(range 1–365)* |
| Folder for wiki backups | `wiki.snapshotDir` | (empty) | global | Full path on the server, not inside the wiki. Empty = in AgentDeck's data folder. AgentDeck may only write there and below the home folder; to use another drive, mount it e.g. below the home folder. Existing backups do not move along when you change this. |

Below is the same list as in the wiki panel: **Back up now**, compare, restore, download, delete. See [Wiki and memory](10-wiki-and-memory.md#backups-of-the-whole-wiki).

### GPU jobs

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Worker polling interval | `gpu.pollSeconds` | 10 s | global | How often the GPU worker on the Windows PC asks for new jobs and checks in (heartbeat). The worker picks up the value with the next heartbeat. *(range 3–300 s)* |
| Allowed networks for the worker | `gpu.workerNetworks` | (empty) | global | IPv4 networks (e.g. 192.168.1.0/24) from which the worker may reach the worker interface. Empty = LAN and VPN networks from /etc/agentdeck/config.json. Requests via the proxy count with the real address (trustProxy). |
| Finished jobs in the list | `gpu.keepFinished` | 30 | global | This many finished jobs (done, error, cancelled, rejected) are shown by the GPU panel, newest first. Older ones stay stored until removed. *(range 0–500)* |
| Render device for Blender (Cycles) | `gpu.blenderDevice` | Automatic (best detected graphics card) | global | Passed as --cycles-device if the job doesn't name one itself. “Automatic” takes the fastest graphics card Blender finds on the worker's PC (the list is shown in the GPU panel): OPTIX before CUDA (NVIDIA; OPTIX from GTX 900, fastest with RTX), HIP (AMD), oneAPI (Intel Arc), Metal (Mac). Without a graphics card or with a worker older than 0.14, the setting in Blender applies. If several cards of the same kind are installed, Blender renders with all of them. *Choices: Automatic (best detected graphics card) / as set in Blender / HIP (AMD) / OPTIX (NVIDIA) / CUDA (NVIDIA) / oneAPI (Intel) / Metal (Mac) / CPU.* |
| Popup for new approvals | `gpu.approvalPopup` | On | device | When a GPU job is waiting for approval, a notice appears at the bottom right with Review, Approve, Reject and “Approve all from this session”. The “Approvals” indicator at the top blinks in any case. |
| Free ComfyUI's graphics memory before Blender | `gpu.freeComfyBeforeBlender` | On | global | If ComfyUI is running, the worker asks it before every Blender job to unload models from graphics memory (/free). ComfyUI reloads them with its next own job. |
| Approve Blender jobs automatically | `gpu.autoApprove.blender` | Off | project | Caution: Blender jobs can run Python scripts on the Windows PC. Only enable for individual, trusted projects (project settings). Default: off, every job waits for approval. |
| Approve ComfyUI jobs automatically | `gpu.autoApprove.comfy` | Off | project | Caution: jobs then run without anyone looking at the workflow. Only enable for individual projects (project settings). Default: off. |

#### Turning the PC on and off

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| MAC address of the PC | `gpu.wol.mac` | (empty) | global | Target for turning the PC on via Wake on LAN, e.g. 00:11:22:aa:bb:cc. Empty = the address last reported by the worker (0.16 or later); it is shown in the GPU panel. |
| Broadcast address for Wake on LAN | `gpu.wol.broadcast` | (empty) | global | Where AgentDeck sends the wake signal, e.g. 192.168.1.255. Empty = all networks AgentDeck itself is connected to. AgentDeck and the PC must be in the same network. |
| UDP port for Wake on LAN | `gpu.wol.port` | 9 | global | Common values are 9 and 7. *(range 1–65,535)* |
| Warning time before shutdown | `gpu.shutdownDelaySeconds` | 60 s | global | How long Windows shows the warning before the PC shuts down. During this time you can cancel in the GPU panel or on the PC (shutdown /a). After that Windows closes all programs and unsaved work is lost. *(range 30–600 s)* |

Without a heartbeat, AgentDeck shows the worker as offline after about 4.5 times the polling interval, at the earliest after 15 seconds (so after 45 s at the default of 10 s). This group only exists in Expert mode.

### Notifications

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Notify when an AI is done or waiting | `notify.enabled` | On | global | Claude Code, Codex and pi report via hooks that AgentDeck adds to the profiles (the next time a session starts). AgentDeck detects Antigravity by silence in the terminal. The notification appears as a popup in AgentDeck and as a push notification on devices where push is set up and AgentDeck is not currently open. Whoever has the session in front of them and is typing there gets no notification. |
| Mute notifications | `notify.muted` | Off | global | Temporarily turns off all “done” and “waiting” notifications (popup and push on all devices) without removing the hooks. Also switchable at the top right next to the lock (bell). |
| On “done” | `notify.onDone` | On | global | Notify when the AI has finished a reply. |
| On “waiting for you” | `notify.onWaiting` | On | global | Notify when the AI needs an approval, choice or answer from you. |
| Silence detection (Antigravity) | `notify.silenceSeconds` | 20 s | global | Antigravity has no hook: AgentDeck reports “waiting” when the session kept working after your last input and then stays silent for this long. *(range 5–600 s)* |
| Popup in AgentDeck (this device) | `notify.popup` | On | device | Notification at the bottom right with a “Go to session” button. If the page is in the background and push is not set up, the browser shows a system notification (after permission). |

**Also in this group:** Below: **Push on this device** – set up, test and turn off push. See [Notifications](12-notifications.md).

### System, updates & firewall

At the top of the group are **AgentDeck updates** (branch, version, check now), **VM restart** and **System packages (apt)**. See [Updates and system](13-updates-and-system.md).

#### Report a bug

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Target for bug reports (GitHub repo) | `bugs.repo` | `Ice-Cue/AgentDeck` | global | Where “Report bug” leads, as owner/repo. AgentDeck opens the GitHub page for a new issue there, pre-filled; it is submitted on GitHub. The repo needs the issue forms fehler.yml and idee.yml (as in the AgentDeck repo), otherwise an empty form appears. Default is the AgentDeck repo itself. |

#### Firewall

This section only exists if the firewall is installed (`install.sh --with-firewall`), and only in Expert mode. Except for “Show running servers as a popup”, the settings only appear when “Open ports of test servers automatically” is on.

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Open ports of test servers automatically | `firewall.autoOpen` | On | global | If a program started from AgentDeck (terminal, AI session) starts a server, the VM's firewall opens its port for LAN and WireGuard; when the server ends, the port is closed again. Requires install.sh --with-firewall. The server must listen on all addresses (e.g. --host 0.0.0.0), not only on 127.0.0.1. |
| Lowest port | `firewall.portMin` | 3,000 | global | Only ports in this range are opened automatically. If there is another firewall in front of the VM (e.g. Proxmox), it must let this range through from LAN and WireGuard. *(range 1,024–65,535)* |
| Highest port | `firewall.portMax` | 9,999 | global | From 32768, Linux assigns random ports (e.g. internal ports of the AI programs); these should stay outside the range. *(range 1,024–65,535)* |
| Never open automatically | `firewall.excludePorts` | (empty) | global | Ports or ranges, one per line (e.g. 5432 or 6000-6100). The AgentDeck port, SSH and SMB are excluded anyway. |
| Always open | `firewall.alwaysOpen` | (empty) | global | These ports are open for LAN and WireGuard even when no server is running on them (one port or range per line, from 1024). |
| Close after | `firewall.closeDelay` | 20 s | global | How long a port stays open after the server ends, so that a restart (e.g. after a code change) goes through without a gap. *(range 0–3,600 s)* |
| Show running servers as a popup | `firewall.serverPopup` | On | device | While a server is running in the port range, a window at the bottom right shows port, program, state, link and “Stop”. Closing hides it until another server starts. |
| Notify on opening and closing | `firewall.notify` | On | device | Shows a short notification with port and program when AgentDeck opens or closes a port. |

**Also in the Firewall section:** Below: the firewall **Status** and **Servers from AgentDeck** with port, program, state, link and **Stop**. See [Security and access](15-security-and-access.md).

### Keyboard shortcuts

**In this group:** This group only exists in Expert mode. It has no schema settings, only the shortcut editor: search for an action, click **+ Shortcut** and press the keys; **Remove shortcut**, **Reset to default** or **Reset all to default**. **Show assigned only** hides actions without a shortcut. Conflicts are listed at the top. Shortcuts apply to this device.

### Account, devices & backup

#### Sign-in

| Setting | Key | Default | Level | Description |
|---|---|---|---|---|
| Sign-in validity | `auth.sessionHours` | 12 h | global | After this time you have to sign in again. Applies to new sign-ins. With “unlimited” devices stay signed in until you sign out or sign them out under “Devices”: browsers keep a sign-in for at most 400 days, so AgentDeck extends it whenever the device is used (at most once a day). Caution: anyone who gets hold of an unlocked device then has lasting access to terminals and files. *(range 0.25–720 h, or unlimited = 0)* |

**Also in this group:** Before the setting comes **Account** with **Change password** and **Sign out devices**, followed by the **Devices** list, **Desktop app**, **Export / import** and **JSON (all settings as text)** (Expert mode only). See [Security and access](15-security-and-access.md); export, import and JSON are described [above](#export-import-and-json).
