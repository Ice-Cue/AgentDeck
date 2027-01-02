[English](../en/09-network-drives-and-ssh.md) | [Deutsch](../de/09-network-drives-and-ssh.md)

[← Back to the overview](README.md)

# Network drives and SSH

This chapter describes two ways to connect AgentDeck with other computers:

- **Network drives on Windows (Samba):** The wiki and the projects appear on your Windows PC as drives, e.g. `W:` and `P:`. That way you can open your wiki in Obsidian or edit project files with the programs you already use.
- **SSH hosts and keys:** AgentDeck connects to other servers. You open a shell there, browse their folders in the explorer and manage your SSH keys without needing the command line.

## Network drives on Windows (Samba)

### Requirement

The shares are set up by the installation when you use `install.sh --with-samba` (see [Installation](02-installation.md)). There are two shares:

| Share | Folder on the server | Suggestion on Windows |
|---|---|---|
| `\\<VM-IP>\wiki` | vault (`/home/deck/vault`) | `W:` |
| `\\<VM-IP>\projekte` | projects (`/home/deck/projekte`) | `P:` |

You sign in with a separate Samba user, `deck-smb` by default. `install.sh` asks for the password or generates one.

> **Note:** Access is only possible from the LAN and the WireGuard network, and only via SMB3.

### The “Network drives” section

AgentDeck shows everything you need for Windows under **Settings → Files, editor & preview**, at the very bottom in the **Network drives** section:

- the **User** (e.g. `deck-smb`),
- the **Password**, hidden: the eye shows it, and you can copy it next to that,
- for each share the drive letter, the Windows address `\\<VM-IP>\<share>` and the folder on the server,
- under **Connect on Windows** the ready-made commands to copy,
- the **Change password** area.

If no shares are set up, it says **No shares are set up on the server.** with a hint to `install.sh --with-samba`.

The drive letters in the commands come from the settings **Windows drive for the wiki** (`files.windowsDriveWiki`, default: `W:`) and **Windows drive for the projects** (`files.windowsDriveProjects`, default: `P:`) in the **Windows drive letters** section of the same page. Set them first to the letters you want.

### Connecting the drives – step by step

1. Open **Settings → Files, editor & preview** and scroll to **Network drives**.
2. Under **Connect on Windows**, click **Copy commands**. The commands look like this (with your VM's IP and your drive letters):

   ```
   cmdkey /add:192.168.1.50 /user:deck-smb /pass
   net use W: \\192.168.1.50\wiki /persistent:yes
   net use P: \\192.168.1.50\projekte /persistent:yes
   ```

3. On the Windows PC, open **PowerShell** or the **Command Prompt**, and **not** “as administrator”. Drives connected as administrator are not visible in Windows Explorer.
4. Paste and run the commands.
5. `cmdkey` asks once for the **Samba password** and stores it in the Windows Credential Manager.
6. The `net use` commands connect the drives. Thanks to `/persistent:yes`, Windows reconnects them by itself after every restart.
7. You can check the stored entry with `cmdkey /list:<VM-IP>`.

> **Tip:** Use the VM's IP address, not AgentDeck's domain name. The name usually points to the reverse proxy, not to the VM.

> **Note:** Only edit files via Windows when no AI session is working in the same folder. AgentDeck's editor detects conflicts; Windows programs and Obsidian do not.

### “System error 1219” and drives that are already connected

Windows only allows **one** sign-in per server. That's why the commands connect the drives without `/user:` and use the credentials stored by `cmdkey`.

- **Drives are already connected** (e.g. from earlier with `/user:`): disconnect them first, for each drive:

  ```
  net use W: /delete
  net use P: /delete
  ```

- **You get “System error 1219”:** an old connection to the server still exists.
  1. List all connections with `net use`.
  2. Disconnect the connections to the VM with `net use <drive or address> /delete`.
  3. Then run the commands from above again.

- **Drives are briefly “disconnected” after signing in** and only connect when you click them: Windows does not wait for the network at startup. The group policy “Always wait for the network at computer startup and logon” helps.

More problems and solutions are in [Troubleshooting](16-troubleshooting.md).

### Changing the Samba password

1. Open **Settings → Files, editor & preview → Network drives**.
2. Under **Change password**, enter a **New password (at least 12 characters)** (at most 128 characters) and **Repeat** it.
3. Click **Change password**. AgentDeck reports whether it worked.
4. Then update the stored password on Windows. Run the `cmdkey` command once more (it overwrites the old entry):

   ```
   cmdkey /add:<VM-IP> /user:deck-smb /pass
   ```

   Or edit the entry with the VM's IP under **Credential Manager → Windows Credentials**.

### Showing the Samba password

Samba itself only knows a checksum. AgentDeck therefore also stores the password on the server when it is set (`/etc/agentdeck/samba-user.cred`, readable for root and `deck`, so also for AI sessions). Do not use one that you also use elsewhere.

If it says **Not stored**, the password comes from an older version or from `smbpasswd`. Set it once again under **Change password**; the current one is fine too, then nothing changes on Windows. If you change it later by hand with `smbpasswd`, AgentDeck keeps showing the old one.

> **Note:** If it says **The helper for changing it is still missing.**, run `install.sh` once more. Only then can you change the password here.

## SSH hosts and keys

AgentDeck has two panels for SSH, both available from the activity bar (**Server** submenu, Expert mode only):

- **SSH keys**: keys in the user's `~/.ssh` folder on the VM, and the ssh-agent.
- **SSH hosts**: servers AgentDeck should connect to.

AgentDeck never shows private keys and never stores passphrases. You always type passphrases yourself in a terminal.

### Generating an SSH key

1. Open the **SSH keys** panel and click **New key**.
2. **File name in ~/.ssh**: the suggestion is `id_ed25519_agentdeck`. Letters, digits, dot, minus and underscore are allowed.
3. **Type**: **Ed25519 (recommended)**, **RSA 4096 (for old servers)** or **ECDSA P-521**.
4. Optional: **Comment (optional)**.
5. Click **Generate**. A terminal opens; enter the **passphrase** there twice.

### Managing keys and using the ssh-agent

At the top of the panel you see whether the **ssh-agent** is running and how many keys are loaded. If it isn't running, start it with **Start**.

For each key, the list shows type, fingerprint and comment, plus badges:

- **in agent**: the key is loaded,
- **with passphrase** or **no passphrase** (warning: anyone who gets the file can use the key immediately),
- **public only**: only the public part is stored here,
- **used by …**: hosts that use this key.

The buttons for each key:

| Button | What it does |
|---|---|
| **Copy public key** | e.g. to add it at GitHub or on a server |
| **Load into the ssh-agent** | loads the key; if it has a passphrase, a terminal opens for you to enter it |
| **Remove from the ssh-agent** | unloads the key |
| **Delete (to the trash)** | moves both files to `~/.ssh/papierkorb/` and removes the key from the agent |

Choose how long a key stays in the agent after loading at the top under **In agent:** (**unlimited**, **1 hour**, **8 hours**, **24 hours**). **Unload all** removes all keys from the agent.

> **Note:** When you delete a key, servers where the public key is installed keep it. Remove it there yourself if needed.

### Adding an SSH host

1. Open the **SSH hosts** panel and click **New host**.
2. Fill in the fields:
   - **Name (for “ssh <name>”)**: a short name, e.g. `server1`. With this name, `ssh server1` also works in any terminal.
   - **Display name (optional)**.
   - **Address (HostName)**: IP or domain.
   - **Port** (empty = 22) and **User** (suggested: `root`).
   - **Key**: a key from the **SSH keys** panel, or **automatic (ssh-agent / default)**.
   - **Jump host (ProxyJump, optional)**: another host the connection goes through.
   - **Folders on the host for the explorer (one per line)**, e.g. `/srv/app` (see below).
   - **Start folder for sessions (optional)**: where the SSH shell starts (default: `~`).
   - **Note**.
3. Click **Save**. AgentDeck tests the connection right afterwards.

AgentDeck writes the hosts to the file `~/.ssh/agentdeck_hosts` and includes it in `~/.ssh/config`.

**Adopting hosts from `~/.ssh/config`:** Hosts that are already in your `~/.ssh/config` are listed under **Found in ~/.ssh/config**. **Accept** adds them to AgentDeck; address, user and key then stay in `~/.ssh/config` and are changed there.

### Testing the connection and trusting a host

1. In the host row, click **Test connection**.
2. If it works, it says **Connected (… ms)**.
3. If the host is still **unknown**, AgentDeck shows its fingerprints:
   1. Compare the fingerprint with the real value, e.g. from your provider's dashboard or on the server with `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`.
   2. Tick the matching key.
   3. Click **Checked, trust**. The key is added to `known_hosts`, then the test runs again.

Possible error messages during the test:

- **Sign-in refused**: the key is not loaded in the ssh-agent or not yet added on the host.
- **No connection to the host**: check the address, port or firewall.
- **The host's key has changed**: this can be an attack or a freshly installed server. AgentDeck does not change `known_hosts` in this case; check the situation and remove the old entry yourself (`ssh-keygen -R <host>`).
- Behind a jump host, the fingerprints cannot be queried. In that case connect once in the terminal with `ssh <name>`.

### Putting your key on the host (ssh-copy-id)

1. In the host row, click **Add key (ssh-copy-id)**.
2. Choose the key.
3. A terminal opens. `ssh-copy-id` asks there once for the **host's password**.

After that, AgentDeck signs in with the key. If the key is protected by a passphrase, load it into the ssh-agent first.

### SSH terminal

In the host row, click **Open shell on the host**. A terminal titled `SSH · <name>` opens and starts in the **Start folder for sessions**. Like all terminals in AgentDeck, it keeps running even when you close the browser (see [AI sessions](04-ai-sessions.md) and [The interface](03-interface.md)).

Remove a host with **Remove**. For hosts created by AgentDeck, the entry also disappears from `~/.ssh/agentdeck_hosts`; for adopted hosts, the entry stays in `~/.ssh/config`. `known_hosts` and keys remain in both cases.

### Remote folders in the explorer (SFTP)

Folders you enter for a host under **Folders on the host for the explorer** appear in the explorer as separate root folders, e.g. `server1 · app`. Next to the name you see the host's name instead of **local**. AgentDeck accesses them via **SFTP**.

You can do almost everything there that you can do with local files: open, edit and save, preview, upload, download, create files and folders, rename and move to the trash (the trash is then inside the remote root folder). **Open shell here** opens an SSH shell in exactly that folder.

Limitations:

- **Start AI here …** is not available for SSH folders; AI sessions only run on the VM.
- git markers, the changes view and search only work for folders on the VM.
- Remote folders are not watched live; use **Reload**.

To sign in, AgentDeck needs a key in the **ssh-agent** or a key file **without a passphrase**, and the host must already be confirmed as trusted (see above). Otherwise you get an error when expanding the folder, e.g. **The host … is still unknown.**

> **Tip:** If a remote folder doesn't load, test the host in the **SSH hosts** panel with **Test connection** first. The message there usually tells you exactly what's missing.
