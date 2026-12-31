[English](../en/07-files-and-editor.md) | [Deutsch](../de/07-files-and-editor.md)

[← Back to the overview](README.md)

# Files, editor and preview

AgentDeck has everything you need to view and edit files on the server right in the browser: the **Explorer** (file tree), the **Editor**, the **Preview**, the **Gallery** for images and the **Changes** view (diff). That way you can check what an AI session just changed, read notes in the wiki or quickly fix a file without opening another program.

You open all of these panels from the activity bar or the command palette (see [The interface](03-interface.md)).

## Explorer

### Root folders

At the top level, the explorer shows several **root folders**:

- **Wiki**: your vault (the wiki, see [Wiki and memory](10-wiki-and-memory.md)).
- **Projects**: the projects folder with all your projects (see [Projects](08-projects.md)).
- **Additional root folders**, if you have added any.
- **Folders on SSH hosts**, if you have entered folders in the **SSH hosts** panel (see [Network drives and SSH](09-network-drives-and-ssh.md)).

Wiki and projects are always there and highlighted. Next to each root folder there is a small chip with its target: **local** for folders on the server itself, otherwise the name of the SSH host. If a root folder is missing on disk, it shows **missing**.

To add another root folder:

1. Open **Settings → Files, editor & preview**.
2. Under **Additional root folders** (`files.extraRoots`, default: empty), enter an absolute path, one folder per line.
3. The folder must be inside the app user's home folder (e.g. `/home/deck/…`). Other paths are not shown.

> **Note:** For security reasons, some locations are always blocked and invisible, e.g. `~/.ssh`, the profile folders of the AI programs and private SSH keys. Links (symlinks) that point outside a root folder are shown dimmed with a broken-chain icon and cannot be opened. More in [Security and access](15-security-and-access.md).

### Moving around the tree

- **Click a folder** to expand or collapse it. Folders are only loaded when you expand them.
- **Click a file** to open it in the editor; images, videos and audio open in the preview.
- **Keyboard:** arrow up/down to select, right/left to expand and collapse, Enter to open, the context menu key or Shift+F10 for the context menu.
- Hover over an entry to see its path, size and modification time.

At the top of the explorer there are three buttons:

| Button | What it does |
|---|---|
| Eye (**Show hidden items** / **Hide hidden items**) | shows or hides hidden entries |
| **Collapse all** | collapses the whole tree |
| **Reload** | re-reads all root folders and open folders |

Expanded folders are watched live: when an AI session changes a file, you see it right away. Very large folders show **Large folder: no live updates.**; use **Reload** there.

> **Tip:** With **Explorer follows active file** turned on (**Settings → Appearance & layout → Layout**, `ui.coupling.explorerFollowsFile`, default: on), the explorer automatically expands down to the file you are editing.

### Hidden files

By default, the explorer hides some names to keep the tree tidy: `node_modules`, `.git`, `.obsidian`, `.venv`, `.deck-anhaenge` and `.deck-papierkorb`.

- Use the **eye** at the top of the explorer to show them anyway (dimmed). AgentDeck remembers this per device (`files.showHidden`, default: off).
- Change the list under **Settings → Files, editor & preview → Hidden names** (`files.hiddenPatterns`). Wildcards `*` and `?` are allowed.

### git markers

If a folder is a git project, the explorer shows a small chip next to it with:

- the **branch**,
- the number of **uncommitted changes**,
- **↑** commits not pushed yet and **↓** newer commits on the server.

AgentDeck re-reads the git status regularly while the explorer is visible. Set the interval under **Settings → Files, editor & preview → Refresh git status every** (`files.gitRefreshSeconds`, default: 30 s, 0 = only on changes).

### Context menu

**Right-click** an entry to open the context menu; on the phone, **long-press** it (duration: `files.longPressMs`, default: 500 ms). It only shows the entries that fit the selected file or folder:

| Entry | What it's for |
|---|---|
| **Project info …**, **Project statistics …**, **Upload to GitHub …** | project folders only, see [Projects](08-projects.md) |
| **Open in editor** / **Open in preview** | view or edit the file |
| **Start AI here …** | new AI session in this folder (not on SSH hosts), see [AI sessions](04-ai-sessions.md) |
| **Open shell here** | terminal in this folder; an SSH shell on SSH hosts |
| **New file …** / **New folder …** | create in the selected folder or next to the selected file |
| **Rename …** | give it a new name |
| **Move to …** | move the entry into another folder |
| **Move to trash** | move the entry to the trash |
| **Trash …** | show the trash of this root folder and restore entries (on root folders and the trash folder) |
| **Copy path** / **Copy Windows path** | copy the path to the clipboard |
| **Download** | download the file to your computer |
| **Upload …** | upload files from your computer into this folder |
| **Insert into active session** | write the path (or image) into the last used terminal session, without Enter |
| **Create Blender job …** / **Create ComfyUI job …** | for `.blend` or `.json` files in projects, see [GPU jobs](11-gpu-jobs.md) |
| **Show as gallery** | show the folder's images in the gallery |
| **Show changes (git)** | changes view for files in git projects |
| **Reload** | re-read the folder contents |

You choose which entries appear and in which order under **Settings → Files, editor & preview → Context menu** (`files.contextMenu`, a list of action IDs such as `file.rename`; `-` is a separator).

### Uploading by drag and drop

1. Drag one or more files from your file manager onto a **folder** in the explorer. If you drop them on a file, they go into that file's folder.
2. The target folder is highlighted; release the files.
3. If a file with the same name already exists, AgentDeck asks whether to **Overwrite** it. Nothing is overwritten without your confirmation.

Alternatively: right-click a folder → **Upload …** and pick the files.

Files larger than **Largest upload** (`files.uploadMaxMB`, default: 50 MB) are rejected.

### Renaming and moving

1. Right-click the file or folder → **Rename …**.
2. Enter the new name and choose **Rename**.

Renaming only changes the name within the same folder. If the name is already taken, nothing happens. For project folders, renaming goes through the project feature so that settings, time tracking and GPU jobs move along (see [Projects](08-projects.md)).

**Moving into another folder:**

- **Drag and drop:** drag the file or folder with the mouse onto the target folder in the explorer (or onto a file in that folder). The target is highlighted while you drag.
- **Context menu:** right-click → **Move to …**, enter the target folder as a path inside the root folder (empty = top level) and choose **Move**.

Moving also works between the root folders of the same computer (e.g. from the wiki into a project), but not between the VM and an SSH host. Nothing is ever overwritten: if the target folder already contains an entry with the same name, AgentDeck refuses. A folder cannot be moved into itself. Project folders themselves are renamed or archived via the project functions (see [Projects](08-projects.md)).

### Trash and restoring

The explorer never deletes anything permanently. Space is only freed when the trash is emptied: after the configured number of days, or by hand under [Disk space](13-updates-and-system.md#cleaning-up-disk-space). **Move to trash** moves the entry into a folder inside the same root folder:

```
<root folder>/.deck-papierkorb/<date_time>/<original path>
```

Here's how:

1. Right-click → **Move to trash**.
2. Confirm with **Move**. A message shows where the entry was moved to.

**Restoring:**

1. Right-click the root folder (e.g. **Wiki**) or the trash folder → **Trash …**.
2. The list shows every deleted file and folder with its original path and the time of deletion. With many entries you can filter the list.
3. Click **Restore** next to the entry. It goes back to its original place; missing parent folders are created again.
4. If the name is taken there in the meantime, the entry is restored as e.g. `notes (restored).md`; a message tells you the new name.

Related settings under **Settings → Files, editor & preview → Trash**:

| Setting | Key | Default | Effect |
|---|---|---|---|
| **Trash folder name** | `editor.trashFolder` | `.deck-papierkorb` | folder name in the root folder |
| **Keep trash** | `editor.trashRetentionDays` | 30 days | the daily cleanup timer permanently deletes older entries; 0 = never |

> **Note:** Entries that are already in the trash cannot be moved to the trash again. Delete them by hand or wait for the cleanup timer.

### Copying the path and the Windows path

- **Copy path** copies the full path on the server, e.g. `/home/deck/projekte/My-Project/README.md`.
- **Copy Windows path** turns it into the path on your network drive, e.g. `P:\My-Project\README.md`. This works for the wiki and the projects folder.

Set the drive letters under **Settings → Files, editor & preview → Windows drive letters**:

| Setting | Key | Default |
|---|---|---|
| **Windows drive for the wiki** | `files.windowsDriveWiki` | `W:` |
| **Windows drive for the projects** | `files.windowsDriveProjects` | `P:` |

The letters apply per device. They also make Windows paths in the terminal clickable.

## Editor

The editor opens text files in tabs. It detects the language automatically and highlights the code.

- **Open:** click a file in the explorer or use **Open in editor** in the context menu.
- **Close tabs:** with the **×** on the tab or a middle click. If a tab has unsaved changes, AgentDeck asks: **Save** or **Discard**.
- A **●** on the tab means unsaved changes, a **!** means the file was changed externally.
- **Find and replace:** Ctrl+F.
- Toggle **Line wrap** with the button at the top. Initial values: **Settings → Files, editor & preview → Editor → Line wrap** (`editor.lineWrap`, default: off) and **Line wrap in Markdown** (`editor.lineWrapMarkdown`, default: on).
- In Markdown files, typing `[[` suggests matching notes.
- An `.editorconfig` in the project is respected (indentation, line endings, trailing whitespace, final newline).
- If an AI session is running in the file's folder, you see the warning **AI working here: …** at the top.

**Side by side:** For Markdown, the **Markdown preview alongside** button shows a live preview. For HTML files, **Rendered page alongside (updates on save)** shows the page next to the code. Initial value: **Markdown preview next to the editor** (`editor.markdownPreview`, default: off).

Large files (above **Largest text file**, `preview.maxMB`, default: 2 MB) only open after you click **Open anyway**. Binary files cannot be edited.

### Saving

1. Press **Ctrl+S** or click the **Save (Ctrl+S)** button.
2. A message confirms **… saved**.

When saving, AgentDeck checks that the file on disk is still the version you opened. Only then is it saved.

### Conflicts with external changes

An AI session often changes the same file while you have it open. The editor handles this as follows:

**You have no changes of your own:** The file is reloaded automatically (setting **Reload files changed externally**, `editor.autoReload`, default: on, under **Settings → Files, editor & preview → Editor**).

**You have unsaved changes of your own:** A notice **The file was changed externally and you have your own changes.** appears at the top with three buttons:

- **Reload**: loads the version from disk; your changes are lost.
- **Compare**: opens the changes view **On disk ↔ Your version**.
- **Dismiss**: hides the notice.

**You save anyway:** The editor then says **… has changed in the meantime** and offers:

1. **View differences**: shows what differs.
2. **Reload (discard your changes)**.
3. **Overwrite**: writes your version over the file on disk.

If the file was deleted or moved, you see **The file was deleted or moved. Saving will create it again.**

> **Tip:** Avoid editing a file at the same time as an AI session. AgentDeck's editor detects conflicts; programs on Windows (e.g. via the network drive) do not.

## Preview

The **Preview** shows files fully rendered. At the top you find **Back** (to the previously shown file), the chain button **Follow the editor**, **Open in editor** and **Reload**. When the file changes, the preview reloads by itself.

When the preview follows the editor, it always shows the file you are currently editing. Initial value: **Preview follows editor** (**Settings → Appearance & layout → Layout**, `ui.coupling.previewFollowsEditor`, default: on).

### Markdown

Markdown is rendered with Obsidian syntax:

- **Wikilinks** `[[note]]`, also with alias and heading. A click opens the note in the preview, Ctrl+click in the editor. Links that can't be resolved are red.
- **Embeds** `![[note]]` and `![[image.png]]`. How deeply embedded notes are resolved: **Depth of embedded notes** (`preview.embedDepth`, default: 2).
- **Callouts**, **frontmatter** as a table, **#tags**, `==highlight==` and **task lists**.
- Below the note you see the **Backlinks**: all notes that link to this note.

Raw HTML in Markdown notes is not executed.

### Code and text

Other text files are shown with line numbers and colors. Choose the color scheme under **Settings → Appearance & layout → Colors and theme → Code colors in the preview** (`preview.codeTheme`, default: **Automatic**, follows light/dark).

### HTML

For HTML files you can switch between **View** (the rendered page) and **Source**. The page runs isolated: it has no access to AgentDeck or your sign-in. **Scripts in HTML views** (`preview.htmlScripts`, default: on) controls whether JavaScript may run in the page; off means display only.

### Video and audio

The preview plays videos (MP4, M4V, WebM, MOV, MKV, OGV) and audio (MP3, M4A, AAC, WAV, OGG, Opus, FLAC) directly, with seeking, volume and full screen. There is no size limit; only the parts currently needed are loaded. When the AI has rendered a video, just click its file path in the terminal.

Whether a video plays depends on the browser and the codec; MP4 with H.264 is the safest choice. If the browser cannot play a file, you see a note with **Try again** and **Download**. When the file is rendered again, the player reloads it automatically.

### Images and PNG info

The preview shows images (PNG, JPG, GIF, WebP, SVG, AVIF, BMP, ICO) directly, up to **Largest image in the preview** (`preview.imageMaxMB`, default: 20 MB).

For **PNG files**, AgentDeck also reads the embedded info:

- Width × height in pixels.
- For images from **ComfyUI**: **Seed**, **Steps**, **CFG**, **Sampler**, **Model**, the **Prompt** (with a **copy** button) and the **Negative** prompt.
- For images from **A1111**: the parameters text.
- Under **All text fields (…)**: all raw data.

### Large and binary files

Text files above **Largest text file** (`preview.maxMB`, default: 2 MB) are only shown after you click **Show anyway**. For binary files you see **Binary file – no text preview.**; use **Download** to get them onto your computer. Downloads have no size limit. In the desktop app for Windows you choose the location in a "Save as" window and see the progress; on Linux the file goes to the downloads folder.

> **Tip:** When you click a file path in the terminal, a small preview window opens (for a path with a line number such as `file.ts:42`, the editor opens directly at that line). From the preview window you can continue with **Show in explorer**, **Open in preview panel**, **Open in editor** or **Download**.

## Gallery

The **Gallery** shows images as a grid, newest first.

- Opened from the activity bar, it shows **all images on the server** (title **Gallery · all images**).
- Opened via right-click on a folder → **Show as gallery**, it shows only that folder's images.

The buttons at the top:

| Button | What it does |
|---|---|
| Folder tree | **Including subfolders** or **This folder only** |
| Chain | **Follow the folder selected in the explorer**: the gallery switches along when you click a folder in the explorer |
| Globe | **Show all images on the server** |
| Check box | **Select**: clicking marks images instead of opening them |
| **Reload** | re-read the list |

With a very large number of images, the gallery shows only the newest ones (shown as **…+ images**).

**Select and delete images:**

1. Click the **check box** at the top (or Ctrl+click an image) to switch to selecting.
2. Mark images: click toggles one image, **Shift+click** marks a range, and **dragging with the mouse** draws a frame that marks every image it touches, across several rows (the list scrolls when you reach the edge). **Ctrl+A** marks all, **Esc** clears the selection. Outside selecting mode you can also draw the frame by starting on empty space between the images.
3. Press **Del** or click **Move to trash** in the bar above the images and confirm.

The images go into the trash of their root folder; you can bring them back via right-click on the root folder → **Trash …** → **Restore**.

**Large view:**

1. Click an image.
2. Use **←** and **→** (or the **Previous** / **Next** buttons) to browse.
3. For PNG images, the PNG info is shown alongside.
4. **Esc** or **Close** ends the large view.

Right-clicking an image opens the same context menu as in the explorer. You can also **drag** images from the gallery straight into a terminal; the path is then inserted.

## Changes view (diff)

The **Changes** view shows what has changed: added lines in green, removed lines in red.

**Changes compared to git:**

1. Right-click a file or folder in a git project → **Show changes (git)**.
2. The view shows the changes **compared to the last commit**. For a new file it says **New file (not yet in git)**.
3. Use **Reload** to update the view; it also reloads by itself when something changes.

**Text comparison for conflicts:** **Compare** or **View differences** in the editor shows **On disk ↔ Your version**. This comparison only lives in the browser; it is gone after you reload the page.

In the projects panel, clicking **… changed** opens the same view for the whole project. Changes in the wiki are shown in the wiki panel (see [Wiki and memory](10-wiki-and-memory.md)).

## Settings at a glance

All settings of this chapter with descriptions are also in the [settings reference](14-settings-reference.md). More explorer settings under **Settings → Files, editor & preview**:

| Setting | Key | Default | Effect |
|---|---|---|---|
| **Maximum entries shown per folder** | `files.listMaxEntries` | 5000 | very large folders are truncated with a notice |

Folders with more than 2000 entries are not watched live; use **Refresh** there (fixed value).
