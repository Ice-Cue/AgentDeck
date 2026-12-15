// Stop-Hook fuer KI-Sitzungen in Projekten: Wurde in dieser Sitzung im Projekt committet, die Wiki-Seite
// des Projekts seitdem aber nicht geaendert, erinnert der Hook Claude einmal je Commit-Stand daran,
// das Wiki nachzuziehen (oder kurz zu sagen, warum es noch nicht dran ist).
// Laeuft unter Windows und Linux (Node 22+). Eingetragen von AgentDeck (Einstellung ai.wikiReminder)
// bzw. von Hand in der settings.json eines Profils:
//   "hooks": { "Stop": [ { "hooks": [ { "type": "command", "command": "node <vault>/.claude/scripts/wiki-reminder.mjs" } ] } ] }
// Wiki-Seite des Projekts: Feld "wikiPage" in <projekt>/.agentdeck.json, sonst der erste Verweis auf
// wiki/<ordner>/<seite>.md bzw. "Wiki-Seite: [[Name]]" in CLAUDE.md/AGENTS.md, sonst eine Seite mit dem Ordnernamen.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const vault = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const done = () => process.exit(0);

const git = (cwd, args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10000 }).trim();
const inside = (child, parent) => {
  const r = relative(parent, child);
  return r === "" || (!r.startsWith("..") && !isAbsolute(r));
};
const mtime = (p) => {
  try {
    return statSync(p).mtimeMs;
  } catch {
    return 0;
  }
};

// Alle Wiki-Seiten (Name ohne .md, kleingeschrieben → Pfad); nur bei Bedarf eingelesen
let pageIndex;
function findPage(name) {
  if (!pageIndex) {
    pageIndex = new Map();
    const walk = (dir, depth) => {
      if (depth > 4) return;
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (e.name.startsWith(".")) continue;
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p, depth + 1);
        else if (e.name.endsWith(".md")) {
          const k = e.name.slice(0, -3).toLowerCase();
          if (!pageIndex.has(k)) pageIndex.set(k, p);
        }
      }
    };
    walk(join(vault, "wiki"), 0);
  }
  return pageIndex.get(name.toLowerCase()) ?? null;
}

function wikiPageFor(repo) {
  try {
    const cfg = JSON.parse(readFileSync(join(repo, ".agentdeck.json"), "utf8"));
    if (typeof cfg.wikiPage === "string" && cfg.wikiPage.trim()) {
      const v = cfg.wikiPage.trim().replace(/^\[\[|\]\]$/g, "");
      const direct = resolve(vault, v);
      if (v.endsWith(".md") && inside(direct, vault) && existsSync(direct)) return direct;
      return findPage(basename(v).replace(/\.md$/, ""));
    }
  } catch {
    /* keine oder ungueltige .agentdeck.json */
  }
  for (const f of ["CLAUDE.md", "AGENTS.md"]) {
    let text;
    try {
      text = readFileSync(join(repo, f), "utf8");
    } catch {
      continue;
    }
    const path = /wiki[/\\]([^`\n\r"'|\]]+?\.md)/.exec(text);
    if (path) {
      const p = resolve(vault, "wiki", path[1].replace(/\\/g, "/"));
      if (inside(p, vault) && existsSync(p)) return p;
    }
    const link = /Wiki(?:-Seite)?:?\s*`?\[\[([^\]|#]+)/i.exec(text);
    if (link) {
      const p = findPage(link[1].trim());
      if (p) return p;
    }
  }
  return findPage(basename(repo));
}

// Beginn der Sitzung: erster Zeitstempel im Transkript, sonst Anlagezeit der Datei
function sessionStart(transcript) {
  if (!transcript) return null;
  try {
    const head = readFileSync(transcript, { encoding: "utf8" }).slice(0, 200000);
    const m = /"timestamp":"([^"]+)"/.exec(head);
    if (m) {
      const t = Date.parse(m[1]);
      if (!Number.isNaN(t)) return t;
    }
    return statSync(transcript).birthtimeMs || null;
  } catch {
    return null;
  }
}

function main(input) {
  if (input.stop_hook_active) return; // schon einmal erinnert, Claude arbeitet daran
  const cwd = input.cwd ? resolve(input.cwd) : process.cwd();
  if (inside(cwd, vault)) return; // Wiki-Sitzung selbst
  let repo;
  try {
    repo = resolve(git(cwd, ["rev-parse", "--show-toplevel"]));
  } catch {
    return; // kein git-Projekt
  }
  if (inside(vault, repo) || inside(repo, vault)) return;
  const start = sessionStart(input.transcript_path);
  if (!start) return;

  // Commits dieser Sitzung (Zeit des Commits, nicht des Autors)
  let log;
  try {
    log = git(repo, ["log", `--since=${new Date(start - 60000).toISOString()}`, "--format=%H%x09%ct%x09%s", "-n", "50"]);
  } catch {
    return;
  }
  const commits = log
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [hash, ct, ...s] = l.split("\t");
      return { hash, time: Number(ct) * 1000, subject: s.join("\t") };
    })
    .filter((c) => c.time >= start - 60000);
  if (commits.length === 0) return;
  const head = commits[0];

  const page = wikiPageFor(repo);
  if (page && mtime(page) >= head.time) return; // Wiki-Seite nach dem letzten Commit geaendert

  // je Sitzung und Commit-Stand nur einmal erinnern
  const stateDir = join(tmpdir(), "agentdeck-wiki-reminder");
  const stateFile = join(stateDir, String(input.session_id ?? "ohne-id").replace(/[^A-Za-z0-9-]/g, "_"));
  try {
    if (readFileSync(stateFile, "utf8").trim() === head.hash) return;
  } catch {
    /* noch nicht erinnert */
  }
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(stateFile, head.hash);

  const name = basename(repo);
  const pageText = page ? `Die Wiki-Seite ${relative(vault, page).split(sep).join("/")} ist seitdem nicht geändert.` : "Für das Projekt ist keine Wiki-Seite verknüpft (Feld wikiPage in .agentdeck.json oder „Wiki-Seite:“ in CLAUDE.md).";
  const list = commits
    .slice(0, 5)
    .map((c) => `„${c.subject}“`)
    .join(", ");
  const reason =
    `Wiki-Erinnerung (Hook): In dieser Sitzung wurde im Projekt ${name} committet (${commits.length} Commit(s): ${list}${commits.length > 5 ? ", …" : ""}). ${pageText} ` +
    `Ist die Arbeit abgeschlossen (Funktion fertig, Fehler behoben, Deploy, Entscheidung), zieh das Wiki jetzt nach: zuerst ${join(vault, "CLAUDE.md")} lesen und dessen Ingest-Regeln befolgen, danach im Wiki committen. ` +
    `Wartet die Arbeit noch auf eine Abnahme bzw. ein OK des Nutzers oder war es nur eine Kleinigkeit, ändere nichts und sag in einem Satz, dass das Wiki später nachgezogen wird. Diese Erinnerung kommt je Commit-Stand nur einmal.`;
  process.stdout.write(JSON.stringify({ decision: "block", reason }) + "\n");
}

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => (raw += d));
process.stdin.on("end", () => {
  try {
    main(JSON.parse(raw || "{}"));
  } catch {
    // Hook darf eine Sitzung nie blockieren
  }
  done();
});
