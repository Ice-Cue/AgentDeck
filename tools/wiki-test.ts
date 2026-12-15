// Test der Wiki-Vorlage: node --test tools/wiki-test.ts (Linux; braucht git und node)
// Prüft: leerer Vault → fertiges Wiki; vorhandenes Wiki bleibt byte-gleich; höchstens einmal je Installation;
// die Hook-Skripte der Vorlage erzeugen sessions.md und die Todo-Meldung.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ensureWikiScaffold } from "../server/src/wiki/scaffold.ts";

const tmp = mkdtempSync(join(tmpdir(), "wiki-test-"));
test.after(() => rmSync(tmp, { recursive: true, force: true }));
const log = () => {};
// Neuinstallation: diese Datei legen install.sh / Docker-Startskript an
const fresh = (dir: string, name = "Testwiki") => {
  mkdirSync(dir, { recursive: true });
  const f = join(dir, "wiki-vorlage.neu");
  writeFileSync(f, name + "\n");
  return f;
};

// Prüfsumme über alle Dateien eines Ordners (Pfad + Inhalt), für „unverändert“
function treeHash(dir: string): string {
  const h = createHash("sha256");
  const walk = (d: string) => {
    for (const n of readdirSync(d).sort()) {
      const p = join(d, n);
      const st = lstatSync(p);
      h.update(p.slice(dir.length) + "\0");
      if (st.isDirectory()) walk(p);
      else if (st.isSymbolicLink()) h.update("->" + readlinkSync(p));
      else h.update(readFileSync(p));
    }
  };
  walk(dir);
  return h.digest("hex");
}

test("leerer Vault: Vorlage wird vollständig angelegt", async () => {
  const vault = join(tmp, "a", "vault");
  const marker = join(tmp, "a", "marker");
  const freshFile = fresh(join(tmp, "a"));
  const r = await ensureWikiScaffold({ vault, markerFile: marker, freshFile, memoryDir: join(vault, ".claude-gedaechtnis"), log });
  assert.equal(r, "angelegt");
  for (const f of ["CLAUDE.md", "index.md", "log.md", "Todo.md", "sessions.md", "Wiki-Übersicht.base", ".gitignore", ".obsidian/app.json",
    ".claude/settings.json", ".claude/wiki.json", ".claude/scripts/update-sessions.mjs", ".claude/scripts/todo-reminder.mjs",
    ".claude/scripts/wiki-reminder.mjs", ".claude/scripts/sessions-themen.txt", ".claude-gedaechtnis/MEMORY.md"]) {
    assert.ok(existsSync(join(vault, f)), `${f} fehlt`);
  }
  for (const d of ["raw/assets", "wiki/sources", "wiki/entities", "wiki/concepts", "log"]) assert.ok(statSync(join(vault, d)).isDirectory(), `${d} fehlt`);
  assert.ok(!existsSync(join(vault, "AGENTS.md")), "AGENTS.md darf nicht angelegt werden (Issue #3)");
  const claude = readFileSync(join(vault, "CLAUDE.md"), "utf8");
  assert.match(claude, /^# Testwiki — Schema/);
  for (const f of ["CLAUDE.md", "log.md", "Todo.md", "sessions.md"]) assert.ok(!readFileSync(join(vault, f), "utf8").includes("{{"), `Platzhalter in ${f}`);
  assert.equal(JSON.parse(readFileSync(join(vault, ".claude", "wiki.json"), "utf8")).name, "Testwiki");
  const commits = execFileSync("git", ["-C", vault, "rev-list", "--count", "HEAD"], { encoding: "utf8" }).trim();
  assert.equal(commits, "1");
  assert.equal(execFileSync("git", ["-C", vault, "status", "--porcelain"], { encoding: "utf8" }).trim(), "");
  assert.ok(existsSync(marker));
  assert.ok(!existsSync(freshFile), "Neuinstallations-Merkdatei nicht entfernt");

  // Zweiter Start: nichts ändert sich
  const before = treeHash(vault);
  assert.equal(await ensureWikiScaffold({ vault, markerFile: marker, freshFile: fresh(join(tmp, "a")), memoryDir: null, log }), "vorhanden");
  assert.equal(treeHash(vault), before);
});

test("vorhandenes Wiki bleibt byte-gleich, auch mit anderem Namen und nach Leeren", async () => {
  const vault = join(tmp, "b", "vault");
  const marker = join(tmp, "b", "marker");
  mkdirSync(vault, { recursive: true });
  writeFileSync(join(vault, "meine-notiz.md"), "# Meins\n");
  const before = treeHash(vault);
  assert.equal(await ensureWikiScaffold({ vault, markerFile: marker, freshFile: fresh(join(tmp, "b")), memoryDir: null, log }), "vorhanden");
  assert.equal(treeHash(vault), before);
  assert.ok(existsSync(marker), "Merkdatei fehlt");
  // Vault erscheint später leer (Disk nicht eingehängt): trotzdem nichts anlegen
  rmSync(join(vault, "meine-notiz.md"));
  assert.equal(await ensureWikiScaffold({ vault, markerFile: marker, freshFile: fresh(join(tmp, "b")), memoryDir: null, log }), "vorhanden");
  assert.deepEqual(readdirSync(vault), []);
});

test("Hook-Skripte der Vorlage: sessions.md und Todo-Meldung", async () => {
  const vault = join(tmp, "c", "vault");
  await ensureWikiScaffold({ vault, markerFile: join(tmp, "c", "marker"), freshFile: fresh(join(tmp, "c")), memoryDir: null, log });
  // künstliche Claude-Sitzung für diesen Vault
  const home = join(tmp, "c", "home");
  const proj = join(home, ".claude", "projects", vault.replace(/[^A-Za-z0-9]/g, "-"));
  mkdirSync(proj, { recursive: true });
  const id = "11111111-2222-3333-4444-555555555555";
  const lines = [
    { type: "user", timestamp: "2026-12-01T10:00:00Z", message: { role: "user", content: "Hallo Wiki, lies die erste Quelle ein" } },
    { type: "summary", aiTitle: "Erste Quelle einlesen" },
  ];
  writeFileSync(join(proj, `${id}.jsonl`), lines.map((l) => JSON.stringify(l)).join("\n") + "\n" + "x".repeat(3000) + "\n");
  const env = { ...process.env, HOME: home, CLAUDE_CONFIG_DIR: "", CODEX_HOME: "" };
  const run = (script: string) => execFileSync(process.execPath, [join(vault, ".claude", "scripts", script)], { env, encoding: "utf8" });

  run("update-sessions.mjs");
  let s = readFileSync(join(vault, "sessions.md"), "utf8");
  assert.match(s, /## Sitzungen \(1\)/);
  assert.ok(s.includes(id) && s.includes("Erste Quelle einlesen"), s);
  assert.ok(s.startsWith("# Sessions"), "Vorspann verloren");

  // Themengruppe aus sessions-themen.txt
  // Suchmuster mit Alternativen (A|B), dieselbe Gruppe in zwei Zeilen, eine Zeile mit "cs"
  writeFileSync(join(vault, ".claude", "scripts", "sessions-themen.txt"), "Server | Docker|Backup\nWiki-Arbeit | NIE | cs\nWiki-Arbeit | Notiz|Quelle|Ingest\n");
  run("update-sessions.mjs");
  s = readFileSync(join(vault, "sessions.md"), "utf8");
  assert.match(s, /## Wiki-Arbeit \(1\)/);
  assert.ok(!s.includes("## Server"), s);
  assert.ok(!s.includes("## Sitzungen"), s);

  const out = run("todo-reminder.mjs");
  assert.match(out, /^Todo\.md \(Testwiki\): 0 offene Fragen, 1 offene Punkte/);
});

test("sessions.md: pi- und Antigravity-Sitzungen", async () => {
  const vault = join(tmp, "p", "vault");
  await ensureWikiScaffold({ vault, markerFile: join(tmp, "p", "marker"), freshFile: fresh(join(tmp, "p")), memoryDir: null, log });
  const home = join(tmp, "p", "home");
  mkdirSync(home, { recursive: true });
  // pi: Profil-Ordner mit einer Sitzung im Vault (Name per session_info, davor ein Befehl, der kein Titel sein soll)
  const piDir = join(tmp, "p", "pi-profil");
  const piId = "01a27147-cdec-732f-9bb2-8ae6dd3437a6";
  const sess = join(piDir, "sessions", "--vault--");
  mkdirSync(sess, { recursive: true });
  const piLines = [
    { type: "session", version: 3, id: piId, timestamp: "2026-12-13T21:21:00.909Z", cwd: vault },
    { type: "message", timestamp: "2026-12-13T21:21:05Z", message: { role: "user", content: [{ type: "text", text: "/plan" }] } },
    { type: "message", timestamp: "2026-12-13T21:22:00Z", message: { role: "user", content: [{ type: "text", text: "Was steht | heute an?" }] } },
  ];
  writeFileSync(join(sess, `2026-12-13T21-21-00-909Z_${piId}.jsonl`), piLines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  // pi-Sitzung in einem anderen Ordner: darf nicht erscheinen
  const otherId = "01a27163-5ee8-760f-baf3-cb7afbb34d7d";
  writeFileSync(join(sess, `x_${otherId}.jsonl`), JSON.stringify({ type: "session", id: otherId, timestamp: "2026-12-13T21:00:00Z", cwd: "/anderswo" }) + "\n");
  // Antigravity: conversation_summaries.db wie in ~/.gemini/antigravity-cli
  const { DatabaseSync } = await import("node:sqlite");
  const agy = join(home, ".gemini", "antigravity-cli");
  mkdirSync(agy, { recursive: true });
  const db = new DatabaseSync(join(agy, "conversation_summaries.db"));
  db.exec("CREATE TABLE conversation_summaries (conversation_id text, title text, preview text, last_modified_time datetime, workspace_uris text, nesting_depth integer)");
  const ins = db.prepare("INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?)");
  const agyId = "1ca96813-9c16-4deb-a6b5-8d3cac5cbfb6";
  ins.run(agyId, "Was Steht An", "was steht an?", "2026-12-13 23:15:45.525872956+00:00", JSON.stringify([`file://${vault}`]), 0);
  ins.run("2ca96813-9c16-4deb-a6b5-8d3cac5cbfb6", "Unter-Agent", "", "2026-12-13 23:16:00.000+00:00", JSON.stringify([`file://${vault}`]), 1);
  db.close();

  const env = { ...process.env, HOME: home, CLAUDE_CONFIG_DIR: "", CODEX_HOME: "", PI_CODING_AGENT_DIR: piDir };
  execFileSync(process.execPath, [join(vault, ".claude", "scripts", "update-sessions.mjs")], { env, encoding: "utf8", stdio: "pipe" });
  const s = readFileSync(join(vault, "sessions.md"), "utf8");
  assert.ok(s.includes(`\`${piId}\` | pi: Was steht \\| heute an? |`), s);
  assert.ok(!s.includes(otherId), "pi-Sitzung aus fremdem Ordner");
  assert.ok(s.includes(`\`${agyId}\` | Antigravity: Was Steht An |`), s);
  assert.ok(!s.includes("Unter-Agent"), "Unter-Agent darf nicht erscheinen");
  assert.ok(!readdirSync(vault).some((f) => f.endsWith(".tmp")), "Temp-Datei liegen geblieben");
});

test("Update einer bestehenden Installation: leerer Vault bleibt leer", async () => {
  const vault = join(tmp, "d", "vault");
  const marker = join(tmp, "d", "marker");
  mkdirSync(vault, { recursive: true });
  // keine wiki-vorlage.neu: so sieht ein Update aus
  assert.equal(await ensureWikiScaffold({ vault, markerFile: marker, freshFile: join(tmp, "d", "wiki-vorlage.neu"), memoryDir: null, log }), "vorhanden");
  assert.deepEqual(readdirSync(vault), []);
  assert.ok(readFileSync(marker, "utf8").includes("bestehende Installation"));
});
