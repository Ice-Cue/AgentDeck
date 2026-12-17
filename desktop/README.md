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
- Or as a package: `sudo apt install ./AgentDeck_<version>_amd64.deb`, then find “AgentDeck” in the application menu.
- Requires WebKitGTK 4.1 (`libwebkit2gtk-4.1-0`); the .deb package pulls it in itself.

**Then (all systems)**

1. On first start, enter the address of your AgentDeck instance, e.g. `https://agentdeck.example.com`.
2. Sign in as in the browser; the sign-in is kept.

If AgentDeck is only reachable through a VPN (WireGuard, Tailscale …), the app needs nothing of its own for it: the VPN just has to be connected. If the instance's name only resolves via a DNS server in your own network, the VPN must hand out that DNS server (with WireGuard `DNS = …` in the profile).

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

New version: raise `version` in `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, add a section (German and English) to `CHANGELOG.md`, commit, push the tag `desktop-v<version>`.

Locally in `desktop/`: `npx @tauri-apps/cli@2 icon app-icon.png --output src-tauri/icons`, then in `src-tauri`: `npx @tauri-apps/cli@2 build`. Requires Rust, plus the Visual Studio Build Tools on Windows or the packages `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libssl-dev patchelf` on Linux.
