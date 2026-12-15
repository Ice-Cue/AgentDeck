# AgentDeck Desktop (Windows)

[Deutsch](README.de.md)

Shows an [AgentDeck](../README.md) instance in its own window: no address bar, no tabs, only the title bar with minimize, full screen and close. Built with [Tauri 2](https://tauri.app) on the browser engine built into Windows (WebView2), so it is small (a few MB). The app speaks German and English and follows the Windows language.

## Install

1. Download `AgentDeck_<version>_x64-setup.exe` from the release **AgentDeck Desktop desktop-v<version>** under **Releases** and run it (installs for your own user only, no admin rights needed).
2. On first start, enter the address of your AgentDeck instance, e.g. `https://agentdeck.example.com`.
3. Sign in as in the browser; the sign-in is kept.

Without installation: start `AgentDeck-portable.exe` from the release directly.

Windows may warn on first start (“Unknown publisher”) because the file is not signed with a purchased certificate: *More info → Run anyway*.

## Usage

- **Change the address:** start AgentDeck with the switch `--setup` (shortcut → Properties → append to Target) or delete `%APPDATA%\de.ice-cue.agentdeck-desktop\config.json`.
- A **second start** brings the open window to the front instead of opening a second one.
- Window size, position and maximized state are remembered.
- **Updates of AgentDeck** itself come from the server as usual; the app does not need to be reinstalled for them.

## Build

Built on GitHub Actions (`.github/workflows/desktop.yml`, Windows):

- Every push to `main` or `beta` that changes `desktop/` builds the installer and attaches it to the run as an artifact (also manually via *Run workflow*).
- A tag `desktop-v<version>` also creates a release with the matching section from `CHANGELOG.md`. The app has its own tags so that the version list of AgentDeck (tags `v*`) is not affected.

New version: raise `version` in `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, add a section (German and English) to `CHANGELOG.md`, commit, push the tag `desktop-v<version>`.

Locally (if Rust and the Visual Studio Build Tools are installed), in `desktop/`: `npx @tauri-apps/cli@2 icon app-icon.png --output src-tauri/icons`, then in `src-tauri`: `npx @tauri-apps/cli@2 build`.
