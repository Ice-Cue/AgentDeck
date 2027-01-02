<p align="center">
  <img src="web/public/icon.svg" width="96" alt="AgentDeck logo">
</p>

<h1 align="center">AgentDeck</h1>

<p align="center">Self-hosted web interface for Claude Code, Codex, pi and other AI coding CLIs.<br>Terminals keep running when you switch devices or lose the connection.</p>

<p align="center">
  <img src="docs/images/screenshot-ai-session.png" alt="Claude Code working in AgentDeck: session on the left, the changed file updating live on the right" width="900">
</p>

**🇬🇧 English** | [🇩🇪 Deutsch](README.de.md)

📖 **[User manual](docs/manual/en/README.md)** – every function explained step by step.

AgentDeck is a lean, self-hosted web interface for AI coding CLIs such as Claude Code, Codex, pi and the Google Antigravity CLI. It runs on a VM or Proxmox container in your home network (installed with `install.sh`) or as a Docker container (see [docker/](docker/README.md)); the terminals survive device switches and connection drops. It is meant to be reachable only from the LAN and via VPN.

> **Status: version 0.3 (December 2026), in daily use by the author.** Included:
> - Sign-in, service, installation with rollback, configuration and persistent terminals via tmux
> - AI sessions (Claude Code, Codex, pi for your own models, Google Antigravity) with several account profiles and approvals (auto mode)
> - Images, PDFs and archives into the terminal, explorer, preview, editor, gallery and changes view
> - Projects, wiki maintenance, GPU jobs via a Windows worker (Blender, ComfyUI)
> - SSH keys and hosts, including shell and explorer on the hosts
> - Network drives (Samba), firewall in the VM, phone view and PWA
> - Docker variant (amd64/arm64, e.g. Raspberry Pi 5), German and English interface
>
> Installation is tested on fresh Ubuntu 26.04 VMs and Proxmox containers. AgentDeck is a one-person project: issues are welcome, see [Contributing](CONTRIBUTING.md).

> [!WARNING]
> **Only run it in the local network – not on a root server, VPS or other machines with a public IP.**
> AgentDeck is a shell in the browser: whoever is signed in runs commands, starts AI sessions and has access to the credentials of the AI accounts and the SSH keys. A single password is not enough for that on the open internet, and the firewall feature (`--with-firewall`) takes over the firewall of the whole machine.
> AgentDeck is meant for a VM or a device in the home network behind a reverse proxy (Nginx Proxy Manager or similar) with an access list for LAN and VPN only. When you are away, go through a VPN into the home network (WireGuard, Tailscale/Headscale), never via a public address.

## Screenshots

<table>
  <tr>
    <td width="66%" valign="top"><b>Wiki as shared memory:</b> the AI ticks off the item on the project page.<br><br><img src="docs/images/screenshot-wiki.png" alt="Wiki page in the preview, updated by the AI"></td>
    <td valign="top"><b>Same session on the phone:</b> pick it up anywhere.<br><br><img src="docs/images/screenshot-phone.png" alt="The running Claude session in the phone view"></td>
  </tr>
</table>

## Contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Update](#update)
- [Uninstallation](#uninstallation)
- [HTTPS via Nginx Proxy Manager (or similar)](#https-via-nginx-proxy-manager-or-similar)
- [Terminals](#terminals)
- [AI sessions and profiles](#ai-sessions-and-profiles)
- [Images and screenshots into the terminal](#images-and-screenshots-into-the-terminal)
- [Files: explorer, preview, editor](#files-explorer-preview-editor)
- [Projects](#projects)
- [The wiki: a second brain, maintained by the AI](#the-wiki-a-second-brain-maintained-by-the-ai)
- [Wiki: backup, session changes, search](#wiki-backup-session-changes-search)
- [GPU jobs and worker](#gpu-jobs-and-worker)
- [Desktop app for Windows](#desktop-app-for-windows)
- [Network drives on Windows (Samba)](#network-drives-on-windows-samba)
- [Customizing the interface](#customizing-the-interface)
- [Extending: new setting, new panel](#extending-new-setting-new-panel)
- [Firewall in the VM](#firewall-in-the-vm)
- [Administration on the server](#administration-on-the-server)
- [Terms of use of the AI providers](#terms-of-use-of-the-ai-providers)
- [Security](#security)
- [Structure](#structure)
- [Contributing and security reports](#contributing-and-security-reports)
- [License](#license)

## Requirements

- VM with **Ubuntu Server 26.04 LTS** (main target) or **Debian 13**. With Ubuntu, choose the minimal installation and only enable the OpenSSH server in the installer.
- Two disks are recommended: the system disk (32 GB) and an **empty** data disk. install.sh formats the data disk after confirmation and mounts it as `/home/deck`.
- Internet access to `nodejs.org`, `registry.npmjs.org` and `github.com`.

**VM size** (measured on a running installation: system and AgentDeck need about 0.6 GB RAM, each running AI session about 0.2–0.5 GB, plus whatever the AI starts, e.g. builds or test servers; an update briefly builds with about 1–1.5 GB):

| | Minimum | Recommended | Many sessions |
|---|---|---|---|
| Use | 1–2 AI sessions at a time | 3–5 sessions, builds alongside | 6+ sessions, large builds |
| CPU cores (type host) | 2 | 4 | 6–8 |
| RAM (no ballooning) | 4 GB + 2 GB swap | 8 GB + 4 GB swap | 12–16 GB |
| System disk | 20 GB | 32 GB | 32 GB |
| Data disk (`/home/deck`) | 20 GB | 50 GB | 100 GB or more, depending on projects |

The VM does not need a GPU: Blender and ComfyUI run via the GPU worker on another computer.

**Proxmox container (CT) instead of a VM:** `install.sh` also runs in a Proxmox CT (tested with Ubuntu 26.04, including Samba, firewall, Claude Code and Codex). Sizes as above, plus:
- **unprivileged** and with `nesting=1` (Options → Features), never privileged
- instead of the data disk, add a **mount point** for `/home/deck` (Resources → Add → Mount Point); `install.sh` detects it and formats nothing
- the inotify limits are read-only inside a CT: set `fs.inotify.max_user_watches=524288` and `fs.inotify.max_user_instances=512` on the **Proxmox host** if `install.sh` warns
- A CT shares the kernel with the host and is therefore less isolated than a VM. AgentDeck is a shell in the browser with AI sessions – if you want the best separation from the host, use the VM.

### Creating the VM in Proxmox

1. Download the ISO for Ubuntu Server 26.04 LTS and compare the SHA256 with the corresponding `SHA256SUMS`. Then upload it under *local → ISO Images*.
2. *Create VM*:
   - System: q35, SeaBIOS (or OVMF with EFI disk), SCSI controller **VirtIO SCSI single**, **Qemu Agent** on
   - Disks: scsi0 with 32 GB and scsi1 as data disk, both with Discard and IO thread
   - CPU: 4 cores, type **host**
   - RAM: 8 GB (at least 4 GB), ballooning off
   - Network: VirtIO on the LAN bridge
3. Ubuntu installer:
   - "Ubuntu Server (minimized)"
   - Storage: "Use an entire disk", **scsi0 only**, without LVM
   - OpenSSH server only, no snaps
4. Create a fixed DHCP reservation for the VM on the router.

## Installation

```bash
git clone https://github.com/Ice-Cue/AgentDeck.git /usr/local/src/AgentDeck
cd /usr/local/src/AgentDeck
sudo ./install/install.sh            # interactive
sudo ./install/install.sh --dry-run  # only show, change nothing
```

With an answer file, without questions (template: `install/install.conf.example`):

```bash
cp install/install.conf.example /root/agentdeck.conf   # adjust
sudo ./install/install.sh --config /root/agentdeck.conf
```

| Option | Meaning |
|---|---|
| `--config <file>` | Basic settings from an answer file. The file is only read, not executed. |
| `--data-disk /dev/sdb` | Specify the empty data disk explicitly |
| `--reconfigure` | Ask for the basic settings again |
| `--lang de\|en` | Language of the installation and, on a new installation, of AgentDeck |
| `--dry-run` | Trial run without changes |
| `--yes` | Answer questions with the suggestion. Formatting still requires `FORMAT_DATA_DISK=yes` or typing `FORMAT` (`FORMATIEREN` in a German installation). |
| `--with-samba` | Network drives `wiki` and `projekte`, see [Network drives on Windows](#network-drives-on-windows-samba) |
| `--with-dev-tools` | Tools for the projects (`node`/`npm`, `gh`, `rsync`, `php`, `jq`, `zip`), basic git settings and a separate SSH key for deck (never overwritten; a human adds it on servers and at GitHub). Stays active on updates |
| `--with-firewall` | Firewall in the VM, see [Firewall in the VM](#firewall-in-the-vm). Stays active on updates |
| `--with-cli <list>` | Install AI CLIs, e.g. `claude`; `keine` = none. Without this option, the first installation asks. |

**What install.sh does:**
1. Checks the system, storage and internet access.
2. Installs packages via apt, no snaps.
3. Checks automatic security updates (without automatic reboot).
4. Starts the QEMU guest agent.
5. Installs **Node.js 26 LTS** from nodejs.org. It verifies the GPG signature of the checksum list (release keys from `nodejs/release-keys`) and the SHA-256 of the archive. Target is `/opt/agentdeck/node`.
6. Sets up the data disk.
7. Creates the user `deck` **without sudo**, with lingering.
8. Creates the folders.
9. Raises the inotify limits.
10. Generates `/etc/agentdeck/config.json`.
11. Builds the app as `deck` (`npm ci`, build) and puts it into `/opt/agentdeck/app`. The code belongs to root so that the service cannot change it.
12. Sets up the systemd service `agentdeck`.
13. Sets the initial password.
14. Starts the service and checks whether it responds.

The log is in `/var/log/agentdeck-install.log` and contains no passwords.

**Initial password without asking:** set `PASSWORD_FILE=/root/pw.txt` in the answer file. The file contains one line and must have permissions 600. Delete the file afterwards.

## Update

```bash
sudo agentdeck-deploy
```

**From the interface:** AgentDeck checks for a new version every 6 hours (`agentdeck-update-check.timer`, only `git fetch`) and, for a new signed state, shows a notice with "What's new?". "About AgentDeck → Updates → Install now" starts `agentdeck-deploy` via a request (`agentdeck-update-install.path`); a window shows the log live, even across the restart. For the Docker variant, `docker/host/install-host-helper.sh` sets up the same on the host.

`agentdeck-deploy` fetches the new state into `/usr/local/src/AgentDeck`, verifies the **commit signature** and only then starts `install.sh` (safe against interruption via `systemd-run`, with `/root/agentdeck.conf` if present). A state without a valid signature is not installed.

- **Why:** `deck` – and therefore every AI session – often has a GitHub key and could push to the repo the installation updates from (e.g. your own fork). `install.sh` runs as root; without the check, such a state would be executed with root permissions on the next update.
- **Signing keys:** On the first installation, `install.sh` copies the project's public signing key from `allowed_signers` in the repo to `/etc/agentdeck/allowed_signers` (owner root). Fingerprint for checking: `SHA256:/r2Ao55WPPfSRpemAygOY1fYg9CA7sdGdxIXFRLp6YQ` (ED25519). An existing file is never overwritten.
- **Own fork:** create your own signing key (`ssh-keygen -t ed25519 -f ~/.ssh/agentdeck_signing`, then `git config gpg.format ssh`, `git config user.signingkey ~/.ssh/agentdeck_signing.pub`, `git config commit.gpgsign true`), enter it in `allowed_signers` of your fork and in `/etc/agentdeck/allowed_signers` on your VM. Never copy the private signing key to the VM.

A repeated run detects the installation and then works like this:
- It backs up `/etc/agentdeck` and `/var/lib/agentdeck` to `/var/backups/agentdeck/` (the last 10 backups are kept).
- It skips completed steps and updates code and dependencies.
- It only restarts the service after confirmation.

The previous program version stays as `/opt/agentdeck/app.vorher`.

## Uninstallation

```bash
sudo ./install/uninstall.sh            # remove service and program, data stays
sudo ./install/uninstall.sh --purge    # additionally /etc/agentdeck, /var/lib/agentdeck, backups
```

Even with `--purge`, the user `deck` and `/home/deck` are never deleted. That is where the vault, projects, `~/.ssh` and `~/.ai-profiles` live.

## HTTPS via Nginx Proxy Manager (or similar)

AgentDeck itself only speaks HTTP. Signing in, however, only works via HTTPS (cookie `__Host-agentdeck` with `Secure`), so a **reverse proxy with HTTPS is required**. Here is the setup with Nginx Proxy Manager (NPM) in the LAN:

1. **DNS:** The name, e.g. `agentdeck.example.com`, is resolved **only locally**, for example in Pi-hole, and points to the NPM. There is no public DNS entry.
2. **Certificate:** *SSL Certificates → Let's Encrypt via DNS*, provider Cloudflare. The API token only needs the permission "Zone → DNS → Edit" for that one zone. NPM briefly creates a TXT record for this; no port forwarding is needed.
3. **Access list:** `allow` for the LAN and WireGuard network, then `deny all`.
4. **Proxy host:**
   - `http://<VM-IP>:8420`, **Websockets Support on**, Block Common Exploits on, select the access list
   - SSL: select the certificate, Force SSL, HTTP/2 and HSTS on
   - Under *Advanced* enter:
     ```
     proxy_read_timeout 1d;
     proxy_send_timeout 1d;
     client_max_body_size 60m;
     ```
5. **Firewall:** Port 8420 of the VM is only reachable from the NPM. With the Proxmox firewall: rule `in / ACCEPT / tcp / source <NPM-IP> / dest. port 8420`.

**Similar proxies** (Caddy, Traefik, nginx, Apache) work the same way: HTTPS, **pass WebSockets through**, target `http://<VM-IP>:8420`, long timeouts for WebSockets (1 day), uploads up to 60 MB, access only from LAN/VPN. `TRUST_PROXY` during installation is the IP the proxy comes from.

**Without your own domain**, a self-signed certificate remains, e.g. with Caddy and `tls internal` directly on the VM. Then install the root certificate of the Caddy CA as trusted on every device. Merely clicking away the warning is enough for signing in, but then PWA and service worker are missing. Step by step instructions (with CA installation for Windows, macOS, iPhone, Android) are in the [Docker guide](docker/README.md#variant-b-without-npm--caddy-on-the-same-device); they apply to the VM in the same way, with Caddy as a package (`apt install caddy`) and `/etc/caddy/Caddyfile`.

## Terminals

Every terminal session is a **tmux session on the server**. The browser terminal (xterm.js) only attaches to it. Closing the browser, switching devices, closing the panel or a dropped connection therefore do not end the session. The terminal reconnects by itself; tmux redraws the screen.

- **Structure:**
  - The tmux server runs as a **separate user service** of `deck` (`agentdeck-tmux`, socket `/var/lib/agentdeck/tmux/tmux.sock`, configuration `/etc/agentdeck/tmux.conf`).
  - A restart or update of AgentDeck does not end any sessions; install.sh never restarts this service.
  - The shells also do not run under the systemd hardening of the web service, but as normal processes of `deck`.
  - **A restart of the VM ends all sessions.** They then appear as "ended (VM restart)" and can be reopened in the same folder with "Restart".
- **Controls:**
  - A terminal panel without a session offers "New shell" or a running session to attach to.
  - The *Sessions* panel lists all sessions with folder, start time and the devices on which they are currently open.
  - A session is only ended deliberately via the red button, with confirmation.
  - Ctrl+Alt+N opens a new shell.
- **Several devices on one session:** A session may be open in several panels and on several devices at the same time. tmux uses `window-size latest`: the window has the size of the device that was last typed on; the others show the same content (possibly with a margin or cut off). After switching to the phone, the session adapts to the phone, and when switching back, to the PC again.
- **Copy and paste:**
  - Text selected with the mouse stays selected; **Ctrl+C** copies it to the clipboard (tmux copies via OSC 52). Without a selection, Ctrl+C goes to the program as usual. If you want copying right on selection: *Settings → Terminal → Copy on select*.
  - "c to copy" in Claude also works (tmux `allow-passthrough`).
  - **Right-click → "Copy link"** finds links even across several lines.
  - **Ctrl+Shift+C** copies a selection of the browser terminal.
  - **Ctrl+V** or Ctrl+Shift+V pastes. Can be turned off; then Ctrl+V goes to the program.
  - Right-click opens a menu.
  - Links are clickable.
- **Mouse and history:** By default the tmux mouse is on. The mouse wheel then scrolls through the session history (up to 50 000 lines, adjustable). Text selected with the mouse stays selected and is copied with Ctrl+C (see above). With Shift you select in the browser terminal itself. The tmux mouse can be turned off under *Settings → Terminal*.
- **Keyboard shortcuts:** In the terminal, Ctrl+letter, Alt+key, Tab and Esc go to the shell. Global shortcuts only take effect there with Ctrl+Shift, Ctrl+Alt or a function key.
- **Settings:** Font, size, line height (empty or 0 = from the theme), cursor shape and blinking under *Settings → Terminal → Appearance*; scrollback, copy on select, Ctrl+V, shell, start folder, history and mouse in tmux under *Settings → Terminal*.
- **On the server:**
  ```bash
  systemctl --user -M deck@ status agentdeck-tmux        # state of the tmux service
  sudo -u deck tmux -S /var/lib/agentdeck/tmux/tmux.sock ls   # list sessions
  ```

## AI sessions and profiles

- **Providers:** The templates are data (`shared/defaults/providers.json`) and can be edited under *Profiles → Providers*. Fields: command, config variable, API key variable, option for additional folders, instruction file, image format, notes, color, active. You can add your own providers, adjust the bundled ones and reset them to the original.
- **Installing:** Under *Profiles → Providers* there is "Install / Update / Remove"; the first `install.sh` run offers a selection, otherwise use `install.sh --with-cli claude`.
  - Installation is **per user `deck`, without root**, into `~/.local`.
  - Claude Code comes via the official download. It verifies the GPG signature of the `manifest.json` against the Anthropic key (fingerprint `31DDDE24DDFAB679F42D7BD2BAA929FF1A7ECACE`) and the SHA-256 of the binary.
  - The update channel (stable/latest) is under *Settings → AI sessions* and is also written into every profile.
- **Tested providers:**

  | Provider | Status |
  |---|---|
  | Claude Code | **tested (2026-11-18):** installation path, `CLAUDE_CONFIG_DIR` (`.claude.json` with the sign-in is in the profile folder too), `--add-dir`, `CLAUDE.md`, sign-in without browser (link + code), image via path |
  | OpenAI Codex | **tested (2026-12-01):** installation, sign-in with a ChatGPT account and sessions work; complete GitHub release package (`codex-package-<arch>-unknown-linux-musl.tar.gz`, SHA-256 against GitHub's `digest` field) into `~/.local/share/codex/releases/<version>-<target>`, `current` link and `~/.local/bin/codex` as a symlink to it (the single program file is not enough: Codex's background server needs the package); started with `--no-alt-screen` (runs in the normal scrollback like Claude Code; in full-screen mode Codex captures the mouse and selecting would only work with Shift), `CODEX_HOME` per profile (`auth.json` with the ChatGPT sign-in is in the profile folder), `--add-dir`, `AGENTS.md`; sign-in via the "Sign in" button on the profile (`codex login --device-auth`, link + code); sandbox via `bubblewrap` from the package sources (Ubuntu allows namespaces for it via the AppArmor profile `bwrap-userns-restrict`). In the Docker container (`AGENTDECK_CONTAINER=1`) AgentDeck appends `containerArgs` instead: `--sandbox danger-full-access --ask-for-approval on-request`; the container is the sandbox there (up to 0.2.56 `-c approval_policy="untrusted"`; Codex rejects that since version 0.177 and exits immediately) |
  | pi | **tested (2026-12-13):** tested with Qwen on a self-hosted llama.cpp-compatible server; coding agent for your own models via API (OpenAI-compatible servers such as llama.cpp, Ollama, vLLM, OpenRouter) and subscriptions via `/login`. npm package `@earendil-works/pi-coding-agent` installed with AgentDeck's npm into `~/.local/share/pi/releases/<version>` (checksum from the registry, `npm audit signatures`, no install scripts), `current` link, `~/.local/bin/pi` as a start script with a fixed Node path (updates only via AgentDeck). `PI_CODING_AGENT_DIR` per profile; it holds `models.json` with your own endpoints, editable on the profile ("Models" button), otherwise template `shared/defaults/pi-models.json`. AgentDeck sets `tuiMode: "regular"` in the profile's `settings.json` if nothing is set (in full screen pi captures the mouse). `AGENTS.md`, image via `@path`. pi has no additional folder option (`--add-dir`) but may read and write everywhere anyway; "Include wiki" therefore passes a note about the wiki folder and the wiki's `CLAUDE.md` via the provider field `contextArg` (`--append-system-prompt`). **Caution:** pi does not ask before commands and file changes and runs with all of deck's permissions. |
  | Google Antigravity CLI | **tested (2026-12-14):** sign-in with a Google account on the VM, sessions, sign-in is kept after a restart (without a keyring agy stores the token in `~/.gemini/antigravity-cli/antigravity-oauth-token-unified`; for this the process needs `XDG_RUNTIME_DIR` as in the AgentDeck terminals). Successor of the Gemini CLI (which has had no free quota since 18 June 2026). Official package as in Google's installer: manifest `…run.app/manifests/linux_<arch>[_musl].json`, package from `storage.googleapis.com/antigravity-public/`, SHA-512 against the manifest (no signature), into `~/.local/share/agy/releases/<version>`, `~/.local/bin/agy` as a start script with `AGY_CLI_DISABLE_AUTO_UPDATE=true` (updates only via AgentDeck). agy has no folder per profile: sign-in, history and settings are in `~/.gemini`, all profiles share one Google account. Sign-in via "Sign in" (`agy login --no-browser`, link + code). AgentDeck sets `altScreenMode: "never"` in `~/.gemini/antigravity-cli/settings.json` and links the shared rules as `~/.gemini/GEMINI.md` (only if nothing exists), started with `--effort high`, `--add-dir`, `AGENTS.md`. Plan mode built in (`--mode plan`). |

- **Profiles:** name, provider, color, sign-in type (sign-in in the terminal or API key), config folder (default `~/.ai-profiles/<provider>/<name>`), default folder, "Include wiki", layout template at start. Every profile has its own sign-in and history; several run at the same time.
- **API keys:**
  - They are stored as individual files with permissions 600 in `/var/lib/agentdeck/secrets/`.
  - They are only displayed masked and only set as an environment variable when a session starts.
  - In tmux they are visible to the user `deck` (`tmux show-environment`).
  - Additional encryption with a key on the same server would hardly add protection and is deliberately not pretended.
- **New AI session** (robot icon, Ctrl+Alt+A):
  - Choose profile and folder. The default is the **wiki**; adjustable under *Settings → AI sessions*.
  - "Include wiki" passes the vault via `--add-dir`.
  - If a git project has uncommitted changes, there is a notice; nothing is ever committed automatically.
  - Sessions are started via a login shell; the arguments stay separate.
- **Shared rules:** `~/.ai-profiles/gemeinsame-regeln.md` applies to all profiles. The file is linked in every profile as the provider's instruction file (Claude: `CLAUDE.md`, Codex: `AGENTS.md`, Gemini: `GEMINI.md` in the profile folder) and can be edited under *Profiles → Shared rules* or via the icon in the bar. A separate file in the profile is never overwritten. When it is first created, AgentDeck fills in the paths of vault, projects and memory (template `shared/defaults/shared-rules.md`).
- **Shared memory of all AI tools** (on by default, `ai.sharedMemory`):
  - Folder: `<vault>/.claude-gedaechtnis` (or `ai.claudeMemoryDir`). AgentDeck creates it including `MEMORY.md` when a session starts; it is part of the wiki and is backed up with it.
  - Claude Code gets it as `autoMemoryDirectory` in the profile's `settings.json`.
  - According to the shared rules, Codex and others read `MEMORY.md` at the start and store new things there. So that they may write there without asking, AgentDeck passes the folder via `--add-dir` if it is not already inside the start folder.
- **Shared session history of all profiles of a provider** (on by default, `ai.sharedSessions`; provider field `sessionsDir`):
  - Claude: `projects` in the profile folder becomes a link to `~/.ai-profiles/claude-sitzungen`. Codex: `sessions` → `~/.ai-profiles/codex-sitzungen`. This way `/resume` shows all sessions in every profile, and `claude --resume <id>` or `codex resume <id>` also works with another account.
  - This is set up when a session starts, and only if no process of the tool is currently running in that profile. Otherwise a notice appears and the next start catches up.
  - Existing histories are copied into the shared folder. For duplicates the newer file wins; nothing is deleted. The old folder stays as `projects.vor-teilung-<date>` or `sessions.vor-teilung-<date>` and can be deleted later.
  - Codex with shared history: AgentDeck records the quota per profile after every turn in `<profile>/agentdeck-usage.json` (the rollout files then belong to different accounts).
- **Antigravity: separate Google account per profile** (provider field `profileHome`): agy has no config variable and puts everything into `~/.gemini`. Every session (and "Sign in", "Quotas") therefore runs with `HOME=<profile>/home`. That folder contains its own `.gemini` folder; everything else from the real home is linked (refreshed at every start), so SSH, git and programs work as usual. The first profile takes over the existing `~/.gemini` via a link (marker file `<profile root folder>/antigravity-standardkonto`); further profiles sign in themselves. Code: `server/src/ai/profile-home.ts`.
- **Switching profile when a quota runs low** (see [Terms of use of the AI providers](#terms-of-use-of-the-ai-providers) first; `ai.autoSwitch`: off / ask / automatic, default off; thresholds `ai.autoSwitchThreshold` for 5 hours/day and `ai.autoSwitchThresholdLong` for week/month, 90 % each):
  - If a quota window of the account of a running session reaches the threshold, AgentDeck continues the conversation with another profile of the same provider (provider field `resumeArgs`, e.g. `--resume {id}` or `resume {id}`). The target is the profile without a low window with the lowest usage; never-used profiles come last. A window whose reset time has passed counts as free.
  - Automatic only when the AI is done (hook "done" with session ID, `cli/notify.ts`) and nothing has been typed since. First the old session is ended, then the new one started; if the new one ends within 15 s, AgentDeck resumes the conversation with the old profile. At most one switch per session in 10 minutes.
  - "Ask" shows a bar with a button in the session. Manually it works at any time via the switch icon in the terminal bar (`POST /api/ai/sessions/:id/switch`).
  - Claude, Codex and Antigravity; pi (no subscription quota) is left out. Antigravity has no hooks: "done" comes from silence detection, the conversation ID from `history.jsonl` in the profile's home; if the terminal shows a pending question, no switch happens. Code: `server/src/ai/auto-switch.ts`, test: `node --test tools/autoswitch-test.ts`.
- **Project rules for all tools** (`ai.linkInstructionFiles`, on by default): If a session starts in the wiki or a project and the tool's instruction file is missing, the tool still finds the existing one: Codex reads `CLAUDE.md` via `project_doc_fallback_filenames` in its `config.toml`, pi reads `CLAUDE.md` on its own. For the others (e.g. Antigravity) AgentDeck creates a small real file pointing to it (for Claude Code as the import `@AGENTS.md`) that does not end up in git commits. Since 0.3.4 without symlinks: Windows cannot copy them over the Samba share (issue #3).
- **Tab and header:** The tab takes over the program's window title (for Claude the session name) and shows the profile color; below it are provider, profile and wiki icon. The header shows "AI active: n".

## Images and screenshots into the terminal

- **Ways:**
  - **Win+Shift+S**, then click into the terminal and **Ctrl+V**.
  - Drag image files onto the terminal.
  - "Attach image" button in the bar above the terminal.

  If the clipboard contains text, text is pasted as usual.
- **Storage:**
  - The image ends up under `<working folder>/.deck-anhaenge/` (folder name adjustable) with a server-generated name like `screenshot-2026-11-18-001500-01.png`.
  - Only PNG, JPEG, WebP and GIF are accepted, checked by the file header, at most 20 MB.
  - In git projects AgentDeck asks once whether `.deck-anhaenge/` should go into `.gitignore`.
- **Inserting:**
  - Only the path goes into the terminal, in the provider's format (Claude: `{pfad}`), with a space and **without Enter**.
  - A preview shows the size and "Undo"; that deletes the file, you remove the inserted path yourself.
- ***Attachments* panel:** images of a session as thumbnails, insert the path again, delete.
- **Cleanup:** The timer `agentdeck-cleanup.timer` deletes attachments older than 14 days daily (adjustable, 0 = never), as well as old trash entries.
- **EXIF data** is not removed from JPEGs. That would require an additional library.

## Files: explorer, preview, editor

- **Root folders:**
  - **Wiki** (vault) and **Projects** are always there and highlighted. You add more folders under *Settings → Files, editor & preview*; they must be under `/home/deck/`.
  - Every path is resolved on the server (realpath) and must stay inside the root folder.
  - Symlinks that lead outside are visible (italic) but cannot be opened.
  - The root folder shows the **target** ("local" or the SSH host). Folders on SSH hosts ("SSH hosts" panel, "Folders" field) go via SFTP.
- **Blocked and invisible:**
  - private SSH keys, detected by name *and* content
  - `~/.ssh`, the profile folder (`~/.ai-profiles`), `/var/lib/agentdeck` and `/etc/agentdeck`
- **Tree:**
  - Folders are only loaded when expanded.
  - Names like `node_modules`, `.git`, `.obsidian` are hidden; the list is adjustable, the eye icon shows them.
  - Projects show the branch and the number of changes.
  - Controls: arrow keys, Enter, context menu key. A click on a file opens it in the editor, images in the preview.
- **Live:**
  - Expanded folders are watched (chokidar); changes appear immediately.
  - Folders with more than 2000 entries (adjustable) are not watched; use "Refresh" there.
- **Upload and download:**
  - Drag files onto a folder or use "Upload …" in the context menu, at most 50 MB (adjustable).
  - Existing files are only overwritten after confirmation.
- **Context menu:**
  - Right-click, long press on the phone.
  - Entries: editor, preview, start AI here, open shell here, new file/new folder, rename, trash, copy path or Windows path (drives W:/P: adjustable), download, upload, insert image into the active session, gallery, git changes.
  - Order and selection: setting "Context menu".
- **Trash:** Deleting moves to `<root folder>/.deck-papierkorb/<date>/…`. The daily timer `agentdeck-cleanup` deletes entries older than 30 days (*Settings → Files, editor & preview → Trash*, 0 = never). Manually: `agentdeck-admin cleanup-trash`.
- **Preview:**
  - Markdown with Obsidian syntax:
    - wikilinks with alias and heading; unresolvable ones are red.
    - embeds `![[…]]` up to depth 2
    - callouts, frontmatter as a table, #tags, ==highlight==, tasks
    - backlinks (via ripgrep)
  - Code with line numbers and highlighting (Shiki).
  - Images; for PNG the metadata (seed, prompt, model from ComfyUI or A1111).
  - Files over 2 MB or binary files only with a notice, images up to 20 MB.
  - The preview reloads automatically on changes and follows the editor if you want (chain icon).
- **Editor (CodeMirror 6):**
  - Tabs, find/replace (Ctrl+F), multiple cursors (Ctrl+click, Alt+drag), line wrapping toggleable
  - `.editorconfig` (indentation, line endings, trailing whitespace, final newline)
  - Markdown preview alongside, `[[` suggests notes; languages are loaded on demand.
  - **Saving (Ctrl+S) with version check:** If the file has changed in the meantime (e.g. by an AI session), the editor offers "View differences", "Reload" or "Overwrite".
  - External changes are applied automatically if you have no changes of your own; otherwise a notice with "Compare" appears.
  - If an AI session is running in the file's folder, the editor shows "AI is working here".
- **Gallery:** images of a folder, newest first. A click opens the large view with metadata; arrow keys browse.
- **Changes:** git diff of a file against the last commit; for save conflicts the comparison "disk ↔ your version".

## Projects

The **Projects** panel lists all folders in the projects folder (`/home/deck/projekte`; on Windows e.g. `P:` if connected via Samba).

- **Per project:** branch, number of uncommitted changes, unpushed (↑) and newer remote commits (↓), last change, running sessions (a click opens them). Buttons: show in explorer, shell, AI session, project settings, archive.
- **New project:** name only from letters, digits, `-` and `_`. Templates are in `shared/defaults/project-templates.json` (empty, static website, Node.js, Python, WordPress plugin), plus the options Blender and ComfyUI project. Always included: README, `.gitignore` (incl. `.deck-anhaenge/`, `.deck-papierkorb/`), `.gitattributes` with LF, `.agentdeck.json`; optionally the rules file (template `shared/defaults/project-rules.md`, name via setting) and `git init` with a first commit. Nothing is ever overwritten, not even with the same name in different upper/lower case.
- **Archive** moves a project into the archive folder (setting, default `_archiv`; an existing spelling like `_Archiv` is adopted). Not possible with running sessions. "Restore" undoes it. Deleting is deliberately not available in the app.
- **Project settings** are in `<project>/.agentdeck.json` (`description`, `template`, `created`, `settings`). They take precedence over device and global; currently this applies to the settings with scope "Project" (e.g. "Warning on uncommitted git changes"). Unknown fields of the file are kept when saving.

## The wiki: a second brain, maintained by the AI

AgentDeck comes with a ready-made wiki. It follows Andrej Karpathy's **"LLM Wiki"** pattern ([idea file](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f)) and adds a task list, session list, log archive and a shared memory of all AI tools.

**The idea:** Instead of the AI searching the raw documents again for every question (as with RAG/NotebookLM), it builds a **persistent, linked wiki** and keeps it up to date. It reads in new sources, summarizes them and distributes the knowledge to the right pages: adding cross-references, flagging contradictions, updating summaries. The knowledge is condensed once and then maintained, not gathered again every time. You collect sources, ask questions and set the direction; the AI does the summarizing, linking and tidying up. You read it in **Obsidian** (graph view, backlinks), on Windows via the network drive `W:` (see [Samba](#network-drives-on-windows-samba)), or directly in AgentDeck (explorer, preview, **Wiki** panel).

### What AgentDeck creates

On a **new installation**, AgentDeck creates the complete skeleton once at the first start from the template `shared/defaults/wiki-vorlage/` (English: `shared/defaults/wiki-vorlage-en/`, chosen by the language of the installation) in the vault folder (default `/home/deck/vault`), turns it into a git repository with a first commit and remembers that (`/var/lib/agentdeck/wiki-vorlage.done`). Prerequisite: the vault folder is empty.

> **Updates never create anything in the wiki; an existing wiki is never touched.**
> - Only a completely new data folder (without database and password yet) counts as a new installation; then `install.sh` or the Docker start script creates the marker file `wiki-vorlage.neu`. On an update (`agentdeck-deploy`, `install.sh`, Docker `update.sh`) it is missing, and AgentDeck creates nothing – not even in an empty vault folder.
> - If there is already anything in the vault, nothing happens either.
> - Afterwards it is never checked again, even if the folder appears empty later (e.g. data disk not mounted).
> - The template can be turned off under *Settings → Projects & wiki → Wiki* ("Create empty wiki from template").
>
> If you already use AgentDeck and want the template afterwards: copy the content of `shared/defaults/wiki-vorlage-en/` (on the VM `/opt/agentdeck/app/shared/defaults/wiki-vorlage-en/`; German: `wiki-vorlage/`) into the empty vault yourself and replace `{{name}}`/`{{date}}`.

You set the **name of the wiki** during installation: `install.sh` asks for it on a new installation (answer file: `WIKI_NAME=…`); in the Docker variant it is `WIKI_NAME` in the `.env` (default "Wiki"). It appears as the heading of `CLAUDE.md`, in `.claude/wiki.json` and in the hook messages (e.g. "Todo.md (My Wiki): 2 open questions …"). **Renaming later** is only possible by hand; AgentDeck never changes the wiki: adjust the value `name` in `.claude/wiki.json` and the first line of `CLAUDE.md` ("# <Name> — Schema").

### Folder structure

The English template; in the German one the overview is called `Wiki-Übersicht.base`.

```
vault/
├── CLAUDE.md              schema: all the rules by which the AI maintains the wiki (extendable by you and the AI)
├── index.md               catalog of all wiki pages, by category and topic, one short sentence per page
├── log.md                 log of the current month (append only), entries "## [date] ingest|query|lint | title"
├── log/                   monthly archives of the log (log/2026-11.md …)
├── Todo.md                open questions for you and open tasks, with date, topic and who is on it
├── sessions.md            all AI sessions of this wiki for resuming (generated automatically)
├── Wiki Overview.base     Obsidian base: pages by status (active / retired / superseded / implemented)
├── raw/                   raw sources: articles, PDFs, notes, exports – the AI only reads, never changes
│   └── assets/            images and attachments (target of the Obsidian Web Clipper)
├── wiki/                  belongs to the AI: everything it writes and maintains
│   ├── sources/           one page per ingested source (summary, origin, date)
│   ├── entities/          things with names: people, places, organizations, projects, devices, servers
│   └── concepts/          topics, ideas, how-tos, procedures, recurring patterns
├── .claude-gedaechtnis/   shared memory of all AI tools (MEMORY.md + one file per fact)
├── .claude/
│   ├── settings.json      hooks: session list and todo reminder at every Claude start
│   ├── wiki.json          name of the wiki
│   └── scripts/           update-sessions.mjs, todo-reminder.mjs, wiki-reminder.mjs and their settings files
├── .obsidian/app.json     attachments go to raw/assets
└── .gitignore             Obsidian workspace state, trash, AgentDeck attachments, *.bak
```

The AI only creates further folders under `wiki/` (e.g. `wiki/synthesis/` for overarching analyses) once a real category emerges.

### The files in detail

- **`CLAUDE.md` (schema)** – the heart of it. It defines how the AI works: language, who owns which folder, file names (Title Case, equal to the `[[Wikilink]]`), frontmatter of every page (`type`, `status`, `tags`, `created`/`updated`, for sources `source-type`, `url`, `raw-file`), page format (short definition at the top, section `## Sources` at the bottom), how contradictions are flagged (⚠️ instead of silently overwriting), what belongs in the wiki, the memory or the project README, and the workflows below. You extend the schema together as soon as something proves itself.
- **`index.md`** – the entry point for the AI: before every answer it reads the index first and then jumps into the matching pages. Up to about 100 sources this works without a search engine.
- **`log.md`** – the wiki's timeline. Every entry starts with `## [YYYY-MM-DD] ingest | …` (or `query`, `lint`), so the log can be evaluated with simple tools (`grep "^## \[" log.md | tail -5`). At the end of the month, the month moves to `log/`.
- **`Todo.md`** – open questions (need your decision) and open tasks, format `- [ ] **Title** #topic ➕ date 📅 due — description [[Source]]`, with `#user`/`#ai` for "who is on it". Completed items are checked off and moved to "Done", never deleted. At the start of every Claude session a hook reports the open questions and due items; the **Wiki** panel shows them too.
- **`sessions.md`** – every AI session that ran in the wiki (Claude Code, Codex, pi and Antigravity; the last three with the prefix "Codex:", "pi:", "Antigravity:"), with date, session ID and title; this way you find an old conversation again (`claude --resume <id>`, `codex resume <id>`, `pi --session <id>`, `agy --conversation <id>`). The script reads Antigravity conversations from `~/.gemini/antigravity-cli/conversation_summaries.db` (needs `node:sqlite`, without a flag from Node 22.13). The script `.claude/scripts/update-sessions.mjs` regenerates the file at every session start and end. If a session got a wiki page, the AI replaces the description with the link to it; that is kept. Adjustable via text files in `.claude/scripts/`:
  - `sessions-themen.txt` – topic groups, one per line `Name | pattern` (e.g. `Servers | Docker|Backup|DNS`); without entries there is one table.
  - `sessions-ignore.txt` – hide sessions, `sessions-titles.txt` – fixed titles, `sessions-pfade.txt` – former paths of the wiki after a move.
- **`Wiki Overview.base`** – table in Obsidian over all entity and concept pages, filtered by `status` (active, retired/superseded, recently changed).
- **`.claude-gedaechtnis/`** – the shared memory (see [AI sessions](#ai-sessions-and-profiles)): preferences and working rules that apply to every session. It is part of the wiki and backed up with it in git.

### The three ways of working

1. **Ingest – read in a source.** Put a file into `raw/` (explorer, the Samba drive, e.g. `W:\raw`, or Obsidian Web Clipper) and tell the AI: "Ingest `raw/…`." It reads the source, briefly discusses the key points with you, creates `wiki/sources/<Title>.md`, updates or creates the affected pages in `entities/` and `concepts/` (often 10–15 pages), enters everything in `index.md` and writes an entry in `log.md`. A completed work session (e.g. on a project) is recorded the same way, then without a raw document.
2. **Query – ask a question.** The AI reads the index, then the matching pages, and answers with references. If the answer has value of its own (a comparison, an analysis), it suggests filing it as a new page – good answers should not disappear in the chat history.
3. **Lint – health check.** "Lint the wiki": the AI looks for contradictions, outdated statements, pages without incoming links, frequently mentioned terms without their own page and missing cross-references, and suggests new questions and sources.

### Getting started

1. Start an AI session in the wiki (robot icon, folder "Wiki"). As long as `wiki/` is empty, the AI briefly explains the principle according to the schema, asks what the wiki should be about and guides you step by step through the first ingest.
2. Put the first source into `raw/` and have it ingested. `Todo.md` already contains the first item for this.
3. In Obsidian, open the vault folder (e.g. the Samba drive `W:\`) as a vault and watch the pages being created (graph view).

**Tips:** The Obsidian Web Clipper saves web articles as Markdown directly into `raw/`; "Download attachments for current file" fetches images into `raw/assets/`. The plugins *Dataview* and *Bases* evaluate the frontmatter, *Marp* turns wiki content into slides. The wiki is a git repository – every change stays traceable and can be undone (see next section).

## Wiki: backup, session changes, search

The vault (`/home/deck/vault`; on Windows e.g. `W:` via Samba) is a git repository. AgentDeck uses this so that every change made by an AI can be traced and undone individually.

- **Pre-session backup:** Before every AI session in the wiki or with "Include wiki", AgentDeck shows unsaved changes in the vault (e.g. from Obsidian) and backs them up as a commit "Manuelle Änderung – <date>" (German: "manual change"). "Cancel" starts nothing. Setting "Pre-session backup before sessions with wiki access" (on by default).
- **Backups of the whole wiki** (**Wiki** panel → “Backups” tab or *Settings → Projects & wiki*): daily snapshot including the git history; unchanged files take no extra space. Restore single files or the whole wiki. Optionally the backups are sent encrypted to other places: WebDAV (e.g. Nextcloud), SFTP, S3, Google Drive, Dropbox or OneDrive (restic and rclone). Keep the backup password outside this computer.
- **Session changes** (**Wiki** panel → "Session changes" tab): AgentDeck records the start state (commit) per session in `/var/lib/agentdeck/wiki-sessions.json` and shows all files that have changed since – committed or not, new, changed or deleted. A click shows the diff. **Apply** commits pending changes and hides the file; **Reset** restores the state from the session start and records that as a commit; both individually or for everything. Changes you make yourself during the session appear here too.
- **History:** the latest commits of the vault with files and diff per file.
- **Overview:** quick access (setting `wiki.quickLinks`), due items and open questions from `Todo.md` (a click jumps to the line), recently changed notes, latest entries from `log.md`.
- **"AI is working here":** While an AI session with wiki access is running, the header ("AI in wiki"), wiki panel, editor and preview show a notice. Please do not edit the wiki via Windows at the same time.
- **Search** (**Search** panel, commands "Search in wiki" / "Search in projects"): full-text search with `rg` in a root folder or subfolder, optionally case-sensitive, whole word, regular expression and file filter (`*.md`). Hidden folders and blocked files (private keys, also by content check) never appear. A click opens the file in the editor at the line.
- **Wiki hooks:** `sessions.md` and the todo reminder are generated by the Node scripts `.claude/scripts/update-sessions.mjs` and `todo-reminder.mjs` in the vault; they run the same on the PC and on the VM (Node from PATH, otherwise `/opt/agentdeck/node`).
- **Wiki reminder after commits:** With the setting `ai.wikiReminder` (on by default), AgentDeck adds a Stop hook to the profile's `settings.json` when a Claude session starts (`.claude/scripts/wiki-reminder.mjs` in the vault). If there were commits in a project during the session and the project's wiki page has not changed since, it reminds Claude once per commit state to update the wiki – or to say briefly why it is not due yet (e.g. acceptance pending). It finds the wiki page via `wikiPage` in `.agentdeck.json`, the entry "Wiki-Seite:" (or "Wiki:") in the project's `CLAUDE.md`, or a page with the folder name.

## GPU jobs and worker

Blender and ComfyUI run on the Windows PC with the graphics card. There, a small PowerShell worker regularly asks AgentDeck for jobs (pull principle). The PC opens no port; ComfyUI stays on `127.0.0.1`.

- **Queue** (**GPU jobs** panel, SQLite in the AgentDeck database):
  - Shared for Blender, ComfyUI and video editing. Only one job runs at a time.
  - Flow: *waiting for approval* → *approved* → *running* → *done* / *error* / *cancelled*, or *rejected*.
  - Approved jobs run in the order of approval and can be re-sorted with ↑/↓.
- **Approval:**
  - Every new job waits for approval. "Review" shows the parameters and the inputs with highlighting: scripts as Python, workflows as JSON.
  - On approval AgentDeck stores the SHA-256 checksums of all inputs. If an input changes afterwards, the job ends with "Input changed after approval". This is checked on pickup on the server and once more in the worker before the start.
  - **Automatic approval** can be turned on per project and type, in the project settings under `gpu.autoApprove.blender` or `gpu.autoApprove.comfy`. Default is off. Blender scripts then run on the PC unseen.
- **Video editing (from worker 0.17):** ffmpeg on the PC computes a cut plan from the project (`deck-video cut <plan.json>`): camera moves over photos, image sequences, overlays, crossfades, shrinking. Fixed steps only, no custom commands; the worker checks every call once more itself. No automatic approval per project. Format: [manual](docs/manual/en/11-gpu-jobs.md#video-editing).
- **Cancel:** A job that has not started yet ends immediately. For a running job the worker gets the signal with the next heartbeat.
- **Inputs:** only files inside the project. Checked via realpath; symlinks to the outside, `..` and absolute paths are rejected.
- **Test job:** "Test job" in the panel reports the Blender version, ComfyUI status and whether the project drive is connected.

### Worker token

- Generate it in the GPU panel under "Set up worker → New token". The token is **shown only once**; AgentDeck only stores its SHA-256 hash. It can be revoked at any time; afterwards AgentDeck rejects every request with this token.
- The token only grants access to the paths `/api/worker/*` (heartbeat, fetch job, log, result). The sign-in cookie does not apply there, and the token applies nowhere else.
- The worker paths are only reachable from allowed networks. Default are the LAN and VPN networks from `/etc/agentdeck/config.json`, adjustable via the setting `gpu.workerNetworks`. Behind the proxy, the real address from `X-Forwarded-For` counts; this requires the proxy to be listed in `trustProxy`.
- Settings (group "GPU jobs"): poll interval (default 10 s, the worker adopts it), offline limit (45 s), allowed networks, number of finished jobs shown.

### Setting up the worker on the Windows PC

All it needs is PowerShell 5.1, no admin rights and no installation of programs. Everything is in **one** file, `worker/AgentDeck-Worker.ps1`: without switches the worker runs, `-Install` sets it up, `-Uninstall` removes it. It can be downloaded in the GPU panel.

1. Generate a token in the GPU panel.
2. Download `AgentDeck-Worker.ps1`. Easiest: **right-click → "Run with PowerShell"** (on Windows a double-click deliberately only opens the editor). If nothing is set up yet, the file then starts the setup itself and leaves the window open at the end. Alternatively, in PowerShell in the download folder:
   ```powershell
   Unblock-File .\AgentDeck-Worker.ps1
   powershell -ExecutionPolicy Bypass -File .\AgentDeck-Worker.ps1 -Install
   ```
   The script first shows what it will do. `-DryRun` writes nothing, `-NoTask` creates no scheduled task.
3. It asks for: AgentDeck address, drive of the projects (`P:`), path to `blender.exe` (suggestion from the desktop or Program Files), path to `ffmpeg.exe` (suggestion from the search path, empty = no video editing), ComfyUI address (only `127.0.0.1`/`localhost`), ComfyUI output folder (read from the running ComfyUI or the Comfy Desktop default), whether ComfyUI should be started automatically when needed (only if a Comfy Desktop installation is found) and after how many minutes without a job it is stopped again, poll interval and the token (input hidden).
4. It creates `%LOCALAPPDATA%\AgentDeck-Worker\`: a copy of itself, `config.json`, the token as `token.dat` (DPAPI, readable only for this Windows user) and later `worker.log`. Then it tests the connection with a heartbeat.
5. Finally it creates the scheduled task **AgentDeck-Worker** (at sign-in, only your own user, without elevated rights; so `P:` is connected and the user's GPU is usable) and a Start menu shortcut "AgentDeck-Worker".

**Window and notification area:** The worker shows a small window: status (connected, working, paused, no connection), AgentDeck address, last contact, Blender version, ComfyUI reachable, project drive connected, current job, completed jobs, last error and the latest log lines; buttons Pause (fetches no new jobs, keeps reporting), Check now, Open AgentDeck, Log folder, Exit. **Closing (X) only hides the window**; the worker keeps running, its colored icon sits in the notification area at the bottom right (double-click opens it, right-click: Open, Pause, Open AgentDeck, Log folder, Exit). At sign-in it starts with the icon only; the Start menu shortcut opens the window or brings it to the front (only one worker runs per user). Without a window: `-Console`.

Removing: `powershell -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\AgentDeck-Worker\AgentDeck-Worker.ps1" -Uninstall`. This stops the worker and deletes the task and the folder. Afterwards revoke the token in the panel.

**ComfyUI on demand (from worker 0.13):** If a ComfyUI job arrives and no ComfyUI is reachable, the worker starts the ComfyUI server of the Comfy Desktop installation itself, without interface and only on `127.0.0.1` (Python, models, extensions and folders as in Comfy Desktop; paths from `%APPDATA%\Comfy Desktop\installations.json`). The first job therefore takes about 20–60 s longer. After `comfyIdleMinutes` without a job (default 10) it stops it again, as well as before Blender jobs (graphics memory), when Comfy Desktop starts and when the worker exits. If Comfy Desktop is running, it uses its ComfyUI, even if that moved to another port because of a port conflict. Server log: `comfy-server.log` / `comfy-server-fehler.log` in the worker folder. Turning it off: `"comfyAutostart": false` in `config.json` (or answer no during `-Install`). The GPU panel then shows "ComfyUI: off, starts on demand".

The worker only starts `blender.exe`, `ffmpeg.exe` and the ComfyUI server of the Comfy Desktop installation and only talks to ComfyUI on `127.0.0.1`. It never updates itself. After an AgentDeck update with a new worker version, download the new file and run it again with `-Install`; values and token are taken over as suggestions.

**Graphics card for Blender (from worker 0.14):** On start (and whenever `blender.exe` changes) the worker asks Blender which graphics cards it can render with (OptiX, CUDA, HIP, oneAPI, Metal) and reports them. The GPU panel lists them. With **Settings → GPU jobs → Render device for Blender (Cycles)** set to "Automatic" (default), AgentDeck takes the fastest kind: OptiX before CUDA (NVIDIA; OptiX from GTX 900, fastest on RTX), HIP (AMD), oneAPI (Intel Arc). Without a card, or with an older worker, Blender's own setting applies. The worker speaks German and English (`-Lang de|en`, otherwise the Windows language).

## Desktop app for Windows

`desktop/` contains **AgentDeck Desktop**, a small app for Windows and Linux (Tauri 2; WebView2 or WebKitGTK) that shows AgentDeck in its own window without address bar and tabs. It asks for the address on first start, keeps the sign-in and speaks German and English. Downloads are under *Releases* (tags `desktop-v*`) and directly in AgentDeck under **Settings → Account, devices & backup → Desktop app**; there the app also shows its version and AgentDeck points out a newer one (from app 0.2.2). Build and details: [desktop/README.md](desktop/README.md).

## Network drives on Windows (Samba)

With `install.sh --with-samba` (or `WITH_SAMBA=yes` in the answer file) the VM shares two folders. Later updates keep the shares.

| Share | Folder | Suggestion on Windows |
|---|---|---|
| `\\<VM-IP>\wiki` | vault (`/home/deck/vault`) | **W:** |
| `\\<VM-IP>\projekte` | projects (`/home/deck/projekte`) | **P:** |

- **Access:** a separate Samba user `deck-smb` (system account without login). All files are still created as `deck`, so AI sessions and Windows see the same permissions.
  - install.sh asks for the password or generates a random one. A random one is stored in `/root/agentdeck-samba-passwort.txt`; delete the file after entering it in Windows. It can also be shown under Settings → Network drives (stored in `/etc/agentdeck/samba-user.cred`, `root:deck` 0640).
  - Change: `smbpasswd deck-smb`
- **Security:** SMB3 only, no NetBIOS, no guests, access only from the LAN and WireGuard networks of the configuration. The firewall (Proxmox or `--with-firewall`) must allow TCP 445 from these networks.
- **Execute permissions (tested 2026-11-21):** Editing in place (most editors, Obsidian) and appending keep `+x`. It is lost with programs that write a new file and rename it over the old one (e.g. JetBrains "safe write"), and with files newly created on Windows (`create mask = 0664` applies there). Then run `chmod +x <file>` on the VM; in git projects `git status` shows the mode change. To *start* something from Windows (e.g. an `.exe` built on the VM), `+x` is not needed: the shares set `acl allow execute always = yes`.
- **Symlinks:** Windows sees them over the share as reparse points. Opening works, but copying, syncing and backups fail on them (WinError 2). That is why AgentDeck no longer creates any in the wiki and projects since 0.3.4. Older projects still have `AGENTS.md → CLAUDE.md`: remove it on the VM with `git rm AGENTS.md` (or `rm AGENTS.md` without git); Codex and pi find `CLAUDE.md` anyway.
- **Visibility:** `.obsidian` and `.git` stay visible (Obsidian needs them). `.deck-anhaenge` and `.deck-papierkorb` are marked as hidden. `.ssh` and `.ai-profiles` are blocked.
- **Notification service `agentdeck-smbnotify`:** Samba only reports changes that happen directly on the server (AI sessions, AgentDeck) for the top folder of a share. Obsidian and Windows Explorer would therefore not see changes in subfolders. The service watches the vault (W:) and the projects folder (P:) and briefly toggles the archive attribute via SMB on every change (`smbclient`, separate account `deck-notify`, credentials in `/etc/agentdeck/smbnotify.cred`). Samba then reports the change to Obsidian, usually after one or two seconds. From `.git` only objects, refs, HEAD and index; `.obsidian`, `node_modules`, `.venv`/`venv`, `__pycache__`, trash and attachments are not reported.
- **Configuration:** `/etc/samba/agentdeck-global.conf` and `/etc/samba/agentdeck-shares.conf`. `smb.conf` only contains two marked include lines and is backed up to `/var/backups/agentdeck/` beforehand. `uninstall.sh` removes the shares again; Samba itself stays.

**Connecting the drives** (Windows 11):

1. Explorer → *This PC* → *…* → *Map network drive*.
2. Drive `W:`, folder `\\192.168.1.50\wiki`.
3. Tick *Reconnect at sign-in* and *Connect using different credentials*.
4. Enter user `deck-smb` and the password, tick *Remember my credentials*.
5. The same with `P:` and `\\192.168.1.50\projekte`.

Use the IP address instead of the name: `agentdeck.example.com` points to the reverse proxy, not to the VM.

**Rule:** Only edit via Windows when no AI session is working in the same folder. The editor in AgentDeck detects conflicts; Obsidian and other Windows programs do not.

## Customizing the interface

Everything that can be customized is data (JSON) and is validated against a schema when loaded. Invalid values are replaced by the default and shown as a notice at the top; the app never crashes because of them.

- **Device:** When you first open AgentDeck in a browser, you choose a device, e.g. "Office PC" or "Phone". Layout, activity bar, keyboard shortcuts and device settings apply per device. They are stored on the server under `/var/lib/agentdeck/config/`; the browser additionally keeps a cached copy for a fast start.
- **Layout:**
  - Panels can be dragged by their tabs and docked left, right, top, bottom or as a tab.
  - **Double-clicking a tab** maximizes it, a second double-click restores it. The same works with Ctrl+Shift+Enter.
  - The buttons on the right of the group: collapse, maximize, detach into a separate window (pop-out).
  - The last state is remembered automatically.
- **Templates:** Via the layout icon at the top or *Settings → Appearance & layout → Layout templates*. Bundled are "AI only", "AI + editor", "Workspace", "Review", "GPU" and "Phone". You save your own template via "Save current layout". Templates can be renamed, deleted, set as default (star), exported and imported. The shortcuts Ctrl+Shift+1 to 5 switch between the bundled templates.
- **Activity bar:** You change order and submenus under *Settings → Appearance & layout → Edit bars* (by dragging there; deliberately not in the bar itself, so nothing slips out of place by accident). Position (left, right, top, bottom), labels and visibility of the entries are under *Settings → Appearance & layout* (activity bar, "Edit bars"), as are the status indicators of the header.
- **Command palette:** Ctrl+Shift+P or F1. It gives access to all actions, panels and layout templates. In Firefox, Ctrl+Shift+P opens a private window; use F1 there.
- **Keyboard shortcuts:** *Settings → Keyboard shortcuts*: click "+ Shortcut" and press the keys. Conflicts and shortcuts used by the browser or the terminal itself are marked. With the terminal focused, Ctrl+letter, Alt+key, Tab and Esc go to the shell; global shortcuts need Ctrl+Shift, Ctrl+Alt or a function key there. Ctrl+Alt with digits or letters that produce a character with AltGr (e.g. @, €, µ, ²) are not assigned on German keyboards.
- **Light/dark:** The sun/moon icon at the top switches between dark, light and "like the system". Which theme applies in which mode is set under *Settings → Appearance & layout*.
- **Themes:** *Settings → Appearance & layout → Edit themes*: duplicate a bundled theme and then adjust it. Colors, fonts and font sizes (separately for interface, editor and terminal), line height, density and corner radius are adjustable. Themes can be exported and imported.
- **Settings:** The tabs are generated from the schema. There is a search, changed values are marked, and you can reset individually or per group. The order of precedence is project > device > all devices > default; where a value comes from is shown next to its name. Under "JSON" all values can be edited directly; they are validated on saving.
- **Export/import:** *Settings → Account, devices & backup* writes a file with all settings, templates, themes, devices and shortcuts. Passwords and keys are never included. An import replaces everything and executes nothing.

## Extending: new setting, new panel

- **New setting:**
  1. Add an entry in `shared/src/settings.ts` (`SETTINGS`): key, type, default, group, description, scope (`global` / `device` / `project`), min/max/options if needed.
  2. Read it where it is needed with `useSetting("key")` or `getSetting(...)`.

  The settings page does not need to be adjusted.
- **New panel:**
  1. Add an entry in `shared/src/panels.ts` (ID, title, icon, multiple allowed).
  2. Register the component in `web/src/registry/panels.tsx`.

  Activity bar, command palette and layouts then find it automatically.
- **New action:** Add an entry in `web/src/registry/actions.ts`. A default shortcut optionally goes into `shared/defaults/ui.json`.
- **Bundled templates, themes, bars:** `shared/defaults/*.json`.

## Firewall in the VM

`install.sh --with-firewall` (or `WITH_FIREWALL=yes`) creates a separate nftables table `inet agentdeck`. Other tables (e.g. from Docker) and `/etc/nftables.conf` stay untouched. Allowed inbound are:

- SSH from the LAN and WireGuard networks
- the AgentDeck port only from the reverse proxy (`TRUST_PROXY`)
- SMB (TCP 445) from LAN and WireGuard, if Samba is set up
- `FIREWALL_EXTRA_PORTS` (TCP) from LAN and WireGuard, e.g. for development servers
- ICMP, DHCP replies, loopback and established connections

Everything else is dropped; broadcast and multicast (e.g. from smart home devices) silently, the rest (rate-limited) logged with `agentdeck-drop` in the journal: `journalctl -k -g agentdeck-drop`.

**Test mode:** New or changed rules take effect immediately but are automatically rolled back after 3 minutes. During this time check SSH, the interface and the network drives, then run `agentdeck-firewall confirm`. Only then does the `agentdeck-firewall` service also load the rules at boot.

```bash
agentdeck-firewall status     # state and rules
agentdeck-firewall confirm    # accept test mode
agentdeck-firewall rollback   # cancel test mode immediately
agentdeck-firewall off        # turn off until the next load
```

The Proxmox firewall can stay active in addition.

### Opening ports of test servers automatically

If a program started from AgentDeck (terminal, AI session, i.e. user `deck`) starts a server, the firewall opens its port for LAN and WireGuard; when the server ends, the port is closed again after a short delay. This is configured under **Settings → System, updates & firewall → Firewall** (`firewall.autoOpen`, port range `firewall.portMin`/`portMax`, default 3000–9999, exceptions, "Always open", delay, messages). There you can also see which servers are currently running, whether their port is open, and a link to open them.

- **Flow:** Every 3 s AgentDeck reads `/proc/net/tcp(6)` (only sockets of `deck`) and puts the desired port list into `/var/lib/agentdeck/requests/firewall-ports.req`. The path unit `agentdeck-firewall-ports.path` starts the root helper `agentdeck-firewall-ports`, which **only** fills the nftables set `devports` and writes the result to `/var/lib/agentdeck-helper/firewall-ports.status` (folder owned by root, read-only for `deck`). Allowed are TCP ports from 1024, at most 64, never the ports of the fixed rules (SSH, SMB, AgentDeck, `FIREWALL_EXTRA_PORTS`).
- **Popup:** As long as a server in the port range is running (even local only), a window at the bottom right shows port, program, state, link and "Stop" (`firewall.serverPopup`, per device). Closing hides it until another server starts. This also works without the firewall in the VM.
- **Stop:** Every detected server has a "Stop" button in the list (with confirmation). AgentDeck only stops processes of `deck` that occupy exactly this port (for child processes all of them), first with SIGTERM, after 5 s with SIGKILL; AgentDeck itself is excluded (`POST /api/firewall/kill`).
- **Local only:** Servers that only listen on `127.0.0.1` (Vite, many `npm run dev`) are not reachable even with an open port. Start them with `--host 0.0.0.0` or `--host`; the settings page points this out.
- **Proxmox:** A firewall in front of the VM must let the port range through from LAN and WireGuard once (e.g. rule TCP 3000:9999 for 192.168.1.0/24 and 10.8.0.0/24); the VM then handles the fine control.
- After every load of the rules (boot, `confirm`, `rollback`) `agentdeck-firewall` enters the ports again. The first installation with this feature changes the rules and therefore needs `agentdeck-firewall confirm` once.

## Administration on the server

The interface password can also be changed under **Settings → Account, devices & backup** (with the current password; all other devices are signed out, this one stays signed in). There is also "Sign out all other devices".

```bash
agentdeck-admin set-password     # change password (signs out all devices)
agentdeck-admin logout-all       # sign out all devices
agentdeck-admin check-config     # check configuration
agentdeck-admin status
systemctl status agentdeck
journalctl -u agentdeck -f
```

## Terms of use of the AI providers

AgentDeck only starts the official, unmodified command line tools (Claude Code, Codex, Antigravity, pi). Signing in happens in the tool itself; AgentDeck does not read, store or pass on the sign-in tokens. The terms of the respective provider still apply, for Claude the [Consumer Terms](https://www.anthropic.com/legal/consumer-terms) and [Claude Code: Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance):

- Every person signs in with **their own** account. Do not share an account or an AgentDeck instance with signed-in accounts with other people.
- Subscriptions (e.g. Claude Pro/Max) are meant for ordinary use by one person. Using several accounts to get around quota limits may violate the terms and can get the accounts suspended. The profile switch (`ai.autoSwitch`) is off by default; use it only with your own accounts and at your own risk.
- For automated or unattended use, the providers expect an API key instead of a subscription.

## Security

- **Sign-in:**
  - There is one user. The password is stored as an argon2id hash, computed with Node's built-in `crypto.argon2`.
  - The initial password is only set via the command line on the server.
- **Session cookie:**
  - Name `__Host-agentdeck`, with `HttpOnly`, `Secure` and `SameSite=Strict`, valid for 12 h.
  - The database only stores a hash of the token.
- **Protection against guessing:**
  - After 5 failed attempts the sender IP is blocked for 15 minutes.
  - After 20 failed attempts in total, sign-in is blocked for 15 minutes, except for addresses from which a sign-in has succeeded before. This way nobody on the network can lock out the owner.
  - A rate limit applies in addition.
- **Origin check:** State-changing requests and WebSockets need an allowed `Origin`; WebSockets additionally need a valid session. The exception are the worker paths `/api/worker/*`: instead of cookie and origin they require a worker token (bearer, stored only as a hash) and an address from LAN/VPN.
  - The check uses the pattern of the matched route, before any body is read. Re-encoded paths like `/%61pi/…` therefore do not reach an API route unchecked (test: `node --test tools/auth-test.ts`).
  - Signing out, "Sign out all" and a password change also disconnect open terminal connections.
- **Operating permissions:**
  - The service runs as `deck` without sudo and with systemd hardening (including `NoNewPrivileges`, `ProtectSystem=strict`).
  - The program code belongs to root.
  - root never works in folders of `deck` in a way that a symlink there could take effect: install.sh creates folders in `deck`'s area as `deck`. The root helpers (firewall ports, Samba password) read requests via a verified descriptor and write their response to `/var/lib/agentdeck-helper` (root:deck 0750).
- **AI sessions and approvals:**
  - `gpu.autoApprove.*` can only be set by the interface; it is stored in the data folder (`project-protected.json`), not in the project's `.agentdeck.json`, which any AI in the project can write.
  - `deck-blender`/`deck-comfy` prove their session with `AGENTDECK_SESSION_KEY` (HMAC). Someone else's session ID alone is not enough for "approve all jobs of this session".
  - "Approve" in the review dialog only applies to exactly the displayed state of the inputs. If something was swapped afterwards, the server rejects it.
  - Limit: AI sessions run as `deck`, i.e. as the same user as the service. An AI that deliberately changes the files in the data folder bypasses these protection layers. They protect against mistakes and simple prompt injections, not against a hostile AI with a shell.
- **Files:**
  - Besides `~/.ssh`, the profile folders of the AI CLIs, `~/.config/gh`, `~/.git-credentials`, `~/.netrc`, `~/.gnupg`, the data folder and `/etc/agentdeck` are blocked, each also as the real path.
  - The HTML view (`/view/…`) only serves files whose real path is inside the folder of the HTML file; a link is valid for at most 12 hours.
  - A program in the terminal may only set the clipboard (OSC 52) shortly after an input in that terminal.
- **Content Security Policy:**
  - Scripts only from the own server.
  - Styles only from the own server or with the one-time nonce of the respective page (needed for editor and docking).
  - No embedding in other sites.
- **Update with rollback:** If the new version does not start after an update, install.sh automatically restores the previous one.
- **Bind address:** When started with `0.0.0.0`, a warning appears. Therefore restrict the port to the proxy with a firewall.

## Structure

```
install/   install.sh, uninstall.sh, lib/ (one file per topic, os_ubuntu.sh/os_debian.sh), templates/
server/    Fastify server in TypeScript, runs directly with Node 26 (without a build step)
shared/    zod schemas and types for server and browser
web/       React + Vite
worker/    GPU worker for Windows (PowerShell 5.1): AgentDeck-Worker.ps1 (worker, -Install, -Uninstall)
desktop/   AgentDeck Desktop: app for Windows and Linux (Tauri 2), built by .github/workflows/desktop.yml
tools/     test instance, headless UI tests, module tests (e.g. node --test tools/gpu-test.ts)
docker/    Docker variant: Dockerfile, compose, setup.sh, update.sh, host helper (see docker/README.md)
docs/      user manual in German and English
```

Runtime:
- `/opt/agentdeck/{node,app}`: program
- `/etc/agentdeck/config.json`: configuration
- `/var/lib/agentdeck`: database and password hash
- `/home/deck`: data disk

## Contributing and security reports

- **Bugs and ideas:** as a GitHub issue, also directly from AgentDeck (About AgentDeck → Report a bug). German or English.
- **Pull requests** are not accepted; see [CONTRIBUTING.md](CONTRIBUTING.md).
- **Security vulnerabilities:** please report them privately, never as a public issue: [SECURITY.md](SECURITY.md).

## License

Copyright (C) 2026 Ice-Cue (https://ice-cue.de)

AgentDeck is free software: you can redistribute it and/or modify it under the terms of the
**GNU Affero General Public License v3.0 only** (AGPL-3.0-only, [LICENSE](LICENSE)). In short: you may use, self-host, modify and pass it on,
also commercially, but anyone who distributes a modified version or offers it as a network service must make the
complete source code of that version available under the same license.

The name **“AgentDeck”** and the logo are not covered by the license: modified versions need their own name, and
selling or hosting under the name AgentDeck requires permission. Details: [TRADEMARKS.md](TRADEMARKS.md).
