[English](../en/03-interface.md) | [Deutsch](../de/03-interface.md)

[← Manual overview](README.md)

# The interface

This chapter explains how the AgentDeck window is organized and how you adapt it to the way you work – on the PC and on the phone.

The window consists of:

- the **header** at the top (status indicators and quick buttons),
- the **activity bar** (by default on the left) with panels, actions and layouts,
- the **workspace** with the panels, arranged in areas.

Layout, activity bar, keyboard shortcuts and device settings are saved **per device** on the server (see [Getting started](01-getting-started.md#set-up-the-device)).

## Activity bar

The activity bar gives you one-click access to panels, actions and layout templates. Related entries sit in **submenus**: clicking the icon opens a list. By default the bar contains:

- **New AI session …** (robot icon),
- **Sessions**,
- **Work** (submenu): Projects, Wiki, Explorer, Editor, Preview, Gallery, Attachments, Changes and Terminal,
- **AI** (submenu): Profiles, Quotas and **Edit shared rules**,
- **Server** (submenu): SSH hosts, SSH keys, GPU jobs and disk space,
- **Layouts** (submenu): the layout templates and the **command palette**,
- **Settings**,
- **About AgentDeck** (with a dot when an update is available).

Clicking a panel entry opens the panel or brings it to the front. In **Basic** mode some entries are missing (see [Basic and Expert](#basic-and-expert)). If you had already customized the bar before the update, your arrangement is kept; you can get the default bar back with **Restore default activity bar** (see below).

### Adjusting the activity bar

1. Open **Settings → Appearance & layout**.
2. Under **Activity bar**, choose:
   - **Activity bar position** (`ui.activityBar.position`): **Left** (default), **Right**, **Top** or **Bottom**.
   - **Activity bar labels** (`ui.activityBar.labels`): **Icons only** (default) or **Icon and text**.
3. To change order, visibility and submenus, scroll down to **Edit bars (activity bar, extra keys, header)**:
   - Drag rows to sort them: onto an entry = place before it, onto a submenu = move into it.
   - Tick or untick entries to show or hide them.
   - **Add submenu** groups several entries under one icon.
   - Entries marked **Expert** only appear in Expert mode.
   - Back to the default bar: button **Restore default activity bar** further up under **Settings → Appearance & layout → Activity bar** (also in Basic), or **Reset activity bar to default …** in the command palette. It replaces this device's bar with the built-in one (with the submenus Work, AI, Server and Layouts); your own submenus and order are lost.

The order is deliberately not changed in the bar itself, so nothing slips out of place by accident. Ctrl+Alt+B shows or hides the activity bar.

## Basic and Expert

AgentDeck has two modes that apply per device (`ui.mode`):

- **Basic** shows only the most important settings, panels and activity bar entries.
- **Expert** shows everything.

To switch:

1. Open **Settings**. The **Basic | Expert** switch sits at the very top of the left column.
2. Click the mode you want. Alternatively, choose **Toggle Basic/Expert** in the command palette.

What Basic hides:

- the panels **GPU jobs**, **SSH keys**, **SSH hosts**, **Changes** and **Attachments**,
- the layout entries and the **command palette** in the activity bar (you can still reach the layout templates via the icon in the header),
- in the settings, the **GPU jobs** and **Keyboard shortcuts** groups, the **Firewall** section and all rarely used settings. At the bottom of each group you see how many more settings Expert mode has, with a link to switch. Search still finds all settings and marks those from Expert.

On phones, the bottom navigation bar shows exactly 5 entries in Basic.

New installations and new devices start in **Basic**. Devices that already existed before the update to 0.3.6 were switched to **Expert** once – so nothing changes for them until you switch.

> **Tip:** The profile dialog also groups rarely used fields: **Config folder**, **Default working folder** and **Layout template** are under **Advanced**, which is collapsed in Basic.

## Panels and areas

Every tool in AgentDeck is a **panel**: Terminal, Editor, Preview, Explorer, Wiki, Projects, Sessions, GPU jobs, Gallery, Changes, Attachments, Profiles, Quotas, Disk space, SSH keys, SSH hosts, Settings and Search. Some panels (e.g. Terminal, Editor, Preview, Explorer) can be opened several times.

Panels sit as **tabs** in **areas**. Each area has buttons on the right of its tab row:

| Button | Function |
|---|---|
| **Open in this area …** | Opens a menu: new terminal, new AI session or another panel in this area. |
| **Open running session …** (list, on terminals and in empty areas) | Shows all running sessions without opening the **Sessions** panel. Sessions not open here yet come first: a click opens one as a tab in this area, **Open all … here** opens all of them at once. Sessions that are already open are listed below; a click switches to their tab. The **power button** at the right of a row stops the session: the first click asks “Stop?”, the second one stops it. The list stays open until you click outside it or press Esc. |
| **Quick start** (lightning, on terminals and in empty areas) | Starts a session with your favorite AI right away, without a dialog. On the first click you choose the profile; right-click to change it later (also under **Settings → AI sessions → Favorite AI for quick start**). |
| **Collapse** / **Expand** | Collapses the area to its tab row. |
| **Maximize** / **Restore** | Enlarges the area to the full workspace. |
| **Keyboard shortcuts** (keyboard, AI sessions only) | Shows the main keyboard shortcuts of the AI tool in the active tab (Claude Code, Codex, pi, Antigravity) and how the tool itself shows the full list. Shortcuts the browser usually keeps for itself are marked. The lists are stored with the provider in `providers.json` (`shortcuts`). |
| **As a full-height window** (Ctrl+Alt+F) | Brings the active panel over the workspace as a floating full-height window; content and state are kept (e.g. a running terminal). The window's X (or Ctrl+Alt+F) puts it back into the area it came from; a tab's X closes the tab. Settings, profiles, SSH keys, SSH hosts, quotas, GPU jobs and search open as a window anyway; there **As a tab in the layout** puts them into the active area as a tab (the button only appears if the window did not come from a tab). If such a window was taken out of a tab, closing it (X, Esc) puts it back there as a tab. Not on the phone. |
| **Detach into its own window** | Moves the area into a separate browser window (pop-out). If nothing happens, allow pop-ups for the site. Not in the desktop app: windows are isolated from each other there, use **As a full-height window** instead. |
| **Close area with all tabs** | Closes the area. If a panel has unsaved changes, AgentDeck asks first. |

More controls:

- **Double-click a tab** to maximize it; double-click again to restore it (also Ctrl+Shift+Enter).
- **Right-click a terminal tab** to rename the session.
- An **empty area** shows **Open …** to choose what to open there, and **Close area** to remove it.

### Splitting and moving areas

1. Drag a panel by its **tab**.
2. While dragging, AgentDeck shows where it will land:
   - drop it on the **left, right, top or bottom edge** of an area to split that area,
   - drop it in the **middle** or on the tab row to add it as another tab.
3. Release the mouse. You can resize areas by dragging the borders between them.

The current state is saved automatically and restored the next time you open AgentDeck on this device (**Settings → Appearance & layout → Layout → Restore last layout**, `layout.restoreLast`, default on).

### Locking the layout

The **lock** at the top right next to search (or **Lock / unlock layout** in the command palette) locks the workspace:

- The borders between areas can no longer be dragged; the size stays fixed.
- Areas can't be closed, collapsed, detached into a browser window or rearranged by splitting. The buttons for this disappear.
- **As a full-height window** still works and takes only the active tab; its area stays in place (empty if need be) until the window's X puts the tab back.
- You can still open, close and move tabs as usual: dragging into the tab bar or the middle of another area works, dropping at an edge (splitting) doesn't, nor does dragging a whole area by the empty space of its tab bar. An area without a tab stays and shows **Open …**.
- Maximizing (double-click on the tab) still works, since it is only temporary.

The lock applies to this device and stays after reloading (**Settings → Appearance & layout → Layout → Lock layout**, `layout.locked`, default off). While it is on, the lock is highlighted in color.

> **Tip:** **Preview follows editor** (`ui.coupling.previewFollowsEditor`) and **Explorer follows active file** (`ui.coupling.explorerFollowsFile`) under **Settings → Appearance & layout → Layout** couple these panels. Both are on by default.

## Layout templates

A layout template stores a complete arrangement of panels. Built-in templates:

| Template | Content | Shortcut |
|---|---|---|
| **AI only** | Terminal | Ctrl+Shift+1 |
| **AI + editor** | Terminal and editor | Ctrl+Shift+2 |
| **Workspace** | Explorer, editor, preview and terminal (default for desktop devices) | Ctrl+Shift+3 |
| **Review** | Changes, preview and terminal | Ctrl+Shift+4 |
| **GPU** | GPU jobs, gallery and terminal | Ctrl+Shift+5 |
| **Phone** | Terminal, preview and explorer (default for phones) | – |

### Switching templates

- Click the **Layout templates** icon in the header and choose a template, or
- click a layout entry in the activity bar, or
- put your favorite template on the button with the **pin** in that list: a click then applies it right away, a right-click opens the list (`layout.headerTemplate`). You can then hide the entry in the activity bar. Or
- use the keyboard shortcuts above or the command palette.

### Saving and managing your own templates

1. Arrange the panels the way you want.
2. Click the **Layout templates** icon in the header and choose **Save current layout …**.
3. Enter a **Template name** and save.

Under **Settings → Appearance & layout → Layout templates** (Expert mode only) you can:

- **Apply** a template,
- **Set as default** (star) – the default template is loaded on the first start and on **Reset layout**; there is one default for desktop devices and one for phones,
- **Rename**, **Overwrite with the current layout**, **Export** and **Delete** templates,
- restore a modified built-in template with **Original**,
- **Import …** a template from a file.

**Reset layout** (header menu or command palette) loads the default template of this device.

## Command palette

The command palette gives you access to all actions, panels and layout templates.

1. Press **Ctrl+Shift+P** or **F1** (or click the command palette icon in the header).
2. Type part of the name, e.g. `quota`, `shell` or `workspace`.
3. Choose the entry with the arrow keys and Enter.

> **Note:** In Firefox, Ctrl+Shift+P opens a private window. Use F1 there.

## Keyboard shortcuts

Default shortcuts:

| Shortcut | Action |
|---|---|
| Ctrl+Shift+P, F1 | Open command palette |
| Ctrl+Alt+A | New AI session … |
| Ctrl+Alt+N | New shell |
| Ctrl+, | Open settings |
| Ctrl+Shift+Enter | Maximize / restore panel |
| Ctrl+Alt+F | Window mode: active panel as a window / back into the layout |
| Ctrl+Alt+W | Close active panel |
| Ctrl+Alt+→ / Ctrl+Alt+← | Next / previous panel |
| Ctrl+Shift+1 … 5 | Switch to a built-in layout template |
| Ctrl+Alt+T | Toggle light/dark |
| Ctrl+Alt+B | Show/hide activity bar |
| Ctrl+Alt+↑ / Ctrl+Alt+↓ | Larger / smaller terminal font |

**While a terminal has the focus**, Ctrl+letter, Alt+key, Tab and Esc go to the shell. Only shortcuts with Ctrl+Shift, Ctrl+Alt or a function key work there. Ctrl+Shift+C and Ctrl+Shift+V stay copy and paste in the terminal.

### Changing shortcuts

1. Open **Settings → Keyboard shortcuts** (Expert mode only).
2. Search for the action, click **+ Shortcut** and press the keys (Esc cancels).
3. Remove a shortcut with **Remove shortcut**; **Reset to default** or **Reset all to default** restores the defaults.

Conflicts and shortcuts that the browser reserves or that do not work while a terminal has the focus are marked. Shortcuts apply to this device.

> **Tip:** On German keyboards, Ctrl+Alt combinations that produce a character with AltGr (e.g. @, €, µ) are not assigned by default.

## Header

The header shows the device name and status indicators:

| Indicator | Meaning |
|---|---|
| **Connection** | Connected, connecting or disconnected (live channel to the server). |
| **AI active: n** | Number of running AI sessions. **AI in wiki** appears when an AI session is working in the wiki – a click shows its changes. |
| **GPU worker** | GPU online, working or offline. |
| **Approvals: n** | GPU jobs waiting for approval (click opens the GPU panel). |
| **Restart pending** | A system update requires a restart of the VM (click opens **Settings → System, updates & firewall**). |
| **CPU, RAM, Disk** | Centered between the indicators on the left and the buttons on the right: load of the machine AgentDeck is running on, refreshed every 5 seconds. With several disks, the fullest one is shown; hover to see all of them with used and total space. Clicking **Disk** opens the **Disk space** panel (see [Cleaning up disk space](13-updates-and-system.md#cleaning-up-disk-space)). High values turn yellow, very high ones red. On the phone it sits after the buttons (swipe the header sideways). |

On the right are buttons for **Search** (in wiki, projects and files; opens as a full-height window, clicking a match shows the file in the editor), the **lock** (lock layout, see above), the **bell** (mute notifications, see [Notifications](12-notifications.md)), **Layout templates** (the list or your pinned template, see [Switching templates](#switching-templates)), light/dark mode, the **command palette** and **Sign out**.

You can sort or hide the status indicators under **Settings → Appearance & layout → Edit bars (activity bar, extra keys, header)** in the **Header** section.

## Phone and PWA

### Phone view

On devices of type **Phone**, AgentDeck switches to the phone view: one panel fills the screen, with a navigation bar at the bottom. It shows the **first 5 entries of the activity bar** and **More**, which lists all other entries and **About AgentDeck**. A submenu (e.g. **Work**) opens a list of its entries at the bottom. With the default bar there are exactly 5 entries in Basic mode, so **More** only contains **About AgentDeck**.

When the open tabs no longer fit side by side, a wide button with the active tab and the number of tabs replaces the tab bar. Tapping it opens a list of all tabs: an entry switches to that tab, the **X** next to it closes it. If the active tab is a running session, **Rename session** appears at the bottom.

Settings under **Settings → Appearance & layout → Phone** (the section only appears on phones, always in Expert mode):

| Setting | Key | Default | Effect |
|---|---|---|---|
| **Phone view** | `ui.mobileLayout` | **Automatic (device type)** | **Always** or **Never** force or prevent the phone view. |
| **Extra keys** | `terminal.extraKeys` | **Automatic** | Shows the extra keys on phones and touch devices; **Always** or **Never**. |
| **Extra keys layout** | `terminal.extraKeysOrder` | empty = default | Order and visibility of the extra keys. |
| **Extra top spacing (iPhone)** | `ui.topInsetExtra` | 0 px | Space between the status bar and the header, if iOS overlays the header. |

In the phone view, an empty terminal panel automatically attaches to the session last used on this device (**Settings → Terminal → Empty terminal connects by itself**, `terminal.autoAttach`, default **In phone view**).

### Extra keys

Below the terminal, a row of keys that an on-screen keyboard lacks:

- **Esc**, **Tab**, **⇧Tab** (e.g. to switch the mode in Claude), **^C** (cancel),
- the **arrow keys** and **⏎** (Enter),
- **Paste** to insert text from the clipboard into the terminal (without Enter). If the browser does not allow reading the clipboard, a text field opens: long-press it, choose “Paste”, then **Paste into terminal**,
- the **paperclip** to attach an image, PDF or archive (gallery, camera or files),
- **Text** to show the terminal content as text, so you can select and copy it.

To sort or hide keys: **Settings → Appearance & layout → Edit bars (activity bar, extra keys, header)**, section **Extra keys (terminal)** – drag to sort, tick to show or hide.

### Installing as an app (PWA)

AgentDeck can be installed as an app on the phone or PC. It then opens without the browser bar.

1. Open AgentDeck in the browser and sign in.
2. Use the browser's install function, e.g. **Share → Add to Home Screen** on the iPhone or **Install app** / **Add to home screen** in Chrome or Edge.

This requires a certificate the device trusts (see [Installation](02-installation.md#reverse-proxy-and-https)). On the iPhone and iPad, push notifications only work in the app from the home screen (iOS 16.4 or later); see [Notifications](12-notifications.md).

## Light, dark and themes

### Switching between light and dark

- Click the sun/moon icon in the header. It cycles through **Dark**, **Light** and **Same as system**.
- Or use Ctrl+Alt+T (toggle light/dark) or the command palette entry **Light/dark same as system**.

The setting is **Light or dark mode** (`ui.colorMode`, default **Dark**) under **Settings → Appearance & layout → Colors and theme**. **System** follows the operating system and switches automatically.

### Dividers between areas

The bars between the areas (drag them to resize) are subtle gray by default and turn into the accent color while you hover or drag. Under **Settings → Appearance & layout → Dividers** you choose the color (**Subtle gray**, **Theme accent color** or **Custom color**, `ui.sash.color` / `ui.sash.customColor`) and the thickness (`ui.sash.width`, 1–8 px, default 2 px). The area you grab stays the same size.

### Choosing and editing themes

Under **Settings → Appearance & layout → Colors and theme**, choose which theme applies in each mode: **Theme in dark mode** (`ui.theme.dark`) and **Theme in light mode** (`ui.theme.light`). Built-in themes are **Dark** and **Light**.

To create your own theme:

1. Open **Settings → Appearance & layout** and scroll to **Edit themes**.
2. Click **Duplicate** next to a built-in theme.
3. Click **Edit** and adjust:
   - **Colors** (background, surface, border, text, accent, warning, error, selection …),
   - **Fonts** and **Size (px)** separately for interface, editor and terminal, plus **Line height**,
   - **Spacing**: **Density** (**Compact**, **Normal**, **Airy**) and **Corner radius (px)**.
4. Save. With **Use** you activate the theme.

Themes can be exported and imported (**Export**, **Import …**).

## Language

The interface is available in English and German. Change it under **Settings → Appearance & layout → Language** (`ui.language`) for **This device** or **All devices**; the page then reloads. Details: [Getting started](01-getting-started.md#change-the-language).

## Settings at a glance

The **Settings** panel (gear icon, Ctrl+,) opens as a window over the workspace at full height (close it with X or Esc; as a tab with **As a tab in the layout** or Ctrl+Alt+F) and is organized in tabs: Appearance & layout, Terminal, AI sessions, Files, editor & preview, Projects & wiki, GPU jobs, Notifications, System, updates & firewall, Keyboard shortcuts, and Account, devices & backup.

- **Basic | Expert** at the very top left switches between the two modes (see [Basic and Expert](#basic-and-expert)). In Basic, the GPU jobs and Keyboard shortcuts tabs are missing.
- **Search settings …** finds a setting by name.
- **Changes apply to** chooses whether you change the value for **This device** or **All devices**.
- **Reset group** resets the values of the current tab.

All settings are described in the [Settings reference](14-settings-reference.md).
