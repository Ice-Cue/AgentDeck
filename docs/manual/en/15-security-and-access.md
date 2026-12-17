[English](../en/15-security-and-access.md) | [Deutsch](../de/15-security-and-access.md) · [← Overview](README.md)

# Security and access

AgentDeck is a shell in the browser: whoever is signed in runs commands, starts AI sessions and can reach the credentials of the AI accounts and the SSH keys. This chapter shows how access is protected and what you configure yourself.

> **Note:** Only run AgentDeck on your local network – not on a root server, VPS or any other machine with a public IP. When you are away, use a VPN into your home network (e.g. WireGuard), never a public address.

## Sign-in and password

There is **one** user with **one** password. You set the first password on the server:

```bash
agentdeck-admin set-password
```

As long as none is set, the sign-in page shows exactly this command.

**Signing in:**

1. Open AgentDeck's address (over HTTPS, see below).
2. Enter the **Password** and click **Sign in**.

A sign-in is valid for **12 hours**; after that you sign in again. You set the duration under **Settings → Account, devices & backup → Sign-in → Sign-in validity** (`auth.sessionHours`, 0.25–720 h; applies to new sign-ins). With the **unlimited** checkbox next to it (stored as `0`) devices stay signed in until you sign them out: since browsers keep a sign-in for at most 400 days, AgentDeck extends it whenever the device is used (at most once a day). Only a device that has not been used for over a year has to sign in again. Anyone who gets hold of an unlocked device then has lasting access; sign out single devices under **Devices**.

For a single device you can also do this right when signing in: with the **Stay signed in (unlimited)** checkbox in the sign-in window only this device stays signed in without limit; all others keep the set duration. The device remembers the checkbox for the next sign-in. If the setting is already **unlimited**, the checkbox is fixed.

**Signing out:** via the **Sign out** button in the header or the command palette. Signing out also disconnects open terminal connections; the sessions themselves keep running on the server.

### Protection against guessing

- After **5 failed attempts**, the address they came from is blocked for **15 minutes**.
- After **20 failed attempts in total**, sign-in is blocked for 15 minutes – except for addresses from which a sign-in has succeeded before. This way nobody on the network can lock you out.
- During a lock you see “Too many failed attempts. Please try again in … minutes.”

### Changing the password

1. Open **Settings → Account, devices & backup**.
2. Under **Change password**, enter the **Current password**, then **New password (at least 12 characters)** and **Repeat new password**.
3. Click **Change password**.

Afterwards all other devices are signed out; this one stays signed in. Wrong entries of the current password count as failed sign-in attempts.

**Forgot your password?** Set a new one on the server with `agentdeck-admin set-password`. This signs out all devices.

## Managing devices

The first time you open AgentDeck in a browser, it asks **Which device is this?**. Layout, activity bar, keyboard shortcuts and device settings are saved per device.

1. Enter a **Name**, e.g. “Office PC” or “Phone”.
2. Choose the **Type**: **Desktop (docking layout)** or **Phone**.
3. Click **Create new device** – or take over an existing device from the list below.

The assignment is stored only in the browser. If you clear the browser data, AgentDeck asks again.

Under **Settings → Account, devices & backup → Devices** you see all devices with “last active”. For each device you can:

- switch the type between **Desktop** and **Phone**,
- **Rename** it,
- **Assign this browser** (this browser takes over the device with its layout and settings),
- **Delete** it (layout, activity bar, keyboard shortcuts and device settings of the device are deleted).

Your own browser is marked “this browser” and cannot be deleted.

### Signing out all other devices

If you signed in on someone else's computer, for example:

1. Open **Settings → Account, devices & backup**.
2. Under **Sign out devices**, click **Sign out all other devices** and confirm.

All other browsers and phones will have to sign in again. This device stays signed in; running terminal sessions keep running. On the server, `agentdeck-admin logout-all` does the same (signs out everyone).

## HTTPS and reverse proxy

AgentDeck itself only speaks HTTP (default port 8420). Signing in, however, **only works over HTTPS**, so a reverse proxy with HTTPS is required, e.g. Nginx Proxy Manager, Caddy or Traefik. What matters:

- pass **WebSockets** through (otherwise the terminals do not connect) with long timeouts for them (1 day),
- allow uploads up to 60 MB,
- access only from LAN and VPN (access list),
- AgentDeck's port is only reachable from the proxy.

Without a trusted certificate (e.g. if you merely click away the warning), signing in still works, but the home screen app (PWA) and push are missing. Step-by-step setup is in [Installation](02-installation.md).

## Firewall in the VM

With `install.sh --with-firewall`, AgentDeck sets up its own firewall in the VM. Only these are then allowed inbound:

- SSH from the LAN and WireGuard networks,
- the AgentDeck port only from the reverse proxy,
- SMB (network drives) from LAN and WireGuard, if Samba is set up,
- additionally opened ports and the ports of test servers (see below).

Everything else is dropped.

### Test mode and confirming

New or changed rules first run in **test mode**: they take effect immediately but are rolled back automatically after **3 minutes**. That way you cannot lock yourself out.

1. After the installation or a change, check within those 3 minutes: SSH, the interface via the proxy and the network drives.
2. If everything works, accept the rules on the server:
   ```bash
   agentdeck-firewall confirm
   ```
3. Only then does the VM also load the rules at boot.

More commands:

```bash
agentdeck-firewall status     # state and rules
agentdeck-firewall rollback   # cancel test mode immediately
agentdeck-firewall off        # turn off until the next load
```

## Test servers and ports

If you start a server in a terminal or an AI session (e.g. `npm run dev -- --host` or `python3 -m http.server 8000`), AgentDeck opens its port automatically for LAN and WireGuard – never to the internet. When the server ends, the port is closed again after a short delay.

**Configure it:** **Settings → System, updates & firewall → Firewall** (Expert mode only, and only with the firewall installed)

| Setting | Key | Default |
|---|---|---|
| Open ports of test servers automatically | `firewall.autoOpen` | On |
| Lowest port / Highest port | `firewall.portMin` / `firewall.portMax` | 3000 / 9999 |
| Never open automatically | `firewall.excludePorts` | (empty) |
| Always open | `firewall.alwaysOpen` | (empty) |
| Close after | `firewall.closeDelay` | 20 s |
| Show running servers as a popup (per device) | `firewall.serverPopup` | On |
| Notify on opening and closing (per device) | `firewall.notify` | On |

Below that, **Status** shows whether the firewall is active and which ports are open, and **Servers from AgentDeck** lists every detected server with port, program and state (**open**, **local only**, **outside the range** …), a link to open it in the browser, and **Stop**. SSH, SMB and AgentDeck's port are never opened automatically.

**The “Running servers” popup:** While a server in the port range is running, a window at the bottom right shows port, program, state, link and **Stop**. Closing hides it until another server starts. The popup also works without the firewall in the VM.

**Stopping a server:** **Stop** asks for confirmation (“Stop the server on port …?”), stops the server normally first and forcibly after 5 seconds. If it runs in a terminal, the terminal stays open.

> **Tip:** Servers that only listen on `127.0.0.1` (e.g. many `npm run dev`) are not reachable even with an open port. Start them with `--host 0.0.0.0` (or `HOST=0.0.0.0`). The list and the popup show such servers as **local only**.

> **Note:** If there is another firewall in front of the VM (e.g. Proxmox), it must let the port range through from LAN and WireGuard once.

## What AI sessions may do

AI sessions run as the user `deck`, i.e. as the same user as AgentDeck. A few protection layers prevent mistakes and simple prompt injections – they do not protect against a hostile AI with a shell.

- **Blocked folders:** Blocked for the explorer, editor and preview are, among others, `~/.ssh`, the profile folders of the AI CLIs, `~/.config/gh`, `~/.git-credentials`, `~/.gnupg` and AgentDeck's data folder.
- **Approvals (auto mode):** Under **Settings → AI sessions → Approvals (auto mode)** you decide which servers, domains and workflows the safety check of Claude's auto mode lets through. Only you enter anything there; saving requires your AgentDeck password. More in [AI sessions](04-ai-sessions.md).
- **GPU jobs** wait for your approval by default. Automatic approval can only be turned on per project, via the interface. More in [GPU jobs](11-gpu-jobs.md).
- **Updates** are only installed with a valid signature – even if an AI session could push to the AgentDeck repo.

## License and name

AgentDeck is free software under the **GNU Affero General Public License v3.0** (AGPL-3.0). You may use, self-host, modify and pass it on, also commercially. Anyone who distributes a modified version or offers it as a network service must make the complete source code of that version available under the same license.

The name **“AgentDeck”** and the logo are not covered by the license: modified versions need their own name, and selling or hosting under the name AgentDeck requires permission. Details are in [TRADEMARKS.md](https://github.com/Ice-Cue/AgentDeck/blob/main/TRADEMARKS.md) and [LICENSE](https://github.com/Ice-Cue/AgentDeck/blob/main/LICENSE).

## See also

- [Settings reference → Account, devices & backup](14-settings-reference.md#account-devices--backup) and [→ Firewall](14-settings-reference.md#firewall)
- [Troubleshooting → Sign-in does not work](16-troubleshooting.md#sign-in-does-not-work)
