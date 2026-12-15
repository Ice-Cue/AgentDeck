// pi-Erweiterung von AgentDeck (in jedem pi-Profil unter extensions/ verknüpft): Freigabe vor Befehlen
// und Dateiänderungen, ähnlich wie bei Claude Code. pi selbst fragt nie nach, bevor es Befehle ausführt
// oder Dateien schreibt (alles mit den Rechten des Benutzers, auch ssh zu anderen Servern).
//
// - Lesen (read, grep, find, ls) ist immer frei.
// - Shell-Befehle (bash): frei nur, wenn jeder Teil des Befehls auf einer kurzen Liste reiner Lesebefehle
//   steht (ls, cat, git status …) und keine Umleitung/Befehlsersetzung enthält; sonst Rückfrage.
// - Dateiänderungen (edit, write) und alle übrigen Werkzeuge: Rückfrage.
// - Rückfrage: „Ja“, „Ja, für diese Sitzung …“ (Befehlsanfang bzw. Werkzeug), „Nein“, „Nein, mit Hinweis“.
// - Modus: Vorgabe aus AgentDeck (Einstellung ai.piApproval, als AGENTDECK_PI_APPROVAL übergeben),
//   in der Sitzung umschaltbar mit /freigabe. ask = alles fragen, edits = Dateiänderungen frei, off = aus.
// - Umschalt+Tab schaltet reihum wie bei Claude Code: Fragen → Dateiänderungen frei → Plan-Modus → Aus → Fragen.
//   „Aus“ (pi fragt nie) muss jedes Mal eigens bestätigt werden, auch über /freigabe; ohne Bestätigung
//   bleibt bzw. geht es auf „Fragen“. Den Plan-Modus schaltet /plan (Erweiterung plan-mode); ob er an ist,
//   steht in deren letztem Eintrag im Sitzungsverlauf.
// - Ohne Oberfläche (pi -p) wird blockiert, was eine Rückfrage bräuchte (außer Modus off).
// Sprache: AGENTDECK_LANG (de/en), sonst LANG.

const MODES = ["ask", "edits", "off"];
const READ_TOOLS = new Set(["read", "grep", "find", "ls"]);
const EDIT_TOOLS = new Set(["edit", "write"]);

const EN = {
  "Befehl ausführen?": "Run command?",
  "Datei ändern?": "Change file?",
  "Werkzeug ausführen?": "Run tool?",
  "Ja": "Yes",
  "Ja, und für diese Sitzung „{key}“ nicht mehr fragen": "Yes, and don't ask again for “{key}” in this session",
  "Ja, und Dateiänderungen in dieser Sitzung nicht mehr fragen": "Yes, and don't ask again for file changes in this session",
  "Ja, und „{key}“ in dieser Sitzung nicht mehr fragen": "Yes, and don't ask again for “{key}” in this session",
  "Nein": "No",
  "Nein, mit Hinweis an die KI …": "No, and tell the AI what to do instead …",
  "Was soll die KI stattdessen tun?": "What should the AI do instead?",
  "Vom Nutzer abgelehnt.": "Rejected by the user.",
  "Vom Nutzer abgelehnt. Hinweis: {hint}": "Rejected by the user. Note: {hint}",
  "Keine Freigabe möglich (pi läuft ohne Oberfläche). Abgelehnt: {what}": "Approval not possible (pi runs without a UI). Blocked: {what}",
  "Freigabe: alles fragen": "Approval: ask for everything",
  "Freigabe: Dateiänderungen frei, Befehle fragen": "Approval: file changes allowed, commands ask",
  "Freigabe: aus (pi fragt nie)": "Approval: off (pi never asks)",
  "Sitzungs-Erlaubnisse zurücksetzen": "Reset session permissions",
  "Freigabe-Modus wählen": "Choose approval mode",
  "Freigabe-Modus: {mode}": "Approval mode: {mode}",
  "Sitzungs-Erlaubnisse zurückgesetzt.": "Session permissions reset.",
  "Freigabe vor Befehlen und Dateiänderungen (AgentDeck): ask | edits | off": "Approval before commands and file changes (AgentDeck): ask | edits | off",
  "✎ Änderungen frei": "✎ edits allowed",
  "⚠ Freigabe aus": "⚠ approval off",
  "Unbekannter Modus „{arg}“ (ask, edits, off).": "Unknown mode “{arg}” (ask, edits, off).",
  "Freigabe ausschalten? pi führt dann alle Befehle und Dateiänderungen ohne Rückfrage aus, auch ssh zu anderen Servern.":
    "Turn approval off? pi will then run every command and file change without asking, including ssh to other servers.",
  "Nein, weiter fragen": "No, keep asking",
  "Ja, Freigabe ausschalten": "Yes, turn approval off",
  "Modus reihum: Fragen → Änderungen frei → Plan → Aus (AgentDeck)": "Cycle mode: ask → edits allowed → plan → off (AgentDeck)",
};

function english() {
  const l = (process.env.AGENTDECK_LANG || "").trim().toLowerCase();
  if (l === "en") return true;
  if (l === "de") return false;
  return !(process.env.LANG || "").toLowerCase().startsWith("de");
}

function tx(de, params) {
  const text = english() ? (EN[de] ?? de) : de;
  return params ? text.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : text;
}

// ---------- reine Lesebefehle ----------
const SAFE_COMMANDS = new Set([
  "ls", "pwd", "cat", "head", "tail", "wc", "grep", "egrep", "fgrep", "rg", "find", "echo", "printf", "which",
  "file", "stat", "du", "df", "tree", "date", "whoami", "id", "uname", "basename", "dirname", "realpath",
  "readlink", "true", "false", "test", "diff", "cmp", "nl", "less", "more", "jq",
]);
const SAFE_GIT = new Set(["status", "diff", "log", "show", "blame", "ls-files", "rev-parse", "describe", "shortlog"]);
// Optionen, mit denen sonst harmlose Befehle Programme starten oder Dateien schreiben
const FIND_DANGER = /^-(exec|execdir|ok|okdir|delete|fprint|fprint0|fprintf|fls)$/;
const ARG_DANGER = /^--(pre|output|ext-diff|exec)\b/;

// Teile eines Befehls (getrennt an ; && || | und Zeilenumbrüchen). Absichtlich grob: Anführungszeichen
// werden nicht ausgewertet. Ein Trenner in Anführungszeichen erzeugt nur zusätzliche, unbekannte Teile,
// die dann eine Rückfrage auslösen – nie das Gegenteil.
function segments(command) {
  return command
    .split(/&&|\|\||[;|\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function tokens(segment) {
  return segment.split(/\s+/).filter(Boolean);
}

// Umleitungen, Befehlsersetzung, Hintergrund-Prozesse, Unter-Shells: nie automatisch frei
const SHELL_CHARS = /[<>`(){}]|\$\(|\$\{|(^|[^&])&([^&]|$)/;
// Harmlose Umleitungen vorher entfernen: Fehlerausgabe verwerfen oder zusammenführen
const harmless = (command) => command.replace(/\s*[12]?>\s*\/dev\/null(?=[\s;|&]|$)/g, " ").replace(/\s*2>&1(?=[\s;|]|$)/g, " ");
const SHELL_DANGER = { test: (command) => SHELL_CHARS.test(harmless(command)) };

function isSafeSegment(segment) {
  const tok = tokens(segment);
  if (!tok.length) return true;
  const [cmd, ...args] = tok;
  if (/=/.test(cmd)) return false; // VAR=wert befehl
  if (args.some((a) => ARG_DANGER.test(a))) return false;
  if (cmd === "git") return SAFE_GIT.has(args[0] ?? "");
  if (!SAFE_COMMANDS.has(cmd)) return false;
  if (cmd === "find" && args.some((a) => FIND_DANGER.test(a))) return false;
  return true;
}

export function isSafeCommand(command) {
  if (typeof command !== "string" || SHELL_DANGER.test(command)) return false;
  const parts = segments(command);
  return parts.length > 0 && parts.every(isSafeSegment);
}

// Schlüssel für „für diese Sitzung erlauben“: Befehl plus erstes Argument, wenn es kein Schalter und kein
// Pfad ist (npm test, git push, ssh orca). Nur für einfache Befehle ohne Verkettung und Umleitung.
export function ruleKey(command) {
  if (typeof command !== "string" || SHELL_DANGER.test(command)) return null;
  const parts = segments(command);
  if (parts.length !== 1) return null;
  const tok = tokens(parts[0]);
  if (!tok.length || /=/.test(tok[0])) return null;
  const second = tok[1];
  return second && !second.startsWith("-") && !/[/~.*?'"]/.test(second) ? `${tok[0]} ${second}` : tok[0];
}

function matchesRule(command, rules) {
  if (!rules.size || typeof command !== "string" || SHELL_DANGER.test(command)) return false;
  const parts = segments(command);
  return (
    parts.length > 0 &&
    parts.every((p) => {
      if (isSafeSegment(p)) return true;
      const tok = tokens(p);
      return [...rules].some((r) => {
        const rt = r.split(" ");
        return rt.every((x, i) => tok[i] === x);
      });
    })
  );
}

const initialMode = () => {
  const m = (process.env.AGENTDECK_PI_APPROVAL || "").trim();
  return MODES.includes(m) ? m : "ask";
};

const short = (s, n = 600) => (s.length > n ? `${s.slice(0, n)} …` : s);

// Plan-Modus an? Die Erweiterung plan-mode schreibt ihren Zustand als Eintrag „plan-mode“ in den Verlauf.
export function planEnabled(ctx) {
  try {
    const entries = ctx?.sessionManager?.getEntries?.() ?? [];
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      if (e?.type === "custom" && e.customType === "plan-mode") return e.data?.enabled === true;
    }
  } catch {
    // ohne Verlauf: wie aus
  }
  return false;
}

export default function (pi) {
  let mode = initialMode();
  const bashRules = new Set();
  const toolRules = new Set();
  let editsAllowed = false;

  const showStatus = (ctx) => {
    if (!ctx?.hasUI) return;
    const text = mode === "off" ? tx("⚠ Freigabe aus") : mode === "edits" ? tx("✎ Änderungen frei") : undefined;
    try {
      ctx.ui.setStatus("agentdeck-freigabe", text && mode === "off" ? ctx.ui.theme.fg("warning", text) : text);
    } catch {
      // Statuszeile ist nur Zierde
    }
  };

  pi.on("session_start", async (_event, ctx) => showStatus(ctx));

  const labelOf = (m) =>
    ({ ask: tx("Freigabe: alles fragen"), edits: tx("Freigabe: Dateiänderungen frei, Befehle fragen"), off: tx("Freigabe: aus (pi fragt nie)") })[m];

  // „Aus“ jedes Mal eigens bestätigen (Vorauswahl: weiter fragen; Escape = weiter fragen)
  const confirmOff = async (ctx) => {
    if (!ctx?.hasUI) return false;
    const keep = tx("Nein, weiter fragen");
    const yes = tx("Ja, Freigabe ausschalten");
    let choice;
    try {
      choice = await ctx.ui.select(tx("Freigabe ausschalten? pi führt dann alle Befehle und Dateiänderungen ohne Rückfrage aus, auch ssh zu anderen Servern."), [keep, yes]);
    } catch {
      choice = undefined;
    }
    return choice === yes;
  };

  const setMode = (next, ctx) => {
    mode = next;
    showStatus(ctx);
    ctx?.ui?.notify?.(tx("Freigabe-Modus: {mode}", { mode: labelOf(mode) }), mode === "off" ? "warning" : "info");
  };

  // Umschalt+Tab: Fragen → Dateiänderungen frei → Plan-Modus → Aus (mit Bestätigung) → Fragen
  pi.registerShortcut("shift+tab", {
    description: tx("Modus reihum: Fragen → Änderungen frei → Plan → Aus (AgentDeck)"),
    handler: async (ctx) => {
      if (planEnabled(ctx)) {
        pi.sendUserMessage("/plan", { expandPromptTemplates: true }); // Plan-Modus aus
        setMode((await confirmOff(ctx)) ? "off" : "ask", ctx);
      } else if (mode === "ask") {
        setMode("edits", ctx);
      } else if (mode === "edits") {
        // im Plan-Modus sind Schreibwerkzeuge ohnehin gesperrt; danach wieder fragen
        mode = "ask";
        showStatus(ctx);
        pi.sendUserMessage("/plan", { expandPromptTemplates: true });
      } else {
        setMode("ask", ctx);
      }
    },
  });

  pi.registerCommand("freigabe", {
    description: tx("Freigabe vor Befehlen und Dateiänderungen (AgentDeck): ask | edits | off"),
    getArgumentCompletions: (prefix) => {
      const items = MODES.filter((m) => m.startsWith(prefix ?? "")).map((m) => ({ value: m, label: m }));
      return items.length ? items : null;
    },
    handler: async (args, ctx) => {
      const arg = String(args ?? "").trim();
      const labels = { ask: labelOf("ask"), edits: labelOf("edits"), off: labelOf("off") };
      let next = mode;
      if (arg) {
        if (!MODES.includes(arg)) {
          ctx.ui.notify(tx("Unbekannter Modus „{arg}“ (ask, edits, off).", { arg }), "warning");
          return;
        }
        next = arg;
      } else {
        const reset = tx("Sitzungs-Erlaubnisse zurücksetzen");
        const choice = await ctx.ui.select(tx("Freigabe-Modus wählen"), [labels.ask, labels.edits, labels.off, reset]);
        if (!choice) return;
        if (choice === reset) {
          bashRules.clear();
          toolRules.clear();
          editsAllowed = false;
          ctx.ui.notify(tx("Sitzungs-Erlaubnisse zurückgesetzt."), "info");
          return;
        }
        next = MODES.find((m) => labels[m] === choice) ?? mode;
      }
      if (next === "off" && mode !== "off" && !(await confirmOff(ctx))) next = mode;
      setMode(next, ctx);
    },
  });

  pi.on("tool_call", async (event, ctx) => {
    if (mode === "off") return undefined;
    const tool = event.toolName;
    if (READ_TOOLS.has(tool)) return undefined;

    let title;
    let what;
    let alwaysLabel = null;
    let allowAlways = null;

    if (tool === "bash") {
      const command = String(event.input?.command ?? "");
      if (isSafeCommand(command) || matchesRule(command, bashRules)) return undefined;
      title = tx("Befehl ausführen?");
      what = command;
      const key = ruleKey(command);
      if (key) {
        alwaysLabel = tx("Ja, und für diese Sitzung „{key}“ nicht mehr fragen", { key });
        allowAlways = () => bashRules.add(key);
      }
    } else if (EDIT_TOOLS.has(tool)) {
      if (mode === "edits" || editsAllowed) return undefined;
      title = tx("Datei ändern?");
      what = `${tool}: ${String(event.input?.path ?? "")}`;
      alwaysLabel = tx("Ja, und Dateiänderungen in dieser Sitzung nicht mehr fragen");
      allowAlways = () => {
        editsAllowed = true;
      };
    } else {
      if (toolRules.has(tool)) return undefined;
      title = tx("Werkzeug ausführen?");
      let input = "";
      try {
        input = JSON.stringify(event.input ?? {});
      } catch {
        input = "";
      }
      what = `${tool} ${input}`;
      alwaysLabel = tx("Ja, und „{key}“ in dieser Sitzung nicht mehr fragen", { key: tool });
      allowAlways = () => toolRules.add(tool);
    }

    if (!ctx.hasUI) {
      return { block: true, reason: tx("Keine Freigabe möglich (pi läuft ohne Oberfläche). Abgelehnt: {what}", { what: short(what, 200) }) };
    }

    const yes = tx("Ja");
    const no = tx("Nein");
    const noHint = tx("Nein, mit Hinweis an die KI …");
    const options = [yes, ...(alwaysLabel ? [alwaysLabel] : []), no, noHint];
    let choice;
    try {
      choice = await ctx.ui.select(`${title}\n\n  ${short(what)}\n`, options, { blockedKind: "permission" });
    } catch {
      choice = undefined; // Fehler im Dialog: sicherheitshalber ablehnen
    }
    if (choice === yes) return undefined;
    if (alwaysLabel && choice === alwaysLabel) {
      allowAlways();
      return undefined;
    }
    if (choice === noHint) {
      const hint = (await ctx.ui.input(tx("Was soll die KI stattdessen tun?"), "")) ?? "";
      if (hint.trim()) return { block: true, reason: tx("Vom Nutzer abgelehnt. Hinweis: {hint}", { hint: hint.trim() }) };
    }
    // Nein (auch Escape): ablehnen und den Lauf anhalten, damit der Nutzer übernehmen kann
    return { block: true, reason: tx("Vom Nutzer abgelehnt."), terminate: true };
  });
}
