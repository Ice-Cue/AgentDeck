// Test der Wiki-Sicherungen: node --test tools/wiki-snapshot-test.ts (Linux: harte Verknüpfungen, Rechte, git)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { SnapshotError, WikiSnapshots } from "../server/src/wiki/snapshots.ts";

const tmp = mkdtempSync(join(tmpdir(), "adsnap-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
let n = 0;
function setup() {
  const base = join(tmp, `t${n++}`);
  const vault = join(base, "vault");
  mkdirSync(join(vault, "wiki", "tief"), { recursive: true });
  writeFileSync(join(vault, "index.md"), "eins\n");
  writeFileSync(join(vault, "wiki", "tief", "a.md"), "A\n");
  symlinkSync("index.md", join(vault, "LINK.md"));
  const git = (...a: string[]) => execFileSync("git", ["-C", vault, "-c", "user.name=T", "-c", "user.email=t@example.invalid", ...a], { encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-qm", "Start");
  const dir = join(base, "sicherungen");
  return { base, vault, dir, git, s: new WikiSnapshots(vault, () => dir), at: (p: string) => join(vault, p) };
}
const day = (d: number) => new Date(2026, 11, d, 3, 0, 0);
const ino = (p: string) => statSync(p).ino;

test("Schnappschuss ist vollständig; Unverändertes ist verknüpft, nie mit dem Wiki selbst", async () => {
  const { s, dir, at, vault } = setup();
  const a = (await s.create("auto", 5, day(1)))!;
  writeFileSync(at("index.md"), "zwei!\n");
  const b = (await s.create("auto", 5, day(2)))!;
  const f = (id: string, p: string) => join(dir, id, "inhalt", p);
  assert.equal(readFileSync(f(a.id, "index.md"), "utf8"), "eins\n");
  assert.equal(readFileSync(f(b.id, "index.md"), "utf8"), "zwei!\n");
  assert.equal(readlinkSync(f(b.id, "LINK.md")), "index.md");
  assert.equal(ino(f(a.id, "wiki/tief/a.md")), ino(f(b.id, "wiki/tief/a.md")));
  assert.notEqual(ino(f(a.id, "wiki/tief/a.md")), ino(at("wiki/tief/a.md")));
  assert.ok(b.newBytes < 50, `nur Neues zählt: ${b.newBytes}`);
  execFileSync("git", ["-C", f(b.id, ""), "fsck", "--strict"], { stdio: "pipe" });
  // Ändern an Ort und Stelle lässt alte Sicherungen unberührt
  writeFileSync(at("wiki/tief/a.md"), "B\n");
  assert.equal(readFileSync(f(b.id, "wiki/tief/a.md"), "utf8"), "A\n");
  assert.equal(readdirSync(vault).length, 4);
});

test("automatisch: ohne Änderung keine neue Sicherung; Aufräumen lässt von Hand angelegte stehen", async () => {
  const { s, at } = setup();
  const m = (await s.create("manuell", 2, day(1)))!;
  assert.equal(await s.create("auto", 2, day(2)), null);
  assert.equal(await s.lastCheck(), day(2).getTime());
  for (let d = 3; d < 8; d++) {
    writeFileSync(at("index.md"), "x".repeat(d));
    await s.create("auto", 2, day(d));
  }
  const l = await s.list();
  assert.deepEqual(l.map((x) => x.reason), ["auto", "auto", "manuell"]);
  assert.equal(l[2]!.id, m.id);
});

test("Platzangabe folgt dem Löschen: geteilte Dateien gehen auf die verbliebene Sicherung über", async () => {
  const { s, at } = setup();
  rmSync(at("LINK.md")); // Verknüpfungen (ein paar Bytes) werden je Sicherung neu angelegt, nicht geteilt
  writeFileSync(at("gross.bin"), Buffer.alloc(500_000, 1));
  const a = (await s.create("manuell", 5, day(1)))!;
  assert.deepEqual(await s.usage(), { total: a.bytes, own: { [a.id]: a.bytes } });
  writeFileSync(at("neu.bin"), Buffer.alloc(1000, 2));
  const b = (await s.create("manuell", 5, day(2)))!;
  assert.deepEqual(await s.usage(), { total: a.bytes + 1000, own: { [a.id]: 0, [b.id]: 1000 } });
  await s.remove(a.id);
  assert.deepEqual(await s.usage(), { total: b.bytes, own: { [b.id]: b.bytes } });
  assert.equal(readFileSync(join(s.dir, b.id, "inhalt", "gross.bin")).length, 500_000);
});

test("Vergleich und einzelne Datei zurückholen", async () => {
  const { s, at, vault } = setup();
  const a = (await s.create("manuell", 5, day(1)))!;
  assert.deepEqual(await s.compare(a.id), []);
  rmSync(join(vault, "wiki"), { recursive: true });
  writeFileSync(at("index.md"), "neu\n");
  writeFileSync(at("dazu.md"), "d");
  assert.deepEqual(await s.compare(a.id), [
    { path: "dazu.md", status: "neu" },
    { path: "index.md", status: "geaendert" },
    { path: "wiki/tief/a.md", status: "fehlt" },
  ]);
  let vorher = 0;
  await s.restoreFile(a.id, "wiki/tief/a.md", async () => vorher++);
  assert.equal(vorher, 1);
  assert.equal(readFileSync(at("wiki/tief/a.md"), "utf8"), "A\n");
  assert.equal(readFileSync(at("index.md"), "utf8"), "neu\n");
});

test("keine Ausbrüche über Pfade und Verknüpfungen", async () => {
  const { s, at, base, vault } = setup();
  const out = join(base, "draussen");
  mkdirSync(out);
  writeFileSync(join(out, "geheim"), "g");
  symlinkSync(out, at("weg"));
  const a = (await s.create("manuell", 5, day(1)))!;
  for (const p of ["../info.json", "/etc/passwd", ".git/config", "weg/geheim", "LINK.md", "", "wiki", "wiki/../../info.json"]) await assert.rejects(s.file(a.id, p), SnapshotError, p);
  for (const id of ["..", "../sicherungen", "2026-12-01_030000/..", "2020-01-01_000000"]) await assert.rejects(s.compare(id), SnapshotError, id);
  rmSync(join(vault, "wiki"), { recursive: true });
  symlinkSync(out, at("wiki"));
  await assert.rejects(s.restoreFile(a.id, "wiki/tief/a.md", async () => {}), SnapshotError);
  assert.deepEqual(readdirSync(out), ["geheim"]);
});

test("ganzes Wiki zurückholen: Sicherheitskopie, Verlauf bleibt, Überzähliges weg", async () => {
  const { s, at, vault, git, base } = setup();
  const a = (await s.create("manuell", 5, day(1)))!;
  writeFileSync(at("index.md"), "kaputt\n");
  rmSync(join(vault, "wiki"), { recursive: true });
  writeFileSync(at("wiki"), "jetzt eine Datei");
  mkdirSync(at("extra/leer"), { recursive: true });
  writeFileSync(at("extra/x.md"), "x");
  git("add", "-A");
  git("commit", "-qm", "Unfall");
  const head = git("rev-parse", "HEAD");
  const out = join(base, "ziel");
  mkdirSync(out);
  writeFileSync(join(out, "bleibt"), "b");
  symlinkSync(out, at("verweis"));
  let danach = 0;
  await s.restoreAll(a.id, 5, { withGit: false, after: async () => danach++ });
  assert.equal(danach, 1);
  assert.deepEqual(await s.compare(a.id), []);
  assert.equal(readFileSync(at("index.md"), "utf8"), "eins\n");
  assert.ok(!existsSync(at("extra")) && !existsSync(at("verweis")));
  assert.ok(existsSync(join(out, "bleibt")), "Ziel einer Verknüpfung bleibt unberührt");
  assert.equal(git("rev-parse", "HEAD"), head);
  const safety = (await s.list()).find((x) => x.reason === "vor-wiederherstellung")!;
  assert.ok((await s.compare(safety.id)).length > 0);
  // und wieder zurück
  await s.restoreAll(safety.id, 5, { withGit: false, after: async () => {} });
  assert.equal(readFileSync(at("index.md"), "utf8"), "kaputt\n");
  assert.equal(readFileSync(at("wiki"), "utf8"), "jetzt eine Datei");
});

test("gelöschtes Wiki samt .git zurückholen; leeres Wiki verdrängt keine Sicherung", async () => {
  const { s, vault, git, at } = setup();
  const a = (await s.create("auto", 1, day(1)))!;
  const head = git("rev-parse", "HEAD");
  rmSync(vault, { recursive: true });
  await assert.rejects(s.create("auto", 1, day(2)), SnapshotError);
  mkdirSync(vault);
  await assert.rejects(s.create("auto", 1, day(2)), /leer/);
  assert.equal((await s.list()).length, 1);
  await s.restoreAll(a.id, 1, { withGit: true, after: async () => {} });
  assert.equal(git("rev-parse", "HEAD"), head);
  assert.equal(git("status", "--porcelain"), "");
  assert.equal(readFileSync(at("index.md"), "utf8"), "eins\n");
});

test("Sicherungsordner im Wiki abgelehnt; nur eine Aufgabe zur Zeit; Fehler bleibt sichtbar", async () => {
  const { vault, s } = setup();
  const bad = new WikiSnapshots(vault, () => join(vault, "sicherung"));
  await assert.rejects(bad.create("manuell", 5), SnapshotError);
  assert.match(bad.error ?? "", /nicht im Wiki/);
  const first = s.create("manuell", 5, day(1));
  await assert.rejects(s.create("manuell", 5, day(1)), SnapshotError);
  await first;
  assert.equal(s.busy, null);
  assert.equal(s.error, null);
  assert.equal((await s.list()).length, 1);
});
