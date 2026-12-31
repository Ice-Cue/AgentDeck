// Test der Cloud-Ziele: node --test tools/wiki-cloud-test.ts (Linux; Programme wie in wiki-targets-test.ts)
// Den Anbieter spielt ein kleiner Server hier (Anmeldeseite und Token). Für die Dateien ersetzt ein Skript um rclone
// den Cloud-Speicher durch einen Ordner; Anmeldung, Ablage des Zugangs und restic laufen echt.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { ensureTools, type Tools } from "../server/src/wiki/backup-tools.ts";
import { WikiSnapshots } from "../server/src/wiki/snapshots.ts";
import { WikiTargets } from "../server/src/wiki/targets.ts";

const tmp = mkdtempSync(join(tmpdir(), "adcloud-"));
const cloud = join(tmp, "wolke");
const log: { client: string; grant: string; code: string }[] = [];
let tools: Tools;
const provider = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d));
  req.on("end", () => {
    const p = new URLSearchParams(body);
    const basic = Buffer.from((req.headers.authorization ?? "").replace("Basic ", ""), "base64").toString();
    log.push({ client: p.get("client_id") ?? basic, grant: p.get("grant_type") ?? "", code: p.get("code") ?? "" });
    const ok = p.get("code") === "GUT" || p.get("grant_type") === "refresh_token";
    res.writeHead(ok ? 200 : 400, { "Content-Type": "application/json" });
    res.end(JSON.stringify(ok ? { access_token: `zugang-${log.length}`, refresh_token: `erneuern-${log.length}`, token_type: "bearer", expires_in: 14400 } : { error: "invalid_grant", error_description: "code abgelaufen" }));
  });
});

before(async () => {
  mkdirSync(cloud);
  await new Promise<void>((r) => provider.listen(18485, "127.0.0.1", r));
  process.env.AGENTDECK_TEST_OAUTH = "1";
  for (const s of ["DROPBOX", "DRIVE"]) {
    process.env[`RCLONE_${s}_AUTH_URL`] = "http://127.0.0.1:18485/anmelden";
    process.env[`RCLONE_${s}_TOKEN_URL`] = "http://127.0.0.1:18485/token";
  }
  const dir = process.env.AGENTDECK_TOOLS;
  const real = dir ? { restic: join(dir, "restic"), rclone: join(dir, "rclone") } : await ensureTools(process.env.HOME!);
  const wrapper = join(tmp, "rclone");
  writeFileSync(
    wrapper,
    `#!/bin/sh
echo "$@" >> "${tmp}/aufrufe"
if [ "$1" != authorize ] && [ -f "$RCLONE_CONFIG" ]; then
  grep -q '"access_token":"zugang-' "$RCLONE_CONFIG" || { echo "couldn't fetch token: invalid_grant" >&2; exit 1; }
  c="${tmp}/ersatz-$$.conf"; printf '[ziel]\\ntype = alias\\nremote = ${cloud}\\n' > "$c"; export RCLONE_CONFIG="$c"
fi
exec "${real.rclone}" "$@"
`,
  );
  chmodSync(wrapper, 0o755);
  tools = { restic: real.restic, rclone: wrapper };
});
after(() => {
  provider.close();
  rmSync(tmp, { recursive: true, force: true });
});

let n = 0;
function setup() {
  const base = join(tmp, `t${n++}`);
  const vault = join(base, "vault");
  mkdirSync(vault, { recursive: true });
  mkdirSync(join(base, "data"));
  writeFileSync(join(vault, "index.md"), "eins\n");
  const snapshots = new WikiSnapshots(vault, () => join(base, "data", "sicherungen"));
  return { vault, snapshots, secrets: join(base, "data", "secrets"), targets: new WikiTargets({ dataDir: join(base, "data"), home: base, snapshots, log: () => {}, notify: () => {}, tools }) };
}
async function signIn(t: WikiTargets, type: string, id = "", secret = "", code = "GUT"): Promise<URL> {
  const url = new URL((await t.loginStart(type, id, secret)).url);
  const back = new URL(url.searchParams.get("redirect_uri")!);
  back.searchParams.set("state", url.searchParams.get("state")!);
  back.searchParams.set("code", code);
  await t.loginFinish(` ${back.href}\n`);
  return url;
}

test("Dropbox: anmelden, sichern, neu anmelden, auf neuer Maschine zurückholen", async () => {
  const a = setup();
  assert.throws(() => a.targets.add({ name: "Box", type: "dropbox", path: "wiki" }), /zuerst anmelden/);
  await signIn(a.targets, "dropbox");
  await a.targets.add({ name: "Box", type: "dropbox", path: "wiki" });
  const st = await a.targets.state();
  const id = st.targets[0]!.id;
  assert.equal(st.targets[0]!.where, "Dropbox · wiki");
  const conf = join(a.secrets, `wiki-ziel-${id}.conf`);
  assert.equal(statSync(conf).mode & 0o777, 0o600);
  assert.match(readFileSync(conf, "utf8"), /^\[ziel\]\ntype = dropbox\ntoken = \{"access_token":"zugang-/);
  assert.ok(!/zugang-|erneuern-/.test(JSON.stringify(st) + readFileSync(join(a.secrets, "wiki-ziele.json"), "utf8")));
  // die Anmeldung gilt nur für ein Ziel
  assert.throws(() => a.targets.add({ name: "Box2", type: "dropbox", path: "x" }), /zuerst anmelden/);
  await a.snapshots.create("auto", 5);
  await a.targets.tick();
  assert.equal((await a.targets.state()).targets[0]!.lastError, null);

  // Zugang widerrufen: klare Meldung, danach neu anmelden
  writeFileSync(conf, readFileSync(conf, "utf8").replaceAll("zugang-", "weg-"));
  await assert.rejects(a.targets.upload(id), /Neu anmelden/);
  await assert.rejects(a.targets.relogin(id), /zuerst anmelden/);
  await signIn(a.targets, "dropbox");
  await a.targets.relogin(id);
  await a.targets.upload(id);

  const b = setup();
  await signIn(b.targets, "dropbox");
  await b.targets.add({ name: "Box", type: "dropbox", path: "wiki", repoPassword: a.targets.password(id) });
  const bid = (await b.targets.state()).targets[0]!.id;
  const list = await b.targets.remoteSnapshots(bid);
  assert.ok(list.length >= 1);
  await b.targets.fetch(bid, list[0]!.id);
  assert.equal((await b.snapshots.list())[0]!.reason, "geholt");
  a.targets.remove(id);
  assert.ok(!existsSync(conf));
  assert.ok(existsSync(join(cloud, "wiki", "config")));
});

test("Google Drive: eigene Kennung nötig, nur eigene Dateien, Secret nie in der Prozessliste", async () => {
  const { targets, secrets } = setup();
  await assert.rejects(targets.loginStart("drive", "", ""), /eigene Client-ID/);
  const url = await signIn(targets, "drive", "meine-id.apps", "mein-geheimnis");
  assert.equal(url.searchParams.get("client_id"), "meine-id.apps");
  assert.equal(url.searchParams.get("scope"), "https://www.googleapis.com/auth/drive.file");
  await targets.add({ name: "G", type: "drive", path: "g" });
  const conf = readFileSync(join(secrets, readdirSync(secrets).find((f) => f.endsWith(".conf"))!), "utf8");
  for (const l of ["type = drive", "client_id = meine-id.apps", "client_secret = mein-geheimnis", "scope = drive.file", "use_trash = false"]) assert.ok(conf.split("\n").includes(l), l);
  assert.ok(!/geheimnis/.test(readFileSync(join(tmp, "aufrufe"), "utf8")));
  assert.ok(!/geheimnis/.test(JSON.stringify(await targets.state())));
});

test("falsche oder fremde Adressen werden abgelehnt, die Anmeldung bleibt offen", async () => {
  const { targets } = setup();
  await assert.rejects(targets.loginFinish("http://127.0.0.1:53682/?code=GUT&state=x"), /abgelaufen/);
  const url = new URL((await targets.loginStart("dropbox", "", "")).url);
  const state = url.searchParams.get("state")!;
  for (const bad of ["quatsch", url.href, "http://example.com:53682/?code=GUT", `http://127.0.0.1:8420/?code=GUT&state=${state}`, "http://localhost:53682/auth?state=x", "http://localhost:53682/"]) await assert.rejects(targets.loginFinish(bad), /Adresse/, bad);
  await targets.loginFinish(`http://localhost:53682/?code=GUT&state=${state}`);
  // falscher state bzw. abgelaufener Code
  await targets.loginStart("dropbox", "", "");
  await assert.rejects(targets.loginFinish("http://localhost:53682/?code=GUT&state=falsch"), /neu holen/);
  await assert.rejects(signIn(targets, "dropbox", "", "", "ALT"), /neu holen/);
  await assert.rejects(targets.loginStart("ftp", "", ""), /Unbekannte Art/);
  targets.close();
});

test("Antwort von rclone bricht ab, Anmeldung hat aber geklappt: gilt trotzdem", async () => {
  const { targets } = setup();
  const url = new URL((await targets.loginStart("dropbox", "", "")).url);
  const real = globalThis.fetch;
  globalThis.fetch = async (...a) => {
    await real(...a);
    throw new TypeError("fetch failed");
  };
  try {
    await targets.loginFinish(`http://localhost:53682/?code=GUT&state=${url.searchParams.get("state")}`);
  } finally {
    globalThis.fetch = real;
  }
  await targets.add({ name: "Box", type: "dropbox", path: "abbruch" });
  assert.equal((await targets.state()).last?.ok, true);
});
