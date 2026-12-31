// Test der Kopien an anderen Orten: node --test tools/wiki-targets-test.ts
// Braucht Linux und die Programme (AGENTDECK_TOOLS=<ordner mit restic und rclone>, sonst werden sie geladen).
// WebDAV-, SFTP- und S3-Server stellt rclone selbst auf 127.0.0.1 bereit.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import type { WikiTargetInput } from "../shared/src/wiki.ts";
import { ensureTools, type Tools } from "../server/src/wiki/backup-tools.ts";
import { WikiSnapshots } from "../server/src/wiki/snapshots.ts";
import { checkTarget, TargetsError, WikiTargets } from "../server/src/wiki/targets.ts";

const tmp = mkdtempSync(join(tmpdir(), "adtarget-"));
const servers: ChildProcess[] = [];
let tools: Tools;
const PORT = { webdav: 18481, sftp: 18482, s3: 18483 };
after(() => {
  for (const s of servers) s.kill();
  rmSync(tmp, { recursive: true, force: true });
});

const up = (port: number) =>
  new Promise<void>((resolve, reject) => {
    const end = Date.now() + 10_000;
    const go = () => {
      const c = connect(port, "127.0.0.1", () => (c.destroy(), resolve()));
      c.on("error", () => (Date.now() > end ? reject(new Error(`Port ${port}`)) : setTimeout(go, 100)));
    };
    go();
  });

before(async () => {
  const dir = process.env.AGENTDECK_TOOLS;
  tools = dir ? { restic: join(dir, "restic"), rclone: join(dir, "rclone") } : await ensureTools(process.env.HOME!);
  for (const k of ["webdav", "sftp", "s3"] as const) mkdirSync(join(tmp, k, "eimer"), { recursive: true });
  const env = { ...process.env, HOME: tmp, RCLONE_CONFIG: "/dev/null" };
  const serve = (kind: "webdav" | "sftp" | "s3", ...a: string[]) => servers.push(spawn(tools.rclone, ["serve", kind, join(tmp, kind), "--addr", `127.0.0.1:${PORT[kind]}`, ...a], { env, stdio: "ignore" }));
  serve("webdav", "--user", "u", "--pass", "geheim webdav");
  serve("sftp", "--user", "u", "--pass", "geheim sftp");
  serve("s3", "--auth-key", "SCHLUESSEL,geheims3geheims3");
  await Promise.all(Object.values(PORT).map(up));
});

let n = 0;
function setup() {
  const base = join(tmp, `t${n++}`);
  const vault = join(base, "vault");
  mkdirSync(join(vault, "wiki"), { recursive: true });
  mkdirSync(join(base, "data"), { recursive: true });
  writeFileSync(join(vault, "index.md"), "GEHEIMER-INHALT eins\n");
  writeFileSync(join(vault, "wiki", "Ä ö.md"), "umlaut\n");
  symlinkSync("index.md", join(vault, "LINK.md"));
  const snapshots = new WikiSnapshots(vault, () => join(base, "data", "sicherungen"));
  const messages: string[] = [];
  const targets = new WikiTargets({ dataDir: join(base, "data"), home: base, snapshots, log: () => {}, notify: (a) => messages.push(a), tools });
  return { base, vault, snapshots, targets, messages, secrets: join(base, "data", "secrets") };
}
const webdav = (path: string): WikiTargetInput => ({ name: "Dav", type: "webdav", path, url: `http://127.0.0.1:${PORT.webdav}`, user: "u", pass: "geheim webdav" });

async function roundtrip(make: (t: WikiTargets) => Promise<WikiTargetInput>, store: string) {
  const { vault, snapshots, targets, secrets } = setup();
  await targets.add(await make(targets));
  const st = await targets.state();
  assert.equal(st.last?.newPassword, true);
  const id = st.targets[0]!.id;
  assert.match(targets.password(id), /^([a-z2-9]{5}-){5}[a-z2-9]{5}$/);
  assert.equal(statSync(join(secrets, "wiki-ziele.json")).mode & 0o777, 0o600);
  assert.ok(!/geheim/.test(JSON.stringify(st)), "keine Zugangsdaten in der Anzeige");

  await snapshots.create("auto", 5, new Date(2026, 11, 1, 3));
  await targets.tick();
  let s = (await targets.state()).targets[0]!;
  assert.deepEqual([s.lastError, s.upToDate], [null, true]);
  // am Ziel nichts im Klartext
  const plainFiles = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true, recursive: true })
      .filter((e) => e.isFile() && /GEHEIMER-INHALT|index\.md/.test(readFileSync(join(e.parentPath, e.name), "latin1")))
      .map((e) => e.name);
  assert.deepEqual(plainFiles(store), []);
  writeFileSync(join(vault, "index.md"), "zwei\n");
  await snapshots.create("auto", 5, new Date(2026, 11, 2, 3));
  assert.equal((await targets.state()).targets[0]!.upToDate, false);
  await targets.tick();
  s = (await targets.state()).targets[0]!;
  assert.ok(s.upToDate && s.lastBytes! < 20_000);

  // alles lokale weg (neue Maschine): nur mit Zugang und Sicherungs-Passwort zurück
  const fresh = setup();
  await fresh.targets.add({ ...(await make(fresh.targets)), repoPassword: targets.password(id) });
  const fid = (await fresh.targets.state()).targets[0]!.id;
  const remote = await fresh.targets.remoteSnapshots(fid);
  assert.deepEqual(remote.map((r) => new Date(r.time).getDate()), [2, 1]);
  await fresh.targets.fetch(fid, remote[1]!.id);
  const got = (await fresh.snapshots.list())[0]!;
  assert.deepEqual([got.reason, got.files, new Date(got.createdAt).getDate()], ["geholt", 3, 1]);
  rmSync(fresh.vault, { recursive: true });
  await fresh.snapshots.restoreAll(got.id, 5, { withGit: true, after: async () => {} });
  assert.equal(readFileSync(join(fresh.vault, "index.md"), "utf8"), "GEHEIMER-INHALT eins\n");
  assert.equal(readFileSync(join(fresh.vault, "wiki", "Ä ö.md"), "utf8"), "umlaut\n");
  assert.equal(readFileSync(join(fresh.vault, "LINK.md"), "utf8"), "GEHEIMER-INHALT eins\n");
  // Geholtes wird nicht wieder hochgeladen
  await fresh.targets.tick();
  assert.equal((await fresh.targets.remoteSnapshots(fid)).length, 2);
}

// gleichzeitig: jeder Test hat eigene Ordner, restic rechnet pro Aufruf rund eine Sekunde am Schlüssel
describe("Kopien an anderen Orten", { concurrency: 4 }, () => {
test("WebDAV: anlegen, hochladen, auf neuer Maschine zurückholen", () => roundtrip(async () => webdav("eimer/wiki"), join(tmp, "webdav")));

test("SFTP: mit bestätigtem Fingerabdruck", () =>
  roundtrip(async (x) => {
    const keys = await x.scan("127.0.0.1", PORT.sftp);
    assert.ok(keys.length > 0 && keys.every((k) => k.fingerprint.startsWith("SHA256:")));
    return { name: "Sftp", type: "sftp", path: "eimer/wiki", host: "127.0.0.1", port: PORT.sftp, user: "u", pass: "geheim sftp", hostKeys: keys.map((k) => k.line) };
  }, join(tmp, "sftp")));

test("S3: Bucket mit Ordner", () =>
  roundtrip(async () => ({ name: "S3", type: "s3", path: "eimer/wiki", endpoint: `http://127.0.0.1:${PORT.s3}`, region: "", accessKey: "SCHLUESSEL", secretKey: "geheims3geheims3" }), join(tmp, "s3")));

test("SFTP: fremder Server-Schlüssel wird abgelehnt", async () => {
  const { targets, secrets } = setup();
  const keys = await targets.scan("127.0.0.1", PORT.sftp);
  const other = join(tmp, "fremd");
  execFileSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", other]);
  const wrong = `${keys[0]!.line.split(" ")[0]} ${readFileSync(`${other}.pub`, "utf8").split(" ").slice(0, 2).join(" ")}`;
  await assert.rejects(targets.add({ name: "x", type: "sftp", path: "eimer/boese", host: "127.0.0.1", port: PORT.sftp, user: "u", pass: "geheim sftp", hostKeys: [wrong] }), TargetsError);
  assert.equal((await targets.state()).targets.length, 0);
  assert.ok(!existsSync(join(tmp, "sftp", "eimer", "boese")));
  assert.deepEqual(readdirSync(secrets).filter((f) => f.endsWith("known_hosts")), []);
});

test("falsche Anmeldung, belegter Ordner, falsches oder unnötiges Sicherungs-Passwort: klare Fehler, nichts gespeichert", async () => {
  const { targets } = setup();
  await assert.rejects(targets.add({ ...webdav("eimer/x1"), pass: "falsch" }), /Anmeldung abgelehnt/);
  await assert.rejects(targets.add({ ...webdav("eimer/x1"), repoPassword: "gibt-es-nicht" }), /keine Sicherung/);
  assert.equal((await targets.state()).targets.length, 0);
  await targets.add(webdav("eimer/x1"));
  await assert.rejects(targets.add(webdav("eimer/x1")), /schon eine Sicherung/);
  await assert.rejects(targets.add({ ...webdav("eimer/x1"), repoPassword: "falsch" }), /passt nicht/);
  const st = await targets.state();
  assert.equal(st.targets.length, 1);
  assert.equal(st.last?.ok, false);
});

test("Ziel fällt aus: Fehler sichtbar, Wartezeit, einmal melden, danach wieder gut", async () => {
  const { targets, snapshots, messages, secrets } = setup();
  await targets.add(webdav("eimer/aus"));
  const id = (await targets.state()).targets[0]!.id;
  await snapshots.create("auto", 5);
  const file = join(secrets, "wiki-ziele.json");
  const swap = (a: string, b: string) => writeFileSync(file, readFileSync(file, "utf8").replaceAll(a, b), { mode: 0o600 });
  swap(String(PORT.webdav), "18499");
  await targets.tick();
  assert.ok((await targets.state()).targets[0]!.lastError);
  const before = Date.now();
  await targets.tick(); // Wartezeit: kein neuer Versuch
  assert.ok(Date.now() - before < 200);
  for (let i = 0; i < 3; i++) await assert.rejects(targets.upload(id));
  assert.equal(messages.length, 1);
  swap("18499", String(PORT.webdav));
  await targets.upload(id);
  const s = (await targets.state()).targets[0]!;
  assert.deepEqual([s.lastError, s.upToDate], [null, true]);
  targets.setEnabled(id, false);
  targets.remove(id);
  assert.equal((await targets.state()).targets.length, 0);
  assert.ok(existsSync(join(tmp, "webdav", "eimer", "aus", "config")), "am Ziel bleibt alles");
});

test("Eingaben werden geprüft", () => {
  const bad: Partial<WikiTargetInput>[] = [{ name: "" }, { path: "a/../b" }, { path: "a\nb" }, { url: "file:///etc" }, { url: "https://u:p@x" }, { pass: "" }];
  for (const b of bad) assert.throws(() => checkTarget({ ...webdav("x"), ...b }), TargetsError, JSON.stringify(b));
  const sftp: WikiTargetInput = { name: "a", type: "sftp", path: "x", host: "h", user: "u", pass: "p", hostKeys: ["h ssh-ed25519 AAAA"] };
  checkTarget(sftp);
  for (const b of [{ host: "-oProxyCommand=x" }, { hostKeys: [] }, { keyName: "../id" }, { keyName: "id", pass: "p" }, { port: 0 }] as Partial<WikiTargetInput>[]) assert.throws(() => checkTarget({ ...sftp, ...b }), TargetsError, JSON.stringify(b));
});
});
