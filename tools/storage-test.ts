// Test fürs Aufräumen: node --test tools/storage-test.ts (Linux: du, find, /proc)
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { Storage, StorageError } from "../server/src/storage/storage.ts";

const tmp = mkdtempSync(join(tmpdir(), "adstore-"));
after(() => {
  execFileSync("chmod", ["-R", "u+rwX", tmp]);
  rmSync(tmp, { recursive: true, force: true });
});
let n = 0;
function setup() {
  const home = join(tmp, `h${n++}`);
  const at = (p: string) => join(home, p);
  const put = (p: string, mb = 0) => {
    mkdirSync(dirname(at(p)), { recursive: true });
    writeFileSync(at(p), mb ? Buffer.alloc(mb * 1024 ** 2, 1) : "x");
  };
  for (const d of ["projekte", "vault", "data"]) mkdirSync(at(d), { recursive: true });
  const s = new Storage({ home, projects: at("projekte"), vault: at("vault"), dataDir: at("data"), trashName: () => ".papierkorb" });
  return { home, at, put, s, paths: () => s.state().items.map((i) => i.path.slice(home.length + 1)).sort() };
}
const idOf = (s: Storage, end: string) => s.state().items.find((i) => i.path.endsWith(end))!.id;

test("findet nur Wiederherstellbares; Größenlisten stimmen", async () => {
  const { s, put, at, paths } = setup();
  put("projekte/a/package.json");
  put("projekte/a/node_modules/x/gross.bin", 12);
  put("projekte/a/node_modules/x/node_modules/y/b.bin", 2); // verschachtelt: kein eigener Eintrag
  put("projekte/ohne/node_modules/x.bin", 2); // keine package.json
  put(".local/share/prog/package.json");
  put(".local/share/prog/node_modules/x.bin", 2); // installiertes Programm
  put("projekte/py/requirements.txt");
  put("projekte/py/.venv/pyvenv.cfg");
  put("projekte/py/.venv/lib.bin", 2);
  put(".cache/pip/x.bin", 2);
  put(".cache/unbekannt/x.bin", 2);
  put("projekte/.papierkorb/alt.bin", 2);
  put("projekte/film\nneu.mp4", 60);
  mkdirSync(at("projekte/link"));
  put("projekte/link/package.json");
  symlinkSync(at("projekte/a/node_modules"), at("projekte/link/node_modules"));
  await s.scan();
  assert.deepEqual(paths(), [".cache/pip", "projekte/.papierkorb", "projekte/a/node_modules", "projekte/py/.venv"]);
  const st = s.state();
  assert.deepEqual(st.files.map((f) => [f.root, f.rel]), [["projects", "film\nneu.mp4"]]);
  assert.ok(st.files[0]!.size >= 60 * 1024 ** 2);
  assert.ok(st.folders.some((f) => f.rel === "a/node_modules") && !st.folders.some((f) => f.rel === "py"));
});

test("löscht Gewähltes, Rest und Ziel von Verknüpfungen bleiben; Papierkorb-Ordner bleibt", async () => {
  const { s, put, at } = setup();
  put("projekte/a/package.json");
  put("projekte/a/index.js");
  put("projekte/a/node_modules/x.bin", 2);
  put("projekte/wichtig/daten.txt");
  symlinkSync(at("projekte/wichtig"), at("projekte/a/node_modules/link"));
  put("vault/.papierkorb/weg.bin", 2);
  put(".cache/pip/x.bin", 2);
  await s.scan();
  const r = await s.clean([idOf(s, "a/node_modules"), idOf(s, "vault/.papierkorb")]);
  assert.deepEqual(r.failed, []);
  assert.ok(r.freed >= 4 * 1024 ** 2);
  assert.ok(!existsSync(at("projekte/a/node_modules")) && existsSync(at("projekte/a/index.js")) && existsSync(at("projekte/wichtig/daten.txt")));
  assert.ok(existsSync(at("vault/.papierkorb")) && !existsSync(at("vault/.papierkorb/weg.bin")));
  assert.deepEqual(s.state().items.map((i) => i.label), ["pip"]);
  assert.equal((await s.clean(["0".repeat(20)])).failed.length, 1);
});

test("in git eingecheckt oder in Benutzung: bleibt", async () => {
  const { s, put, at, paths } = setup();
  for (const p of ["git", "lauf"]) {
    put(`projekte/${p}/package.json`);
    put(`projekte/${p}/node_modules/x.bin`, 2);
  }
  const git = (...a: string[]) => execFileSync("git", ["-C", at("projekte/git"), ...a], { stdio: "pipe" });
  git("init", "-q");
  await s.scan();
  assert.deepEqual(paths(), ["projekte/git/node_modules", "projekte/lauf/node_modules"]);
  git("add", "-f", "node_modules"); // erst nach der Suche eingecheckt
  const child = spawn("sleep", ["30"], { cwd: at("projekte/lauf"), stdio: "ignore" });
  await new Promise((r) => child.once("spawn", r));
  try {
    const r = await s.clean(s.state().items.map((i) => i.id));
    assert.equal(r.freed, 0);
    assert.match(r.failed.map((f) => f.error).join("\n"), /git[^]*sleep|sleep[^]*git/);
    assert.ok(existsSync(at("projekte/git/node_modules/x.bin")) && existsSync(at("projekte/lauf/node_modules/x.bin")));
  } finally {
    child.kill();
  }
  await s.scan();
  assert.deepEqual(paths(), ["projekte/lauf/node_modules"]);
});

test("nach der Suche ausgetauscht: Verknüpfung statt Ordner wird nicht gelöscht", async () => {
  const { s, put, at } = setup();
  put("projekte/a/package.json");
  put("projekte/a/node_modules/x.bin", 2);
  put("projekte/wichtig/daten.txt");
  await s.scan();
  const id = idOf(s, "a/node_modules");
  rmSync(at("projekte/a/node_modules"), { recursive: true });
  symlinkSync(at("projekte/wichtig"), at("projekte/a/node_modules"));
  assert.equal((await s.clean([id])).failed.length, 1);
  assert.ok(existsSync(at("projekte/wichtig/daten.txt")));
});

test("schreibgeschützter Go-Speicher; nur eine Aufgabe zur Zeit", async () => {
  const { s, put, at } = setup();
  put("go/pkg/mod/m@v1/x.bin", 2);
  chmodSync(at("go/pkg/mod/m@v1"), 0o555);
  const first = s.scan();
  await assert.rejects(s.scan(), StorageError);
  await first;
  const r = await s.clean([idOf(s, "go/pkg/mod")]);
  assert.deepEqual(r.failed, []);
  assert.ok(!existsSync(at("go/pkg/mod")));
});
