[English](../en/05-profiles-and-providers.md) | [Deutsch](../de/05-profiles-and-providers.md)

[← Overview](README.md)

# Profiles and providers

A **provider** is an AI tool for the terminal, e.g. Claude Code. A **profile** is an account with that provider, with its own login, its own history and its own settings. You can create several profiles per provider (e.g. “private” and “work”) and use them at the same time.

Everything for this is in the **Profiles** panel (activity bar or command palette **Open Profiles**). It has three tabs: **Profiles**, **Provider** and **Shared rules** (see [AI sessions](04-ai-sessions.md#memory-and-rules)).

## Contents

- [The providers](#the-providers)
- [Install and update a tool](#install-and-update-a-tool)
- [Create a profile](#create-a-profile)
- [Sign in: Claude Code](#sign-in-claude-code)
- [Sign in: OpenAI Codex](#sign-in-openai-codex)
- [pi: your own models via API](#pi-your-own-models-via-api)
- [Sign in: Google Antigravity](#sign-in-google-antigravity)
- [Several accounts per provider](#several-accounts-per-provider)
- [Include wiki](#include-wiki)
- [Edit or delete a profile](#edit-or-delete-a-profile)
- [Customize or add providers](#customize-or-add-providers)

## The providers

| Provider | Sign-in | Good to know |
|---|---|---|
| **Claude Code** | subscription account (`/login` in the session) or API key | images by path, approvals in auto mode, 5-hour and 7-day quotas |
| **OpenAI Codex CLI** | ChatGPT account via device code (“Sign in” button) or API key | does not accept images by path |
| **pi** (listed as “pi (your own models via API)”) | your own servers with an OpenAI-compatible interface, optionally an API key; subscriptions via `/login` in the session | does **not** ask before running commands |
| **Google Antigravity CLI (Gemini)** | Google account via link and code (“Sign in” button) | free with a weekly quota; every profile has its own Google account |

In the **Provider** tab each entry shows whether it is **verified**, whether the tool is **installed**, which config variable it uses and how it accepts images.

## Install and update a tool

AgentDeck installs the tools for the user `deck`, without root rights and only via verified official methods (e.g. for Claude Code it checks the signature, for the others the checksum).

1. **Profiles** panel → **Provider** tab.
2. Click **Install** next to the provider you want. The progress appears above as a log (“Installing …: running …”, at the end “done” or “failed”).
3. To update later, click **Update**. If there is no new version, nothing is downloaded.
4. **Remove** uninstalls the tool (after confirmation). The profiles' config folders with login and history are kept.

For Claude Code you choose the **Claude Code update channel** (`ai.claudeChannel`) under **Settings → AI sessions → Sessions**: “stable” (default) is about a week old and skips versions with major bugs; “latest” brings every version immediately.

> **Tip:** During the first installation, `install.sh` asks which tools to install right away; later you can also use `install.sh --with-cli claude,codex` (see [Installation](02-installation.md)).

## Create a profile

1. **Profiles** panel → **Profiles** tab → **New profile**.
2. Enter a **Name**, e.g. “private” or “work”.
3. Choose the **Provider**. The **Color** is taken from the provider; you can change it. It later colors the tabs and bar of the sessions.
4. Choose the **Sign-in method**:
   - **Login in the terminal (AgentDeck stores nothing)**: you sign in within the tool itself; the login is kept in the profile's config folder.
   - **API key**: only for providers that accept a key via a variable (Claude Code, Codex, pi). Paste the key. It is stored as a file with permissions 600 on the server, never shown again and only passed on when a session starts.
5. Accept or change the **Config folder**. The default is `~/.ai-profiles/<provider>/<name>` (base folder: setting `ai.profilesRoot`). It cannot be changed after the profile has been created.
6. Optional: **Default working folder** (empty = projects folder), **Include wiki by default** and **Layout template when a session starts**.
7. **Save**.

Then sign in according to the provider, as described in the following sections. The buttons next to a profile (as icons): **Sign in**, **Models** (pi only), **Start AI session**, **Edit**, **Delete**.

## Sign in: Claude Code

Claude Code has no separate “Sign in” button. You sign in during the first session:

1. Create a profile with **Login in the terminal**.
2. Start an AI session with this profile (see [AI sessions](04-ai-sessions.md#start-a-new-ai-session)).
3. Type `/login` in the terminal and follow the link.
4. Sign in with your account in the browser and paste the code shown into the terminal.

The login is kept in the profile's config folder. For billing via the API, choose the sign-in method **API key** instead.

## Sign in: OpenAI Codex

Codex signs in with your ChatGPT account via a device code:

1. Create a profile with the provider **OpenAI Codex CLI** and **Login in the terminal**.
2. Click the **Sign in (opens a terminal with link and code)** icon next to the profile.
3. The terminal shows a link and a code. Open the link in your browser, sign in with your ChatGPT account and enter the code.
4. The window stays open when the sign-in ends and shows whether it worked. You can close it afterwards.

> **Note:** If ChatGPT rejects the sign-in, allow device code sign-in for Codex in the ChatGPT settings under Security and try again.

## pi: your own models via API

pi is a coding agent for your own models. It talks to any server with an OpenAI-compatible interface, e.g. llama.cpp, Ollama, LM Studio, vLLM or OpenRouter. You sign in to subscriptions (e.g. Claude, ChatGPT) in the session with `/login`.

> **Note:** pi does **not** ask before commands and file changes; it runs them directly with all permissions of the user `deck`, including its SSH access. Best use pi only in project folders where that is not critical.

**Setup:**

1. **Provider** tab → click **Install** next to **pi (your own models via API)**.
2. **Profiles** tab → **New profile** with the provider pi. If a server needs a key (e.g. OpenRouter), choose the sign-in method **API key** and enter the key.
3. Click the **Models** icon next to the profile (“Models and custom endpoints (models.json)”). The assistant opens in the **Simple** tab.
4. Choose a template at the bottom and click **Add server**:
   - **Own computer on the home network (llama.cpp, Basalt, vLLM)**
   - **Ollama** (Ollama must listen on the network, `OLLAMA_HOST=0.0.0.0`)
   - **LM Studio** (start the server there and turn on “Serve on local network”)
   - **OpenRouter (internet, paid, with key)**
   - **Other OpenAI-compatible service**
5. Enter the **Server address** (usually ending in `/v1`) and choose under **Key**: **No key needed (own server on the home network)**, **Key from the profile (recommended for internet services)** or **Enter key here (stored in plain text in the file)**.
6. Click **Fetch models from server**, tick the models you want and click **Apply selected**. Alternatively add them by hand with **+ Model**.
7. **Save**. If something is still missing (e.g. the address or a model ID), the assistant shows it beforehand under “To sort out before saving”.
8. Start a session and choose the model with `/model`. In running sessions, `/model` reloads the changed file.

You can add more servers and models at any time. If you like, edit the same file in the **JSON** tab. The **Quotas** panel shows the state of your own servers (reachable, model, speed, GPU), see [Quotas and profile switch](06-quotas-and-profile-switch.md).

## Sign in: Google Antigravity

The Antigravity CLI (successor of the Gemini CLI) uses a Google account with a free weekly quota. Every Antigravity profile has its **own** Google account.

1. **Provider** tab → click **Install** next to **Google Antigravity CLI (Gemini)**.
2. Create a **New profile** with this provider and **Login in the terminal**.
3. Click **Sign in** next to the profile. The terminal shows a Google link.
4. Open the link in your browser, sign in with the Google account you want and paste the code shown into the terminal.
5. On the first session start with a new account, Antigravity asks once about the terms of use and whether it may trust the folder.

Good to know:

- If a profile has no status line yet, AgentDeck adds one when a session starts: project, model, context and quotas (5 hours, week) as bars. Your own `statusLine` in the profile's `settings.json` stays unchanged.
- The first Antigravity profile takes over an existing sign-in; every further profile signs in by itself.
- A session with a profile that is not signed in yet does not start; it points you to **Sign in** instead. Signing in on Antigravity's welcome screen does not work in AgentDeck; always use the button on the profile.
- Technically every Antigravity session starts with its own home folder for the profile. Everything except the Antigravity sign-in is linked into it, so SSH, git and other programs work as usual.

## Several accounts per provider

Simply create another profile with the same provider, e.g. “claude1” and “claude2”. Each profile has its own config folder and therefore its own account. Several profiles can run at the same time.

- **Shared history:** with **Shared session history** (`ai.sharedSessions`, default on), `/resume` shows the conversations of all profiles of that provider in every profile (Claude, Codex, Antigravity).
- **Switch account:** continue a running conversation with another account using the arrow icon **Continue with another profile**, or automatically when a quota runs low if you like. Step by step: [Quotas and profile switch](06-quotas-and-profile-switch.md#step-by-step-two-claude-accounts-with-automatic-switching).
- **Shared rules and memory** apply to all profiles, see [AI sessions](04-ai-sessions.md#memory-and-rules).

## Include wiki

“Include wiki” gives a session that runs e.g. in a project additional access to the wiki. The AI can then look things up there and update the project's wiki page when the work is done.

- **Once:** turn on **Include wiki** in the **New AI session** dialog.
- **Always for a profile:** turn on **Include wiki by default** in the profile. The dialog then uses that as its default.
- Claude Code, Codex and Antigravity get the wiki as an extra folder. pi has no extra folder option; it gets a note about the wiki folder and the wiki's rules (`CLAUDE.md`) instead.
- If the session starts in the wiki anyway, it is not included a second time.
- Before a session with wiki access, AgentDeck saves unsaved changes in the wiki (question “Unsaved changes in the wiki”).

You can recognize a session with the wiki included by the book icon in the bar above the terminal, and a profile by “Wiki included by default”.

## Edit or delete a profile

- **Edit** (pencil icon): name, color, sign-in method, API key, default working folder, wiki and layout template can be changed. Provider and config folder stay fixed. A stored key is only shown masked; leaving the field empty keeps it, **Delete** next to it removes it.
- **Delete** (trash icon):
  1. Confirm the question.
  2. AgentDeck then asks whether the config folder should be deleted as well. It contains the account's login, history and settings; **Cancel** keeps it.
  3. If the profile has an API key, AgentDeck also asks whether to delete it.

## Customize or add providers

For advanced users: in the **Provider** tab the pencil icon opens a provider's fields, e.g. **Command**, **Additional arguments**, **Config variable**, **API key variable**, **Option for extra folder**, **Instructions file**, **Image reference**, **Color** and **Active**. **Add provider** creates your own tool. If you changed a built-in provider, **Restore original** resets it.

> **Note:** A provider you add yourself counts as **not verified**. AgentDeck does not install it; you have to provide the program yourself.
