[English](../en/13-updates-and-system.md) | [Deutsch](../de/13-updates-and-system.md) · [← Overview](README.md)

# Updates and system

AgentDeck keeps itself up to date: you detect and install new versions right from the interface, and the same goes for the VM's system packages. This chapter also explains “About AgentDeck”, “Report a bug” and the interface language.

## Detecting new versions

AgentDeck checks GitHub by itself **every 6 hours**. If a new **signed** state is available, a notice appears at the bottom, e.g. “New version 0.3.1 available”, with three buttons:

- **What's new?** opens the **Updates** window with the changes.
- **Install now** starts the update (with confirmation).
- **Later** hides the notice for this version.

In addition, a dot on the **About AgentDeck** entry (at the very bottom of the activity bar) shows that an update is ready.

> **Note:** Only a state with a valid signature is installed. If a version shows “(not signed, will not be installed)”, AgentDeck does not offer it.

## The “Updates” window

To open it:

1. Click **About AgentDeck** at the very bottom of the activity bar (on a phone under **More**).
2. In the **Updates** row, click the link (“up to date – details” or “Version … available – details”).

The window shows:

- **Running** – the running version and branch.
- **Branch** – which branch is checked (change it under **Settings → System, updates & firewall**).
- **On GitHub** – the newest version there and its date.
- **Checked** – when it last looked (automatically every 6 hours).
- For a new version, the list of changes per version.
- **Log of the last installation**, to expand.

Buttons: **Check now** looks immediately, **Install now** starts the update, **Close** closes the window.

## Installing an update

1. Click **Install now** (in the notice at the bottom, in the **Updates** window or under **Settings → System, updates & firewall**).
2. Confirm the prompt with **Install**. It names the version and branch and says what happens:
   - **VM installation:** AgentDeck downloads the signed state from GitHub, sets it up and restarts – usually in under a minute, a few minutes longer with a new Claude or Codex version. **Running terminal sessions are kept.**
   - **Docker:** The Docker host fetches the signed state, rebuilds the container and restarts it (5–15 minutes depending on the machine). **Running terminal sessions will end.**
3. The **Update running …** window shows the log live, a progress bar with percentage, the current step and the estimated time left. The estimate is based on how long the last update took; the first time it is still rough.
4. While AgentDeck restarts, it says “AgentDeck is restarting – connection briefly interrupted, the log continues …”.
5. At the end you see **Update complete** with “Version … is running. Please reload the page.” Click **Reload**.

> **Tip:** You can close the window; the update continues without it. While it runs, AgentDeck shows “An update is being installed.” at the bottom with **View log** – on other devices too.

If an update fails, you see **Update failed**: the previous version keeps running, details are in the log. If the new version does not start after installation, the installer automatically restores the previous one.

After an update, other open browsers show “AgentDeck has been updated (… → …). Reload to use the new version.” The first time you open the new version, “New in version …” appears once with a link to **What's new?**.

## Choosing the update branch and version

Under **Settings → System, updates & firewall → AgentDeck updates** you decide what is checked and installed.

**Switching the branch:**

1. Under **Branch**, choose:
   - **main – regular versions** or
   - **beta – pre-release for testing** (versions like `0.3.1-beta.2`; before 0.3.0 the branch was called `test`).
2. AgentDeck immediately checks the selected branch. Its state is then offered for installation, e.g. “Install branch beta”.
3. Click the button and confirm.

Only the selected branch is checked and installed, including the automatic check every 6 hours. Going back to **main** works even if that means an older version (with a note in the prompt).

**Installing a specific version:**

1. Under **Choose version**, pick a version from the list (“– specific version –”). Pre-releases are marked “Beta”, the running one “running”.
2. Click **Install** and confirm.

Older versions are possible too; features added after them will be missing. All published versions from **0.3.0** on are available. If the list is empty, **Check now** fetches it from GitHub.

## Docker updates (host helper)

In the Docker variant, a helper on the Docker host performs the update. It is set up once in the folder `docker/`:

```bash
sudo ./host/install-host-helper.sh
```

- Without the helper, **Settings → System, updates & firewall** shows “Updates are not done through the interface here (e.g. in the Docker container: update.sh)”.
- If the helper is too old for choosing branch and version, the page tells you what to do: in the folder `docker/`, run `./update.sh` once and then `sudo ./host/install-host-helper.sh`.

## What's new?

The **What's new?** window lists the changes of every version, newest first; the running version is marked “running”. Open it via **About AgentDeck → What's new?** or via the notice after an update. The entries appear in the selected language.

## VM system packages (apt)

Under **Settings → System, updates & firewall → System packages (apt)** you update the VM's operating system without signing in via SSH.

1. The page shows how many updates are available, how many of them are security updates, and when the package lists were fetched.
2. Click **Fetch package lists** (apt update) to refresh the lists.
3. The table shows **Package**, **Installed**, **New** and **Source**; security updates have a shield icon. With more than 10 packages, the **Filter packages …** field helps.
4. Click **Update all** and confirm. AgentDeck first fetches the package lists and then installs all available updates (apt upgrade, nothing is removed).
5. The **Log** runs live.

Services are not restarted automatically, terminal sessions keep running.

> **Note:** If the required helper is missing on the server, you see “The system package helper is still missing (it will be set up the next time AgentDeck is deployed)”. The list is up to date anyway.

## Restarting the VM

If a system update requires a restart, the header shows **Restart pending**.

1. Click **Restart pending** – this opens **Settings → System, updates & firewall**.
2. Under **VM restart** you see which packages trigger the restart and how many terminal sessions will end.
3. Click **Restart VM now …** and confirm with **Restart**.

AgentDeck is unreachable for about a minute and reconnects by itself afterwards. **Running terminal and AI sessions will end; unsaved changes in the editor will be lost.** The button only appears when an update really requires the restart, and it is disabled while a package update is running.

## About AgentDeck

The fixed last entry of the activity bar (on a phone in the **More** menu) opens **About AgentDeck** with:

- **Version** and the link **What's new?**
- **Updates** – status and link to the **Updates** window
- **Revision** (exact state) and **Deployed** (date)
- **License** (AGPL-3.0) and **Source code**
- **Server** (name of the machine)
- Credits and links, plus the buttons **Report a bug**, “Buy me a Coffee” and **Close**

## Report a bug

**Report a bug** reports a bug or an idea as a GitHub issue. AgentDeck prepares the report and opens the GitHub page; you submit it there. AgentDeck itself uploads nothing and needs no GitHub access.

**Open it** via **About AgentDeck → Report a bug**, the command palette (“Report a bug …”) or the right-click menu in the terminal.

1. Choose **Error** or **Idea / request**.
2. Enter a **Title** (“In short: what happened?”) and a **Description** (“What did you do, what happened, what did you expect?”).
3. Under **Technical details (copied into the form)** you choose whether **Version, browser, device** and **Recent errors in the browser** are included. Your own address, IP addresses and user names in paths are masked.
4. **Open on GitHub** opens the target repo's form pre-filled in a new tab (GitHub sign-in required). Check everything there, drag **images or videos** into the text field if needed and submit.

You set the target under **Settings → System, updates & firewall → Report a bug** (`bugs.repo`, default `Ice-Cue/AgentDeck`). Another repo needs the issue forms `fehler.yml` and `idee.yml` from `.github/ISSUE_TEMPLATE`, otherwise an empty form appears.

> **Note:** Reports in the AgentDeck repo are public. Do not include passwords, keys or private addresses, and look at images before attaching them.

## Language

AgentDeck is available in **German** and **English**.

1. Open **Settings → Appearance & layout → Language**.
2. At the top, under **Changes apply to**, choose whether the language applies to **This device** only or to **All devices**.
3. Choose **Deutsch** or **English**. The page then reloads.

Set globally, the language also applies to server messages without a device, such as notifications. The `deck` and `agentdeck-admin` commands and **What's new?** also follow the selected language. On a fresh installation, setup asks for the language; it then becomes the start language. Existing installations stay in German until you switch.

## Cleaning up disk space

A click on **Disk** in the middle of the header (or **Disk space** in the activity bar and command palette) opens the overview. AgentDeck scans by itself the first time, later with **Scan again**.

- **Safe to delete:** `node_modules` and Python environments in projects, known caches (npm, pip, Gradle, Go, Playwright …) and the trash. Tick the entries and **delete** them. Packages come back with `npm ci` or `npm install`; caches fill up again when needed. Only the contents of the trash are gone for good.
- AgentDeck checks again right before deleting and leaves anything that is checked into git, lacks its package list, or is being used by a program on the server. It cannot detect programs that run on another computer via the network drive.
- **Largest folders** and **Largest files** show the rest. In the wiki and in projects you can show entries in the explorer or move them to the trash; space is only freed when you empty it. Everything else is display only.

## See also

- [Installation](02-installation.md) – updates on the server with `sudo agentdeck-deploy` and signature verification
- [Settings reference](14-settings-reference.md#system-updates--firewall)
- [Troubleshooting → Update hangs or fails](16-troubleshooting.md#update-hangs-or-fails)
