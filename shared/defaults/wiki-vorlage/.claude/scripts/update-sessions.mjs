// Erzeugt sessions.md neu: alle Sitzungen von Claude Code, Codex, pi und Antigravity in diesem Wiki, je Thema sortiert nach letzter
// Aktivitaet (zuletzt aktive Sitzung ganz unten). Beschreibung = von Claude Code erzeugter Sitzungstitel (aiTitle);
// handgepflegte Zeilen mit [[Wiki-Link]] bleiben unveraendert.
// Laeuft unter Windows und Linux gleich; Node 22 oder neuer. Aufruf per SessionStart/SessionEnd-Hook
// (siehe .claude/settings.json), kostet keine Tokens. Vorlage aus AgentDeck (shared/defaults/wiki-vorlage).
//
// Einstellbar ueber Textdateien neben diesem Skript (# = Kommentar):
//   sessions-themen.txt  Themengruppen "Name | Regex" (Trenner " | " mit Leerzeichen, im Regex "A|B" ohne;
//                        erster Treffer gewinnt, Gross-/Kleinschreibung egal; "Name | Regex | cs" beachtet sie;
//                        dieselbe Gruppe darf mehrere Zeilen haben). Ohne Eintraege gibt es eine einzige Tabelle.
//   sessions-pfade.txt   fruehere Pfade dieses Wikis (eine Zeile je Pfad), damit alte Sitzungen dazugehoeren
//   sessions-ignore.txt  Session-IDs, die nicht erscheinen sollen
//   sessions-titles.txt  feste Titel "Session-ID | Titel"
import { closeSync, copyFileSync, existsSync, openSync, readFileSync, readSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const vault = resolve(scriptDir, "..", "..");
const sessionsFile = join(vault, "sessions.md");
const ELLIPSIS = "\u2026";
const EMDASH = "\u2014";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Claude legt Sitzungen unter <config>/projects/<Pfad mit "-" statt Sonderzeichen>/ ab
const encodeProject = (p) => p.replace(/[^A-Za-z0-9]/g, "-");

const isDir = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

// Alle Claude-Konfigurationsordner: ~/.claude*, AgentDeck-Profile (~/.ai-profiles/claude/*), CLAUDE_CONFIG_DIR
function configDirs() {
  const home = homedir();
  const out = new Set();
  try {
    for (const e of readdirSync(home, { withFileTypes: true })) {
      if (e.isDirectory() && /^\.claude(-[^/\\]+)?$/.test(e.name)) out.add(join(home, e.name));
    }
  } catch {
    /* kein Home lesbar */
  }
  const profiles = join(home, ".ai-profiles", "claude");
  if (isDir(profiles)) {
    for (const e of readdirSync(profiles, { withFileTypes: true })) if (e.isDirectory()) out.add(join(profiles, e.name));
  }
  if (process.env.CLAUDE_CONFIG_DIR) out.add(resolve(process.env.CLAUDE_CONFIG_DIR));
  return [...out];
}

// Alle Codex-Konfigurationsordner (seit 2026-12-01): ~/.codex, AgentDeck-Profile (~/.ai-profiles/codex/*), CODEX_HOME
function codexDirs() {
  const home = homedir();
  const out = new Set();
  if (isDir(join(home, ".codex"))) out.add(join(home, ".codex"));
  const profiles = join(home, ".ai-profiles", "codex");
  if (isDir(profiles)) {
    for (const e of readdirSync(profiles, { withFileTypes: true })) if (e.isDirectory()) out.add(join(profiles, e.name));
  }
  if (process.env.CODEX_HOME) out.add(resolve(process.env.CODEX_HOME));
  return [...out].filter((d) => isDir(join(d, "sessions")));
}

// Codex: Titel aus session_index.jsonl (spaeterer Eintrag gewinnt)
function codexTitles(dir) {
  const map = new Map();
  const f = join(dir, "session_index.jsonl");
  if (!existsSync(f)) return map;
  for (const l of readLines(f)) {
    try {
      const o = JSON.parse(l);
      if (o?.id && o.thread_name?.trim()) map.set(o.id, o.thread_name.trim().replace(/\|/g, "\\|"));
    } catch {
      /* Zeile ueberspringen */
    }
  }
  return map;
}

// Codex: rollout-*.jsonl rekursiv unter sessions/JJJJ/MM/TT/
function codexFiles(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) codexFiles(p, out);
    else if (e.name.startsWith("rollout-") && e.name.endsWith(".jsonl")) out.push(p);
  }
  return out;
}

// Codex: Kopfzeile (session_meta) + erste echte Nutzernachricht als Fallback-Titel
function codexInfo(path) {
  const fd = openSync(path, "r");
  let text;
  try {
    const buf = Buffer.alloc(Math.min(statSync(path).size, 4 * 1024 * 1024));
    readSync(fd, buf, 0, buf.length, 0);
    text = buf.toString("utf8");
  } finally {
    closeSync(fd);
  }
  let meta = null;
  let first = null;
  for (const l of text.split("\n").slice(0, 400)) {
    let o;
    try {
      o = JSON.parse(l);
    } catch {
      continue;
    }
    if (!meta && o.type === "session_meta") meta = o.payload;
    const p = o.payload;
    if (!first && o.type === "response_item" && p?.type === "message" && p.role === "user") {
      const c = (p.content ?? []).filter((x) => x?.type === "input_text").map((x) => x.text).join(" ");
      if (c.trim() && !/^\s*(<|# AGENTS\.md)/.test(c)) first = c.replace(/\s+/g, " ").trim().replace(/\|/g, "\\|");
    }
    if (meta && first) break;
  }
  return { meta, first };
}

// pi (seit 2026-12-14): ~/.pi/agent, AgentDeck-Profile (~/.ai-profiles/pi/*), PI_CODING_AGENT_DIR
function piDirs() {
  const home = homedir();
  const out = new Set();
  out.add(join(home, ".pi", "agent"));
  const profiles = join(home, ".ai-profiles", "pi");
  if (isDir(profiles)) {
    for (const e of readdirSync(profiles, { withFileTypes: true })) if (e.isDirectory()) out.add(join(profiles, e.name));
  }
  if (process.env.PI_CODING_AGENT_DIR) out.add(resolve(process.env.PI_CODING_AGENT_DIR));
  return [...out].filter((d) => isDir(join(d, "sessions")));
}

// pi: sessions/--<pfad>--/<zeit>_<id>.jsonl
function piFiles(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    for (const f of readdirSync(join(dir, e.name))) if (f.endsWith(".jsonl")) out.push(join(dir, e.name, f));
  }
  return out;
}

// pi: Kopfzeile {"type":"session","id","timestamp","cwd"}, Sitzungsname (session_info, letzter gewinnt),
// erste Nutzernachricht als Ersatz-Titel
function piInfo(path) {
  let meta = null;
  let name = null;
  let first = null;
  for (const l of readFileSync(path, "utf8").split("\n")) {
    let o;
    try {
      o = JSON.parse(l);
    } catch {
      continue;
    }
    if (!meta) {
      if (o.type !== "session") break;
      meta = o;
      continue;
    }
    if (o.type === "session_info" && typeof o.name === "string" && o.name.trim()) name = o.name.trim();
    if (!first && o.type === "message" && o.message?.role === "user") {
      const c = o.message.content;
      const text = typeof c === "string" ? c : Array.isArray(c) ? c.filter((x) => x?.type === "text").map((x) => x.text).join(" ") : "";
      // Befehle wie /plan oder /model sind kein brauchbarer Titel
      if (text.trim() && !text.trim().startsWith("/")) first = text.replace(/\s+/g, " ").trim();
    }
  }
  const esc = (t) => (t ? t.replace(/\|/g, "\\|") : t);
  return { meta, name: esc(name), first: esc(first) };
}

// Antigravity (seit 2026-12-14): Gesprächsliste in ~/.gemini/antigravity-cli/conversation_summaries.db (SQLite).
// node:sqlite fehlt in alten Node-Versionen: dann ohne Antigravity weiter.
let sqlite = null;
try {
  sqlite = await import("node:sqlite");
} catch {
  sqlite = null;
}
function agyConversations() {
  const db = join(homedir(), ".gemini", "antigravity-cli", "conversation_summaries.db");
  if (!sqlite || !existsSync(db)) return [];
  let conn;
  try {
    conn = new sqlite.DatabaseSync(db, { readOnly: true });
    return conn
      .prepare("SELECT conversation_id AS id, title, preview, last_modified_time AS last, workspace_uris AS ws, nesting_depth AS depth FROM conversation_summaries")
      .all();
  } catch {
    return [];
  } finally {
    try {
      conn?.close();
    } catch {
      /* egal */
    }
  }
}
// "2026-12-13 23:15:45.525872956+00:00" -> Date
const agyTime = (t) => new Date(String(t ?? "").replace(" ", "T").replace(/(\.\d{3})\d+/, "$1"));
const fromFileUri = (u) => {
  try {
    return u.startsWith("file://") ? decodeURIComponent(new URL(u).pathname).replace(/^\/([A-Za-z]:)/, "$1") : u;
  } catch {
    return u;
  }
};

const readLines = (file) => readFileSync(file, "utf8").replace(/\r/g, "").split("\n");

// Nicht-leere Zeilen einer Einstellungsdatei ohne Kommentare
function settingLines(name) {
  const f = join(scriptDir, name);
  if (!existsSync(f)) return [];
  return readLines(f)
    .map((l) => l.replace(/\s+#.*$/, "").trim())
    .filter((l) => l && !l.startsWith("#"));
}

// Fruehere Pfade dieses Wikis (z. B. nach einem Umzug): Sitzungen von dort gehoeren weiter dazu
const extraPaths = settingLines("sessions-pfade.txt");
const projNames = [...new Set([encodeProject(vault), ...extraPaths.map(encodeProject)])];

// Auszublendende Sessions (Session-ID je Zeile, # = Kommentar)
function readIgnore() {
  const ignore = new Set();
  const f = join(scriptDir, "sessions-ignore.txt");
  if (existsSync(f)) {
    for (const l of readLines(f)) {
      const m = /^\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(l);
      if (m) ignore.add(m[1]);
    }
  }
  return ignore;
}

// Feste Handtitel: Zeile "Session-ID | Titel" ueberschreibt den automatischen Titel dauerhaft
function readTitles() {
  const titles = new Map();
  const f = join(scriptDir, "sessions-titles.txt");
  if (existsSync(f)) {
    for (const l of readLines(f)) {
      const m = /^\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s*\|\s*(.+?)\s*$/i.exec(l);
      if (m) titles.set(m[1], m[2].replace(/\|/g, "\\|"));
    }
  }
  return titles;
}

// Themen-Gruppen aus sessions-themen.txt, Reihenfolge = Prioritaet (erster Treffer gewinnt)
const categories = [];
for (const l of settingLines("sessions-themen.txt")) {
  // Trenner ist " | " mit Leerzeichen; das Suchmuster selbst darf "|" ohne Leerzeichen enthalten (A|B|C)
  const m = /^(.+?)\s+\|\s+(.+?)(?:\s+\|\s+(cs))?$/.exec(l);
  if (!m) continue;
  const [, name, rx, flag] = m;
  try {
    categories.push({ name, rx: [new RegExp(rx, flag === "cs" ? "" : "i")] });
  } catch {
    /* ungueltiger Ausdruck: Zeile ueberspringen */
  }
}
// ohne Themen: eine Tabelle „Sitzungen“, sonst Rest unter „Sonstiges“
const REST = categories.length ? "Sonstiges" : "Sitzungen";
const category = (d) => categories.find((c) => c.rx.some((r) => r.test(d)))?.name ?? REST;

const pad = (n) => String(n).padStart(2, "0");
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDateTime = (d) => `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
// "2026-11-19 14:05" bzw. "2026-11-19" als lokale Zeit
const parseLocal = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?$/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)) : new Date(0);
};

// --- bestehende Datei einlesen: Vorspann + Beschreibung/Erstelldatum/letzte Aktivitaet je Session-ID
function readExisting() {
  const preamble = [];
  const known = new Map();
  if (!existsSync(sessionsFile)) return { preamble, known };
  let inTable = false;
  for (const line of readLines(sessionsFile)) {
    if (!inTable) {
      if (/^\|\s*(Datum|Zuletzt aktiv)\s*\|/i.test(line) || /^## .+ \(\d+\)\s*$/.test(line)) {
        inTable = true;
        continue;
      }
      preamble.push(line);
      continue;
    }
    if (/^\|\s*-/.test(line)) continue;
    let last = null;
    let m = /^\|\s*(\d{4}-\d{2}-\d{2} \d{2}:\d{2})\s*\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*`([0-9a-f-]{36})`\s*\|\s*(.*?)\s*\|\s*$/i.exec(line);
    if (m) last = m[1];
    else {
      m = /^\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*`([0-9a-f-]{36})`\s*\|\s*(.*?)\s*\|\s*$/i.exec(line);
      if (m) m = [m[0], null, m[1], m[2], m[3]];
    }
    if (!m) continue;
    const [, , created, id, desc] = m;
    const k = known.get(id);
    if (k) {
      if (!k.desc.includes(desc)) k.desc += " / " + desc;
    } else known.set(id, { created, desc, last });
  }
  if (!existsSync(`${sessionsFile}.bak`)) copyFileSync(sessionsFile, `${sessionsFile}.bak`);
  while (preamble.length && preamble[preamble.length - 1].trim() === "") preamble.pop();
  return { preamble, known };
}

// --- erste Nutzernachricht + Startzeit aus einer jsonl (Fallback, falls kein Titel existiert)
function sessionInfo(path) {
  let first = null;
  let ts = null;
  const fd = openSync(path, "r");
  let text;
  try {
    const buf = Buffer.alloc(Math.min(statSync(path).size, 4 * 1024 * 1024));
    readSync(fd, buf, 0, buf.length, 0);
    text = buf.toString("utf8");
  } finally {
    closeSync(fd);
  }
  const lines = text.split("\n").slice(0, 400);
  for (const l of lines) {
    if (!ts) {
      const t = /"timestamp":"([^"]+)"/.exec(l);
      if (t) ts = t[1];
    }
    if (!l.includes('"type":"user"') || l.includes('"isMeta":true')) continue;
    let o;
    try {
      o = JSON.parse(l);
    } catch {
      continue;
    }
    let c = o?.message?.content;
    if (typeof c !== "string") c = Array.isArray(c) ? c.filter((x) => x?.type === "text").map((x) => x.text).join(" ") : "";
    if (!c.trim()) continue;
    const cmd = /<command-name>\s*(\/[^<\s]+)/.exec(c);
    if (cmd) {
      first = "`" + cmd[1] + "` (trivial)";
      break;
    }
    if (/^\s*</.test(c)) continue;
    first = c.replace(/\s+/g, " ").trim().replace(/\|/g, "\\|");
    break;
  }
  return { first, ts };
}

// --- von Claude Code erzeugter Sitzungstitel ("aiTitle"); steht wiederholt in der jsonl, das Dateiende reicht
function aiTitle(path) {
  const size = statSync(path).size;
  const len = Math.min(size, 524288);
  const buf = Buffer.alloc(len);
  const fd = openSync(path, "r");
  try {
    readSync(fd, buf, 0, len, size - len);
  } finally {
    closeSync(fd);
  }
  const ms = [...buf.toString("utf8").matchAll(/"aiTitle":"((?:[^"\\]|\\.)*)"/g)];
  for (let i = ms.length - 1; i >= 0; i--) {
    let v = ms[i][1];
    if (!v.trim()) continue;
    try {
      v = JSON.parse(`"${v}"`);
    } catch {
      /* roh lassen */
    }
    return v.trim().replace(/\|/g, "\\|");
  }
  return null;
}

// --- Wikilink-Beschreibungen kurz halten (idempotent): Anzeigetext gekuerzt, Zusatztext nach Gedankenstrich entfaellt,
//     bei mehreren Links (fortgesetzte Session) nur der neueste. Freitext/Titel bleiben unveraendert.
function short(d) {
  if (!d.includes("[[")) return d;
  d = d.replace(/\[\[([^\]|\\]+)\]\]/g, (_m, t) => {
    let s = t.replace(/\s*\(Session-Direktarbeit\)/gi, "");
    if (s.length > 40) s = s.slice(0, 39).trimEnd() + ELLIPSIS;
    return "[[" + t + "\\|" + s + "]]";
  });
  const all = d.match(/\[\[.*?\]\]/g) ?? [];
  if (all.length > 1) return all[all.length - 1];
  return d.replace(new RegExp("\\s+" + EMDASH + "\\s+.*$"), "");
}

const CODEX = "Codex: ";
const PI = "pi: ";
const AGY = "Antigravity: ";
const PREFIXES = [CODEX, PI, AGY];
const stripPrefix = (d) => {
  for (const p of PREFIXES) if (d.startsWith(p)) return d.slice(p.length);
  return d;
};
// Startordner, die zum Wiki gehoeren (Codex speichert den absoluten Pfad)
const vaultCwds = new Set([vault, ...extraPaths].map((p) => p.replace(/[\\/]+$/, "").toLowerCase()));
const inVault = (cwd) => typeof cwd === "string" && vaultCwds.has(cwd.replace(/[\\/]+$/, "").toLowerCase());

function main() {
  const dirs = configDirs().flatMap((b) => projNames.map((n) => join(b, "projects", n))).filter(isDir);
  const cdirs = codexDirs();
  const pdirs = piDirs();
  const agyConvs = agyConversations();
  if (dirs.length === 0 && cdirs.length === 0 && pdirs.length === 0 && agyConvs.length === 0) return;
  const ignore = readIgnore();
  const titles = readTitles();
  const { preamble, known } = readExisting();

  // Liegt dieselbe Session in mehreren Ordnern (kopierte Konfiguration), zaehlt die zuletzt geaenderte Datei
  const newest = new Map();
  for (const d of dirs) {
    for (const name of readdirSync(d)) {
      if (!name.endsWith(".jsonl")) continue;
      const id = name.slice(0, -6);
      if (!UUID.test(id)) continue;
      const full = join(d, name);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (!st.isFile()) continue;
      const prev = newest.get(id);
      if (!prev || st.mtimeMs > prev.st.mtimeMs) newest.set(id, { full, st });
    }
  }

  // Codex-Sitzungen mit Startordner im Vault; nicht-interaktive Laeufe (codex exec) zaehlen nicht
  for (const cd of cdirs) {
    const ctitles = codexTitles(cd);
    for (const full of codexFiles(join(cd, "sessions"))) {
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      const { meta, first } = codexInfo(full);
      const id = meta?.id;
      if (!id || !UUID.test(id) || !inVault(meta.cwd)) continue;
      if (meta.originator === "codex_exec" || meta.source === "exec") continue;
      const prev = newest.get(id);
      if (!prev || st.mtimeMs > prev.st.mtimeMs) newest.set(id, { full, st, ext: { prefix: CODEX, title: ctitles.get(id) ?? null, first, ts: meta.timestamp } });
    }
  }

  // pi-Sitzungen mit Startordner im Vault (Fortsetzen: pi --session <id>)
  for (const pd of pdirs) {
    for (const full of piFiles(join(pd, "sessions"))) {
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      const { meta, name, first } = piInfo(full);
      const id = meta?.id;
      if (!id || !UUID.test(id) || !inVault(meta.cwd)) continue;
      const prev = newest.get(id);
      if (!prev || st.mtimeMs > prev.st.mtimeMs) newest.set(id, { full, st, ext: { prefix: PI, title: name, first, ts: meta.timestamp } });
    }
  }

  // Antigravity-Gespräche mit Arbeitsordner im Vault (Fortsetzen: agy --conversation <id>); Unter-Agenten zählen nicht
  for (const c of agyConvs) {
    if (!c.id || !UUID.test(c.id) || Number(c.depth) > 0) continue;
    let ws = [];
    try {
      ws = JSON.parse(c.ws ?? "[]").map(fromFileUri);
    } catch {
      ws = [];
    }
    if (!ws.some(inVault)) continue;
    const last = agyTime(c.last);
    if (Number.isNaN(+last)) continue;
    const title = String(c.title ?? "").trim() || null;
    const first = String(c.preview ?? "").replace(/\s+/g, " ").trim() || null;
    const esc = (t) => (t ? t.replace(/\|/g, "\\|") : t);
    newest.set(c.id, { full: null, st: { mtime: last, mtimeMs: +last, birthtime: last }, ext: { prefix: AGY, title: esc(title), first: esc(first), ts: null } });
  }

  const rows = [];
  for (const [id, { full, st, ext }] of newest) {
    if (ignore.has(id)) continue;
    let created;
    let desc;
    const k = known.get(id);
    if (ext) {
      // Codex, pi, Antigravity: Titel des Werkzeugs, sonst erste Nutzernachricht; Präfix kennzeichnet das Werkzeug
      const auto = ext.title ?? (ext.first && ext.first.length > 80 ? ext.first.slice(0, 79).trimEnd() + ELLIPSIS : ext.first);
      if (k) {
        created = k.created;
        desc = stripPrefix(k.desc);
        if (!desc.includes("[[")) desc = auto ?? desc;
      } else {
        if (!auto) continue; // Sitzung ohne Nutzernachricht
        const t0 = ext.ts ? new Date(ext.ts) : null;
        created = fmtDate(t0 && !Number.isNaN(+t0) ? t0 : st.birthtime);
        desc = auto;
      }
      if (titles.has(id)) desc = titles.get(id);
      rows.push({ last: st.mtime, created, id, desc: ext.prefix + short(desc) });
      continue;
    }
    if (k) {
      created = k.created;
      desc = k.desc;
      // Handgepflegte Beschreibungen (mit [[Wiki-Link]]) bleiben; alle anderen folgen dem automatischen Titel
      if (!desc.includes("[[")) desc = aiTitle(full) ?? desc;
    } else {
      const info = sessionInfo(full);
      if (!info.first) continue; // leere Bridge-/Stub-Sessions ohne Nutzernachricht
      const t0 = info.ts ? new Date(info.ts) : null;
      created = fmtDate(t0 && !Number.isNaN(+t0) ? t0 : st.birthtime);
      desc = info.first;
      const t = aiTitle(full);
      if (t) desc = t;
      else if (desc.length > 80) desc = desc.slice(0, 79).trimEnd() + ELLIPSIS;
      if (st.size < 2048 && !/trivial/i.test(desc)) desc += " (trivial)";
    }
    if (titles.has(id)) desc = titles.get(id); // feste Handtitel haben Vorrang
    rows.push({ last: st.mtime, created, id, desc: short(desc) });
  }
  // Sessions, die nur noch in der Tabelle stehen (jsonl geloescht oder auf einem anderen Rechner): behalten,
  // mit der letzten Aktivitaet aus der Tabelle
  for (const [id, k] of known) {
    if (ignore.has(id) || newest.has(id)) continue;
    rows.push({ last: parseLocal(k.last ?? k.created), created: k.created, id, desc: short(k.desc) });
  }

  const out = [...preamble];
  for (const r of rows) r.cat = category(r.desc);
  for (const cat of [...new Set([...categories.map((c) => c.name), REST])]) {
    const sel = rows
      .filter((r) => r.cat === cat)
      .sort((a, b) => +a.last - +b.last || a.created.localeCompare(b.created) || a.id.localeCompare(b.id));
    if (sel.length === 0) continue;
    out.push("", `## ${cat} (${sel.length})`, "", "| Zuletzt aktiv | Erstellt | Session-ID | Beschreibung |", "| --- | --- | --- | --- |");
    for (const r of sel) out.push(`| ${fmtDateTime(r.last)} | ${r.created} | \`${r.id}\` | ${r.desc} |`);
  }
  const tmp = `${sessionsFile}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, out.join("\n") + "\n", "utf8");
    renameSync(tmp, sessionsFile);
  } finally {
    // Verwaiste Temp-Datei entfernen, falls renameSync (z. B. durch parallele Hooks/Obsidian) scheitert
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {}
  }
}

try {
  main();
} catch {
  // Hook darf eine Session nie blockieren
}
process.exit(0);
