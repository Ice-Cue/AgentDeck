[English](../en/06-quotas-and-profile-switch.md) | [Deutsch](../de/06-quotas-and-profile-switch.md)

[← Overview](README.md)

# Quotas and profile switch

Subscriptions such as Claude, ChatGPT/Codex or Antigravity have usage limits, e.g. per 5 hours and per week. The **Quotas** panel shows how much of them each account has used. If you have several accounts with one provider, AgentDeck can continue a conversation with another account shortly before the limit, automatically or after asking. The history is kept in full.

## Contents

- [The “Quotas” panel](#the-quotas-panel)
- [Where the values come from](#where-the-values-come-from)
- [Turn on profile switching](#turn-on-profile-switching)
- [When exactly it switches](#when-exactly-it-switches)
- [Switch by hand: “Continue with another profile”](#switch-by-hand-continue-with-another-profile)
- [When all accounts are running low](#when-all-accounts-are-running-low)
- [Provider specifics](#provider-specifics)
- [Step by step: two Claude accounts with automatic switching](#step-by-step-two-claude-accounts-with-automatic-switching)
- [Settings](#settings)

## The “Quotas” panel

Open it from the activity bar or the command palette (**Open Quotas**). There is one card per profile:

- **Header:** the profile's color and name, below it the provider and “as of …” (when the values were last reported). For Codex, the account's plan as reported by Codex is shown on the right.
- **One bar per window:** the label on the left, the usage in percent on the right. From 70 % the bar is highlighted as a warning, from 90 % as critical. Below it you see when the window resets, e.g. “resets at 14:30 (in 2 h 5 min)”, or for more than a day “resets on” with weekday, date and time; once that time has passed it says “reset”.
- **Marker in the bar:** if profile switching is turned on, a marker on the Claude, Codex and Antigravity bars shows from what usage a switch happens (“Profile switch from 90 %”).
- **pi profiles** have no subscription quota. Their card shows your own model servers instead: reachable or not, model, speed (t/s), GPU load and graphics memory (as far as the server reports them). Servers in your home network carry the label **local network**.

The panel reloads every minute; **Reload** fetches the values right away.

**What the windows mean:**

| Label | Meaning | Counts as |
|---|---|---|
| `5h` | rolling 5-hour window (Claude, Codex) | short window |
| `1 day` | daily quota | short window |
| `7d`, `7d Opus`, `7d Sonnet` | weekly quota (for Claude also per model) | long window |
| `… · Week` | Antigravity's weekly quota | long window |
| monthly window | monthly quota | long window |

Which windows appear depends on the provider and your plan. Windows of up to one day count as **short**, anything longer (week, month) as **long**. Each has its own threshold.

## Where the values come from

- **Claude Code** reports its quotas only to its status line. For this, AgentDeck puts a small script in front of the profile's existing status line, which keeps looking the same (`usage.claudeStatusline`, default on). The values appear after the next Claude session in AgentDeck and are updated during a session. Accounts with an API key have no quota.
- **Codex** reports its quota during a session. With shared session history, AgentDeck records it after every reply for the profile that wrote it; until then it says “No data yet”.
- **Antigravity** is queried directly by AgentDeck, for each profile (i.e. each Google account) separately. If a profile is not signed in, a note points to **Sign in**.
- **pi:** AgentDeck queries the servers from the profile's models file.

## Turn on profile switching

> [!WARNING]
> The providers only allow ordinary use by one person per subscription. Using further accounts to get around quota limits may violate their terms of use and can get the accounts suspended. Only use the profile switch with your own accounts and at your own risk; see [Terms of use of the AI providers](../../../README.md#terms-of-use-of-the-ai-providers).

Under **Settings → AI sessions → Quotas**:

| Setting | Key | Default | Effect |
|---|---|---|---|
| Switch profile when a quota runs low | `ai.autoSwitch` | Off | **Off**, **Ask** (a bar with a button in the session) or **Automatic** |
| Threshold for short windows (5 hours, day) | `ai.autoSwitchThreshold` | 90 % | switch once this much of a short window is used (50–99 %) |
| Threshold for long windows (week, month) | `ai.autoSwitchThresholdLong` | 90 % | switch once this much of a week or month is used; the account is then left out until this window resets (50–99 %) |

**Requirements:**

1. At least **two profiles of the same provider** with the sign-in method **Login in the terminal**. Profiles with an API key are never used as a target.
2. **Shared session history** is on (**Settings → AI sessions → Memory and rules**, `ai.sharedSessions`, default on). Only then can the other profile find the conversation.
3. AgentDeck adds the necessary hooks the **next time** a session starts. Restart sessions that were already running before once.

Works for **Claude**, **Codex** and **Antigravity**. pi has no subscription quota and is left out.

## When exactly it switches

AgentDeck checks all running AI sessions about every 30 seconds:

1. **Is the account running low?** If a window of the session's profile reaches the threshold, it counts as low. A window whose reset time has already passed counts as free.
2. **Which target?** The other profiles of the same provider without a low window are candidates. The one with the lowest usage is chosen; profiles with no values at all (never used) come last.
3. **In “Ask” mode** a bar appears above the terminal, e.g. “Quota of claude1 running low (5h 92 %). Continue with claude2?” with the button **Switch to claude2**. The X (**Hide (10 minutes)**) hides the bar for 10 minutes.
4. **In “Automatic” mode** AgentDeck only switches when
   - the AI has finished its reply (a few seconds ago),
   - you have **not typed anything** since, and
   - the terminal shows no open question (approval, choice, “Do you trust …”).

   So it never switches in the middle of a reply.

**What happens during the switch:**

1. The old session is stopped (two programs on the same conversation would get in each other's way).
2. A new session with the target profile starts in the same folder, with the same wiki setting, and continues the conversation. A name you gave the session is kept.
3. The terminal panel shows the new session right away, and a message tells you which profile it continues with and why.
4. Each session is switched automatically at most once every 10 minutes.
5. **If the switch fails** (e.g. because the tool refuses the conversation for the other account and the new session ends again within 15 seconds), AgentDeck resumes the conversation with the previous profile and tells you. That conversation is then not switched automatically again for 6 hours.

## Switch by hand: “Continue with another profile”

The bar above the terminal of a Claude, Codex or Antigravity session has the arrow icon **Continue with another profile**. It is there as soon as shared session history is on, even if automatic switching is off.

1. Click the arrow icon.
2. Confirm the question (**Switch**). If the AI is still working, this reply is cut off.
3. AgentDeck takes the profile with the most free quota. If none is free, it still takes another profile of the same provider.

> **Note:** The switch needs the conversation ID. AgentDeck only knows it once the AI has finished at least once in this session. Right after the start, AgentDeck otherwise reports that the session ID is not known yet.

## When all accounts are running low

If your own account is low and no other profile is free, no switch happens. The bar above the terminal then shows e.g. “Quota of claude1 running low (7d 95 %). All other accounts are running low too, so no switch. Free from …” with weekday, date and time. That time is the earliest point at which one of the other accounts becomes free again. The X hides the notice for 10 minutes.

## Provider specifics

- **Claude Code:** quotas come via the status line (see above), the conversation ID via the “done” hook. The conversation is continued with `claude --resume <id>`. With shared history, `/resume` shows all Claude conversations in every profile. AgentDeck skips the question “This session belongs to another account” when continuing with another account (setting “Take over conversations of other Claude accounts without asking”, on by default).
- **Codex:** thanks to the shared history, the conversations of all Codex profiles are in one folder. `/resume` shows them in every profile; the conversation is continued with `codex resume <id>`. Because the history files then belong to different accounts, AgentDeck records the quota after every reply for the profile that wrote it. A newly shared profile therefore shows “No data yet” until its next reply.
- **Antigravity:** every profile has its own Google account, so switching works here too. Antigravity has no hooks: AgentDeck recognizes “done” by silence in the terminal and reads the conversation ID from the profile's history. If the terminal shows an open question, there is no automatic switch. On the first start with a new account, Antigravity asks once about the terms of use and folder trust; confirm this so the session can continue. In the **Quotas** panel, Antigravity bars have no threshold marker.
- **pi:** no subscription quota, no profile switch.

## Step by step: two Claude accounts with automatic switching

1. **Install Claude Code:** **Profiles** → **Provider** tab → **Install** next to Claude Code (if not done yet).
2. **First profile:** **Profiles** tab → **New profile**, name “claude1”, provider Claude Code, sign-in method **Login in the terminal**, **Save**.
3. **Second profile:** the same with the name “claude2”.
4. **Sign in to both:** start an AI session for each profile, type `/login`, follow the link and sign in with the respective account (details in [Profiles and providers](05-profiles-and-providers.md#sign-in-claude-code)). Stop the sessions afterwards.
5. **Check shared history:** **Settings → AI sessions → Memory and rules** → **Shared session history for all profiles of a provider** is on (default).
6. **Check quota tracking:** **Settings → AI sessions → Quotas** → **Track Claude quotas (status line)** is on (default).
7. **Turn on profile switching:** in the same section set **Switch profile when a quota runs low** to **Automatic** (or **Ask** if you prefer to click yourself). Adjust the thresholds if needed; the default is 90 %.
8. **Start a new session**, e.g. with claude1, and work. After the first reply, the **Quotas** panel shows claude1's values and the marker at 90 %. To give claude2 values too, use it briefly in a session once; otherwise it comes last as “never used”, but it is still chosen if it is the only free profile.
9. When claude1 reaches the threshold, AgentDeck continues the conversation with claude2 after the next finished reply. The message “Conversation now continues with claude2 …” confirms it.

> **Tip:** Don't want to wait? The arrow icon **Continue with another profile** switches right away at any time.

## Settings

All under **Settings → AI sessions** unless stated otherwise.

| Setting | Key | Default | Effect |
|---|---|---|---|
| Track Claude quotas (status line) | `usage.claudeStatusline` | on | a status line script in the Claude profiles records the values; off = the previous status line is restored at the next start |
| Switch profile when a quota runs low | `ai.autoSwitch` | Off | Off, Ask or Automatic |
| Threshold for short windows (5 hours, day) | `ai.autoSwitchThreshold` | 90 % | threshold for windows of up to one day |
| Threshold for long windows (week, month) | `ai.autoSwitchThresholdLong` | 90 % | threshold for week and month |
| Shared session history … (**Memory and rules**) | `ai.sharedSessions` | on | required for any profile switch |
| Silence detection (Antigravity) (**Settings → Notifications**) | `notify.silenceSeconds` | 20 s | how long Antigravity must be silent before it counts as “waiting” |
