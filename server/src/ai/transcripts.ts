// Verlaufsdateien der KI-Werkzeuge: letzte Antwort (für „Übergeben“) und Sitzungs-ID (für „Abzweigen“).
//   Claude Code  <profil>/projects/<ordner>/<id>.jsonl
//   Codex        <profil>/sessions/JJJJ/MM/TT/rollout-<zeit>-<id>.jsonl
//   pi           <profil>/sessions/--<ordner>--/<zeit>_<id>.jsonl
// Antigravity speichert in einem eigenen Datenbankformat; dort nimmt der Aufrufer den Bildschirminhalt.
import { closeSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { join } from "node:path";

const ID_RE = /^[0-9a-fA-F-]{8,64}$/;
const TAIL = 4 * 1024 * 1024;
const HEAD = 64 * 1024;

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const ls = (dir: string): string[] => {
  try {
    return readdirSync(dir).sort().reverse();
  } catch {
    return [];
  }
};

function slice(file: string, from: "head" | "tail", max: number): string {
  const size = statSync(file).size;
  const len = Math.min(size, max);
  const buf = Buffer.alloc(len);
  const fd = openSync(file, "r");
  try {
    readSync(fd, buf, 0, len, from === "head" ? 0 : size - len);
  } finally {
    closeSync(fd);
  }
  return buf.toString("utf8");
}

function* files(providerId: string, configDir: string): Generator<string> {
  if (providerId === "claude") {
    const root = join(configDir, "projects");
    for (const d of ls(root)) for (const f of ls(join(root, d))) if (f.endsWith(".jsonl")) yield join(root, d, f);
  } else if (providerId === "codex") {
    const root = join(configDir, "sessions");
    for (const y of ls(root))
      for (const m of ls(join(root, y)))
        for (const d of ls(join(root, y, m))) for (const f of ls(join(root, y, m, d))) if (f.endsWith(".jsonl")) yield join(root, y, m, d, f);
  } else if (providerId === "pi") {
    const root = join(configDir, "sessions");
    for (const d of ls(root)) for (const f of ls(join(root, d))) if (f.endsWith(".jsonl")) yield join(root, d, f);
  }
}

const idOf = (file: string): string | null => /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i.exec(file)?.[1] ?? null;

function parseLines(text: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const l of text.split("\n")) {
    try {
      if (l) out.push(obj(JSON.parse(l)));
    } catch {
      /* angeschnittene oder unfertige Zeile */
    }
  }
  return out;
}

const texts = (content: unknown, type: string): string =>
  Array.isArray(content)
    ? content
        .map(obj)
        .filter((c) => c.type === type && typeof c.text === "string")
        .map((c) => c.text as string)
        .join("\n")
        .trim()
    : "";

export function lastAnswer(providerId: string, configDir: string, sessionId: string): string | null {
  if (!ID_RE.test(sessionId)) return null;
  for (const file of files(providerId, configDir)) {
    if (!file.endsWith(`${sessionId}.jsonl`)) continue;
    try {
      return answerIn(providerId, parseLines(slice(file, "tail", TAIL)));
    } catch {
      return null;
    }
  }
  return null;
}

export function answerIn(providerId: string, lines: Record<string, unknown>[]): string | null {
  let text = "";
  for (let i = lines.length - 1; i >= 0; i--) {
    const o = lines[i]!;
    if (providerId === "claude") {
      if (o.isSidechain === true) continue; // Subagenten
      const m = obj(o.message);
      if (o.type === "user") {
        // echte Eingabe (kein Werkzeugergebnis): weiter zurück gehört nicht mehr zu dieser Antwort
        const tool = Array.isArray(m.content) && m.content.some((c) => obj(c).type === "tool_result");
        if (!tool && text) break;
        continue;
      }
      if (o.type !== "assistant") continue;
      // Plan-Modus: Der Plan steht im Aufruf von ExitPlanMode, nicht im Text
      const plan = Array.isArray(m.content) ? m.content.map(obj).find((c) => c.type === "tool_use" && c.name === "ExitPlanMode") : undefined;
      const planText = plan ? obj(plan.input).plan : undefined;
      if (typeof planText === "string" && planText.trim()) return text ? `${planText.trim()}\n\n${text}` : planText.trim();
      text ||= texts(m.content, "text");
    } else if (providerId === "codex") {
      const p = obj(o.payload);
      if (o.type === "response_item" && p.type === "message" && p.role === "assistant") text = texts(p.content, "output_text");
      if (text) break;
    } else {
      const m = obj(o.message);
      if (o.type === "message" && m.role === "assistant") text = texts(m.content, "text");
      if (text) break;
    }
  }
  return text || null;
}

// Sitzungs-ID ohne Meldung des Werkzeugs: Verlauf, der im selben Ordner seit dem Start entstanden ist.
// alone: Es läuft dort keine zweite Sitzung dieses Anbieters – dann zählt der zuletzt geänderte Verlauf.
export function findSessionId(providerId: string, configDir: string, cwd: string, since: number, alone: boolean): string | null {
  if (providerId !== "codex" && providerId !== "pi") return null;
  const hits: { id: string; mtime: number }[] = [];
  let seen = 0;
  for (const file of files(providerId, configDir)) {
    if (++seen > 5000) break;
    try {
      const st = statSync(file);
      if (st.mtimeMs < since) continue;
      const id = idOf(file);
      const first = parseLines(slice(file, "head", HEAD).split("\n")[0] ?? "")[0];
      // Codex: erste Zeile kann länger als der gelesene Kopf sein (Anweisungen), dann per Text suchen
      const head = first ? (providerId === "codex" ? obj(first.payload) : first) : null;
      const where = head ? head.cwd : /"cwd":"((?:[^"\\]|\\.)*)"/.exec(slice(file, "head", HEAD))?.[1];
      const started = first ? Date.parse(String(first.timestamp ?? "")) : NaN;
      if (!id || where !== cwd || (Number.isFinite(started) && started < since - 5000)) continue;
      hits.push({ id, mtime: st.mtimeMs });
    } catch {
      /* nächste Datei */
    }
  }
  if (hits.length > 1 && !alone) return null;
  return hits.sort((a, b) => b.mtime - a.mtime)[0]?.id ?? null;
}
