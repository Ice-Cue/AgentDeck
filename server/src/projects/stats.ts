// Codezeilen eines Projekts zählen: je Sprache Code-, Kommentar- und Leerzeilen.
// Bewusst kein vollständiger Parser: Zeilen- und Blockkommentare und einfache Zeichenketten
// werden erkannt, das reicht für eine Übersicht (Abweichung zu cloc im Promillebereich).
// Dateiliste aus `git ls-files` (beachtet .gitignore), ohne git aus dem Ordner mit festen Ausnahmen.
import { execFile } from "node:child_process";
import { lstat, readdir, readFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { t } from "../../../shared/src/i18n.ts";
import type { LineCount, LineStats } from "../../../shared/src/projects.ts";

export type LangCategory = "code" | "daten" | "text";

interface Lang {
  name: string;
  category: LangCategory;
  line: string[]; // Zeilenkommentar
  block: [string, string][]; // Blockkommentar
  strings: string[]; // Zeichenketten-Begrenzer ("""/''' und ` dürfen über Zeilen gehen)
  docstring?: boolean; // Python: """ am Zeilenanfang = Kommentar
}

const C_LIKE = { line: ["//"], block: [["/*", "*/"]] as [string, string][], strings: ['"', "'", "`"] };
const HASH = { line: ["#"], block: [] as [string, string][], strings: ['"', "'"] };
const XML = { line: [], block: [["<!--", "-->"]] as [string, string][], strings: [] };
const NONE = { line: [], block: [] as [string, string][], strings: [] };

const LANGS: Record<string, Lang> = {};
const def = (exts: string[], l: Lang) => {
  for (const e of exts) LANGS[e] = l;
};
def(["ts", "mts", "cts"], { name: "TypeScript", category: "code", ...C_LIKE });
def(["tsx"], { name: "TSX", category: "code", ...C_LIKE });
def(["js", "mjs", "cjs"], { name: "JavaScript", category: "code", ...C_LIKE });
def(["jsx"], { name: "JSX", category: "code", ...C_LIKE });
def(["java"], { name: "Java", category: "code", ...C_LIKE });
def(["kt", "kts"], { name: "Kotlin", category: "code", ...C_LIKE });
def(["c", "h"], { name: "C", category: "code", ...C_LIKE });
def(["cpp", "cc", "cxx", "hpp", "hh", "hxx", "ino"], { name: "C++", category: "code", ...C_LIKE });
def(["cs"], { name: "C#", category: "code", ...C_LIKE });
def(["go"], { name: "Go", category: "code", ...C_LIKE });
def(["rs"], { name: "Rust", category: "code", ...C_LIKE, strings: ['"'] });
def(["swift"], { name: "Swift", category: "code", ...C_LIKE });
def(["dart"], { name: "Dart", category: "code", ...C_LIKE });
def(["glsl", "vert", "frag", "wgsl"], { name: "Shader", category: "code", ...C_LIKE });
def(["php"], { name: "PHP", category: "code", ...C_LIKE, line: ["//", "#"] });
def(["scss", "less"], { name: "SCSS/Less", category: "code", ...C_LIKE, strings: ['"', "'"] });
def(["css"], { name: "CSS", category: "code", line: [], block: [["/*", "*/"]], strings: ['"', "'"] });
def(["vue", "svelte"], { name: "Vue/Svelte", category: "code", line: ["//"], block: [["<!--", "-->"], ["/*", "*/"]], strings: ['"', "'", "`"] });
def(["html", "htm"], { name: "HTML", category: "code", ...XML });
def(["py", "pyw"], { name: "Python", category: "code", line: ["#"], block: [], strings: ['"""', "'''", '"', "'"], docstring: true });
def(["sh", "bash", "zsh"], { name: "Shell", category: "code", ...HASH });
def(["ps1", "psm1"], { name: "PowerShell", category: "code", line: ["#"], block: [["<#", "#>"]], strings: ['"', "'"] });
def(["bat", "cmd"], { name: "Batch", category: "code", line: ["REM ", "rem ", "::"], block: [], strings: [] });
def(["rb"], { name: "Ruby", category: "code", ...HASH });
def(["pl", "pm"], { name: "Perl", category: "code", ...HASH });
def(["r"], { name: "R", category: "code", ...HASH });
def(["lua"], { name: "Lua", category: "code", line: ["--"], block: [["--[[", "]]"]], strings: ['"', "'"] });
def(["sql"], { name: "SQL", category: "code", line: ["--"], block: [["/*", "*/"]], strings: ["'", '"'] });
def(["vb", "vbs", "bas"], { name: "Visual Basic", category: "code", line: ["'", "REM ", "rem "], block: [], strings: ['"'] });
def(["yaml", "yml"], { name: "YAML", category: "daten", ...HASH });
def(["toml"], { name: "TOML", category: "daten", ...HASH });
def(["ini", "cfg", "conf"], { name: "Konfiguration", category: "daten", line: ["#", ";"], block: [], strings: [] });
def(["json", "jsonc", "json5"], { name: "JSON", category: "daten", ...C_LIKE, strings: ['"'] });
def(["xml", "xsd", "xaml", "plist"], { name: "XML", category: "daten", ...XML });
def(["svg"], { name: "SVG", category: "daten", ...XML });
def(["csv", "tsv"], { name: "CSV", category: "daten", ...NONE });
def(["md", "markdown", "mdx"], { name: "Markdown", category: "text", ...XML });
def(["txt", "rst"], { name: "Text", category: "text", ...NONE });

const BY_NAME: Record<string, Lang> = {
  Dockerfile: { name: "Dockerfile", category: "code", ...HASH },
  Makefile: { name: "Makefile", category: "code", ...HASH },
  "CMakeLists.txt": { name: "CMake", category: "code", ...HASH },
};

// generierte Dateien zählen nicht mit (werden als übersprungen geführt)
const GENERATED = new Set(["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "composer.lock", "Cargo.lock", "poetry.lock", "Gemfile.lock", "bun.lockb"]);
const isGenerated = (name: string) => GENERATED.has(name) || /\.min\.(js|css)$/.test(name) || /\.map$/.test(name);

// ohne git ausgelassene Ordner
const SKIP_DIRS = new Set([".git", "node_modules", "dist", "build", "out", "vendor", ".venv", "venv", "__pycache__", ".next", ".cache", "target", ".deck-anhaenge", ".deck-papierkorb"]);

const MAX_FILES = 20_000;
const MAX_BYTES = 2 * 1024 * 1024;
const TIME_LIMIT_MS = 15_000;

export function langOf(path: string): Lang | null {
  const base = basename(path);
  if (BY_NAME[base]) return BY_NAME[base]!;
  if (base.startsWith("Dockerfile.")) return BY_NAME.Dockerfile!;
  const ext = extname(base).slice(1).toLowerCase();
  return LANGS[ext] ?? null;
}

// Zählt die Zeilen eines Textes nach den Regeln einer Sprache.
export function countLines(text: string, lang: Lang): Omit<LineCount, "files"> {
  const lines = text.split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  let code = 0;
  let comment = 0;
  let blank = 0;
  let inBlock: string | null = null; // erwartetes Ende des offenen Blockkommentars
  let inString: string | null = null; // offener Zeichenketten-Begrenzer
  // längere Begrenzer zuerst prüfen (""" vor ")
  const strings = [...lang.strings].sort((a, b) => b.length - a.length);

  for (const line of lines) {
    if (!inBlock && !inString && line.trim() === "") {
      blank++;
      continue;
    }
    let hasCode = false;
    let hasComment = false;
    let i = 0;
    scan: while (i < line.length) {
      if (inBlock) {
        hasComment = true;
        if (line.startsWith(inBlock, i)) {
          i += inBlock.length;
          inBlock = null;
        } else i++;
        continue;
      }
      if (inString) {
        hasCode = true;
        if (line[i] === "\\" && inString.length === 1) i += 2;
        else if (line.startsWith(inString, i)) {
          i += inString.length;
          inString = null;
        } else i++;
        continue;
      }
      const ch = line[i]!;
      if (ch === " " || ch === "\t") {
        i++;
        continue;
      }
      // Blockkommentare zuerst (Lua --[[ vor --, PowerShell <# vor #)
      for (const [open, close] of lang.block) {
        if (line.startsWith(open, i)) {
          inBlock = close;
          hasComment = true;
          i += open.length;
          continue scan;
        }
      }
      for (const lc of lang.line) {
        if (line.startsWith(lc, i)) {
          hasComment = true;
          break scan;
        }
      }
      for (const s of strings) {
        if (line.startsWith(s, i)) {
          // Python-Docstring: """ als erstes Zeichen der Anweisung gilt als Kommentar
          if (lang.docstring && s.length === 3 && !hasCode) {
            inBlock = s;
            hasComment = true;
          } else {
            inString = s;
            hasCode = true;
          }
          i += s.length;
          continue scan;
        }
      }
      hasCode = true;
      i++;
    }
    // einfache Zeichenketten enden spätestens am Zeilenende
    if (inString && inString.length === 1 && inString !== "`") inString = null;
    if (hasCode) code++;
    else if (hasComment || inBlock) comment++;
    else if (inString) code++;
    else blank++;
  }
  return { code, comment, blank };
}

function gitFiles(dir: string): Promise<string[] | null> {
  return new Promise((resolve) => {
    execFile(
      "git",
      ["-C", dir, "--no-optional-locks", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
      { timeout: 15_000, maxBuffer: 64 * 1024 * 1024 },
      (err, stdout) => resolve(err ? null : stdout.split("\0").filter(Boolean)),
    );
  });
}

async function walk(dir: string, deadline: number): Promise<{ files: string[]; truncated: boolean }> {
  const files: string[] = [];
  const stack = [""];
  while (stack.length) {
    if (files.length >= MAX_FILES || Date.now() > deadline) return { files, truncated: true };
    const rel = stack.pop()!;
    const entries = await readdir(join(dir, rel), { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) stack.push(p);
      } else if (e.isFile()) files.push(p);
    }
  }
  return { files, truncated: false };
}

interface CacheEntry {
  signature: string;
  stats: LineStats;
}
const cache = new Map<string, CacheEntry>();

export async function projectLineStats(dir: string, isGit: boolean): Promise<LineStats> {
  const started = Date.now();
  const deadline = started + TIME_LIMIT_MS;
  let truncated = false;
  let list = isGit ? await gitFiles(dir) : null;
  const source: LineStats["source"] = list ? "git" : "ordner";
  if (!list) {
    const w = await walk(dir, deadline);
    list = w.files;
    truncated = w.truncated;
  }
  if (list.length > MAX_FILES) {
    list = list.slice(0, MAX_FILES);
    truncated = true;
  }

  // Größe und Änderungszeit aller Dateien (auch als Kennung für den Zwischenspeicher)
  const metas: { rel: string; size: number }[] = [];
  let sig = 0;
  for (let i = 0; i < list.length; i += 64) {
    const chunk = list.slice(i, i + 64);
    const sts = await Promise.all(chunk.map((rel) => lstat(join(dir, rel)).catch(() => null)));
    sts.forEach((st, k) => {
      if (!st || !st.isFile()) return; // gelöscht, Symlink, Submodul
      metas.push({ rel: chunk[k]!, size: st.size });
      sig = (sig * 31 + st.size + Math.round(st.mtimeMs)) % 2 ** 48;
    });
  }
  const signature = `${source}:${metas.length}:${sig}:${truncated}`;
  const hit = cache.get(dir);
  if (hit && hit.signature === signature) return localized(hit.stats);

  const per = new Map<string, LineCount & { name: string; category: LangCategory }>();
  let bytes = 0;
  let skipped = 0;
  let files = 0;
  for (const m of metas) {
    if (Date.now() > deadline) {
      truncated = true;
      break;
    }
    files++;
    bytes += m.size;
    const lang = langOf(m.rel);
    if (!lang) continue;
    if (m.size > MAX_BYTES || isGenerated(basename(m.rel))) {
      skipped++;
      continue;
    }
    const buf = await readFile(join(dir, m.rel)).catch(() => null);
    if (!buf) continue;
    if (buf.subarray(0, 8000).includes(0)) {
      skipped++;
      continue;
    }
    const c = countLines(buf.toString("utf8"), lang);
    const row = per.get(lang.name) ?? { name: lang.name, category: lang.category, files: 0, code: 0, comment: 0, blank: 0 };
    row.files++;
    row.code += c.code;
    row.comment += c.comment;
    row.blank += c.blank;
    per.set(lang.name, row);
  }

  const languages = [...per.values()].sort((a, b) => b.code - a.code || a.name.localeCompare(b.name));
  const totals: LineCount = { files: 0, code: 0, comment: 0, blank: 0 };
  for (const l of languages) {
    if (l.category !== "code") continue;
    totals.files += l.files;
    totals.code += l.code;
    totals.comment += l.comment;
    totals.blank += l.blank;
  }
  const stats: LineStats = { languages, totals, files, bytes, skipped, truncated, source, durationMs: Date.now() - started };
  if (cache.size > 50) cache.clear();
  cache.set(dir, { signature, stats });
  return localized(stats);
}

// Sprachnamen sind meist Produktnamen; nur deutsche Sammelnamen bei der Ausgabe übersetzen (Zwischenspeicher bleibt deutsch)
function localized(s: LineStats): LineStats {
  return { ...s, languages: s.languages.map((l) => (l.name === "Konfiguration" ? { ...l, name: t("Konfiguration") } : l)) };
}
