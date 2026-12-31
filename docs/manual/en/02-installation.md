[English](../en/02-installation.md) | [Deutsch](../de/02-installation.md)

[← Manual overview](README.md)

# Installation

AgentDeck can be installed in two ways:

- **On its own VM** with `install.sh` (main variant, e.g. on Proxmox).
- **As a Docker container** from the folder [`docker/`](../../../docker/README.md) of this repo, e.g. on a Raspberry Pi 5 or any Linux server.

Both use the same program code. In both cases you need a **reverse proxy with HTTPS** in front of AgentDeck – without HTTPS, signing in does not work.

> **Note:** Only run AgentDeck in your local network, never on a root server, VPS or any machine with a public IP address. When you are away, use a VPN into your home network (WireGuard, Tailscale/Headscale).

## Installing on a VM

### Requirements

- A VM with **Ubuntu Server 26.04 LTS** (main target) or **Debian 13**. For Ubuntu, choose the minimal installation and only enable the OpenSSH server.
- Recommended: two disks – the system disk (32 GB) and an **empty** data disk. `install.sh` formats the data disk after confirmation and mounts it as `/home/deck`.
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

Suggested VM settings on Proxmox: q35, SCSI controller VirtIO SCSI single, QEMU agent on, 4 CPU cores of type host, 8 GB RAM without ballooning, VirtIO network. Give the VM a fixed DHCP reservation on your router.

### Running install.sh

1. Copy the repository onto the VM and start the installer as root:
   ```bash
   git clone <repo-url> /usr/local/src/AgentDeck
   cd /usr/local/src/AgentDeck
   sudo ./install/install.sh
   ```
2. **Choose the language** (`Deutsch (de) / English (en)`). The suggestion comes from the system language.
3. **Answer the basic settings:** the address in the browser (`https://…`), the IP address of the reverse proxy, bind address and port (default `0.0.0.0` and `8420`), your LAN and WireGuard networks, the path of the vault (wiki), the **name of the wiki** and the projects folder.
4. **Confirm the data disk:** if an empty disk is found, type `FORMAT` (in German: `FORMATIEREN`) to format it.
5. **Choose the AI CLIs** to install, e.g. `claude` or `claude,codex` (`none` for none).
6. **Set the password** for the web interface (at least 12 characters).
7. At the end, the installer shows a **summary** with the address, the log file and the **next steps** (reverse proxy, firewall).

To see first what would happen without changing anything:

```bash
sudo ./install/install.sh --dry-run
```

The log is written to `/var/log/agentdeck-install.log` and contains no passwords.

### Options

| Option | Meaning |
|---|---|
| `--config <file>` | Read the basic settings from an answer file (see below). The file is only read, not executed. |
| `--data-disk <device>` | Specify the empty data disk explicitly, e.g. `/dev/sdb`. |
| `--reconfigure` | Ask for the basic settings again and rewrite `config.json`. |
| `--dry-run` | Only show what would happen; change nothing. |
| `--yes` | Answer questions with the suggestion. Formatting still needs `FORMAT_DATA_DISK=yes` or typing the confirmation word. |
| `--lang <de\|en>` | Language of the installation (and of AgentDeck on a new installation). |
| `--with-samba` | Network drives `wiki` and `projekte` (SMB3, LAN and WireGuard only). Stays active on later updates. |
| `--with-dev-tools` | Tools for your projects (`node`/`npm`, `gh`, `rsync`, `php`, `jq`, `zip`), basic git settings and an SSH key for the user `deck`. Stays active on later updates. |
| `--with-firewall` | Firewall in the VM (nftables). Stays active on later updates. |
| `--with-cli <list>` | Install AI CLIs: `claude`, `codex`, `pi`, `antigravity` (several separated by commas, `none` = nothing). Without this option, the first installation asks. |
| `-h`, `--help` | Show the help. |

### Answer file (installation without questions)

1. Copy the template and adjust it:
   ```bash
   cp install/install.conf.example /root/agentdeck.conf
   nano /root/agentdeck.conf
   ```
2. Start the installer with it:
   ```bash
   sudo ./install/install.sh --config /root/agentdeck.conf
   ```

The most important keys:

| Key | Meaning |
|---|---|
| `LANG` | `de` or `en`. Empty = ask (suggestion from the system language). |
| `PUBLIC_URL` | Address in the browser, e.g. `https://agentdeck.example.com` (without a path). |
| `TRUST_PROXY` | IP address of the reverse proxy (only it may access the port directly). |
| `BIND`, `PORT` | Bind address and port, default `0.0.0.0` and `8420`. |
| `LAN_SUBNETS`, `VPN_SUBNETS` | Networks allowed to connect, e.g. `192.168.1.0/24` and `10.8.0.0/24`. |
| `VAULT_PATH`, `PROJECTS_PATH` | Wiki and projects folder (default `/home/deck/vault` and `/home/deck/projekte`). |
| `WIKI_NAME` | Name of the wiki (only on a new installation). |
| `DATA_DISK` | Empty = find an empty disk automatically, `none` = no data disk, or e.g. `/dev/sdb`. |
| `FORMAT_DATA_DISK` | `yes` = format without asking (only if the disk is really empty). |
| `TIMEZONE` | Time zone of the VM, e.g. `Europe/Berlin`. |
| `ENABLE_UNATTENDED` | Automatic security updates: `yes`, `no` or `ask`. |
| `WITH_CLI` | AI CLIs to install, e.g. `claude` or `claude,codex`. |
| `PASSWORD_FILE` | File with the initial password (see below). |
| `WITH_SAMBA`, `SAMBA_USER`, `SAMBA_PASSWORD_FILE` | Network drives (like `--with-samba`). |
| `WITH_DEV_TOOLS` | Like `--with-dev-tools`. |
| `WITH_FIREWALL`, `FIREWALL_EXTRA_PORTS` | Like `--with-firewall`; extra TCP ports for LAN and WireGuard. |

> **Note:** Never put passwords directly into the answer file. Use `PASSWORD_FILE` and `SAMBA_PASSWORD_FILE` instead.

### Language

- On a **new installation**, the chosen language (question, `--lang` or `LANG=` in the answer file) is used for the installer, becomes the initial language of the interface and decides which **wiki template** is created (English or German).
- On an **update**, the installer uses the language set in the interface (`ui.language`).
- You can change the interface language at any time, see [Getting started](01-getting-started.md#change-the-language).

### Data disk

- If exactly one empty disk is found, `install.sh` formats it with ext4 (label `deck-data`) after confirmation and mounts it permanently as `/home/deck`. That is where the wiki, projects, SSH keys and AI profiles live.
- If several empty disks are found, nothing is done – specify the disk with `--data-disk` or `DATA_DISK`.
- Without a data disk, `/home/deck` stays on the system disk. A separate disk is better for backups and moving.
- A disk that has partitions, a file system or is mounted is never touched.

### Network drives (Samba)

With `--with-samba` (or `WITH_SAMBA=yes`), the VM shares two folders for Windows:

| Share | Folder | Suggested drive |
|---|---|---|
| `\\<VM-IP>\wiki` | vault (`/home/deck/vault`) | **W:** |
| `\\<VM-IP>\projekte` | projects (`/home/deck/projekte`) | **P:** |

The installer asks for the password of the Samba user `deck-smb` or generates a random one and stores it in `/root/agentdeck-samba-passwort.txt` (delete the file after use). How to connect the drives: [Network drives and SSH](09-network-drives-and-ssh.md).

### Firewall

With `--with-firewall` (or `WITH_FIREWALL=yes`), AgentDeck creates its own nftables table in the VM. It allows:

- SSH from the LAN and WireGuard networks,
- the AgentDeck port only from the reverse proxy (`TRUST_PROXY`),
- SMB (TCP 445) from LAN and WireGuard, if Samba is set up,
- the ports from `FIREWALL_EXTRA_PORTS` from LAN and WireGuard.

Everything else is blocked. **New rules start in test mode** and are rolled back automatically after 3 minutes. Check SSH, the interface and the network drives in that time, then confirm:

```bash
agentdeck-firewall confirm
```

More about the firewall and automatically opened ports for test servers: [Security and access](15-security-and-access.md).

### AI CLIs

You can install the AI programs during the installation (question or `--with-cli`) or later in the interface under **Profiles → Provider**. They are installed for the user `deck` without root permissions. See [Profiles and providers](05-profiles-and-providers.md).

## Installing with Docker

The Docker variant runs AgentDeck in one container in the host network. It needs a Linux host (amd64 or arm64) with Docker and the compose plugin; on a Raspberry Pi, a Pi 5 with 8 GB and an SSD.

### Setup with setup.sh

1. Clone the repo and change into the folder `docker/`:
   ```bash
   git clone https://github.com/Ice-Cue/AgentDeck.git
   cd AgentDeck/docker
   ```
2. Start the setup:
   ```bash
   ./setup.sh
   ```
3. Answer the questions: language, address, proxy, networks, wiki name, update branch (`main` = regular versions, `beta` = pre-releases) and password.

`setup.sh` installs Docker if needed, sets the inotify limits, writes the `.env` file, builds and starts the container, sets the password and sets up the update helper. At the end it shows what to enter in the reverse proxy. With `./setup.sh --nur-env`, it only asks the questions and writes the `.env` without building.

The language is stored in the `.env` as `AGENTDECK_LANG` (`de` or `en`).

### Updates with update.sh

```bash
./update.sh                 # latest state of the checked-out branch, verified, rebuild and restart
./update.sh --keep          # only rebuild, keep the current state (e.g. after changing .env)
./update.sh --ref <commit>  # build exactly this state
```

`update.sh` only accepts **signed** states. A rebuild restarts the container, which **ends running terminal sessions**. Update the repo only with `./update.sh`, not with `git pull`.

**Moving from the former AgentDeck-Docker repo:** installations from the former separate Docker repo move over once with `docker/migrate-from-docker-repo.sh <old-folder>` (data and `.env` are taken over). Details: [Docker guide](../../../docker/README.md#moving-from-the-former-agentdeck-docker-repo).

To update from the interface (**About AgentDeck → Updates → Install now**), set up the update helper once on the Docker host:

```bash
sudo ./host/install-host-helper.sh
```

More about updates: [Updates and system](13-updates-and-system.md).

## Reverse proxy and HTTPS

AgentDeck itself only speaks HTTP on port 8420. The browser only accepts the sign-in cookie over HTTPS, so a reverse proxy with HTTPS is required. Example with **Nginx Proxy Manager** (NPM):

1. **DNS:** Resolve the name (e.g. `agentdeck.example.com`) **only locally**, e.g. in Pi-hole or your router, and point it to the NPM. No public DNS entry.
2. **Certificate:** *SSL Certificates → Let's Encrypt* with a DNS challenge (e.g. Cloudflare). No port forwarding is needed.
3. **Access list:** `allow` for your LAN and WireGuard network, then `deny all`.
4. **Proxy host:** target `http://<VM-IP>:8420`, **Websockets Support on**, Block Common Exploits on, select the access list. SSL: select the certificate, Force SSL, HTTP/2 and HSTS on. Under *Advanced*:
   ```
   proxy_read_timeout 1d;
   proxy_send_timeout 1d;
   client_max_body_size 60m;
   ```
5. **Firewall:** Port 8420 of the VM should only be reachable from the proxy (Proxmox firewall or `--with-firewall`).

**Other proxies** (Caddy, Traefik, nginx, Apache) work the same way: HTTPS, pass **WebSockets** through, target `http://<VM-IP>:8420`, timeouts of one day for WebSockets, uploads up to 60 MB, access only from LAN/VPN. `TRUST_PROXY` must be the IP address the proxy connects from.

**Without your own domain**, you can use a self-signed certificate, e.g. with Caddy and `tls internal`. Then install Caddy's root certificate as trusted on every device. Merely clicking away the browser warning is enough to sign in, but then the app installation (PWA) and push notifications do not work. Step-by-step instructions are in the [Docker guide](../../../docker/README.md#variant-b-without-npm--caddy-on-the-same-device); they apply to the VM in the same way.

## Setting and changing the password

There is one user with one password (at least 12 characters).

- **During the installation**, `install.sh` asks for it.
- **Without questions:** put the password in a file with one line and permissions 600, set `PASSWORD_FILE=/root/pw.txt` in the answer file and delete the file afterwards.
- **On the server**, at any time:
  ```bash
  sudo agentdeck-admin set-password
  ```
  This signs out all devices.
- **In the interface:** **Settings → Account, devices & backup → Change password** (requires the current password; all other devices are signed out, this one stays signed in).
- **Docker:** `docker compose exec agentdeck agentdeck-admin set-password`

Other useful commands:

```bash
agentdeck-admin logout-all     # sign out all devices
agentdeck-admin check-config   # check the configuration
agentdeck-admin status         # short status
```

## New installation vs. update

`install.sh` detects an existing installation (configuration and program folder present) and then works in **update mode**:

- It backs up `/etc/agentdeck` and `/var/lib/agentdeck` to `/var/backups/agentdeck/` (the last 10 backups are kept). The [wiki backups](10-wiki-and-memory.md#backups-of-the-whole-wiki) are not included, they are copies themselves.
- It skips completed steps, keeps the basic settings (unless you use `--reconfigure`) and updates the program and dependencies.
- It restarts the service only after confirmation. Running terminal sessions are kept.
- If the new version does not start, the previous one is restored automatically.

The usual way to update is `sudo agentdeck-deploy` or the interface (**About AgentDeck → Updates**). It only installs states with a valid signature. Details: [Updates and system](13-updates-and-system.md).

Only a **new installation** (empty data folder without database and password) asks for the language and the wiki name and creates the wiki template.

## The wiki template

On a new installation, AgentDeck creates a ready-made wiki in the empty vault folder on the first start: the rules file `CLAUDE.md`, `index.md`, `log.md`, `Todo.md`, the session list, folders, hooks and the shared memory of all AI tools, as a git repository. If you chose English, the **English wiki template** is used.

- Updates **never** create or change anything in the wiki – not even in an empty vault folder.
- If the vault folder already contains anything, nothing is created.
- You can turn the template off under **Settings → Projects & wiki → Wiki → Create empty wiki from template** (`wiki.createTemplate`, default on).
- **Adding the template later:** copy the content of `/opt/agentdeck/app/shared/defaults/wiki-vorlage-en/` (German: `wiki-vorlage/`) into the empty vault and replace `{{name}}` and `{{date}}`.

More about the wiki: [Wiki and memory](10-wiki-and-memory.md).

## Uninstalling

```bash
sudo ./install/uninstall.sh           # remove service and program, data stays
sudo ./install/uninstall.sh --purge   # additionally /etc/agentdeck, /var/lib/agentdeck and backups
```

The user `deck` and `/home/deck` (wiki, projects, SSH keys, AI profiles) are never deleted.
