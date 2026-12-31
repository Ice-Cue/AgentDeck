// Tests für Arbeitskopien (projects/worktrees.ts) und Verlaufsdateien (ai/transcripts.ts).
// Aufruf: node --test tools/worktree-test.ts (Linux, git)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { answerIn, findSessionId, lastAnswer } from "../server/src/ai/transcripts.ts";
import { locate, slug, Worktrees } from "../server/src/projects/worktrees.ts";

const tmp = realpathSync(mkdtempSync(join(tmpdir(), "adwt-")));
after(() => rmSync(tmp, { recursive: true, force: true }));
Object.assign(process.env, { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid", GIT_CONFIG_GLOBAL: "/dev/null" });
let n = 0;
function setup() {
  const root = join(tmp, `r${n++}`);
  const dir = join(root, "Mein Projekt");
  mkdirSync(dir, { recursive: true });
  const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const put = (cwd: string, p: string, text: string) => {
    mkdirSync(dirname(join(cwd, p)), { recursive: true });
    writeFileSync(join(cwd, p), text);
  };
  const commit = (cwd: string, m: string) => (git(cwd, "add", "-A"), git(cwd, "commit", "-qm", m));
  git(dir, "init", "-q", "-b", "main");
  put(dir, "a.txt", "eins\n");
  put(dir, "b.txt", "eins\n");
  put(dir, ".gitignore", ".env\nnode_modules/\n");
  commit(dir, "start");
  const running: string[] = [];
  const w = new Worktrees({ root: () => root, runningCwds: async () => running });
  return { root, dir, git, put, commit, running, w, P: "Mein Projekt" };
}
const read = (...p: string[]) => readFileSync(join(...p), "utf8");

test("Pfade und Namen", () => {
  assert.deepEqual(locate("/p", "/p/x/sub"), { project: "x", copy: null });
  assert.deepEqual(locate("/p/", "/p/.worktrees/x/k1/sub"), { project: "x", copy: "k1" });
  assert.equal(locate("/p", "/p/.worktrees/x"), null);
  assert.equal(locate("/p", "/p/.claude/x"), null);
  assert.equal(locate("/p", "/pp/x"), null);
  assert.equal(slug("Größere Übersicht: v2!"), "groessere-uebersicht-v2");
  assert.equal(slug("../../etc"), "etc");
  assert.equal(slug("---"), "");
});

test("anlegen, übernehmen, entfernen; Projektordner bleibt bis zum Übernehmen unberührt", async () => {
  const { w, P, dir, git, put, commit } = setup();
  const c = await w.create(P, { name: "Neue Suche" });
  assert.equal(c.name, "neue-suche");
  assert.equal(c.branch, "deck/neue-suche");
  assert.equal((await w.create(P, { name: "neue suche" })).name, "neue-suche-2");
  put(c.path, "a.txt", "zwei\n");
  commit(c.path, "in der Kopie");
  put(c.path, "neu.txt", "x");
  assert.equal(read(dir, "a.txt"), "eins\n");
  assert.equal(git(dir, "status", "--porcelain"), "");
  const l = (await w.list(P)).copies.find((x) => x.name === "neue-suche")!;
  assert.deepEqual([l.ahead, l.behind, l.dirty, l.files, l.conflict], [1, 0, 1, ["a.txt"], false]);
  await assert.rejects(w.merge(P, "neue-suche", null), /nicht eingecheckte/);
  await assert.rejects(w.remove(P, "neue-suche", false), /noch nicht übernommen/);
  const m = await w.merge(P, "neue-suche", "Rest");
  assert.deepEqual([m.merged, m.commits, m.conflicts], [true, 2, []]);
  assert.equal(read(dir, "a.txt"), "zwei\n");
  assert.equal(read(dir, "neu.txt"), "x");
  assert.equal((await w.merge(P, "neue-suche", null)).commits, 0);
  await w.remove(P, "neue-suche", false);
  assert.equal(existsSync(c.path), false);
  assert.equal(git(dir, "branch", "--list", "deck/neue-suche"), "");
  assert.equal(await w.count(P), 1);
});

test("Konflikt: Projektordner bleibt unverändert, Lösen in der Kopie", async () => {
  const { w, P, dir, git, put, commit } = setup();
  const c = await w.create(P, { name: "k" });
  put(c.path, "a.txt", "kopie\n");
  commit(c.path, "k");
  put(dir, "a.txt", "haupt\n");
  commit(dir, "h");
  put(dir, "b.txt", "offen\n"); // fremde offene Änderung
  const head = git(dir, "rev-parse", "HEAD");
  const m = await w.merge(P, "k", null);
  assert.deepEqual([m.merged, m.conflicts], [false, ["a.txt"]]);
  assert.equal(git(dir, "rev-parse", "HEAD"), head);
  assert.equal(git(dir, "status", "--porcelain"), "M b.txt");
  const u = await w.update(P, "k");
  assert.deepEqual(u.conflicts, ["a.txt"]);
  assert.equal((await w.list(P)).copies[0]!.conflict, true);
  // Konfliktmarken dürfen nie eingecheckt werden
  await assert.rejects(w.merge(P, "k", "trotzdem"), /Merge oder Rebase offen/);
  put(c.path, "a.txt", "beides\n");
  commit(c.path, "geloest");
  assert.equal((await w.merge(P, "k", null)).merged, true);
  assert.equal(read(dir, "a.txt"), "beides\n");
  assert.equal(read(dir, "b.txt"), "offen\n");
});

test("offene Änderungen an denselben Dateien im Projektordner: abgelehnt, nichts verloren", async () => {
  const { w, P, dir, git, put, commit } = setup();
  const c = await w.create(P, { name: "k" });
  put(c.path, "a.txt", "kopie\n");
  commit(c.path, "k");
  put(dir, "a.txt", "offen\n");
  await assert.rejects(w.merge(P, "k", null), /offene Änderungen an denselben Dateien/);
  assert.equal(read(dir, "a.txt"), "offen\n");
  assert.equal(git(dir, "log", "--oneline").split("\n").length, 1);
});

test("offene Änderungen mitnehmen; Quelle samt Index und Stash-Liste unverändert", async () => {
  const { w, P, dir, git, put } = setup();
  put(dir, "a.txt", "offen\n");
  put(dir, "b.txt", "bereit\n");
  git(dir, "add", "b.txt");
  put(dir, "neu/datei mit ü.txt", "neu");
  rmSync(join(dir, ".gitignore"));
  put(dir, ".gitignore", ".env\nnode_modules/\n");
  symlinkSync("a.txt", join(dir, "link"));
  const before = git(dir, "status", "--porcelain");
  const c = await w.create(P, { carry: true });
  assert.match(c.name, /^kopie-\d{4}-\d{4}$/);
  assert.equal(git(dir, "status", "--porcelain"), before);
  assert.equal(git(dir, "stash", "list"), "");
  assert.equal(read(c.path, "a.txt"), "offen\n");
  assert.equal(read(c.path, "b.txt"), "bereit\n");
  assert.equal(read(c.path, "neu/datei mit ü.txt"), "neu");
  assert.equal(readlinkSync(join(c.path, "link")), "a.txt");
  const plain = await w.create(P, { name: "ohne" });
  assert.equal(read(plain.path, "a.txt"), "eins\n");
});

test(".worktreeinclude nimmt ignorierte Dateien mit, sonst nichts", async () => {
  const { w, P, dir, put, commit } = setup();
  put(dir, ".env", "GEHEIM=1");
  put(dir, "node_modules/x.js", "x");
  const c1 = await w.create(P, { name: "eins" });
  assert.equal(existsSync(join(c1.path, ".env")), false);
  put(dir, ".worktreeinclude", ".env\n");
  commit(dir, "inc");
  const c2 = await w.create(P, { name: "zwei" });
  assert.equal(read(c2.path, ".env"), "GEHEIM=1");
  assert.equal(existsSync(join(c2.path, "node_modules")), false);
  // ignorierte Dateien verhindern das Entfernen nicht
  await w.remove(P, "zwei", false);
});

test("laufende Sitzung verhindert das Entfernen; Kopie einer Kopie; kein git", async () => {
  const { w, P, root, put, commit, running } = setup();
  const c = await w.create(P, { name: "a" });
  put(c.path, "a.txt", "aus a\n");
  commit(c.path, "a");
  const d = await w.create(P, { name: "b", from: c.path });
  assert.equal(read(d.path, "a.txt"), "aus a\n");
  running.push(join(c.path, "sub"));
  await assert.rejects(w.remove(P, "a", true), /läuft noch eine Sitzung/);
  running.length = 0;
  await w.remove(P, "a", true);
  await assert.rejects(w.remove(P, "../b", true), /Ungültiger Name/);
  mkdirSync(join(root, "ohnegit"));
  await assert.rejects(w.create("ohnegit"), /git-Projekt/);
});

test("gleichzeitig angelegte Kopien bekommen eigene Namen", async () => {
  const { w, P } = setup();
  const all = await Promise.all([1, 2, 3].map(() => w.create(P, { name: "x" })));
  assert.deepEqual(all.map((c) => c.name).sort(), ["x", "x-2", "x-3"]);
});

// ---------- Verlaufsdateien ----------
const jl = (...o: unknown[]) => o.map((x) => JSON.stringify(x)).join("\n") + "\n";
const say = (text: string, extra = {}) => ({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] }, ...extra });

test("letzte Antwort: Claude (Plan, Subagenten), Codex, pi", () => {
  const plan = { type: "assistant", message: { content: [{ type: "tool_use", name: "ExitPlanMode", input: { plan: "1. bauen" } }] } };
  const ask = { type: "user", message: { content: "frage" } };
  const result = { type: "user", message: { content: [{ type: "tool_result", content: "ok" }] } };
  assert.equal(answerIn("claude", [ask, say("alt"), ask, say("neu"), say("sub", { isSidechain: true })]), "neu");
  assert.equal(answerIn("claude", [ask, plan, result, say("Plan steht.")]), "1. bauen\n\nPlan steht.");
  assert.equal(answerIn("claude", [ask, plan, result, say("fertig"), ask, say("Danke")]), "Danke");
  assert.equal(answerIn("claude", [ask]), null);
  assert.equal(answerIn("codex", [{ type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "c" }] } }, { type: "event_msg", payload: {} }]), "c");
  assert.equal(answerIn("pi", [{ type: "message", message: { role: "assistant", content: [{ type: "thinking", thinking: "h" }, { type: "text", text: "p" }] } }]), "p");
});

test("Verlauf finden: nach ID und nach Ordner", () => {
  const cfg = join(tmp, "cfg");
  const id1 = "01a24d52-8619-73b2-9a24-f5b7c9bc0058";
  const id2 = "01a24d8f-a411-7591-86bc-a2df8ddb28a2";
  const day = join(cfg, "sessions", "2026", "12", "31");
  mkdirSync(day, { recursive: true });
  const meta = (cwd: string) => ({ timestamp: new Date().toISOString(), type: "session_meta", payload: { cwd } });
  writeFileSync(join(day, `rollout-1-${id1}.jsonl`), jl(meta("/w"), { type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "hallo" }] } }));
  assert.equal(lastAnswer("codex", cfg, id1), "hallo");
  assert.equal(lastAnswer("codex", cfg, id2), null);
  assert.equal(findSessionId("codex", cfg, "/w", Date.now() - 1000, false), id1);
  assert.equal(findSessionId("codex", cfg, "/anders", Date.now() - 1000, true), null);
  assert.equal(findSessionId("codex", cfg, "/w", Date.now() + 60_000, true), null);
  writeFileSync(join(day, `rollout-2-${id2}.jsonl`), jl(meta("/w")));
  assert.equal(findSessionId("codex", cfg, "/w", Date.now() - 1000, false), null); // zwei Sitzungen: nicht raten
  assert.ok(findSessionId("codex", cfg, "/w", Date.now() - 1000, true));
});
