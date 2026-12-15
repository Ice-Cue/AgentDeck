# AgentDeck in Docker

**🇬🇧 English** | [🇩🇪 Deutsch](README.de.md)

AgentDeck as a Docker container, e.g. on a Raspberry Pi 5 (arm64) or any Linux server (amd64).
This folder `docker/` of the [AgentDeck repo](https://github.com/Ice-Cue/AgentDeck) contains the Dockerfile, compose, start script and update helper. The image is built from the repo itself, so the VM installation (`install.sh`) and the container use the same code, version and signed state.

Author: Ice-Cue – https://ice-cue.de

> [!WARNING]
> **Only run it in the local network – not on a root server, VPS or other machines with a public IP.**
> AgentDeck is a shell in the browser: whoever is signed in can run commands on the device, start AI sessions and get at the credentials of the AI accounts and the SSH keys. In addition, the container runs in the host network (port 8420 and test servers are directly on the device), and with `WITH_FIREWALL=yes` it changes the firewall of the **whole** device – on a server with its own firewall and other services that is dangerous.
> It is meant for a device in the home network (e.g. a Raspberry Pi or a VM) behind a reverse proxy with an access list for LAN and VPN only. Access from away via a VPN into the home network (WireGuard, Tailscale/Headscale), never via a public address.

## What runs in the container

One container with `network_mode: host`. supervisord takes over the tasks of the systemd services of the VM installation:

| Program | User | equivalent on the VM |
|---|---|---|
| tmux server (all terminal sessions) | deck | agentdeck-tmux.service |
| AgentDeck (web interface, port 8420) | deck | agentdeck.service |
| ssh-agent | deck | ssh-agent.socket |
| agentdeck-watch-requests (firewall ports, Samba password) | root | .path units |
| smbd + notification service (only `WITH_SAMBA=yes`) | root / deck | smbd, agentdeck-smbnotify |
| daily cleanup | deck | agentdeck-cleanup.timer |

tmux runs as a separate program. Restarting AgentDeck alone (`supervisorctl restart agentdeck`) therefore does not end any sessions. A restart of the **container** ends them, like a restart of the VM.

## Requirements

- Docker with the compose plugin, Linux host (amd64 or arm64).
- Raspberry Pi: **Pi 5 with 8 GB**, Raspberry Pi OS 64-bit, data on an **SSD** (not an SD card).
- `git` 2.34 or later (signature check of updates).
- **A reverse proxy with HTTPS** in the LAN, e.g. Nginx Proxy Manager, or a similar one (Caddy, Traefik). AgentDeck itself only speaks HTTP, but signing in only works via HTTPS. For the setup see [HTTPS via a reverse proxy](#https-via-a-reverse-proxy-required).
- A device in the **local network**, not a root server (see the notice above).
- Higher inotify limits on the host (for explorer, wiki and notification service):
  ```bash
  echo -e 'fs.inotify.max_user_watches=524288\nfs.inotify.max_user_instances=512' | sudo tee /etc/sysctl.d/60-agentdeck.conf
  sudo sysctl --system
  ```

## Installation

```bash
git clone https://github.com/Ice-Cue/AgentDeck.git
cd AgentDeck/docker
./setup.sh                # asks for address, proxy, networks, wiki name and password, builds (Pi: 10–15 min.) and starts
```

If needed, `setup.sh` installs Docker including the compose plugin (from the package sources, otherwise with Docker's official script) and sets the inotify limits, writes the `.env` (template `.env.example`), asks for the update branch (`main` = regular versions, `beta` = pre-releases), builds, sets the password of the web interface and sets up the update helper (updates, branch and version can then be chosen in the interface); at the end it shows what to enter in the reverse proxy. If a `.env` already exists, it can stay. Only the questions without building: `./setup.sh --nur-env`.

By hand it still works like this:

```bash
cp .env.example .env
nano .env                 # PUBLIC_URL, TRUST_PROXY, LAN_SUBNETS …
./update.sh               # builds the image and starts
docker compose exec agentdeck agentdeck-admin set-password
```

On the first start, Claude Code is installed into `/home/deck/.local` and is kept in the volume.

If the vault (`daten/home/vault`) is empty on the first start, AgentDeck creates a ready-made wiki there (schema `CLAUDE.md`, `index.md`, `log.md`, `Todo.md`, session list, folders, hooks, shared memory of all AI tools). An existing wiki is never changed, not even on updates. Structure and way of working: [AgentDeck README, section "The wiki"](https://github.com/Ice-Cue/AgentDeck#the-wiki-a-second-brain-maintained-by-the-ai).

**OpenAI Codex (ChatGPT accounts):** In the interface, install it under Profiles → Providers, create a profile and click "Sign in" on the profile (link + code). In the container Codex runs **without its own sandbox** (`--sandbox danger-full-access`), because bubblewrap would need `seccomp`, `apparmor` and `systempaths=unconfined` there and would thus weaken the whole container. The container provides the isolation. Codex asks before commands (`--ask-for-approval on-request`). AgentDeck recognizes the container by `AGENTDECK_CONTAINER=1` (set in `rootfs/etc/supervisor/agentdeck.conf`).

Then set up the reverse proxy, see the next section. Without it, AgentDeck can be started, but nobody can sign in.

## HTTPS via a reverse proxy (required)

AgentDeck itself only speaks HTTP on port 8420. The browser only sets the sign-in cookie (`__Host-agentdeck`, `Secure`) via HTTPS, so a reverse proxy that handles HTTPS must sit in front. It must pass **WebSockets** through (terminals, live channel) and should only let in LAN and VPN.

The `.env` needs:
- `PUBLIC_URL` – the address in the browser, e.g. `https://agentdeck.example.com` (without a path).
- `TRUST_PROXY` – the IP the proxy comes from: proxy on another machine = its LAN IP; proxy on the same device in the host network = `127.0.0.1`.

### Variant A: Nginx Proxy Manager (recommended if you already have it)

1. **DNS:** Resolve the name (e.g. `agentdeck.example.com`) **only locally**, for example in Pi-hole, AdGuard or the router, and point it to the IP of the NPM. No public DNS entry.
2. **Certificate:** *SSL Certificates → Add → Let's Encrypt*, "Use a DNS Challenge", provider e.g. Cloudflare, credentials `dns_cloudflare_api_token = <token>`. The token only needs "Zone → DNS → Edit" for that one zone. Let's Encrypt verifies via a short-lived TXT record; no port forwarding to the internet is needed. Tip: a wildcard certificate `*.example.com` covers all internal names and does not reveal the individual names in the public certificate logs.
3. **Access list:** *Access Lists → Add*: `allow` for the LAN (e.g. `192.168.1.0/24`) and the VPN network, then `deny all`.
4. **Proxy host:** *Hosts → Proxy Hosts → Add*
   - Domain `agentdeck.example.com`, scheme `http`, target `<device IP>`, port `8420`
   - **Websockets Support on**, Block Common Exploits on, select the access list
   - SSL tab: select the certificate, Force SSL, HTTP/2 and HSTS on
   - Advanced tab:
     ```
     proxy_read_timeout 1d;
     proxy_send_timeout 1d;
     client_max_body_size 60m;
     ```
5. **`.env`:** `PUBLIC_URL=https://agentdeck.example.com`, `TRUST_PROXY=<IP of the NPM>`. With `WITH_FIREWALL=yes`, port 8420 is then only reachable from the NPM.

### Variant B: without NPM – Caddy on the same device

Caddy handles HTTPS directly on the device. AgentDeck then only listens locally; port 8420 is no longer reachable from the LAN.

1. **`.env`:** `BIND=127.0.0.1`, `TRUST_PROXY=127.0.0.1`, `PUBLIC_URL=https://agentdeck.lan` (any name you like), then `./update.sh --keep`.
2. **DNS:** Point `agentdeck.lan` to the IP of the device in the local DNS (Pi-hole, router), or enter it in the `hosts` file on every device.
3. **Start Caddy** (in the host network, so it reaches `127.0.0.1:8420`). File `caddy/Caddyfile` next to `compose.yml`:
   ```
   agentdeck.lan {
     tls internal
     reverse_proxy 127.0.0.1:8420
     request_body {
       max_size 60MB
     }
   }
   ```
   ```bash
   docker run -d --name agentdeck-caddy --restart unless-stopped --network host      -v "$PWD/caddy/Caddyfile:/etc/caddy/Caddyfile:ro" -v agentdeck-caddy-data:/data caddy:2
   ```
   Caddy needs ports 80 and 443 on the device. It passes WebSockets through without further configuration.
4. **Self-signed certificate – how it works:** `tls internal` creates its own small certificate authority (CA) and issues the certificate with it. Browsers do not know this CA and warn. So add the root certificate as trusted once on **every** device:
   ```bash
   docker cp agentdeck-caddy:/data/caddy/pki/authorities/local/root.crt ./agentdeck-ca.crt
   ```
   - Windows: double-click → Install certificate → Local machine → "Trusted Root Certification Authorities".
   - macOS: Keychain Access → System → import file → "Always trust".
   - iPhone/iPad: open the file via mail or AirDrop → Settings → install profile → then General → About → Certificate Trust Settings → turn on.
   - Android: Settings → Security → Encryption → Install a certificate → CA certificate.

   Merely clicking away the warning is enough for signing in, but then PWA and service worker are missing, and iOS causes problems. The CA's private key stays in the volume `agentdeck-caddy-data`. Whoever has it could forge any site for devices with the CA installed – so never give it out.
5. **Without a warning and without installing a CA** it only works with a real certificate: your own domain with a DNS challenge (as in variant A, in Caddy with a DNS plugin) or via Tailscale/Headscale with `tailscale serve`.

Other proxies (Traefik, nginx, Apache) work the same way: HTTPS, pass WebSockets through, target `http://<device>:8420`, long timeouts for WebSockets, uploads up to 60 MB, access only from LAN/VPN.

## Data

| Folder on the device (default) | in the container | Content |
|---|---|---|
| `daten/home` | `/home/deck` | vault, projects, Claude Code, profiles, SSH keys |
| `daten/data` | `/var/lib/agentdeck` | sign-in, database, session data |
| `daten/etc` | `/etc/agentdeck` | `config.json` (generated from `.env` at every start) |
| `daten/samba` | `/var/lib/samba` | Samba accounts |

The folders can be moved in `.env` with `HOST_HOME_DIR` etc. `DECK_UID`/`DECK_GID` should match the owner of these folders. If it differs, the start fixes the ownership.

## Update

```bash
./update.sh               # latest state of the checked-out branch, verified, rebuild + restart (ends running sessions)
./update.sh --keep        # only rebuild, keep the current state (also verified; e.g. after changing .env)
./update.sh --ref <commit> [--branch <branch>]  # build exactly this state (used by the host helper for branch/version)
```

**Signed states only:** `update.sh` only takes over and builds a state if its commit is signed with a key from `allowed_signers` (top folder of the repo) (SSH signature, needs git 2.34 or later). The list is read from the already verified state. Otherwise it aborts with "ABGELEHNT"/"REJECTED" and changes nothing in the running container.
- **Why:** The container runs in the host network with `NET_ADMIN`. Anyone who can push to GitHub, e.g. an AI session with a GitHub key, would otherwise bring their own code onto the device with the next update.
- Update the repo **only with `./update.sh`, not with `git pull`**. The script verifies the new state before taking it over and then starts its new version.
- It rejects local changes in the repo, because the build would otherwise not match the verified state. `docker/.env` and `docker/daten/` are not affected (they are in `.gitignore`).

### Update from the interface (optional)

So that AgentDeck itself points out new versions and can be updated via "About AgentDeck → Updates → Install now", once on the Docker host:

```bash
sudo ./host/install-host-helper.sh            # set up (needs systemd)
sudo ./host/install-host-helper.sh --remove   # remove again
```

- A timer checks for a new version every 6 hours (only `git fetch`, nothing is changed). If there is a new, **signed** state, AgentDeck shows a notice with "What's new?".
- "Install now" puts a request into the data folder; the host helper then calls `./update.sh` (with the same signature check). A window shows the log live, even while the container is rebuilt and restarted. Running terminal sessions end in the process.
- **Choosing branch and version:** Under Settings → System & updates you can choose the update branch (`main` = regular versions, `beta` = pre-releases) and any published version from 0.3.0. The host helper fetches exactly this state and only builds it if it is signed.
- The helpers run as the owner of this repo (needs access to GitHub and the group `docker`); nothing in the units runs as root. Result and log are in `HOST_HELPER_DIR` (default `./daten/update-helper`), outside all container volumes; the container mounts it read-only. `HOST_HELPER_DIR` must not be inside one of the data folders.
- **Older helpers** (set up before 0.3.0): if the repo is owned by root, `update.sh` or the helper renews their units by itself on the next update; otherwise AgentDeck shows a notice and `sudo ./host/install-host-helper.sh` has to be run once by hand.

## Network drives (Samba)

`WITH_SAMBA=yes` starts Samba in the container with the shares `\\<device>\wiki` (vault) and `\\<device>\projekte`. Port 445 must not be occupied by another Samba on the device.

- Without `SAMBA_PASSWORD_FILE` a random password is generated. Show it: `docker compose exec agentdeck cat /etc/agentdeck/samba-passwort.txt`. Delete the file afterwards.
- Change it later: in AgentDeck under Settings → Network drives.
- Access only from `LAN_SUBNETS`/`VPN_SUBNETS`, SMB3 only.

## Firewall

**Off by default.** Only `WITH_FIREWALL=yes` in `.env` loads the nftables table `inet agentdeck`, as on the VM. **It applies to the whole device**: inbound traffic is blocked except for
- SSH (port 22) from LAN/VPN,
- AgentDeck only from the proxy (`TRUST_PROXY`),
- Samba (445) from LAN/VPN, if enabled,
- `FIREWALL_EXTRA_PORTS` from LAN/VPN,
- test servers that AgentDeck detects in sessions (Settings → Firewall).

If anything else runs on the device (Pi-hole, Home Assistant, SSH on another port …), enter those ports in `FIREWALL_EXTRA_PORTS`. Otherwise they are blocked. Ports of published Docker containers of other stacks are not affected (they go through the forward chain).

The table is removed again when the container stops. Unlike on the VM, there is no test mode with automatic rollback. So set everything up without the firewall first and only turn it on once everything works. Without the firewall, test servers are still reachable in the LAN because of the host network.

## GPU worker

The worker on the Windows PC connects to the `PUBLIC_URL` via HTTPS. Because of the host network, AgentDeck sees the real address of the PC (via `TRUST_PROXY`). It must be in `LAN_SUBNETS`/`VPN_SUBNETS` or in Settings → GPU → Worker networks.

## Useful commands

```bash
docker compose logs -f                                          # log of all services
docker compose exec agentdeck supervisorctl -c /etc/supervisor/agentdeck.conf status
docker compose exec agentdeck supervisorctl -c /etc/supervisor/agentdeck.conf restart agentdeck   # sessions stay
docker compose exec agentdeck agentdeck-admin --help
docker compose exec -u deck agentdeck bash                      # shell as deck
```

## Moving from the former AgentDeck-Docker repo

Before version 0.3.0 the Docker variant was a separate repo (AgentDeck-Docker) with the main repo as a submodule. An existing installation moves over once, at any time:

```bash
git clone https://github.com/Ice-Cue/AgentDeck.git     # next to the old folder, e.g. ~/AgentDeck
cd AgentDeck/docker
git checkout beta                                      # only if you used the pre-release branch (test/beta)
./migrate-from-docker-repo.sh ~/AgentDeck-Docker       # with sudo if the old folder belongs to root
```

The script first checks the signature of the new state with the key list of the **old** installation and changes nothing without a valid signature. Then it stops the old container, moves `.env` and the folder `daten/` here (other relative paths from `.env` are rewritten to the old location, absolute ones stay), renames the old folder to `AgentDeck-Docker.vor-umzug` (nothing is deleted), builds, starts and sets up the update helper again (as root automatically, otherwise it shows the command). If building fails, it prints how to go back.

**With Claude Code** (or another AI assistant) on the Docker host you can hand it over like this:

> Move my AgentDeck Docker installation from `~/AgentDeck-Docker` to the new repo: clone `https://github.com/Ice-Cue/AgentDeck.git` next to it, run `docker/migrate-from-docker-repo.sh ~/AgentDeck-Docker` there (with sudo if needed) and then check that the container `agentdeck` is healthy, the data is there and the update helper points to the new folder (`systemctl cat agentdeck-docker-update-check.service`).

## License

Copyright (C) 2026 Ice-Cue (https://ice-cue.de)

The Docker variant, like AgentDeck itself, is licensed under the **GNU Affero General Public License v3.0**
([LICENSE](../LICENSE)): use, self-host, modify and pass it on, also commercially; anyone who distributes a modified
version or offers it as a network service must publish its complete source code under the same license.
The name **“AgentDeck”** and the logo are not covered: see [TRADEMARKS.md](../TRADEMARKS.md).
