// Tests PC ein-/ausschalten: node --test tools/power-test.ts
// Echter Server mit Wegwerf-Ordnern; das Magic Packet geht nur an einen UDP-Empfänger auf 127.0.0.1.
import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SETTINGS_BY_KEY, checkSettingValue } from "../shared/src/settings.ts";
import { buildApp } from "../server/src/app.ts";
import { Credentials } from "../server/src/auth/credentials.ts";
import { hashPassword } from "../server/src/auth/password.ts";
import { ConfigSchema } from "../server/src/config.ts";
import { GpuPower, broadcastOf, magicPacket, parseMac, sendWake } from "../server/src/gpu/power.ts";

const tmp = mkdtempSync(join(tmpdir(), "power-test-"));
for (const d of ["data", "vault", "projekte"]) mkdirSync(join(tmp, d));
test.after(() => rmSync(tmp, { recursive: true, force: true }));
const MAC = "02:00:00:aa:bb:cc";

let n = 0;
function make(own = "") {
  const sent: { mac: string; targets: string[]; port: number }[] = [];
  const file = join(tmp, `power-${n++}.json`);
  const opts = { mac: () => own, broadcast: () => "", port: () => 9, delaySeconds: () => 60, send: async (mac: Buffer, targets: string[], port: number) => void sent.push({ mac: mac.toString("hex"), targets, port }) };
  return { p: new GpuPower(file, () => {}, opts), sent, file, opts };
}

test("MAC, Paket, Broadcast", () => {
  assert.equal(parseMac("02-00-00-AA-BB-CC")?.toString("hex"), "020000aabbcc");
  for (const bad of ["", "02:00", "00:00:00:00:00:00", "zz:00:00:aa:bb:cc"]) assert.equal(parseMac(bad), null);
  const pkt = magicPacket(parseMac(MAC)!);
  assert.equal(pkt.length, 102);
  assert.equal(pkt.toString("hex"), "ff".repeat(6) + "020000aabbcc".repeat(16));
  assert.equal(broadcastOf("192.168.1.20", "255.255.255.0"), "192.168.1.255");
  assert.equal(broadcastOf("10.1.2.3", "255.255.252.0"), "10.1.3.255");
});

test("Einstellungen prüfen", () => {
  const ok = (key: string, v: string) => checkSettingValue(SETTINGS_BY_KEY.get(key)!, v) === null;
  for (const v of ["", MAC, "02-00-00-AA-BB-CC"]) assert.ok(ok("gpu.wol.mac", v), v);
  for (const v of ["02:00", "hallo"]) assert.ok(!ok("gpu.wol.mac", v), v);
  for (const v of ["", "192.168.1.255", "255.255.255.255", "10.0.0.0"]) assert.ok(ok("gpu.wol.broadcast", v), v);
  for (const v of ["192.168.1", "192.168.1.256", "1.2.3.4.", "1.2.3.4.5", "host"]) assert.ok(!ok("gpu.wol.broadcast", v), v);
});

test("Magic Packet kommt an", async () => {
  const rx = createSocket("udp4");
  await new Promise<void>((r) => rx.bind(0, "127.0.0.1", r));
  const got = new Promise<Buffer>((r) => rx.once("message", r));
  await sendWake(parseMac(MAC)!, ["127.0.0.1"], (rx.address() as AddressInfo).port);
  assert.deepEqual(await got, magicPacket(parseMac(MAC)!));
  rx.close();
});

test("MAC: gemeldet, gemerkt, Einstellung geht vor", async () => {
  const a = make();
  await assert.rejects(a.p.wake(), /MAC-Adresse/);
  a.p.heartbeat(MAC);
  await a.p.wake();
  assert.equal(a.sent[0]!.mac, "020000aabbcc");
  assert.ok(a.sent[0]!.targets.includes("255.255.255.255"));
  assert.ok(a.p.state().wakeSentAt);
  a.p.heartbeat(null);
  assert.equal(a.p.state().wakeSentAt, null);
  assert.equal(new GpuPower(a.file, () => {}, a.opts).state().mac, MAC, "über Neustart gemerkt");
  const b = make("02:00:00:00:00:01");
  b.p.heartbeat(MAC);
  assert.deepEqual([b.p.state().mac, b.p.state().macSource], ["02:00:00:00:00:01", "setting"]);
});

test("Herunterfahren: Befehl, Bestätigung, Abbruch, Verfall", () => {
  const { p } = make();
  assert.equal(p.heartbeat(null), null);
  p.requestShutdown();
  assert.throws(() => p.requestShutdown());
  const c = p.heartbeat(null)!;
  assert.deepEqual([c.action, c.delaySeconds], ["shutdown", 60]);
  assert.equal(p.heartbeat(null)!.id, c.id, "wiederholt bis zur Bestätigung");
  p.ack("falsch", null);
  assert.equal(p.state().shutdown!.phase, "requested");
  p.ack(c.id, null);
  assert.equal(p.state().shutdown!.phase, "countdown");
  assert.equal(p.heartbeat(null), null);
  assert.ok(p.blocksJobs);
  p.cancelShutdown();
  p.ack(c.id, null); // verspätete Bestätigung des Herunterfahrens
  const a = p.heartbeat(null)!;
  assert.equal(a.action, "abort");
  p.ack(a.id, null);
  assert.equal(p.blocksJobs, false);
  // offline: Wunsch verfällt, der PC geht nach dem Einschalten nicht wieder aus
  p.requestShutdown();
  p.workerOffline();
  assert.equal(p.heartbeat(null), null);
  // Fehler vom Worker
  p.requestShutdown();
  p.ack(p.heartbeat(null)!.id, "Code 5");
  assert.deepEqual([p.state().shutdown, p.state().error], [null, "Code 5"]);
  // am PC abgebrochen: Worker meldet sich lange nach dem Countdown noch
  p.requestShutdown();
  p.ack(p.heartbeat(null)!.id, null);
  p.heartbeat(null, Date.now() + 121_000);
  assert.equal(p.state().shutdown, null);
  assert.match(p.state().error!, /läuft noch/);
});

test("Schnittstelle: Rechte und Ablauf", async () => {
  const origin = "https://deck.example.invalid";
  const config = ConfigSchema.parse({ server: { publicOrigins: [origin] }, auth: { cookieSecure: false } });
  config.paths = { data: join(tmp, "data"), vault: join(tmp, "vault"), projects: join(tmp, "projekte") };
  new Credentials(config.paths.data).setHash(await hashPassword("testpasswort-123456"));
  const app = await buildApp({ config, warnings: [], path: "test" });
  try {
    await app.ready();
    const login = await app.inject({ method: "POST", url: "/api/login", headers: { origin }, payload: { password: "testpasswort-123456" } });
    const ui = { origin, cookie: String(login.headers["set-cookie"]).split(";")[0]! };
    const cli = { "x-agentdeck-cli": readFileSync(join(config.paths.data, "secrets", "cli-token"), "utf8").trim() };
    const post = (url: string, headers: Record<string, string>, payload: object = {}) => app.inject({ method: "POST", url, headers, payload });
    for (const a of ["wake", "shutdown", "cancel"]) {
      assert.equal((await post(`/api/gpu/power/${a}`, cli)).statusCode, 403, `KI-Sitzung darf nicht: ${a}`);
      assert.equal((await post(`/api/gpu/power/${a}`, { origin })).statusCode, 401, `ohne Anmeldung: ${a}`);
    }
    assert.equal((await post("/api/worker/power", {}, { id: "x" })).statusCode, 401);
    assert.equal((await post("/api/gpu/power/shutdown", ui)).statusCode, 400, "Worker offline");
    const token = (await post("/api/gpu/tokens", ui, { name: "PC" })).json().token as string;
    const w = { "x-agentdeck-token": token };
    const beat = async (workerVersion: string) => (await post("/api/worker/heartbeat", w, { workerVersion, mac: MAC })).json();
    await beat("0.15.0");
    assert.equal((await post("/api/gpu/power/shutdown", ui)).statusCode, 400, "Worker zu alt");
    assert.equal((await beat("0.16.0")).power, null);
    assert.equal((await post("/api/gpu/power/shutdown", ui)).statusCode, 200);
    const job = (await post("/api/gpu/jobs", ui, { kind: "ping", params: {} })).json().job;
    await post(`/api/gpu/jobs/${job.id}/approve`, ui);
    assert.equal((await post("/api/worker/claim", w, { kinds: ["ping"] })).json().job, null, "keine neuen Aufträge");
    const cmd = (await beat("0.16.0")).power;
    assert.equal(cmd.action, "shutdown");
    assert.equal((await post("/api/worker/power", w, { id: cmd.id, error: null })).statusCode, 200);
    const st = (await app.inject({ url: "/api/gpu", headers: ui })).json().power;
    assert.deepEqual([st.mac, st.shutdown.phase, st.canShutdown], [MAC, "countdown", true]);
    await post("/api/gpu/power/cancel", ui);
    await post("/api/worker/power", w, { id: (await beat("0.16.0")).power.id, error: null });
    assert.equal((await post("/api/worker/claim", w, { kinds: ["ping"] })).json().job.id, job.id);
  } finally {
    await app.close();
  }
});
