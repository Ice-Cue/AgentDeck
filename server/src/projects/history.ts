// Projekt-Statistik: Entstehung, investierte Zeit und Aktivität.
// Quellen: git-Verlauf, Verläufe der KI-Sitzungen (Claude Code: <profil>/projects/<ordner>/*.jsonl,
// Codex: <profil>/sessions/JJJJ/MM/TT/*.jsonl, pi: <profil>/sessions/--<pfad>--/*.jsonl,
// Antigravity: ~/.gemini/antigravity-cli/history.jsonl + conversation_summaries.db) und die eigene
// Zeiterfassung (project_activity).
// Zeit ist eine Schätzung: Arbeitsblöcke aus Zeitstempeln, Pausen über einer Grenze zählen nicht.
import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { t } from "../../../shared/src/i18n.ts";
import type { ProjectStats } from "../../../shared/src/projects.ts";

const MIN = 60_000;
const AI_GAP = 15 * MIN; // längere Pause zwischen zwei Nachrichten = neuer Arbeitsblock
const GIT_GAP = 2 * 60 * MIN; // git-hours-Verfahren: Commits innerhalb 2 h = ein Block
const GIT_LEAD = 30 * MIN; // Arbeit vor dem ersten Commit eines Blocks
const TIME_LIMIT_MS = 25_000;
const MAX_CODEX_FILES = 5_000;

export interface AiProfileRef {
  name: string;
  configDir: string;
  providerId?: string; // bestimmt den Leser (pi und Codex legen beide "sessions/" an)
}

interface Interval {
  s: number;
  e: number;
}

// ---------- Hilfen ----------
// dirs: aktueller Pfad und frühere Pfade (nach Umbenennen)
const inside = (cwd: string, dirs: string[]) => dirs.some((dir) => cwd === dir || cwd.startsWith(dir + "/"));

function blocks(sorted: number[], gap: number, lead: number, tail: number): Interval[] {
  const out: Interval[] = [];
  let cur: Interval | null = null;
  let prev = -Infinity;
  for (const t of sorted) {
    if (!cur || t - prev > gap) {
      cur = { s: t - lead, e: t + tail };
      out.push(cur);
    } else cur.e = t + tail;
    prev = t;
  }
  return out;
}

function union(list: Interval[]): Interval[] {
  const sorted = [...list].sort((a, b) => a.s - b.s);
  const out: Interval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv.s <= last.e) last.e = Math.max(last.e, iv.e);
    else out.push({ ...iv });
  }
  return out;
}

const minutesOf = (list: Interval[]) => Math.round(list.reduce((n, iv) => n + (iv.e - iv.s), 0) / MIN);

const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function weekStart(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Montag
  return d.getTime();
}

function git(dir: string, args: string[]): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    execFile("git", ["-C", dir, "--no-optional-locks", ...args], { timeout: 30_000, maxBuffer: 128 * 1024 * 1024 }, (err, stdout) =>
      resolve({ ok: !err, out: stdout }),
    );
  });
}

// ---------- git ----------
interface GitHistory {
  commits: number[]; // Zeitpunkte (ms), aufsteigend
  added: number;
  removed: number;
  authors: Map<string, number>;
  files: Map<string, number>;
}

async function gitHistory(dir: string): Promise<GitHistory | null> {
  const r = await git(dir, ["log", "--no-merges", "--max-count=20000", "--format=%x01%ct%x09%aN", "--numstat"]);
  if (!r.ok) return null;
  const h: GitHistory = { commits: [], added: 0, removed: 0, authors: new Map(), files: new Map() };
  for (const line of r.out.split("\n")) {
    if (line.startsWith("\x01")) {
      const [ct, author = "?"] = line.slice(1).split("\t");
      h.commits.push(Number(ct) * 1000);
      h.authors.set(author, (h.authors.get(author) ?? 0) + 1);
      continue;
    }
    const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(line);
    if (!m) continue;
    if (m[1] !== "-") h.added += Number(m[1]);
    if (m[2] !== "-") h.removed += Number(m[2]);
    const path = m[3]!.includes(" => ") ? m[3]!.replace(/\{(.*) => (.*)\}/, "$2").replace(/^.* => /, "") : m[3]!;
    h.files.set(path, (h.files.get(path) ?? 0) + 1);
  }
  h.commits.sort((a, b) => a - b);
  return h;
}

// ---------- Verläufe der KI-Sitzungen ----------
interface Transcript {
  minutes: number[]; // ms, auf Minuten gerundet, eindeutig
  prompts: number;
  tokensIn: number;
  tokensOut: number;
  models: Record<string, number>;
}

const transcriptCache = new Map<string, { key: string; dir: string; t: Transcript | null }>(); // dir = Pfadliste als Text

async function readLines(file: string, onLine: (o: Record<string, unknown>) => boolean | void): Promise<void> {
  const rl = createInterface({ input: createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      if (!line) continue;
      let o: Record<string, unknown>;
      try {
        o = JSON.parse(line) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (onLine(o) === false) break;
    }
  } finally {
    rl.close();
  }
}

async function cached(file: string, dirs: string[], parse: () => Promise<Transcript | null>): Promise<Transcript | null> {
  const st = await stat(file).catch(() => null);
  if (!st) return null;
  const key = `${st.size}:${st.mtimeMs}`;
  const hit = transcriptCache.get(file);
  const dir = dirs.join("\0");
  if (hit && hit.key === key && hit.dir === dir) return hit.t;
  const t = await parse().catch(() => null);
  if (transcriptCache.size > 5000) transcriptCache.clear();
  transcriptCache.set(file, { key, dir, t });
  return t;
}

const asObj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const asNum = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function parseClaude(file: string, dirs: string[]): Promise<Transcript | null> {
  return cached(file, dirs, async () => {
    const minutes = new Set<number>();
    const seen = new Set<string>();
    const t: Transcript = { minutes: [], prompts: 0, tokensIn: 0, tokensOut: 0, models: {} };
    let wrongDir = false;
    let checked = false;
    await readLines(file, (o) => {
      if (!checked && typeof o.cwd === "string") {
        checked = true;
        if (!inside(o.cwd, dirs)) {
          wrongDir = true;
          return false;
        }
      }
      const ts = typeof o.timestamp === "string" ? Date.parse(o.timestamp) : NaN;
      if (Number.isFinite(ts) && (o.type === "user" || o.type === "assistant")) minutes.add(Math.floor(ts / MIN) * MIN);
      const msg = asObj(o.message);
      if (o.type === "user" && !o.isMeta && !o.isSidechain) {
        const c = msg.content;
        const isPrompt = typeof c === "string" ? !c.startsWith("<command-") && !c.startsWith("<local-command") : Array.isArray(c) && c.some((x) => asObj(x).type === "text") && !c.some((x) => asObj(x).type === "tool_result");
        if (isPrompt) t.prompts++;
      }
      if (o.type === "assistant") {
        const id = typeof msg.id === "string" ? msg.id : null;
        if (id && seen.has(id)) return;
        if (id) seen.add(id);
        const u = asObj(msg.usage);
        t.tokensIn += asNum(u.input_tokens) + asNum(u.cache_creation_input_tokens) + asNum(u.cache_read_input_tokens);
        t.tokensOut += asNum(u.output_tokens);
        if (typeof msg.model === "string" && !msg.model.startsWith("<")) t.models[msg.model] = (t.models[msg.model] ?? 0) + 1;
      }
    });
    if (wrongDir) return null;
    t.minutes = [...minutes].sort((a, b) => a - b);
    return t;
  });
}

function parseCodex(file: string, dirs: string[]): Promise<Transcript | null> {
  return cached(file, dirs, async () => {
    const minutes = new Set<number>();
    const t: Transcript = { minutes: [], prompts: 0, tokensIn: 0, tokensOut: 0, models: {} };
    let first = true;
    let wrongDir = false;
    let model: string | null = null;
    await readLines(file, (o) => {
      const p = asObj(o.payload);
      if (first) {
        first = false;
        if (o.type !== "session_meta" || typeof p.cwd !== "string" || !inside(p.cwd, dirs)) {
          wrongDir = true;
          return false;
        }
      }
      const ts = typeof o.timestamp === "string" ? Date.parse(o.timestamp) : NaN;
      if (Number.isFinite(ts)) minutes.add(Math.floor(ts / MIN) * MIN);
      if (o.type === "event_msg" && p.type === "user_message") t.prompts++;
      if (o.type === "event_msg" && p.type === "token_count") {
        const u = asObj(asObj(p.info).total_token_usage);
        if (u.input_tokens !== undefined) {
          t.tokensIn = asNum(u.input_tokens);
          t.tokensOut = asNum(u.output_tokens);
        }
      }
      if (o.type === "turn_context" && typeof p.model === "string") model = p.model;
    });
    if (wrongDir) return null;
    if (model) t.models[model] = 1;
    t.minutes = [...minutes].sort((a, b) => a - b);
    return t;
  });
}

// pi: erste Zeile {"type":"session","cwd"}, danach Einträge "message" mit role user/assistant/toolResult
function parsePi(file: string, dirs: string[]): Promise<Transcript | null> {
  return cached(file, dirs, async () => {
    const minutes = new Set<number>();
    const t: Transcript = { minutes: [], prompts: 0, tokensIn: 0, tokensOut: 0, models: {} };
    let first = true;
    let wrongDir = false;
    await readLines(file, (o) => {
      if (first) {
        first = false;
        if (o.type !== "session" || typeof o.cwd !== "string" || !inside(o.cwd, dirs)) {
          wrongDir = true;
          return false;
        }
        return;
      }
      if (o.type !== "message") return;
      const msg = asObj(o.message);
      const ts = typeof o.timestamp === "string" ? Date.parse(o.timestamp) : NaN;
      if (Number.isFinite(ts) && (msg.role === "user" || msg.role === "assistant")) minutes.add(Math.floor(ts / MIN) * MIN);
      if (msg.role === "user") t.prompts++;
      if (msg.role === "assistant") {
        const u = asObj(msg.usage);
        t.tokensIn += asNum(u.input) + asNum(u.cacheRead) + asNum(u.cacheWrite);
        t.tokensOut += asNum(u.output);
        if (typeof msg.model === "string") t.models[msg.model] = (t.models[msg.model] ?? 0) + 1;
      }
    });
    if (wrongDir) return null;
    t.minutes = [...minutes].sort((a, b) => a - b);
    return t;
  });
}

// Antigravity (agy): kein Ordner je Profil, ein Verlauf für alle unter ~/.gemini. Eingaben mit Zeit, Arbeitsordner
// und Gesprächs-ID stehen in history.jsonl; je Gespräch ein Transcript (Tokens und Modelle speichert agy dort nicht).
export function agyDir(home = homedir()): string {
  return join(home, ".gemini", "antigravity-cli");
}

async function parseAgy(dirs: string[]): Promise<Transcript[]> {
  const raw = await readFile(join(agyDir(), "history.jsonl"), "utf8").catch(() => "");
  const byConv = new Map<string, Transcript>();
  for (const line of raw.split("\n")) {
    if (!line) continue;
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    const conv = typeof o.conversationId === "string" ? o.conversationId : "";
    if (!conv || typeof o.workspace !== "string" || !inside(o.workspace, dirs)) continue;
    const ts = asNum(o.timestamp);
    if (!ts) continue;
    let t = byConv.get(conv);
    if (!t) byConv.set(conv, (t = { minutes: [], prompts: 0, tokensIn: 0, tokensOut: 0, models: { Antigravity: 1 } }));
    t.prompts++;
    t.minutes.push(Math.floor(ts / MIN) * MIN);
  }
  for (const t of byConv.values()) t.minutes = [...new Set(t.minutes)].sort((a, b) => a - b);
  return [...byConv.values()];
}

async function jsonlFiles(dir: string, depth: number, limit: number, out: string[] = []): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (out.length >= limit) break;
    const p = join(dir, e.name);
    if (e.isFile() && e.name.endsWith(".jsonl")) out.push(p);
    else if (e.isDirectory() && depth > 0) await jsonlFiles(p, depth - 1, limit, out);
  }
  return out;
}

interface AiSummary {
  minutes: number[];
  sessions: number;
  prompts: number;
  tokensIn: number;
  tokensOut: number;
  profiles: Map<string, number>;
  models: Map<string, number>;
}

async function aiHistory(dirs: string[], profiles: AiProfileRef[], deadline: number): Promise<{ ai: AiSummary; truncated: boolean }> {
  const ai: AiSummary = { minutes: [], sessions: 0, prompts: 0, tokensIn: 0, tokensOut: 0, profiles: new Map(), models: new Map() };
  const all = new Set<number>();
  let truncated = false;
  const add = (profile: string, t: Transcript | null, isSession: boolean) => {
    if (!t) return;
    for (const m of t.minutes) all.add(m);
    if (isSession && t.minutes.length) {
      ai.sessions++;
      ai.profiles.set(profile, (ai.profiles.get(profile) ?? 0) + 1);
    }
    ai.prompts += t.prompts;
    ai.tokensIn += t.tokensIn;
    ai.tokensOut += t.tokensOut;
    for (const [m, n] of Object.entries(t.models)) ai.models.set(m, (ai.models.get(m) ?? 0) + n);
  };

  // Claude Code legt je Arbeitsordner einen Ordner an: Pfad mit „-“ statt Sonderzeichen
  const encs = dirs.map((d) => d.replace(/[^A-Za-z0-9]/g, "-"));
  for (const p of profiles) {
    const projectsDir = join(p.configDir, "projects");
    const folders = (await readdir(projectsDir).catch(() => [] as string[])).filter((f) => encs.some((enc) => f === enc || f.startsWith(enc + "-")));
    for (const f of folders) {
      for (const file of await jsonlFiles(join(projectsDir, f), 2, 20_000)) {
        if (Date.now() > deadline) {
          truncated = true;
          break;
        }
        add(p.name, await parseClaude(file, dirs), !file.includes("/subagents/"));
      }
    }
    if (p.providerId === "antigravity") continue; // eigener Verlauf unter ~/.gemini, siehe unten
    if (p.providerId === "pi") {
      // pi: ein Ordner je Arbeitsordner unter sessions/, Arbeitsordner steht in der ersten Zeile
      for (const file of await jsonlFiles(join(p.configDir, "sessions"), 1, MAX_CODEX_FILES)) {
        if (Date.now() > deadline) {
          truncated = true;
          break;
        }
        add(p.name, await parsePi(file, dirs), true);
      }
      continue;
    }
    // Codex: Sitzungen nach Datum, Arbeitsordner steht in der ersten Zeile
    const codexFiles = await jsonlFiles(join(p.configDir, "sessions"), 3, MAX_CODEX_FILES);
    if (codexFiles.length >= MAX_CODEX_FILES) truncated = true;
    for (const file of codexFiles) {
      if (Date.now() > deadline) {
        truncated = true;
        break;
      }
      add(p.name, await parseCodex(file, dirs), true);
    }
  }
  // Antigravity: ein Verlauf für alle agy-Profile; gezählt unter dem ersten agy-Profil
  const agy = profiles.find((p) => p.providerId === "antigravity");
  if (agy) for (const t of await parseAgy(dirs)) add(agy.name, t, true);
  ai.minutes = [...all].sort((a, b) => a - b);
  return { ai, truncated };
}

// ---------- Zusammenführen ----------
export async function projectStats(opts: {
  dir: string;
  formerPaths?: string[];
  isGit: boolean;
  docCreated: string | null;
  profiles: AiProfileRef[];
  tracked: number[]; // ms je erfasster Minute
  trackingSince: number | null;
}): Promise<ProjectStats & { days: string[] }> {
  const started = Date.now();
  const deadline = started + TIME_LIMIT_MS;
  const [gh, aiRes, dirStat] = await Promise.all([
    opts.isGit ? gitHistory(opts.dir) : Promise.resolve(null),
    aiHistory([opts.dir, ...(opts.formerPaths ?? [])], opts.profiles, deadline),
    stat(opts.dir).catch(() => null),
  ]);
  const { ai, truncated } = aiRes;

  const aiIv = blocks(ai.minutes, AI_GAP, 0, MIN);
  const trackedIv = blocks(opts.tracked, AI_GAP, 0, MIN);
  const gitIv = gh ? blocks(gh.commits, GIT_GAP, GIT_LEAD, 0) : [];
  const total = union([...aiIv, ...trackedIv, ...gitIv]);

  // Entstehung: frühestes bekanntes Datum
  const candidates: [number, string][] = [];
  if (gh?.commits[0]) candidates.push([gh.commits[0], t("erster Commit")]);
  const docT = opts.docCreated ? Date.parse(opts.docCreated) : NaN;
  if (Number.isFinite(docT)) candidates.push([docT, ".agentdeck.json"]);
  if (ai.minutes[0]) candidates.push([ai.minutes[0], t("erste KI-Sitzung")]);
  if (opts.tracked[0]) candidates.push([opts.tracked[0], t("AgentDeck-Zeiterfassung")]);
  if (dirStat && dirStat.birthtimeMs > 0) candidates.push([dirStat.birthtimeMs, t("Ordner angelegt")]);
  candidates.sort((a, b) => a[0] - b[0]);

  // aktive Tage und längste Serie
  const days = new Set<string>();
  for (const iv of total) for (let t = iv.s; t <= iv.e; t += 6 * 60 * MIN) days.add(dayKey(Math.min(t, iv.e)));
  const sortedDays = [...days].sort();
  let longest = 0;
  let run = 0;
  let prev: number | null = null;
  for (const d of sortedDays) {
    const t = Date.parse(`${d}T12:00:00`);
    run = prev !== null && Math.round((t - prev) / (24 * 60 * MIN)) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = t;
  }

  // letzte 26 Wochen
  const thisWeek = weekStart(Date.now());
  const weeks: ProjectStats["weeks"] = [];
  for (let i = 25; i >= 0; i--) {
    const d = new Date(thisWeek);
    d.setDate(d.getDate() - 7 * i);
    weeks.push({ start: d.getTime(), minutes: 0, commits: 0 });
  }
  const weekIndex = (t: number) => {
    const ws = weekStart(t);
    return weeks.findIndex((w) => w.start === ws);
  };
  for (const iv of total) {
    const i = weekIndex(iv.s);
    if (i >= 0) weeks[i]!.minutes += Math.round((iv.e - iv.s) / MIN);
  }
  for (const c of gh?.commits ?? []) {
    const i = weekIndex(c);
    if (i >= 0) weeks[i]!.commits++;
  }

  const top = <K>(m: Map<K, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  return {
    created: candidates[0]?.[0] ?? null,
    createdSource: candidates[0]?.[1] ?? "",
    firstActivity: total[0]?.s ?? null,
    lastActivity: total[total.length - 1]?.e ?? null,
    time: {
      totalMin: minutesOf(total),
      aiMin: minutesOf(aiIv),
      gitMin: minutesOf(gitIv),
      trackedMin: minutesOf(trackedIv),
      trackedSince: opts.trackingSince,
    },
    activeDays: days.size,
    longestStreak: longest,
    git: gh
      ? {
          commits: gh.commits.length,
          added: gh.added,
          removed: gh.removed,
          authors: top(gh.authors, 10).map(([name, commits]) => ({ name, commits })),
          topFiles: top(gh.files, 10).map(([path, changes]) => ({ path, changes })),
        }
      : null,
    ai: {
      sessions: ai.sessions,
      prompts: ai.prompts,
      tokensIn: ai.tokensIn,
      tokensOut: ai.tokensOut,
      profiles: top(ai.profiles, 20).map(([name, sessions]) => ({ name, sessions })),
      models: top(ai.models, 10).map(([name, count]) => ({ name, count })),
    },
    weeks,
    durationMs: Date.now() - started,
    truncated,
    days: sortedDays, // nur für die Gesamtstatistik, wird vor dem Senden entfernt
  };
}
