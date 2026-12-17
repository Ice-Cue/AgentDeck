// Kontingente der KI-Konten für das Panel „Kontingente“.
// Quellen je Anbieter (alle nur lesend):
//   Claude      <Profil>/agentdeck-usage.json, geschrieben von der AgentDeck-Statuszeile
//               (shared/defaults/statusline/agentdeck-statusline.mjs) aus rate_limits von Claude Code
//   Codex       rate_limits in den neuesten Rollout-Dateien <Profil>/sessions/JJJJ/MM/TT/*.jsonl
//   Antigravity "agy usage" je Profil (eigenes Home = eigenes Google-Konto), 5 Minuten zwischengespeichert
//   pi          eigene Modell-Server aus <Profil>/models.json: Basalt /metrics, sonst /health bzw. /models
import { execFile } from "node:child_process";
import { closeSync, existsSync, lstatSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { SessionStatus, UsageEntry, UsageServer, UsageWindow } from "../../../shared/src/usage.ts";
import { t, tn } from "../../../shared/src/i18n.ts";

export interface UsageProfile {
  id: string;
  name: string;
  providerId: string;
  configDir: string;
  modelsFile?: string;
  home?: string; // eigenes Home des Profils (Antigravity), von routes-ai eingerichtet
}

export interface UsageProvider {
  id: string;
  name: string;
  color: string;
}

const AGY_CACHE_MS = 5 * 60_000;
const AGY_MIN_REFRESH_MS = 30_000;

const asObj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
// Sekunden oder Millisekunden seit 1970 bzw. ISO-Text → ms
const toMs = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v < 1e12 ? v * 1000 : v;
  if (typeof v === "string") {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  return null;
};
const clampPct = (v: number) => Math.max(0, Math.min(100, v));

function windowLabel(minutes: number | null, fallback: string): string {
  if (!minutes) return fallback;
  if (minutes === 300) return "5h";
  if (minutes === 10_080) return "7d";
  if (minutes >= 40_000 && minutes <= 45_000) return t("Monat");
  if (minutes % 1440 === 0) return tn(minutes / 1440, "1 Tag", "{n} Tage");
  if (minutes % 60 === 0) return `${minutes / 60}h`;
  return `${minutes} min`;
}

// ---------- Claude ----------
const CLAUDE_LABELS: Record<string, string> = { five_hour: "5h", seven_day: "7d", seven_day_opus: "7d Opus", seven_day_sonnet: "7d Sonnet" };

// Fensterlänge aus dem Schlüssel (five_hour, seven_day…, monthly …); unbekannt = null
export function claudeWindowMinutes(key: string): number | null {
  if (/^five_hour/.test(key)) return 300;
  if (/^seven_day/.test(key)) return 10_080;
  if (/month|thirty_day/.test(key)) return 43_200;
  if (/^(one_)?day|daily/.test(key)) return 1440;
  return null;
}

// rate_limits aus der Statuszeilen-Eingabe von Claude Code → Fenster
export function claudeWindows(rateLimits: unknown): UsageWindow[] {
  const windows: UsageWindow[] = [];
  for (const [key, raw] of Object.entries(asObj(rateLimits))) {
    const w = asObj(raw);
    const pct = num(w.used_percentage);
    if (pct === null) continue;
    windows.push({ label: CLAUDE_LABELS[key] ?? key, usedPercent: clampPct(pct), resetsAt: toMs(w.resets_at), minutes: claudeWindowMinutes(key) });
  }
  return windows;
}

// Stand einer Sitzung aus <Profil>/agentdeck-status/<Sitzung>.json (geschrieben von der AgentDeck-Statuszeile).
// Ältere Dateien als die Sitzung zählen nicht; Dateien beendeter Sitzungen räumt cleanSessionStatus auf.
export function sessionStatus(configDir: string, sessionId: string, since: number): SessionStatus | null {
  if (!/^[\w-]{1,80}$/.test(sessionId)) return null;
  try {
    const data = asObj(JSON.parse(readFileSync(join(configDir, "agentdeck-status", `${sessionId}.json`), "utf8")));
    const updatedAt = num(data.updatedAt);
    if (updatedAt === null || updatedAt < since) return null;
    const ctx = asObj(data.context);
    const pct = num(ctx.used_percentage);
    return {
      updatedAt,
      model: typeof data.model === "string" ? data.model : null,
      contextPercent: pct === null ? null : clampPct(pct),
      contextSize: num(ctx.context_window_size),
      windows: claudeWindows(data.rate_limits),
    };
  } catch {
    return null;
  }
}

// Statusdateien von Sitzungen löschen, die nicht mehr laufen (keep: IDs laufender Sitzungen)
export function cleanSessionStatus(configDir: string, keep: Set<string>): void {
  const dir = join(configDir, "agentdeck-status");
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const f of names) {
    const id = f.replace(/\.json$/, "");
    if (f.endsWith(".json") && !keep.has(id)) rmSync(join(dir, f), { force: true });
  }
}

export function claudeUsage(configDir: string): Pick<UsageEntry, "windows" | "updatedAt" | "note"> {
  const file = join(configDir, "agentdeck-usage.json");
  if (!existsSync(file)) return { windows: [], updatedAt: null, note: t("Noch keine Angabe: erscheint nach der nächsten Claude-Sitzung in AgentDeck.") };
  try {
    const data = asObj(JSON.parse(readFileSync(file, "utf8")));
    const windows = claudeWindows(data.rate_limits);
    return { windows, updatedAt: num(data.updatedAt), note: windows.length ? null : t("Claude Code meldet für dieses Konto keine Kontingente (z. B. API-Schlüssel statt Abo).") };
  } catch {
    return { windows: [], updatedAt: null, note: t("agentdeck-usage.json ist nicht lesbar.") };
  }
}

// ---------- Codex ----------
// Die neuesten Rollout-Dateien (nach Pfad JJJJ/MM/TT absteigend)
function newestCodexFiles(sessionsDir: string, limit: number): string[] {
  const out: string[] = [];
  const desc = (dir: string) => {
    try {
      return readdirSync(dir).sort().reverse();
    } catch {
      return [];
    }
  };
  for (const y of desc(sessionsDir)) {
    for (const m of desc(join(sessionsDir, y))) {
      for (const d of desc(join(sessionsDir, y, m))) {
        for (const f of desc(join(sessionsDir, y, m, d))) {
          if (f.endsWith(".jsonl")) out.push(join(sessionsDir, y, m, d, f));
          if (out.length >= limit) return out;
        }
      }
    }
  }
  return out;
}

// Letzte 512 KB einer Datei (rate_limits stehen in den späten token_count-Ereignissen)
function tail(file: string, bytes = 512 * 1024): string {
  const fd = openSync(file, "r");
  try {
    const size = statSync(file).size;
    const len = Math.min(size, bytes);
    const buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, size - len);
    return buf.toString("utf8");
  } finally {
    closeSync(fd);
  }
}

type CodexUsage = Pick<UsageEntry, "windows" | "updatedAt" | "plan" | "note">;

// Letzte Kontingent-Angabe (rate_limits) in einer Rollout-Datei
function codexRateLimits(file: string): CodexUsage | null {
  const lines = tail(file).split("\n").reverse();
  for (const line of lines) {
    if (!line.includes('"rate_limits"')) continue;
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    const rl = asObj(asObj(o.payload).rate_limits);
    if (!Object.keys(rl).length) continue;
    const windows: UsageWindow[] = [];
    for (const key of ["primary", "secondary"]) {
      const w = asObj(rl[key]);
      const pct = num(w.used_percent);
      if (pct === null) continue;
      windows.push({ label: windowLabel(num(w.window_minutes), key), usedPercent: clampPct(pct), resetsAt: toMs(w.resets_at), minutes: num(w.window_minutes) });
    }
    if (!windows.length) continue;
    const ts = typeof o.timestamp === "string" ? Date.parse(o.timestamp) : NaN;
    return { windows, updatedAt: Number.isNaN(ts) ? statSync(file).mtimeMs : ts, plan: typeof rl.plan_type === "string" ? rl.plan_type : null, note: null };
  }
  return null;
}

// Ist der Sitzungsordner des Profils mit anderen Profilen geteilt (Verknüpfung)?
function sharedCodexSessions(configDir: string): boolean {
  try {
    return lstatSync(join(configDir, "sessions")).isSymbolicLink();
  } catch {
    return false;
  }
}

const CODEX_CACHE = "agentdeck-usage.json";

export function codexUsage(configDir: string): CodexUsage {
  // Geteilter Verlauf: Die Rollout-Dateien gehören zu verschiedenen Konten; maßgeblich ist die Angabe, die
  // AgentDeck nach jeder Runde dieses Profils merkt (rememberCodexUsage)
  if (sharedCodexSessions(configDir)) {
    try {
      const d = asObj(JSON.parse(readFileSync(join(configDir, CODEX_CACHE), "utf8")));
      const windows = (Array.isArray(d.windows) ? d.windows : []).map(asObj).filter((w) => num(w.usedPercent) !== null);
      if (windows.length)
        return {
          windows: windows.map((w) => ({ label: windowLabel(num(w.minutes), String(w.label ?? "")), usedPercent: clampPct(num(w.usedPercent) as number), resetsAt: num(w.resetsAt), minutes: num(w.minutes) })),
          updatedAt: num(d.updatedAt),
          plan: typeof d.plan === "string" ? d.plan : null,
          note: null,
        };
    } catch {
      /* noch nichts gemerkt */
    }
    return { windows: [], updatedAt: null, plan: null, note: t("Noch keine Angabe: erscheint nach der nächsten Antwort von Codex mit diesem Profil.") };
  }
  for (const file of newestCodexFiles(join(configDir, "sessions"), 20)) {
    const r = codexRateLimits(file);
    if (r) return r;
  }
  return { windows: [], updatedAt: null, plan: null, note: t("Noch keine Angabe: Codex meldet das Kontingent erst während einer Sitzung.") };
}

// Rollout-Datei eines Gesprächs (Dateiname endet auf -<id>.jsonl), neueste Tage zuerst
function findCodexRollout(sessionsDir: string, threadId: string): string | null {
  const suffix = `-${threadId}.jsonl`;
  for (const file of newestCodexFiles(sessionsDir, 5000)) if (file.endsWith(suffix)) return file;
  return null;
}

function writeCodexCache(configDir: string, r: CodexUsage): void {
  const target = join(configDir, CODEX_CACHE);
  const tmp = `${target}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ updatedAt: r.updatedAt ?? Date.now(), plan: r.plan, windows: r.windows })}\n`, { mode: 0o600 });
  renameSync(tmp, target);
}

// Vor dem Teilen des Verlaufs: letzte Angabe des noch eigenen Ordners merken, damit das Panel sie weiter zeigt
export function seedCodexUsage(configDir: string): void {
  if (sharedCodexSessions(configDir) || existsSync(join(configDir, CODEX_CACHE))) return;
  const r = codexUsage(configDir);
  if (r.windows.length) writeCodexCache(configDir, r);
}

// Nach einer Runde von Codex (Hook „fertig“): Kontingent aus dem Gespräch dem Profil zuordnen, das sie gerade
// ausgeführt hat. Nur bei geteiltem Verlauf nötig.
export function rememberCodexUsage(configDir: string, threadId: string): void {
  if (!sharedCodexSessions(configDir) || !/^[0-9a-fA-F-]{8,64}$/.test(threadId)) return;
  const file = findCodexRollout(join(configDir, "sessions"), threadId);
  const r = file ? codexRateLimits(file) : null;
  if (r) writeCodexCache(configDir, r);
}

// ---------- Antigravity ----------
type AgyUsage = Pick<UsageEntry, "windows" | "updatedAt" | "error" | "note">;
// je Home (= Google-Konto)
const agyCache = new Map<string, { at: number; value: AgyUsage }>();

function runAgyUsage(agyBin: string, home: string): Promise<string> {
  // Die Anmeldung liegt in einer Datei unter ~/.gemini; agy findet sie nur mit XDG_RUNTIME_DIR (wie in den Terminals)
  const uid = process.getuid?.() ?? 1000;
  const env = { HOME: home, PATH: "/usr/local/bin:/usr/bin:/bin", LANG: "C.UTF-8", XDG_RUNTIME_DIR: `/run/user/${uid}`, AGY_CLI_DISABLE_AUTO_UPDATE: "true" };
  return new Promise((resolve, reject) => {
    execFile(agyBin, ["usage"], { env, timeout: 20_000, maxBuffer: 256 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`${stderr || stdout || err.message}`.trim().split("\n").pop() ?? t("Fehler")));
      else resolve(stdout);
    });
  });
}

// "Gemini Models\tWeekly Limit Remaining\t62%\t2026-12-20T23:08:24Z" → verbraucht 38 %, Woche
export function parseAgyUsage(out: string): UsageWindow[] {
  const windows: UsageWindow[] = [];
  for (const line of out.split("\n")) {
    const cols = line.split("\t").map((c) => c.trim());
    const pctCol = cols.findIndex((c) => /^\d+(\.\d+)?%$/.test(c));
    if (pctCol < 1) continue;
    const pct = Number.parseFloat(cols[pctCol]!);
    const what = cols.slice(0, pctCol).join(" ");
    const remaining = /remaining|verbleibend|übrig/i.test(what);
    // interner Wert (week/day/5h), angezeigt wird die Übersetzung
    const period = /week/i.test(what) ? "week" : /day|daily/i.test(what) ? "day" : /hour|5h/i.test(what) ? "5h" : "";
    const periodLabel = period === "week" ? t("Woche") : period === "day" ? t("Tag") : period;
    const group = cols[0] ?? "";
    windows.push({
      label: [group.replace(/ models?$/i, ""), periodLabel].filter(Boolean).join(" · ") || what,
      usedPercent: clampPct(remaining ? 100 - pct : pct),
      resetsAt: toMs(cols[pctCol + 1] ?? null),
      minutes: period === "week" ? 10_080 : period === "day" ? 1440 : period === "5h" ? 300 : null,
    });
  }
  return windows;
}

export async function agyUsage(agyBin: string | null, refresh: boolean, home: string = homedir()): Promise<AgyUsage> {
  if (!agyBin) return { windows: [], updatedAt: null, error: t("Antigravity CLI ist nicht installiert."), note: null };
  const cached = agyCache.get(home);
  const age = cached ? Date.now() - cached.at : Infinity;
  if (cached && age < (refresh ? AGY_MIN_REFRESH_MS : AGY_CACHE_MS)) return cached.value;
  let value: AgyUsage;
  try {
    const windows = parseAgyUsage(await runAgyUsage(agyBin, home));
    value = windows.length
      ? { windows, updatedAt: Date.now(), error: null, note: null }
      : { windows: [], updatedAt: Date.now(), error: null, note: t("agy meldet kein Kontingent (angemeldet? Profil → „Anmelden“).") };
  } catch (err) {
    const msg = (err as Error).message;
    value = /sign in/i.test(msg)
      ? { windows: [], updatedAt: null, error: null, note: t("Nicht angemeldet: beim Profil auf „Anmelden“ klicken (eigenes Google-Konto).") }
      : { windows: [], updatedAt: null, error: `agy usage: ${msg}`, note: null };
  }
  agyCache.set(home, { at: Date.now(), value });
  return value;
}

// ---------- pi: eigene Modell-Server ----------
async function getJson(url: string, ms: number): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Zustand von Basalt für die Anzeige (unbekannte Zustände unverändert)
function basaltState(state: string): string {
  switch (state) {
    case "idle":
      return t("wartet");
    case "running":
      return t("arbeitet");
    case "generating":
    case "writing":
      return t("schreibt");
    case "prefill":
    case "reading":
      return t("liest ein");
    case "loading":
      return t("lädt Modell");
    default:
      return state;
  }
}
// Basalt meldet Speicher in MiB (Werte über 256), GiB sonst
const gib = (v: unknown) => {
  const n = num(v);
  return n === null ? null : Math.round((n > 256 ? n / 1024 : n) * 10) / 10;
};

export async function probeServer(name: string, baseUrl: string): Promise<UsageServer> {
  const s: UsageServer = { name, url: baseUrl, reachable: false, kind: null, state: null, model: null, tokPerSec: null, gpuUtil: null, vramUsedGiB: null, vramTotalGiB: null, error: null };
  let origin: string;
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    s.error = t("ungültige Adresse");
    return s;
  }
  try {
    // Antwortet der Rechner gar nicht (aus, Firewall), nicht noch /models abwarten
    let health: Record<string, unknown> = {};
    try {
      health = asObj(await getJson(`${origin}/health`, 2500));
    } catch (err) {
      if (!/^HTTP /.test((err as Error).message)) throw err;
    }
    if (health.service === "basalt") {
      const m = asObj(await getJson(`${origin}/metrics`, 2500));
      const live = asObj(m.live);
      const eng = asObj(m.engine);
      const gpu = asObj((asObj(m.hardware).gpus as unknown[] | undefined)?.[0]);
      const state = typeof live.state === "string" ? live.state : "";
      Object.assign(s, {
        reachable: true,
        kind: "Basalt",
        state: basaltState(state) || null,
        model: typeof eng.model === "string" ? eng.model : null,
        tokPerSec: state && state !== "idle" ? num(live.tok_s) : null,
        gpuUtil: num(gpu.util),
        vramUsedGiB: gib(gpu.mem_used),
        vramTotalGiB: gib(gpu.mem_total),
      });
      return s;
    }
    // andere OpenAI-kompatible Server: erreichbar, wenn /models antwortet
    const models = asObj(await getJson(`${baseUrl.replace(/\/+$/, "")}/models`, 2500));
    const ids = Array.isArray(models.data) ? (models.data as unknown[]).map((x) => asObj(x).id).filter((x): x is string => typeof x === "string") : [];
    Object.assign(s, { reachable: true, kind: t("OpenAI-kompatibel"), state: t("erreichbar"), model: ids.slice(0, 3).join(", ") || null });
  } catch (err) {
    s.error = (err as Error).name === "TimeoutError" ? t("keine Antwort") : t("nicht erreichbar");
  }
  return s;
}

function piServers(configDir: string, modelsFile: string): { name: string; url: string }[] {
  try {
    const doc = asObj(JSON.parse(readFileSync(join(configDir, modelsFile), "utf8")));
    return Object.entries(asObj(doc.providers))
      .map(([id, p]) => ({ name: typeof asObj(p).name === "string" ? (asObj(p).name as string) : id, url: asObj(p).baseUrl }))
      .filter((x): x is { name: string; url: string } => typeof x.url === "string" && /^https?:\/\//.test(x.url));
  } catch {
    return [];
  }
}

// ---------- Zusammenführen ----------
export async function collectUsage(opts: { profiles: UsageProfile[]; providers: UsageProvider[]; agyBin: string | null; refresh: boolean }): Promise<UsageEntry[]> {
  const prov = (id: string) => opts.providers.find((p) => p.id === id);
  const base = (p: UsageProfile): UsageEntry => ({
    profileId: p.id,
    profileName: p.name,
    providerId: p.providerId,
    providerName: prov(p.providerId)?.name ?? p.providerId,
    color: prov(p.providerId)?.color ?? "#888888",
    windows: [],
    plan: null,
    updatedAt: null,
    servers: [],
    note: null,
    error: null,
  });
  const out: UsageEntry[] = [];
  // gleiche Server mehrerer pi-Profile nur einmal abfragen
  const serverCache = new Map<string, Promise<UsageServer>>();
  for (const p of opts.profiles) {
    if (p.providerId === "claude") out.push({ ...base(p), ...claudeUsage(p.configDir) });
    else if (p.providerId === "codex") out.push({ ...base(p), ...codexUsage(p.configDir) });
    else if (p.providerId === "pi") {
      const list = piServers(p.configDir, p.modelsFile ?? "models.json");
      const servers = await Promise.all(
        list.map((x) => {
          if (!serverCache.has(x.url)) serverCache.set(x.url, probeServer(x.name, x.url));
          return serverCache.get(x.url)!.then((s) => ({ ...s, name: x.name }));
        }),
      );
      out.push({ ...base(p), servers, updatedAt: Date.now(), note: list.length ? null : t("Keine eigenen Server eingetragen (Profil → Modelle).") });
    } else if (p.providerId === "antigravity") {
      // jedes Profil hat sein eigenes Home und damit sein eigenes Google-Konto
      out.push({ ...base(p), ...(await agyUsage(opts.agyBin, opts.refresh, p.home ?? homedir())) });
    }
  }
  return out;
}
