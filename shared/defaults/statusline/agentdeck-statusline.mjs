// Statuszeile für Claude-Profile in AgentDeck (von AgentDeck in settings.json des Profils eingetragen).
// Claude Code übergibt der Statuszeile die Kontingente (rate_limits: 5 Stunden, 7 Tage). Dieses Skript merkt
// sie sich in <Profil>/agentdeck-usage.json (für das Panel „Kontingente“) und zeigt danach die bisherige
// Statuszeile des Profils unverändert an (gespeichert in <Profil>/agentdeck-statusline.json). Gab es keine,
// gibt es eine kurze eigene Zeile aus.
// Aufruf: node agentdeck-statusline.mjs <Profil-Ordner>
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] || process.env.CLAUDE_CONFIG_DIR || "";
let input = "";
try {
  input = readFileSync(0, "utf8");
} catch {
  input = "";
}
let data = null;
try {
  data = JSON.parse(input);
} catch {
  data = null;
}

// Datei atomar schreiben; Fehler dürfen die Statuszeile nie stören
function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, `${JSON.stringify(value)}\n`, { mode: 0o600 });
    renameSync(tmp, file);
  } catch {
    /* egal */
  } finally {
    try {
      rmSync(tmp, { force: true });
    } catch {
      /* egal */
    }
  }
}

// Kontingente merken (nur wenn Claude Code sie liefert)
if (dir && data && data.rate_limits && typeof data.rate_limits === "object") {
  writeJson(join(dir, "agentdeck-usage.json"), { updatedAt: Date.now(), rate_limits: data.rate_limits });
}

// Stand dieser Sitzung für die feste Leiste unter dem Terminal (Modell, Kontext, Kontingente).
// AGENTDECK_SESSION setzt AgentDeck in jeder Sitzung.
const session = process.env.AGENTDECK_SESSION ?? "";
if (dir && data && /^[\w-]{1,80}$/.test(session)) {
  const cw = data.context_window && typeof data.context_window === "object" ? data.context_window : {};
  try {
    mkdirSync(join(dir, "agentdeck-status"), { recursive: true, mode: 0o700 });
    writeJson(join(dir, "agentdeck-status", `${session}.json`), {
      updatedAt: Date.now(),
      model: typeof data.model?.display_name === "string" ? data.model.display_name : null,
      context: {
        used_percentage: typeof cw.used_percentage === "number" ? cw.used_percentage : null,
        context_window_size: typeof cw.context_window_size === "number" ? cw.context_window_size : null,
      },
      rate_limits: data.rate_limits && typeof data.rate_limits === "object" ? data.rate_limits : null,
    });
  } catch {
    /* egal */
  }
}

let original = null;
try {
  original = JSON.parse(readFileSync(join(dir, "agentdeck-statusline.json"), "utf8")).original ?? null;
} catch {
  original = null;
}

if (original && original.type === "command" && typeof original.command === "string" && original.command.trim()) {
  // bisherige Statuszeile mit derselben Eingabe ausführen und ihre Ausgabe durchreichen
  const r = spawnSync("/bin/sh", ["-c", original.command], { input, encoding: "utf8", timeout: 10_000, env: process.env });
  process.stdout.write(r.stdout ?? "");
} else {
  const parts = [];
  if (data?.model?.display_name) parts.push(data.model.display_name);
  const pct = (w) => (typeof w?.used_percentage === "number" ? `${Math.round(w.used_percentage)} %` : null);
  const five = pct(data?.rate_limits?.five_hour);
  const week = pct(data?.rate_limits?.seven_day);
  if (five) parts.push(`5h ${five}`);
  if (week) parts.push(`7d ${week}`);
  process.stdout.write(`${parts.join(" · ")}\n`);
}
