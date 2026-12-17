[English](../en/12-notifications.md) | [Deutsch](../de/12-notifications.md) · [← Overview](README.md)

# Notifications

An AI session often works on its own for minutes. So you don't have to keep checking, AgentDeck reports two events:

- **Done** – the AI has finished a reply.
- **Waiting** – the AI needs an approval, a choice or an answer from you.

The notification appears as a **popup** in AgentDeck and – if you set it up – as a **push notification** on your phone or PC, even when AgentDeck is closed there.

## Where notifications come from

- **Claude Code, Codex and pi** report by themselves via hooks. AgentDeck adds these hooks to the profiles **the next time a session starts**. A session that was already running before you turned notifications on therefore only reports after a restart.
- **Antigravity** has no hook. Here AgentDeck detects “waiting” by silence: if the session kept working after your last input and then stays silent for a while (default 20 seconds, `notify.silenceSeconds`), the notification is sent.

The notification carries the session's title, e.g. “✓ Done · My project” or “⏸ Waiting · My project”, with a short text below.

**You get no notification** if you have the session in front of you and are typing there. If the session is in front in your browser and the window has focus, nothing appears there either.

## The popup in AgentDeck

A card with title, text and time appears at the bottom right.

1. Click **Go to session** to open the session – the card disappears.
2. Click the **X** to close the card without opening the session.

There is at most one card per session and at most four in total, newest at the top.

If the browser tab is in the background and **no** push is set up on this device, the browser shows a system notification instead – provided you have allowed notifications for AgentDeck in the browser.

The popup can be turned off per device: **Settings → Notifications → Popup in AgentDeck (this device)** (`notify.popup`).

**Mute:** The **bell** at the top right next to the lock (or **Mute / unmute notifications** in the command palette) turns off all notifications with one click, popup and push on all devices. While muted, the bell is crossed out and highlighted; another click turns notifications back on. The hooks stay in place, so running sessions report again right away (`notify.muted`).

> **Note:** AgentDeck does not play a sound itself. Whether a push or system notification rings or vibrates is set in the notification settings of your device or browser.

## Setting up push on your phone or PC

Push notifications arrive even when AgentDeck is closed. While AgentDeck is **visibly open** on a device, it shows the popup there instead. The message is encrypted for the device; the push service (Apple, Google, Mozilla) only sees that something is delivered.

**Requirements:**

- AgentDeck runs over **HTTPS** (see [Security and access](15-security-and-access.md#https-and-reverse-proxy)). With a self-signed certificate the device does not trust, the required service worker is missing.
- Push applies **per device**. Set it up on every device that should receive notifications.

### On a PC or Android phone

1. Open AgentDeck in the browser and sign in.
2. Go to **Settings → Notifications**.
3. Under **Push on this device**, click **Enable push on this device**.
4. Allow notifications when the browser asks.
5. You see “Push is set up on this device.” and the badge **set up**.
6. Click **Send test notification**. The test notification also arrives while AgentDeck is open.

### On an iPhone or iPad

On iPhone and iPad, push only works **in the app from the home screen** (iOS 16.4 or later), not in a normal Safari tab.

1. Open AgentDeck in Safari.
2. Tap **Share**, then **Add to Home Screen**.
3. Start AgentDeck from the new icon on the home screen and sign in if AgentDeck asks you to.
4. Go to **Settings → Notifications** and tap **Enable push on this device**.
5. Allow notifications.
6. Tap **Send test notification**.

If you open the page in Safari instead of the home screen app, a notice explains that push only works in the app from the home screen.

### Tapping a notification

Tapping or clicking a push notification opens AgentDeck directly with the session concerned.

### Turning push off again

1. Open **Settings → Notifications** on the device.
2. Click **Turn off**. You see “Push turned off on this device.”

## Settings in the Notifications group

Found under **Settings → Notifications**. All entries except the popup apply to all devices.

| Setting | Key | Default | Effect |
|---|---|---|---|
| Notify when an AI is done or waiting | `notify.enabled` | On | Main switch for popup and push. |
| Mute notifications | `notify.muted` | Off | Temporarily turns off popup and push without removing the hooks; also via the bell at the top right. |
| On “done” | `notify.onDone` | On | Notify when the AI has finished a reply. |
| On “waiting for you” | `notify.onWaiting` | On | Notify when the AI needs an approval, choice or answer from you. |
| Silence detection (Antigravity) | `notify.silenceSeconds` | 20 s | How long an Antigravity session must be silent before “waiting” is reported (5–600 s). |
| Popup in AgentDeck (this device) | `notify.popup` | On | Popup at the bottom right with **Go to session**; can be turned off per device. |

The complete list of all settings is in the [settings reference](14-settings-reference.md#notifications).

## Other notifications in AgentDeck

Besides “done” and “waiting”, there are separate popups and notices that are configured in their own groups:

- **GPU approvals:** When a GPU job is waiting for approval, a notice appears at the bottom right (`gpu.approvalPopup`, **Settings → GPU jobs**). See [GPU jobs](11-gpu-jobs.md).
- **Running test servers:** A window shows servers started from AgentDeck (`firewall.serverPopup`), plus a short notification when a port is opened or closed (`firewall.notify`). See [Security and access](15-security-and-access.md#test-servers-and-ports).
- **Updates:** A notice at the bottom shows new versions. See [Updates and system](13-updates-and-system.md).

## If nothing arrives

See [Troubleshooting → Notifications do not arrive](16-troubleshooting.md#notifications-do-not-arrive).
