[English](../en/01-getting-started.md) | [Deutsch](../de/01-getting-started.md)

[← Manual overview](README.md)

# Getting started

## What is AgentDeck?

AgentDeck is a self-hosted web interface for AI coding CLIs: **Claude Code**, **OpenAI Codex**, **pi** (your own models via an OpenAI-compatible API) and the **Google Antigravity CLI**. It runs on its own VM (or in a Docker container) in your home network, and you use it from any browser – PC, tablet or phone.

What you get:

- **Persistent terminals:** every terminal runs as a tmux session on the server. Closing the browser, switching devices or losing the connection does not end it – you simply pick up where you left off.
- **AI sessions** with several accounts (profiles) side by side, including automatic profile switching when a quota runs low.
- **Files:** explorer, preview, editor, gallery and git changes view.
- **Projects**, a **wiki** maintained by the AI, **GPU jobs** (Blender, ComfyUI) on a Windows PC, SSH hosts and network drives.
- A bilingual interface (English/German).

> **Note:** AgentDeck is a shell in the browser. Whoever is signed in can run commands and reach the credentials of your AI accounts and SSH keys. Only run it in your local network behind a reverse proxy with an access list for LAN and VPN – never on a server with a public IP address. See [Security and access](15-security-and-access.md).

## Key terms

| Term | Meaning |
|---|---|
| **Device** | A browser you use AgentDeck in, e.g. "Office PC" or "Phone". Layout, activity bar, keyboard shortcuts and device settings are saved per device on the server. |
| **Panel** | A window inside AgentDeck: Terminal, Editor, Preview, Explorer, Wiki, Projects, Sessions, GPU jobs, Profiles, Quotas, Disk space, Settings and more. Panels are shown as tabs and can be docked anywhere. |
| **Layout** | The arrangement of panels on the screen. **Layout templates** such as "AI only", "AI + editor" or "Workspace" switch the whole arrangement with one click. |
| **Session** | A terminal session (tmux) on the server. It keeps running when you close the browser. An **AI session** is a session in which an AI CLI runs with a profile. |
| **Profile** | An account for an AI CLI, e.g. "claude-private" and "claude-work". Each profile has its own sign-in, history and settings; several can run at the same time. |
| **Provider** | The AI program behind a profile: Claude Code, OpenAI Codex CLI, pi or Google Antigravity CLI. Providers are installed and updated under **Profiles → Provider**. |
| **Project** | A folder in the projects folder (`/home/deck/projekte`), with git status, sessions and project settings. |
| **Wiki** | A folder of linked Markdown notes (an Obsidian vault, by default `/home/deck/vault`) that the AI maintains for you – your second brain. |

More details: [AI sessions](04-ai-sessions.md), [Profiles and providers](05-profiles-and-providers.md), [Projects](08-projects.md), [Wiki and memory](10-wiki-and-memory.md).

## First start after the installation

Before you start: AgentDeck must be installed, a password must be set, and the reverse proxy with HTTPS must be in place (see [Installation](02-installation.md)). Without HTTPS, signing in does not work.

### Sign in

1. Open the address you entered during the installation, e.g. `https://agentdeck.example.com`.
2. Enter your password and click **Sign in**.

If the page says "No password has been set yet", run `agentdeck-admin set-password` on the server (see [Installation](02-installation.md#setting-and-changing-the-password)).

> **Note:** After 5 failed attempts, your IP address is blocked for 15 minutes. A sign-in is valid for 12 hours.

### Set up the device

The first time you open AgentDeck in a browser, it asks **"Which device is this?"**.

1. Enter a **Name**, e.g. "Office PC" or "Phone".
2. Choose the **Type**: **Desktop (docking layout)** or **Phone**. AgentDeck suggests the type that fits your browser.
3. Click **Create new device**.

Alternatively, choose an existing device from the list below to take it over (e.g. after clearing your browser data).

The assignment of a browser to a device is stored only in the browser. You can rename, reassign or delete devices later under **Settings → Account, devices & backup → Devices**.

### Your first AI session in 5 steps

1. **Install a provider:** Open the **Profiles** panel (activity bar on the left), switch to the **Provider** tab and click **Install** next to the provider you want, e.g. Claude Code. (If you already chose the CLI during the installation, it is marked as installed.)
2. **Create a profile:** In the **Profiles** tab, click **New profile**, enter a name (e.g. `private`), choose the provider and the sign-in method **Login in the terminal**, and save.
3. **Start the session:** Click the robot icon at the top of the activity bar (**New AI session …**, or press Ctrl+Alt+A). Choose the **Profile** and the **Folder** – by default the wiki – and click **Start**.
4. **Sign in to the AI account:** The first session of a new profile needs a sign-in. For Claude Code, type `/login` in the terminal, open the link, sign in and paste the code back into the terminal. For Codex and Antigravity, use the sign-in icon on the profile in the **Profiles** panel ("Sign in (opens a terminal with link and code)").
5. **Start working:** Type your request into the terminal. You can close the browser at any time – the session keeps running and reappears on the next visit or on another device in the **Sessions** panel.

> **Tip:** If you start your first session in the wiki, the AI explains how the wiki works and guides you through the first steps. See [Wiki and memory](10-wiki-and-memory.md).

### Change the language

The interface is available in English and German. On a fresh installation, the language you chose in the installer is the initial language.

1. Open **Settings → Appearance & layout** (gear icon in the activity bar, or Ctrl+,).
2. At the top, under **Changes apply to**, choose **This device** or **All devices**.
3. Under **Language**, choose **English** or **Deutsch** (setting `ui.language`).

The page reloads after the change. If you set the language for **All devices**, it also applies to server messages that do not belong to a device (e.g. notifications) and to the `agentdeck-admin` commands. The sign-in page uses the language last used in this browser, otherwise the browser language.

## Next steps

- [The interface](03-interface.md) – activity bar, panels, layouts, keyboard shortcuts and phone view
- [AI sessions](04-ai-sessions.md) – everything about starting and managing AI sessions
- [Settings reference](14-settings-reference.md) – all settings at a glance
