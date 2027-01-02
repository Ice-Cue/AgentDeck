[English](../en/11-gpu-jobs.md) | [Deutsch](../de/11-gpu-jobs.md)

[← Back to the overview](README.md)

# 11 – GPU jobs

AgentDeck usually runs on a server without a powerful graphics card. For Blender renderings, images from ComfyUI and video editing with ffmpeg it therefore uses your **Windows PC with a graphics card**. A small PowerShell worker runs there; it regularly asks AgentDeck for jobs, runs them and writes the results into the project. You (or an AI session) create jobs, you approve them, the PC does the computing.

How it works:

- **Pull principle:** The worker reports to AgentDeck (heartbeat) and fetches approved jobs. The PC opens no port for this.
- **Shared queue** for Blender, ComfyUI and video editing. Only one job runs at a time.
- **Approval:** Every new job waits until you approve it. Beforehand you see exactly what will happen on the PC.
- **Files:** Inputs and results live in the project folder. The worker accesses them via the projects drive (usually `P:`).

## Requirements

- A Windows PC with Windows PowerShell 5.1 (included with Windows). You do not need admin rights.
- **Blender** (`blender.exe`) and/or **ComfyUI** on this PC. The worker only talks to ComfyUI on `127.0.0.1` or `localhost`.
- For video editing **ffmpeg** (`ffmpeg.exe`), e.g. via `winget install Gyan.FFmpeg`.
- The projects drive is connected on the PC, e.g. `P:` (see [Network drives and SSH](09-network-drives-and-ssh.md)).
- The PC reaches AgentDeck from an allowed network. By default these are the LAN and VPN networks of the installation (setting `gpu.workerNetworks`).

## Setting up the worker on the Windows PC

1. In AgentDeck, open the **GPU jobs** panel from the activity bar (**Server** submenu; the panel only exists in Expert mode, see [Interface](03-interface.md#basic-and-expert)).
2. At the bottom, expand **Set up worker · tokens (n)**.
3. Next to **Generate a token:** click **New token**. Enter a name, e.g. the name of the PC, and click **Generate**.
4. The token is shown **only now**. Click **Copy**. AgentDeck only stores a checksum; if the token is lost, simply generate a new one and revoke the old one.
5. On the Windows PC, open **PowerShell**: Windows key, type "powershell", Enter. No admin rights needed.
6. In the GPU panel, copy the command from step 2 of the instructions (**Copy** button) and paste it into PowerShell. This one-liner downloads the worker from the address under which you currently have AgentDeck open and starts the setup with that address.
7. The setup first shows what it will do and then asks, one after the other, for:
   - the AgentDeck address
   - the drive of the projects (suggestion `P:`)
   - the path to `blender.exe` (empty = no Blender)
   - the path to `ffmpeg.exe` (suggestion from the search path, empty = no video editing)
   - the ComfyUI address (only `127.0.0.1`/`localhost`, empty = no ComfyUI) and the ComfyUI output folder
   - whether ComfyUI should be started automatically when needed (only if a Comfy Desktop installation is found) and after how many minutes without a job it is stopped again
   - the poll interval in seconds
   - the **worker token**: paste the copied token here (right-click pastes, the input stays hidden)

   The suggestions usually fit; confirm them with Enter.
8. The setup creates everything in `%LOCALAPPDATA%\AgentDeck-Worker`: a copy of the worker, `config.json` and the token as `token.dat` (encrypted, readable only for your Windows user). Then it tests the connection.
9. Finally it sets up the start at sign-in (scheduled task **AgentDeck-Worker**, only for your user, without elevated rights) and a Start menu shortcut.
10. The GPU panel now shows the worker as **online**, with Blender version, ComfyUI status and worker version.

> **Tip:** It also works without the one-liner: download the file `AgentDeck-Worker.ps1` in the panel and run `powershell -ExecutionPolicy Bypass -File <path>\AgentDeck-Worker.ps1 -Install` in PowerShell. With `-DryRun` the setup writes nothing, with `-NoTask` it creates no scheduled task.

### The worker window

The worker shows a small window with the connection status, Blender, ComfyUI, projects drive, current job and the latest log lines. **Closing only hides the window**; the worker keeps running and its icon stays in the notification area at the bottom right (double-click opens it, right-click shows a menu, among other things to pause and exit). At sign-in it starts with the icon only; the Start menu shortcut brings the window to the front.

> **Note:** The worker window and the setup questions are in German.

### ComfyUI on demand

If a ComfyUI job arrives and no ComfyUI is reachable, the worker starts the ComfyUI server of your Comfy Desktop installation itself, without an interface and only on `127.0.0.1`. The first job then takes a little longer. After a few minutes without a job (default 10) it stops it again. If Comfy Desktop is already running, the worker uses its ComfyUI. The panel may then show **ComfyUI: off, starts on demand**. You can turn this off during setup or with `"comfyAutostart": false` in `config.json`.

### Turning the PC on and off

The GPU panel has two buttons next to the worker:

- **Turn on PC** (worker offline): AgentDeck sends a Wake-on-LAN packet into its own network. From version 0.16 the worker reports the MAC address itself; you can also enter it under **Settings → GPU jobs**. The worker starts when you sign in to Windows; until then it stays **offline** even though the PC is already running.
- **Shut down PC** (worker online, 0.16 or later): a running job is finished first and the worker takes no new ones. Windows then shows a warning and shuts down after the warning time (default 60 s). Until then use **Cancel shutdown** in the panel or `shutdown /a` on the PC. After that Windows closes all programs and unsaved work is lost.

AI sessions can neither turn the PC on nor off.

For turning on to work:

- AgentDeck and the PC are in the same network (no VPN in between), the PC preferably connected by cable.
- Wake on LAN is enabled in the BIOS/UEFI (“Resume by PCI-E” or similar) and the power-saving option “ErP” is off.
- In Windows, “Wake on Magic Packet” is enabled for the network adapter (Device Manager → network adapter → Advanced).

### Updating or removing the worker

- The worker never updates itself. If the panel reports an outdated worker, run the one-liner from step 6 again; your previous values are offered as suggestions.
- **Remove:** Run the second command in the panel (**Remove:**) in PowerShell. It stops the worker and deletes the scheduled task and the folder. Afterwards revoke the token in the panel (**Revoke**). You can then delete a revoked token.

### Status in the header

As soon as a worker is set up, the header shows **GPU online**, **GPU working** or **GPU offline**. A click opens the GPU panel. The worker counts as offline if it has not reported for longer than about 4.5 times the polling interval, at the earliest after 15 seconds (so after 45 s at the default of 10 s).

## Testing the worker

1. Click **Test job** in the GPU panel.
2. Approve the test job (see [Approving jobs](#approving-jobs)).
3. The worker reports the Blender version, the ComfyUI status and whether the projects drive is connected. You see the result in the job details.

## Creating a job

There are three ways. Every job belongs to a project; all paths are relative to the project folder.

### In the GPU panel

1. Click **New job**.
2. At the top, choose **Blender**, **ComfyUI** or **Video editing** and the **Project**.
3. For **Blender**:
   - **Scene (.blend, relative to the project)**
   - **Single frame** with a frame number, or **Animation** with an optional range (empty = start or end of the scene)
   - **Output**: default `renders/{job}/frame_####` (`{job}` = job ID, `####` = frame number)
   - optionally **Engine**, **Format** and **Device (Cycles)**; "as in the file" or "Setting in AgentDeck" leaves the value open
   - optionally a **Python script** that runs before rendering
4. For **ComfyUI**:
   - **Workflow in API format (.json, relative to the project)**. In ComfyUI you save it via *Workflow → Export (API)*.
   - **Input images** (one file per line; the workflow must contain their file name)
   - **Overrides**: one `Node.Input=Value` per line, node = ID or title, e.g. `3.seed=42`
   - **Output folder**: default `ausgabe/{job}`
5. For **Video editing**: the **Cut plan (.json, relative to the project)**, see [Video editing](#video-editing).
6. Optionally enter a **Title (optional)** and click **Create**. The job now waits for approval in the GPU panel.

### Via the context menu in the explorer

1. In the explorer under **Projects**, right-click a `.blend` file or a `.json` file (workflow).
2. Choose **Create Blender job …** or **Create ComfyUI job …**.
3. The dialog opens with project and file already filled in. Continue as above.

### From an AI session

In AI sessions on the server, the commands `deck-blender`, `deck-comfy` and `deck-video` are available. The AI runs them in the project folder, for example:

```
deck-blender render blender/scene.blend --frame 1
deck-comfy models
deck-comfy run workflows/image.json --set 3.seed=42 --image input/photo.png
deck-video cut video/cut-plan.json
```

Projects created with the options “Blender project” or “ComfyUI project” (see [Projects](08-projects.md)) include these hints in their rules right away. **The command line cannot approve**: every job from an AI session waits for you. All commands are listed under [Command line](#command-line-deck-blender-and-deck-comfy).

## Video editing

From worker 0.17 the PC also computes videos, for example photos with a camera move and crossfades. This takes load off a small server: ffmpeg works on the processor here, and the PC handles several clips at the same time.

A job refers to a **cut plan**, a JSON file in the project with fixed steps. AgentDeck does not accept custom ffmpeg commands, filters or scripts; the worker checks this once more itself before starting.

```json
{
  "width": 1920, "height": 1080, "fps": 25,
  "steps": [
    { "type": "clip", "output": "video/clip1.mp4", "duration": 6, "image": "photos/beach.jpg", "move": "in",
      "overlays": [{ "image": "video/title.png", "from": 0.5, "to": 5 }] },
    { "type": "clip", "output": "video/clip2.mp4", "duration": 5, "sequence": { "files": "map/%03d.jpg", "start": 0, "count": 125, "fps": 30 } },
    { "type": "join", "output": "video/film.mp4", "duration": 10.3, "crossfade": 0.7, "fadeIn": 0.5, "fadeOut": 0.5,
      "clips": [{ "file": "video/clip1.mp4", "at": 0 }, { "file": "video/clip2.mp4", "at": 5.3 }] },
    { "type": "scale", "output": "video/film-small.mp4", "input": "video/film.mp4", "width": 1280 }
  ]
}
```

| Step | Fields |
|---|---|
| `clip` with a photo | `output`, `duration`, `image` (.jpg/.png), `move`: `in`, `out`, `left`, `right`, `up`, `down`, `none`; `position`: vertical crop from 0 (top) to 1 (bottom) |
| `clip` with an image sequence | instead of `image`: `sequence` with `files` (one counter such as `%03d`), `start`, `count`, `fps`, `hold` (keep the first image this long) |
| also for `clip` | `saturation`, `contrast` (1 = unchanged), `overlays`: images with transparency in video size, each with `image`, `from`, `to`, `fade` |
| `join` | Crossfade clips: `output`, `duration`, `clips` (`file` and start time `at`), `crossfade`, `fadeIn`, `fadeOut` |
| `scale` | Shrink a video, keeping its sound: `output`, `input`, `width` |
| all steps | `crf` (quality, smaller = better), `preset` (`ultrafast` to `slow`), `maxrate` (kbit/s) |

- Times are in seconds, all paths start at the project folder, videos are `.mp4`.
- A step may use results of earlier steps. Independent steps run at the same time: half as many as the PC has processor threads, at most 8 (change it with `"ffmpegParallel"` in `config.json`).
- `clip` and `join` produce videos without sound. Mix in the sound afterwards.
- Existing output files are replaced, but only once the step has finished.
- Every job waits for approval. There is no automatic approval per project for video editing.

## Approving jobs

When a job is waiting for approval, **Approvals: n** blinks in the header. In addition, the popup **Approval required** appears at the bottom right (can be turned off with `gpu.approvalPopup`).

### Reviewing and approving

1. Click **Review** in the popup or in the GPU panel.
2. The dialog shows:
   - the job's **Parameters**,
   - for Blender, the exact command line the worker uses to start Blender,
   - for video editing, all ffmpeg calls, one per step,
   - for ComfyUI, the workflow as it is sent to ComfyUI (with overrides),
   - all inputs, with scripts highlighted as Python and workflows as JSON,
   - warnings, if any.
3. Click **Approve** or **Reject**.

On approval AgentDeck stores checksums of all inputs. If an input changes afterwards, the job ends with "Input changed after approval". This is checked on pickup on the server and once more in the worker before the start.

> **Tip:** In the popup you can also **Approve** or **Reject** directly. The **X** ("Later") hides the popup for this job; the indicator at the top keeps blinking.

### Approving all jobs of an AI session

If the job comes from an AI session, the popup also shows **Approve all jobs from this session**.

1. Click it and confirm with **Approve all**.
2. All waiting and all future GPU jobs of this session then run without review.
3. The GPU panel lists such sessions under **Approved without review for these AI sessions:**. With **Revoke**, their jobs wait for approval again.

> **Note:** Blender jobs can run Python scripts on the Windows PC. Only approve jobs without review if you trust the session.

### Automatic approval per project

For individual, trusted projects you can switch off approval: **Projects** → on the project **Project settings …** → **Approve Blender jobs automatically** (`gpu.autoApprove.blender`) or **Approve ComfyUI jobs automatically** (`gpu.autoApprove.comfy`). Default is off. Automatically approved jobs carry the label **auto** in the panel.

## The queue

- Life of a job: **waiting for approval** → **approved** → **running** → **done**, **Error** or **cancelled**; or **rejected**.
- Approved jobs run in the order of approval. With **Move up** / **Move down** (↑/↓) you re-sort them as long as they have not started.
- If the worker is offline or Blender, ComfyUI or ffmpeg is missing, the panel shows a notice; approved jobs then simply wait.
- Clicking the title expands the **Details**: parameters, checksums, results and the log.

## Results

Results land in the project folder, by default in `renders/<job ID>/` (Blender) or `ausgabe/<job ID>/` (ComfyUI).

1. Expand the finished job in the GPU panel.
2. Under **Results (n)**, clicking a file opens the preview.
3. **Open in gallery** shows the whole output folder as a gallery.

In an AI session, `deck-blender status <id>` or `deck-comfy status <id>` lists the result files.

## Cancelling and tidying up

- **Cancel** (⊘ icon): an approved job that has not started yet ends immediately. For a running job AgentDeck asks first (**Request cancellation**); the worker stops Blender or ffmpeg, or interrupts ComfyUI, with the next heartbeat.
- A waiting job is ended with **Reject**.
- **Remove from the list** (trash icon) removes a finished job, **Remove finished** removes all finished ones.

## ComfyUI models

Under **ComfyUI models** the panel shows the models, samplers, schedulers and node types that the worker last reported from ComfyUI. Use **Filter …** to search them; **Rescan** requests a new list. The worker reports it with the next heartbeat, provided ComfyUI is running.

## Settings in the GPU jobs group

**Settings → GPU jobs** (the group only exists in Expert mode)

| Setting | Key | Default | Effect |
|---|---|---|---|
| Worker polling interval | `gpu.pollSeconds` | 10 s | How often the worker asks for jobs and reports. The worker adopts the value with the next heartbeat. |
| Allowed networks for the worker | `gpu.workerNetworks` | empty | IPv4 networks, e.g. `192.168.1.0/24`. Empty = LAN and VPN networks of the installation. |
| Finished jobs in the list | `gpu.keepFinished` | 30 | This many finished jobs are shown in the panel; older ones stay stored until you remove them. |
| Render device for Blender (Cycles) | `gpu.blenderDevice` | Automatic | Passed as `--cycles-device` if the job names none. “Automatic” takes the fastest graphics card the worker (0.14 or later) reported: OPTIX before CUDA (NVIDIA), HIP (AMD), ONEAPI (Intel). The detected cards are shown in the GPU panel under “Graphics cards for Blender”. Without a card or with an older worker, Blender's own setting applies. |
| Popup for new approvals | `gpu.approvalPopup` | on | Popup at the bottom right; the "Approvals" indicator blinks in any case. Applies per device. |
| Free ComfyUI's graphics memory before Blender | `gpu.freeComfyBeforeBlender` | on | If ComfyUI is running, it unloads its models from graphics memory before every Blender job. |
| Approve Blender jobs automatically | `gpu.autoApprove.blender` | off | Only turn on for individual, trusted projects (project settings). |
| Approve ComfyUI jobs automatically | `gpu.autoApprove.comfy` | off | Only turn on for individual projects (project settings). |

## Command line: deck-blender and deck-comfy

The commands run on the server as the user `deck`, i.e. in every AgentDeck session. Run them in a project's folder; all paths are relative to the current folder and must lie inside the project. With `--help` each command shows its help, with `--json` it produces machine-readable output.

**deck-blender**

| Command | Effect |
|---|---|
| `deck-blender render <file.blend> --frame N` | Render one frame. Instead of `--frame`: `--anim` (whole animation) or `--start A --end B`. |
| Options | `--script <file.py>` (runs after loading the scene, before rendering), `--output <pattern>`, `--engine`, `--format`, `--device`, `--scene <name>`, `--title <text>`, `--wait` (wait until the job is done) |
| `deck-blender status <id>` | State, results and end of the log of a job |
| `deck-blender wait <id>` | Wait until the job has finished |
| `deck-blender cancel <id>` | Cancel a job |
| `deck-blender list` | List Blender jobs and test jobs |

**deck-comfy**

| Command | Effect |
|---|---|
| `deck-comfy models [--refresh]` | Models, samplers and nodes that ComfyUI last reported; `--refresh` requests a new list |
| `deck-comfy run <workflow.json>` | Run a workflow (API format) |
| Options | `--image <file>` (input image), `--set Node.Input=Value` (can be repeated; `@<file>` as the value inserts an input image), `--output <folder>`, `--title <text>`, `--wait` |
| `deck-comfy status <id>` / `wait <id>` / `cancel <id>` / `list` | as with `deck-blender` |

**deck-video**

| Command | Effect |
|---|---|
| `deck-video cut <cut-plan.json>` | Run a [cut plan](#video-editing); options `--title <text>`, `--wait` |
| `deck-video status <id>` / `wait <id>` / `cancel <id>` / `list` | as with `deck-blender` |

> **Note:** The command line only creates jobs. You have to approve them in the GPU panel, unless automatic approval is turned on for the project or the session.
