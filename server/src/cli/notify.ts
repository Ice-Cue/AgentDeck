// agentdeck notify – von den Hooks der KI-Werkzeuge aufgerufen, meldet „fertig“ bzw. „wartet“ an AgentDeck.
// Aufruf: node notify.ts <quelle> [JSON]
//   claude   Hook-Eingabe auf stdin (Notification → wartet, Stop → fertig; Text aus dem Verlauf)
//   codex    notify-Programm: JSON als letztes Argument (agent-turn-complete → fertig)
//   pi       Erweiterung agentdeck-tasten: {"kind","text"} auf stdin
// Mit „fertig“ geht die Sitzungs-ID des Werkzeugs mit (Claude: session_id, Codex: thread-id); damit setzt der
// automatische Profilwechsel das Gespräch mit einem anderen Konto fort.
// Darf eine Sitzung nie stören: Fehler werden verschluckt, Laufzeit höchstens wenige Sekunden.
// Die Sitzung belegen AGENTDECK_SESSION und AGENTDECK_SESSION_KEY (setzt AgentDeck in jeder Sitzung).
import { closeSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs";
import { join } from "node:path";
import { configPathFromEnv, loadConfig } from "../config.ts";

type Kind = "done" | "waiting";

function stdin(): string {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

// Letzte Antwort aus dem Claude-Verlauf (nur die letzten 128 KB lesen)
function lastClaudeText(path: unknown): string {
  if (typeof path !== "string" || !path.endsWith(".jsonl")) return "";
  try {
    const size = statSync(path).size;
    const len = Math.min(size, 128 * 1024);
    const buf = Buffer.alloc(len);
    const fd = openSync(path, "r");
    try {
      readSync(fd, buf, 0, len, size - len);
    } finally {
      closeSync(fd);
    }
    const lines = buf.toString("utf8").split("\n").reverse();
    for (const l of lines) {
      if (!l.includes('"assistant"')) continue;
      try {
        const o = obj(JSON.parse(l));
        if (o.type !== "assistant") continue;
        const content = obj(o.message).content;
        const text = Array.isArray(content) ? content.map((c) => (obj(c).type === "text" ? String(obj(c).text ?? "") : "")).join(" ") : "";
        if (text.trim()) return text;
      } catch {
        /* nächste Zeile */
      }
    }
  } catch {
    /* kein Verlauf */
  }
  return "";
}

// Sitzungs-IDs: UUID-artig (Claude, Codex); anderes wird nicht weitergegeben
const sessionIdOf = (v: unknown): string | null => (typeof v === "string" && /^[0-9a-fA-F-]{8,64}$/.test(v) ? v : null);

// Neueste Verlaufsdateien von Codex: $CODEX_HOME/sessions/JJJJ/MM/TT/rollout-<zeit>-<id>.jsonl
function codexRollouts(limit: number): string[] {
  const root = join(process.env.CODEX_HOME || join(process.env.HOME || "", ".codex"), "sessions");
  const desc = (d: string) => {
    try {
      return readdirSync(d).sort().reverse();
    } catch {
      return [];
    }
  };
  const files: string[] = [];
  outer: for (const y of desc(root))
    for (const m of desc(join(root, y)))
      for (const d of desc(join(root, y, m))) {
        for (const f of desc(join(root, y, m, d))) if (f.endsWith(".jsonl")) files.push(join(root, y, m, d, f));
        if (files.length >= limit) break outer;
      }
  return files;
}

// Hat Codex für dieses Gespräch eine Verlaufsdatei? Interne Nebengespräche (z. B. der Titel der Sitzung) melden
// sich auch mit „fertig“ und eigener thread-id, haben aber keine Datei.
function codexThreadHasRollout(threadId: string): boolean {
  return codexRollouts(5000).some((f) => f.endsWith(`-${threadId}.jsonl`));
}

// Ohne thread-id in der Meldung: Gespräch über die turn-id in den neuesten Verlaufsdateien suchen
function codexThreadFromTurn(turnId: unknown): string | null {
  if (typeof turnId !== "string" || !/^[0-9a-fA-F-]{8,64}$/.test(turnId)) return null;
  const files = codexRollouts(30);
  // zuletzt geänderte zuerst (ein fortgesetztes Gespräch liegt in einer älteren Datei)
  files.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  const needle = `"${turnId}"`;
  for (const file of files.slice(0, 10)) {
    try {
      const size = statSync(file).size;
      const len = Math.min(size, 256 * 1024);
      const buf = Buffer.alloc(len);
      const fd = openSync(file, "r");
      try {
        readSync(fd, buf, 0, len, size - len);
      } finally {
        closeSync(fd);
      }
      if (!buf.toString("utf8").includes(needle)) continue;
      const m = /-([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\.jsonl$/.exec(file);
      if (m) return m[1]!;
    } catch {
      /* nächste Datei */
    }
  }
  return null;
}

function parse(source: string, args: string[]): { kind: Kind; text: string; sessionId?: string | null } | null {
  if (source === "claude") {
    const ev = obj(JSON.parse(stdin() || "{}"));
    if (ev.hook_event_name === "Notification") return { kind: "waiting", text: String(ev.message ?? "") };
    if (ev.hook_event_name === "Stop" || ev.hook_event_name === "SubagentStop") {
      if (ev.hook_event_name === "SubagentStop") return null;
      return { kind: "done", text: lastClaudeText(ev.transcript_path), sessionId: sessionIdOf(ev.session_id) };
    }
    return null;
  }
  if (source === "codex") {
    const ev = obj(JSON.parse(args[args.length - 1] ?? "{}"));
    if (ev.type === "agent-turn-complete") {
      const thread = sessionIdOf(ev["thread-id"]) ?? sessionIdOf(ev.thread_id);
      // internes Nebengespräch (Titel erzeugen o. ä.): keine Meldung
      if (thread && !codexThreadHasRollout(thread)) return null;
      return { kind: "done", text: String(ev["last-assistant-message"] ?? ""), sessionId: thread ?? codexThreadFromTurn(ev["turn-id"] ?? ev.turn_id) };
    }
    return null;
  }
  if (source === "pi") {
    const ev = obj(JSON.parse(stdin() || "{}"));
    const kind = ev.kind === "waiting" ? "waiting" : "done";
    return { kind, text: String(ev.text ?? "") };
  }
  return null;
}

async function main(): Promise<void> {
  const [source = "", ...rest] = process.argv.slice(2);
  const session = process.env.AGENTDECK_SESSION;
  const sessionKey = process.env.AGENTDECK_SESSION_KEY;
  if (!session || !sessionKey) return; // nicht in einer AgentDeck-Sitzung
  const ev = parse(source, rest);
  if (!ev) return;
  const { config } = loadConfig(configPathFromEnv());
  const key = readFileSync(join(config.paths.data, "secrets", "cli-token"), "utf8").trim();
  await fetch(`http://127.0.0.1:${config.server.port}/api/ai/attention`, {
    method: "POST",
    headers: { "X-AgentDeck-CLI": key, "X-AgentDeck-Session": session, "X-AgentDeck-Session-Key": sessionKey, "Content-Type": "application/json" },
    body: JSON.stringify({ kind: ev.kind, text: ev.text.slice(0, 2000), ...(ev.sessionId ? { sessionId: ev.sessionId } : {}) }),
    signal: AbortSignal.timeout(4000),
  });
}

try {
  await main();
} catch {
  // Hook darf nie stören
}
process.exit(0);
