[English](../en/08-projects.md) | [Deutsch](../de/08-projects.md)

[← Back to the overview](README.md)

# Projects

The **Projects** panel is your overview of all folders in the projects folder (on the server `/home/deck/projekte`, on Windows usually `P:`). At a glance you see where there are uncommitted changes and which AI sessions are running, and you create new projects from templates. From here you also upload projects to GitHub or archive them.

> **Note:** The projects panel deliberately has no delete function. Projects you no longer need are **archived**; this can be undone at any time.

## The projects panel

Open the **Projects** panel from the activity bar. At the top you find:

- **New project**: creates a project (see below).
- **Filter …**: searches name and description.
- **Sort order**: **Last changed** or **Name**.
- The chart button **Statistics for all projects**.
- **Reload**.

### What a project row shows

- the **name** and the **branch**,
- **… changed**: the number of uncommitted changes. A click opens the changes view for the whole project (see [Files and editor](07-files-and-editor.md)),
- **↑** local commits not pushed yet, **↓** newer commits on the server,
- **no git** if the project is not a git repo,
- **GPU: …** if the project has open GPU jobs (a click opens the GPU panel, see [GPU jobs](11-gpu-jobs.md)),
- **… working copies**: the number of [working copies](#working-copies); a click opens them,
- **… sessions**: running terminals and AI sessions in the project. They are listed individually below; a click opens the session,
- the description, **changed … ago** and the **template** used.

On the right there are buttons for **Info**, **Show in explorer**, **Open shell in project**, **AI session in project …**, **Project settings** and **Archive**.

**Right-click** a project row (long-press on the phone) to open the context menu with all actions: **Info …**, **Statistics …**, **Exclude from overall statistics** or **Count in overall statistics**, **Show in explorer**, **Open shell in project**, **AI session in project …**, **Show changes (git)**, **Working copies …**, **Upload to GitHub …**, **Rename …**, **Project settings …** and **Archive …**.

The panel re-reads branch, changes and last modification regularly while it is visible: **Settings → Projects & wiki → Refresh project list every** (`projects.refreshSeconds`, default: 30 s, 0 = manually only).

> **Tip:** The project actions **Project info …**, **Project statistics …** and **Upload to GitHub …** are also available in the explorer: right-click a folder directly inside the **Projects** root folder.

## Creating a new project

1. In the projects panel, click **New project**.
2. Enter a **Name**. Letters, digits, `-` and `_` are allowed, at most 64 characters, starting with a letter or digit. If the name already exists (the archive counts too, upper/lower case doesn't matter), the dialog tells you.
3. Optional: a **Description (optional)**. It goes into the README and the project list.
4. Choose a **Template** (see the table below). The field below it describes what the template contains.
5. Optional: turn on **Blender project** and/or **ComfyUI project**. Both can be combined with any template.
6. **Create rules file …**: creates a rules file for the AI (default: `CLAUDE.md`). The other tools find these rules as well when a session starts (see *Project rules for all tools* in [AI sessions](04-ai-sessions.md)).
7. **Create git repo (branch main, first commit)**: sets up git and makes the first commit right away.
8. Click **Create**. A message confirms **Project “…” created.**

Always included are a `README.md`, a `.gitignore` (including `.deck-anhaenge/` and `.deck-papierkorb/`), a `.gitattributes` (LF line endings, even when you edit on Windows via `P:`) and the project file `.agentdeck.json`. Nothing is ever overwritten.

> **Note:** If the first commit fails, a warning appears, usually because git has no name and email set yet. The project is created anyway.

### Templates

The dialog offers these templates and add-ons:

| Template | Contents |
|---|---|
| **Blank** | only README, `.gitignore` and `.gitattributes` |
| **Static website** | `public/` with `index.html`, `style.css` and `main.js`, no build step |
| **Node.js** | `package.json` (ESM) with `src/index.js` and a test via `node --test` |
| **Python** | package folder `src/`, test with `unittest` in `tests/`, `.venv` is ignored |
| **WordPress plugin** | plugin folder with main file and `readme.txt` |

| Add-on | Contents |
|---|---|
| **Blender project** | folders `blender/`, `skripte/`, `renders/`; renders and backup files (`*.blend1`) are ignored. The rules file gets a section on rendering via the GPU worker. |
| **ComfyUI project** | folders `workflows/`, `eingabe/`, `ausgabe/`; results are ignored. The rules file gets a section on generating images via the GPU worker. |

Related settings under **Settings → Projects & wiki**:

| Setting | Key | Default | Effect |
|---|---|---|---|
| **Rules file name** | `projects.rulesFile` | `CLAUDE.md` | `CLAUDE.md (Claude Code)` or `AGENTS.md (Codex and others)` |
| **Create rules file by default** | `projects.rulesByDefault` | on | whether “Create rules file” is preselected in the dialog |

**Projects from an AI session:** The AI creates new projects with the command `deck-project new <name>`, not by hand with `mkdir`. The result is the same as with “Create project”: template, project rules (`CLAUDE.md`), `.agentdeck.json`, `.gitignore` and git. Options: `--template leer|webseite|node|python|wordpress-plugin`, `--description <text>`, `--blender`, `--comfyui`, `--no-rules`, `--no-git` (help: `deck-project --help`, templates: `deck-project templates`). The shared rules of the AI profiles point the AI to it.

## Project info and statistics

1. Click the **Info** button of a project row (or right-click → **Info …**).
2. The window has two tabs:
   - **Overview**: lines of code without comments and blank lines, description, folder, number and size of files, last change, template, git status (branch, commits, changes, remote) and a table by programming language.
   - **Statistics**: the estimated time invested, active days and longest streak, creation date, time **With AI**, **According to git** and **Measured**, git figures (commits, lines, authors, most frequently changed files), the AI sessions (prompts, tokens, profiles, models) and a chart **Activity per week (last 26 weeks)**, switchable **As table**.
3. Use **Rename …** in the same window to rename the project.

The text at the bottom of the **Statistics** tab explains how the time is estimated: work blocks from AI messages, git commits and measured activity in AgentDeck; overlaps count once.

**Statistics for all projects:** The chart button at the top of the panel shows the totals across all projects. The first analysis can take a while. Archived projects are not counted. You can leave out individual projects (e.g. tests or copies) with right-click → **Exclude from overall statistics**; the row then shows **not in statistics**.

## Renaming

1. Right-click the project → **Rename …** (or in the explorer, right-click the project folder → **Rename …**).
2. Enter the new name (same rules as when creating) and choose **Rename**.

End any running sessions in the project first. Settings, time tracking and GPU jobs move along. Files open in the editor still point to the old path afterwards; close and reopen them.

## git status and changes

You see the git status directly in the project row (branch, **… changed**, **↑**, **↓**). For details:

- Clicking **… changed** or right-click → **Show changes (git)** opens the changes view compared to the last commit.
- If you start an AI session in a project with uncommitted changes, AgentDeck warns you first. This is controlled by the setting **Warn about uncommitted git changes** (`ai.warnGitDirty`, default: on), which you can also set per project (see below). Nothing is ever committed automatically.

## Working copies

When two AI sessions work in the same project at the same time, they easily overwrite each other's files. A **working copy** solves this: the session gets a separate folder with its own branch (technically a `git worktree`). Nothing changes in the project folder until you merge the result.

**Create:** turn on **Own working copy** when starting a session (see [AI sessions](04-ai-sessions.md#start-a-new-ai-session)). This needs a git project with at least one commit; there are no working copies for the wiki. To always preselect it: **Settings → AI sessions → Sessions → New AI sessions in their own working copy** (`ai.worktreeDefault`), also per project.

**Merge:** right-click the project → **Working copies …** (or click the name of the copy in the terminal bar). For each copy you see new commits, uncommitted files and running sessions.

1. Click **Merge into project**. If files are not committed yet, AgentDeck asks for a commit message and commits them.
2. The changes end up in the branch currently checked out in the project folder. Nothing is uploaded.
3. AgentDeck then offers to remove the copy.

**In case of conflicts** (the same place was also changed in the project folder) nothing is merged and the project folder stays untouched. Click **Fetch latest state** and tell the AI in the working copy: “Resolve the merge conflicts and commit the result.” After that you can merge.

**Remove** deletes the folder and branch of the copy. If it still contains something that has not been merged, AgentDeck asks first and says what will be lost. While a session is running in the copy, it cannot be removed.

Good to know:

- The copies are in the projects folder under `.worktrees/<project>/<name>`. git commands only work there on the server, not on Windows via `P:`.
- Ignored files such as `node_modules` or `.env` are not included. To give the copy some of them anyway, list them in a file `.worktreeinclude` in the project (same syntax as `.gitignore`, e.g. `.env`).
- GPU jobs only work from the project folder.
- Before archiving or renaming a project, its working copies must be merged or removed.

## Uploading to GitHub

With **Upload to GitHub …** you commit all changes and send them to GitHub without opening a terminal. If the project has no GitHub repo yet, AgentDeck can create one.

**Requirement for new repos:** The GitHub CLI `gh` must be signed in for the user `deck`. If it isn't, the dialog shows **The GitHub CLI is not signed in.** Then open a terminal and run `gh auth login`, or add a remote `origin` yourself. `gh` is installed with `install.sh --with-dev-tools` (see [Installation](02-installation.md)).

1. Right-click the project → **Upload to GitHub …**.
2. The dialog shows the status: branch, connected GitHub repo and whether commits still need uploading. If there are newer commits on GitHub, fetch them first (`git pull`).
3. If there are uncommitted changes, you see the list of files (**changed**, **new**, **deleted** …).
   - **Commit all changes and upload them** is preselected.
   - Enter a **Commit message**.
4. If the project has no repo yet, **New GitHub repo** appears:
   - the repo **Name** (suggested: the project name),
   - **Private** (default) or **Public**.
5. Click the button at the bottom. Depending on the situation it is called **Create repo and upload**, **Commit and upload** or **Upload**.
6. Afterwards the dialog shows **Done**, a link **Open on GitHub** and the log of the git commands. If something fails, the reason is shown there.

If everything is already uploaded, it says **Everything is already uploaded.**

> **Note:** If a file looks like keys or credentials (e.g. `.env`), the dialog warns with **Caution:** and blocks the upload. Best add the file to `.gitignore`. Only tick **Upload anyway** if you are sure.

> **Note:** **Public** means anyone can see the entire content and the full history of the repo. Check beforehand that nothing personal is in it.

## Archiving and restoring

**Archive** moves a project into the archive folder inside the projects folder. Nothing is deleted.

1. Click **Archive** in the project row (or right-click → **Archive …**).
2. Confirm with **Archive**.

If sessions are still running in the project, AgentDeck refuses to archive it; end them first.

**Restoring:**

1. At the bottom of the panel, expand **Archive (…)**.
2. Click **Restore** next to the project.

The archive folder is called `_archiv` by default: **Settings → Projects & wiki → Archive folder** (`projects.archiveFolder`). If a folder with different capitalization already exists (e.g. `_Archiv`), that one is used. Archived names stay taken: you can only create a new project with the same name once the old one has been restored or renamed in the archive.

## Project settings

Some settings can be set per project. They are stored in `<project>/.agentdeck.json` and take precedence over device and global settings.

1. Click the gear button **Project settings (.agentdeck.json)** (or right-click → **Project settings …**).
2. Change the **Description** or one of the values. Without a value of its own, a setting shows **inherited (device/global): …**.
3. **Reset** removes the project value; the device or global value applies again.
4. Click **Save**. Changes only apply after that.

Currently these settings can be set per project:

| Setting | Key | Default | Effect |
|---|---|---|---|
| **Warn about uncommitted git changes** | `ai.warnGitDirty` | on | warning before an AI session if there are uncommitted changes |
| **Exclude from overall statistics** | `stats.excludeFromTotals` | off | the project is not counted in the statistics of all projects (stored in AgentDeck's data folder, not in the project) |
| **Approve Blender jobs automatically** | `gpu.autoApprove.blender` | off | Blender jobs of this project run without approval |
| **Approve ComfyUI jobs automatically** | `gpu.autoApprove.comfy` | off | ComfyUI jobs of this project run without approval |

> **Note:** Blender jobs can run Python scripts on the Windows PC. Only turn on automatic approval for trusted projects. More in [GPU jobs](11-gpu-jobs.md).

## Test servers (the “Server running” popup)

When you start a development server in a project (e.g. `npm run dev` in the terminal, or an AI session does), AgentDeck shows a small window **Server running** or **… servers running** in the bottom right corner. For each server you see:

- the **port** and the **program**, followed by the folder (usually the project),
- the state, e.g. **open**, **opening …**, **local only** or **outside the range**,
- a link `<address>:<port>` if the server is reachable,
- **Stop**: stops the server after a confirmation, normally first and forced after 5 s. If it runs in a terminal, the terminal stays open.

The **×** hides the window until another server starts.

> **Tip:** If it says **local only**, the server only listens on `127.0.0.1` and can't be reached from your computer. Start it with `--host 0.0.0.0` (or `HOST=0.0.0.0`).

Turn the window off under **Settings → System, updates & firewall → Firewall → Show running servers as a popup** (Expert mode only; `firewall.serverPopup`, default: on, per device). Having the VM's firewall open the ports of such servers automatically requires installing with `--with-firewall`; the other firewall settings are described in the [settings reference](14-settings-reference.md).
