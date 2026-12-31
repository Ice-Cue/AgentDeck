[English](../en/16-troubleshooting.md) | [Deutsch](../de/16-troubleshooting.md) · [← Overview](README.md)

# Troubleshooting

Here you find common problems and how to solve them. Messages in “quotes” are exactly the texts AgentDeck shows. If none of this helps, report the bug (see [the very end](#report-a-bug)).

## Sign-in does not work

**“No password has been set yet.”**
No password has been set. Run on the server:

```bash
agentdeck-admin set-password
```

**“Wrong password.”**
Check upper/lower case and the keyboard layout. Forgot your password? Set a new one on the server with `agentdeck-admin set-password` (signs out all devices).

**“Too many failed attempts. Please try again in … minutes.”**
After 5 failed attempts your address is blocked for 15 minutes; after 20 failed attempts in total, the whole sign-in is blocked (except for addresses from which a sign-in has succeeded before). Wait for the time shown. Wrong entries when changing the password count as failed attempts too.

**The password is correct, but signing in still does not work.**
Signing in only works over **HTTPS**. Open AgentDeck via the reverse proxy's address with `https://`, not directly via `http://<VM-IP>:8420`. See [Security and access](15-security-and-access.md#https-and-reverse-proxy).

**“Session expired” or suddenly signed out.**
A sign-in is valid for 12 hours (`auth.sessionHours`), with the **unlimited** checkbox (or **Stay signed in** when signing in) until you sign out. In addition, a password change, **Sign out all other devices** and `agentdeck-admin logout-all` sign out other devices. Just sign in again; running terminal sessions are kept.

**“Server not reachable.”**
AgentDeck itself or the way to it cannot be reached. Check the service on the server:

```bash
systemctl status agentdeck
journalctl -u agentdeck -f
```

## Terminal does not connect

**The header shows “Disconnected”, the terminal “disconnected · retrying in … s”.**
The connection was lost. AgentDeck reconnects by itself at growing intervals, at most every 30 seconds (fixed value). The session keeps running on the server in tmux; after reconnecting everything is back.

**The terminal never connects, but the rest of the interface works.**
Usually the reverse proxy does not pass WebSockets through. Turn on **WebSockets** in the proxy and set long timeouts (1 day). See [Security and access](15-security-and-access.md#https-and-reverse-proxy).

**“The tmux service is not running.”**
Start it on the server:

```bash
systemctl --user -M deck@ start agentdeck-tmux
```

**The header shows “Signed out”.**
The sign-in has expired or was ended – see [Sign-in does not work](#sign-in-does-not-work).

## Network drive: system error 1219 and disconnected drives

The matching commands for Windows are under **Settings → Files, editor & preview → Network drives**.

**“System error 1219” when connecting.**
An old connection to the server still exists, often with a different user.

1. Run `net use` in PowerShell or the command prompt – it shows all connections.
2. Disconnect old connections to the server: `net use X: /delete` for each drive (replace X with the letter).
3. Then run the commands from **Network drives** (button **Copy commands**) again. They first store the Samba password with `cmdkey` and then connect the drives without a user name – so the error does not come back.

**Drives are disconnected after every restart.**
Windows did not keep the password. Disconnect the drives and reconnect them with the current commands from **Network drives**; `cmdkey` stores the password permanently. Check with `cmdkey /list:<VM-IP>`.

**Drives do not show up in Explorer.**
Do **not** run the commands “as administrator” – Windows Explorer does not see such drives.

**Drives are briefly “disconnected” after signing in and only connect when clicked.**
Windows is not waiting for the network. The fix is the group policy “Always wait for the network at computer startup and logon”.

**“No shares are set up on the server.”**
Samba was not set up during installation (`install.sh --with-samba`). See [Network drives and SSH](09-network-drives-and-ssh.md).

## Network drive: a file opens but cannot be copied

Usually it is a **symlink**, often `AGENTS.md` in projects from before 0.3.4. Over the Samba share Windows sees it as a reparse point: opening works, but copying, syncing and backups fail with "The system cannot find the file specified" (WinError 2).

- Find them on the VM: `find /home/deck/projekte /home/deck/vault -maxdepth 2 -name AGENTS.md -type l`
- Remove: in the project folder run `git rm AGENTS.md` and commit (without git: `rm AGENTS.md`). Codex and pi find `CLAUDE.md` without this file, Antigravity gets a small real file pointing to it at its next start.

## Update hangs or fails

**The update window seems to be stuck.**
Some steps take long, for example when Claude Code is downloaded again (often several minutes) or the interface is built. With Docker, an update takes 5–15 minutes. You can close the window; the update continues. AgentDeck then offers **View log** at the bottom.

**“AgentDeck is restarting – connection briefly interrupted …”**
That is normal. The log continues as soon as AgentDeck is back.

**“Update failed”**
The previous version keeps running. The cause is in the log (in the **Updates** window under **Log of the last installation**). If a new version does not start after installation, the installer automatically restores the previous one.

**“The check is taking unusually long (over 45 s).”**
Wait a moment and click **Check now** again.

**“(not signed, will not be installed)”** or **“No new signed version is available.”**
AgentDeck only installs states with a valid signature. Wait for the next signed state.

**“An update is already running.”**
Another device has already started an update. You can watch it via **View log**.

**“The update helper is not installed (run install.sh again).”**
Run `install.sh` again on the server (see [Installation](02-installation.md)).

**Docker: “Updates are not done through the interface here …” or the notice that the update helper is too old.**
In the folder `docker/`, run `./update.sh` once and then `sudo ./host/install-host-helper.sh`.

**After the update everything still looks old.**
The browser still has the old state loaded. Click **Reload** in the notice “AgentDeck has been updated …” or reload the page.

## Notifications do not arrive

1. **Check the main switch:** **Settings → Notifications** – “Notify when an AI is done or waiting” as well as “On “done”” and “On “waiting for you”” must be on.
2. **Restart the session:** Claude Code, Codex and pi only get the required hooks the **next time a session starts**. A session that was already running before does not report.
3. **You are right there:** Whoever has the session in front of them and is typing there deliberately gets no notification.
4. **Test push:** Under **Settings → Notifications**, click **Send test notification**. If it does not arrive, the problem is push itself:
   - **“This browser does not support Web Push here (requires HTTPS and a service worker).”** – AgentDeck does not run over HTTPS with a certificate the device trusts.
   - **“On iPhone/iPad, push only works in the app from the home screen …”** – add AgentDeck via **Share → Add to Home Screen** and set up push there (iOS 16.4 or later).
   - **“Notifications for AgentDeck are blocked in the browser.”** – allow them in the browser's site settings and reload the page.
   - **“Push is not set up for this device.”** – click **Enable push on this device** on this device.
5. **Antigravity:** Here AgentDeck only reports “waiting” once the session has been silent for a while (`notify.silenceSeconds`, default 20 s).
6. **No popup:** Check **Popup in AgentDeck (this device)** – this setting applies per device.

More in [Notifications](12-notifications.md).

## AI CLI not signed in or not installed

**When starting a session: ““…” is not installed.”**
The provider's program is missing. In the **Profiles** panel, click **Install** for the provider. See [Profiles and providers](05-profiles-and-providers.md).

**The AI asks you to sign in or reports that it is not signed in.**
Each profile has its own sign-in. In the **Profiles** panel, click the sign-in icon on the profile (“Sign in (opens a terminal with link and code)”): open the link in the browser, sign in and paste the code shown into the terminal.

**Antigravity: “The profile “…” is not signed in to Google yet.”**
First click **Sign in** on the profile under **Profiles** and sign in with the Google account you want. Signing in on Antigravity's own welcome screen does not work in AgentDeck.

**GitHub: “The GitHub CLI (gh) is not signed in for the user deck …”**
Run `gh auth login` in a terminal.

## Quota used up

**An account has used up its quota (5 hours, week or month).**
The **Quotas** panel shows the usage per account and when it resets. If you have several profiles of the same provider, AgentDeck can continue the conversation with a free profile: set **Settings → AI sessions → Quotas → Switch profile when a quota runs low** to **Ask** or **Automatic**. See [Quotas and profile switch](06-quotas-and-profile-switch.md).

**“No other profile of this provider with free quota.”** or **“All other accounts are running low too, so no switch.”**
All accounts are running low. The bar in the session shows when one becomes free again.

**“This requires the shared session history to be turned on …”**
Turn on the shared session history under **Settings → AI sessions → Memory and rules** (`ai.sharedSessions`).

**The “Quotas” panel shows “No data yet …”.**
The values only appear after the next session or reply with this profile. “Claude Code reports no quotas for this account (e.g. API key instead of subscription).” means: the account has no subscription quota.

## Test server not reachable

- **“local only”:** The server only listens on `127.0.0.1`. Start it with `--host 0.0.0.0` (or `HOST=0.0.0.0`).
- **“outside the range”:** The port is not in the configured range (default 3000–9999). Adjust the range or add the port under **Always open**.
- **“Not set up: firewall and helper are missing (install.sh --with-firewall).”** – The firewall in the VM is not set up. Without it, the ports are open anyway, unless another firewall sits in front.
- **A firewall in front of the VM** (e.g. Proxmox) must let the port range through from LAN and WireGuard.

See [Security and access](15-security-and-access.md#test-servers-and-ports).

## Disk full

Click **Disk** in the header. The **Disk space** panel shows what is safe to delete (packages, caches, trash) and the largest folders and files. See [Cleaning up disk space](13-updates-and-system.md#cleaning-up-disk-space). AgentDeck does not clean up system packages and logs outside the home folder.

## Wiki backup is not uploaded

The reason is shown right at the destination in the wiki panel under **Backups**. AgentDeck retries every hour, or immediately with **Upload now**.

- **“Nextcloud does not accept your normal password here”**: create an app password in Nextcloud under **Settings → Security** and use that. With two-factor sign-in, only this works.
- **“The sign-in has expired or was revoked”** (Google Drive, Dropbox, OneDrive): click **Sign in again** at the destination. If this happens every week with Google, your own app is still in testing mode; publish it in the Google console.
- **“There is already a backup in this folder”**: enter the backup password of that backup or choose another folder.
- **“The server's key has changed”** (SFTP): check with the provider whether the server was moved. Only then remove the destination and add it again, with the same backup password.
- **Backup password lost:** as long as AgentDeck is running, the key icon at the destination shows it. After that nobody can get to the copy.

## Configuration notices

The top shows “… configuration notices”: a stored value was invalid (e.g. changed by hand in a file). AgentDeck used the default instead and keeps running normally. Check the setting mentioned under **Settings** and set it again. See [Settings reference](14-settings-reference.md).

## “Restart pending” in the header

A system update requires a restart of the VM. Click the indicator and restart the VM under **Settings → System, updates & firewall** when it suits you – running terminal and AI sessions end. See [Updates and system](13-updates-and-system.md#restarting-the-vm).

## Report a bug

If you find no solution, send a report: **About AgentDeck → Report a bug** (also via the command palette or the right-click menu in the terminal). Include **Version, browser, device** and **Recent errors in the browser**. See [Updates and system → Report a bug](13-updates-and-system.md#report-a-bug).
