# AgentDeck Desktop (Windows, Linux)

[Deutsch](README.de.md)

Shows an [AgentDeck](../README.md) instance in its own window: no address bar, no tabs, only the title bar with minimize, full screen and close. Built with [Tauri 2](https://tauri.app) on the system's browser engine (Windows: WebView2, Linux: WebKitGTK), so it is small (a few MB). The app speaks German and English and follows the system language.

## Install

All files are under **Releases** in the release **AgentDeck Desktop desktop-v<version>**, and in AgentDeck under **Settings → Account & devices → Desktop app**.

**Windows**

1. Download `AgentDeck_<version>_x64-setup.exe` and run it (installs for your own user only, no admin rights needed).
2. Without installation: start `AgentDeck-portable.exe` directly.

Windows may warn on first start (“Unknown publisher”) because the file is not signed with a purchased certificate: *More info → Run anyway*.

**Linux** (x86-64, Ubuntu 22.04 or Debian 12 and later)

- AppImage without installation: `chmod +x AgentDeck_<version>_amd64.AppImage`, then start it.
- If FUSE is missing (message on start), install `fuse2` or `libfuse2`, or start the AppImage with `--appimage-extract-and-run`.
- Debian/Ubuntu as a package: `sudo apt install ./AgentDeck_<version>_amd64.deb`, then find “AgentDeck” in the application menu.
- Arch/CachyOS as a package: download the file `PKGBUILD` from the release into an empty folder and run `makepkg -si` there. It fetches the .deb, verifies the checksum and uses the system's WebKitGTK.
- Requires WebKitGTK 4.1 (`libwebkit2gtk-4.1-0` or `webkit2gtk-4.1`); the packages pull it in themselves.

**Then (all systems)**

1. On first start, enter the address of your AgentDeck instance, e.g. `https://agentdeck.example.com`.
2. Sign in as in the browser; the sign-in is kept.

If AgentDeck is only reachable through a VPN (WireGuard, Tailscale …), the app needs nothing of its own for it: the VPN just has to be connected. If the instance's name only resolves via a DNS server in your own network, the VPN must hand out that DNS server (with WireGuard `DNS = …` in the profile).

## Without a desktop (kiosk, Linux only)

On a computer without a graphical session, i.e. only a text console,

```
agentdeck-desktop --kiosk
```

starts AgentDeck in full screen, usable with mouse and keyboard. The app relaunches itself inside [cage](https://github.com/cage-kiosk/cage), a small Wayland compositor for exactly one window. Requires the package `cage` (`sudo apt install cage` or `sudo pacman -S cage`). **Ctrl+Q** quits the app and you are back at the console. Ctrl+Alt+F2 … switches to other consoles as usual.

To skip the setup page, pass the address right away: `agentdeck-desktop --kiosk --url https://agentdeck.example.com`. With the AppImage instead of a package: `./AgentDeck_<version>_amd64.AppImage --kiosk`. In a running desktop session `--kiosk` simply makes the window full screen without a frame. `--kiosk` also works on Windows, there without cage.

In kiosk mode Ctrl+Q belongs to the app and does not reach the terminal.

## Options

| Option | Effect |
|---|---|
| `--url <address>` | save and open the address |
| `--setup` | show the setup page (change the address) |
| `--kiosk` | full screen without frame, Ctrl+Q quits; on Linux without a desktop via cage |
| `--version`, `--help` | print version or help (Linux; no console output on Windows) |

## Usage

- **Change the address:** start AgentDeck with the switch `--setup` (Windows: shortcut → Properties → append to Target; Linux: from a terminal) or delete `config.json` – Windows: `%APPDATA%\de.ice-cue.agentdeck-desktop\`, Linux: `~/.config/de.ice-cue.agentdeck-desktop/`.
- A **second start** brings the open window to the front instead of opening a second one.
- Window size, position and maximized state are remembered.
- **Updates of AgentDeck** itself come from the server as usual; the app does not need to be reinstalled for them.
- Linux: to avoid an empty window (some graphics drivers under Wayland), the app already turns off WebKitGTK's DMA-BUF renderer. If you set `WEBKIT_DISABLE_DMABUF_RENDERER` yourself, your value applies.

## Build

Built on GitHub Actions (`.github/workflows/desktop.yml`, Windows and Linux):

- Every push to `main` or `beta` that changes `desktop/` builds the files for both systems and attaches them to the run as artifacts (also manually via *Run workflow*).
- A tag `desktop-v<version>` also creates a release with all files and the matching section from `CHANGELOG.md`. The app has its own tags so that the version list of AgentDeck (tags `v*`) is not affected.
- Linux is built on Ubuntu 22.04 so that the AppImage also runs on older systems. The Linux settings (AppImage, deb) are in `src-tauri/tauri.linux.conf.json`.

New version: raise `version` in `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, add a section (German and English) to `CHANGELOG.md`, commit, push the tag `desktop-v<version>`. The release job fills the Arch `PKGBUILD` from the template `linux/arch/PKGBUILD` (version, checksum of the .deb) and attaches it to the release.

Locally in `desktop/`: `npx @tauri-apps/cli@2 icon app-icon.png --output src-tauri/icons`, then in `src-tauri`: `npx @tauri-apps/cli@2 build`. Requires Rust, plus the Visual Studio Build Tools on Windows or the packages `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libssl-dev patchelf` on Linux.
