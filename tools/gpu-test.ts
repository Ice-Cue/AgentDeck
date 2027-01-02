// Modultest der GPU-Warteschlange (Phase 10): node --test tools/gpu-test.ts
// Läuft ohne Server, mit einer Wegwerf-Datenbank und einem Wegwerf-Projekt im Temp-Ordner.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../server/src/db.ts";
import { checksumsOf, resolveInput, verifyChecksums } from "../server/src/gpu/inputs.ts";
import { GpuQueue } from "../server/src/gpu/queue.ts";
import { ipInNets } from "../server/src/routes-gpu.ts";

const tmp = mkdtempSync(join(tmpdir(), "gpu-test-"));
const db = openDatabase(join(tmp, "data"));
let changes = 0;
const q = new GpuQueue(db, () => changes++);
const proj = join(tmp, "projekt");
mkdirSync(join(proj, "szenen"), { recursive: true });
writeFileSync(join(proj, "szenen", "a.blend"), "BLENDER-v1");
writeFileSync(join(proj, "render.py"), "print('hallo')\n");
writeFileSync(join(tmp, "geheim.txt"), "nicht lesen");

test.after(() => {
  db.close();
  rmSync(tmp, { recursive: true, force: true });
});

test("Netzprüfung", () => {
  const nets = ["192.168.1.0/24", "10.8.0.0/24"];
  assert.equal(ipInNets("192.168.1.55", nets), true);
  assert.equal(ipInNets("::ffff:10.8.0.3", nets), true);
  assert.equal(ipInNets("192.168.2.5", nets), false);
  assert.equal(ipInNets("8.8.8.8", nets), false);
  assert.equal(ipInNets("127.0.0.1", []), true);
  assert.equal(ipInNets("fe80::1", nets), false);
  assert.equal(ipInNets("192.168.1.5", ["0.0.0.0/0"]), true);
});

test("Eingaben nur im Projekt", async () => {
  await assert.rejects(resolveInput(proj, "../geheim.txt"), /Ungültiger Pfad/);
  await assert.rejects(resolveInput(proj, "/etc/passwd"), /Ungültiger Pfad/);
  await assert.rejects(resolveInput(proj, "fehlt.blend"), /gibt es im Projekt nicht/);
  await assert.rejects(resolveInput(proj, "szenen"), /keine Datei/);
  try {
    symlinkSync(join(tmp, "geheim.txt"), join(proj, "link.txt"));
    await assert.rejects(resolveInput(proj, "link.txt"), /aus dem Projekt hinaus/);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EPERM") throw err; // Windows ohne Symlink-Recht
  }
  assert.ok((await resolveInput(proj, "szenen/a.blend")).endsWith("a.blend"));
});

test("Ablauf: anlegen, freigeben, abholen, fertig", async () => {
  const inputs = ["szenen/a.blend", "render.py"];
  const j = q.create({ kind: "blender", project: "projekt", title: "T1", params: { blend: "szenen/a.blend" }, inputs, source: "ui" });
  assert.equal(j.status, "wartet-auf-freigabe");
  assert.equal(q.pendingCount(), 1);
  const tok = q.createToken("PC");
  const t = q.verifyToken(tok.token)!;
  assert.ok(t);
  // nicht freigegeben → nichts abzuholen
  assert.equal(await q.claim(t.id, async () => null), null);
  const sums = await checksumsOf(proj, inputs);
  const a = q.approve(j.id, sums, "ui");
  assert.equal(a.status, "freigegeben");
  assert.throws(() => q.approve(j.id, sums, "ui"), /wartet nicht/);
  const c = await q.claim(t.id, async (job) => verifyChecksums(proj, job.checksums ?? {}));
  assert.equal(c?.id, j.id);
  assert.equal(c?.status, "laeuft");
  // nur ein Auftrag gleichzeitig
  const j2 = q.create({ kind: "ping", project: null, title: "T2", params: {}, inputs: [], source: "ui" });
  q.approve(j2.id, {}, "ui");
  assert.equal(await q.claim(t.id, async () => null), null);
  assert.deepEqual(q.appendLog(j.id, t.id, "Zeile 1\n"), { cancel: false });
  q.finish(j.id, t.id, { status: "fertig", result: { ok: true } });
  assert.equal(q.get(j.id)?.status, "fertig");
  assert.equal(q.get(j.id)?.log, "Zeile 1\n");
  // jetzt der Testauftrag
  assert.equal((await q.claim(t.id, async () => null))?.id, j2.id);
  q.finish(j2.id, t.id, { status: "fertig" });
});

test("Eingabe nach Freigabe geändert", async () => {
  const tok = q.createToken("PC2");
  const t = q.verifyToken(tok.token)!;
  const j = q.create({ kind: "blender", project: "projekt", title: "T3", params: {}, inputs: ["szenen/a.blend"], source: "ui" });
  q.approve(j.id, await checksumsOf(proj, ["szenen/a.blend"]), "ui");
  writeFileSync(join(proj, "szenen", "a.blend"), "BLENDER-v2");
  const c = await q.claim(t.id, async (job) => verifyChecksums(proj, job.checksums ?? {}));
  assert.equal(c, null);
  const after = q.get(j.id)!;
  assert.equal(after.status, "fehler");
  assert.match(after.error ?? "", /Eingabe nach Freigabe geändert: szenen\/a\.blend/);
});

test("Reihenfolge, Abbruch, Ablehnen, Entfernen", async () => {
  const mk = (title: string) => q.create({ kind: "ping", project: null, title, params: {}, inputs: [], source: "ui" });
  const [a, b, c] = [mk("A"), mk("B"), mk("C")];
  for (const j of [a, b, c]) q.approve(j.id, {}, "ui");
  q.move(c.id, "up");
  const order = q.list(0).filter((j) => j.status === "freigegeben").map((j) => j.title);
  assert.deepEqual(order, ["A", "C", "B"]);
  assert.equal(q.cancel(b.id), "abgebrochen");
  const d = mk("D");
  q.reject(d.id);
  assert.equal(q.get(d.id)?.status, "abgelehnt");
  assert.throws(() => q.move(d.id, "up"), /Nur freigegebene/);
  // laufender Auftrag: nur Signal; der Herzschlag liefert es an den Worker
  const tok = q.createToken("PC3");
  const t = q.verifyToken(tok.token)!;
  const run = (await q.claim(t.id, async () => null))!;
  assert.equal(run.title, "A");
  assert.equal(q.cancel(run.id), "angefordert");
  assert.deepEqual(q.heartbeat(t, "192.168.1.9", { hostname: "PC", workerVersion: "1", blenderVersion: null, blenderDevices: null, comfyReachable: false, comfyInfo: null, comfyAutostart: null, comfyByWorker: null, ffmpegVersion: null, currentJob: run.id }).cancel, [run.id]);
  assert.equal(q.appendLog(run.id, t.id, "").cancel, true);
  q.finish(run.id, t.id, { status: "abgebrochen" });
  assert.throws(() => q.remove(c.id), /Nur beendete/);
  q.remove(d.id);
  assert.equal(q.get(d.id), null);
});

test("Token: Hash, Widerruf, fremde Aufträge", async () => {
  const tok = q.createToken("Alt");
  assert.ok(tok.token.startsWith("adw_"));
  const row = db.prepare("SELECT hash FROM worker_tokens WHERE id = ?").get(tok.id) as { hash: string };
  assert.notEqual(row.hash, tok.token);
  assert.ok(q.verifyToken(tok.token));
  assert.equal(q.verifyToken("adw_falsch-falsch-falsch-falsch"), null);
  assert.equal(q.verifyToken("irgendwas"), null);
  // fremder Worker darf nicht melden
  const other = q.verifyToken(q.createToken("Andere").token)!;
  const mine = q.verifyToken(tok.token)!;
  const j = q.create({ kind: "ping", project: null, title: "X", params: {}, inputs: [], source: "ui" });
  q.approve(j.id, {}, "ui");
  // vorher hängende Aufträge aufräumen
  for (const r of q.list(0).filter((x) => x.status === "freigegeben" && x.id !== j.id)) q.cancel(r.id);
  const got = (await q.claim(mine.id, async () => null))!;
  assert.equal(got.id, j.id);
  assert.throws(() => q.finish(j.id, other.id, { status: "fertig" }), /anderen Worker/);
  q.revokeToken(tok.id);
  assert.equal(q.verifyToken(tok.token), null);
  assert.throws(() => q.deleteToken(other.id), /Nur widerrufene/);
  q.deleteToken(tok.id);
  // verwaister Auftrag: Herzschlag ohne currentJob nach > 30 s
  db.prepare("UPDATE gpu_jobs SET started_at = ? WHERE id = ?").run(Date.now() - 60_000, j.id);
  db.prepare("UPDATE gpu_jobs SET worker_token = ? WHERE id = ?").run(other.id, j.id);
  q.heartbeat(other, "10.8.0.2", { hostname: null, workerVersion: null, blenderVersion: null, blenderDevices: null, comfyReachable: null, comfyInfo: null, comfyAutostart: null, comfyByWorker: null, ffmpegVersion: null, currentJob: null });
  assert.equal(q.get(j.id)?.status, "fehler");
  assert.ok(q.workerState(45).online);
  assert.equal(q.workerState(45).ip, "10.8.0.2");
  assert.ok(changes > 0);
});

// ---------- Worker verschwindet mit laufendem Auftrag (Warteschlange darf nicht für immer hängen) ----------
test("verschwundener Worker: laufender Auftrag wird beendet, neuer Worker kann abholen", async () => {
  const db2 = openDatabase(join(tmp, "data-gone"));
  const q2 = new GpuQueue(db2, () => {}, { workerGoneMs: 200 });
  try {
    const a = q2.verifyToken(q2.createToken("Alt").token)!;
    const b = q2.verifyToken(q2.createToken("Neu").token)!;
    const j1 = q2.create({ kind: "ping", project: null, title: "1", params: {}, inputs: [], source: "ui" });
    const j2 = q2.create({ kind: "ping", project: null, title: "2", params: {}, inputs: [], source: "ui" });
    q2.approve(j1.id, {}, "ui");
    q2.approve(j2.id, {}, "ui");
    assert.equal((await q2.claim(a.id, async () => null))?.id, j1.id);
    // solange Worker A sich meldet: nichts für B
    assert.equal(await q2.claim(b.id, async () => null), null);
    await new Promise((r) => setTimeout(r, 300)); // A meldet sich nicht mehr
    const got = await q2.claim(b.id, async () => null);
    assert.equal(got?.id, j2.id);
    assert.equal(q2.get(j1.id)?.status, "fehler");
  } finally {
    db2.close();
  }
});

test("Token widerrufen beendet seine laufenden Aufträge; Abbruch bei verschwundenem Worker sofort", async () => {
  const db3 = openDatabase(join(tmp, "data-revoke"));
  const q3 = new GpuQueue(db3, () => {}, { workerGoneMs: 200 });
  try {
    const tok = q3.createToken("PC");
    const a = q3.verifyToken(tok.token)!;
    const j1 = q3.create({ kind: "ping", project: null, title: "1", params: {}, inputs: [], source: "ui" });
    q3.approve(j1.id, {}, "ui");
    await q3.claim(a.id, async () => null);
    q3.revokeToken(tok.id);
    assert.equal(q3.get(j1.id)?.status, "fehler");

    const a2 = q3.verifyToken(q3.createToken("PC2").token)!;
    const j2 = q3.create({ kind: "ping", project: null, title: "2", params: {}, inputs: [], source: "ui" });
    q3.approve(j2.id, {}, "ui");
    await q3.claim(a2.id, async () => null);
    assert.equal(q3.cancel(j2.id), "angefordert"); // Worker gerade noch da: Signal
    db3.prepare("UPDATE gpu_jobs SET cancel_requested = 0 WHERE id = ?").run(j2.id);
    await new Promise((r) => setTimeout(r, 300));
    // expireLost läuft beim Auflisten; Abbruch auf einen verlorenen Auftrag beendet ihn direkt
    db3.prepare("UPDATE gpu_jobs SET status = 'laeuft' WHERE id = ?").run(j2.id);
    assert.equal(q3.cancel(j2.id), "abgebrochen");
  } finally {
    db3.close();
  }
});

test("Blender-Gerät „Automatisch“ wählt die beste gemeldete Grafikkarte", async () => {
  const { blenderPlan, resolveBlenderDevice } = await import("../server/src/gpu/plan.ts");
  const nvidia = [
    { type: "CUDA" as const, name: "NVIDIA GeForce RTX 5080" },
    { type: "OPTIX" as const, name: "NVIDIA GeForce RTX 5080" },
  ];
  assert.equal(resolveBlenderDevice("AUTO", nvidia), "OPTIX");
  assert.equal(resolveBlenderDevice("AUTO", [{ type: "HIP", name: "AMD Radeon RX 6800 XT" }]), "HIP");
  assert.equal(resolveBlenderDevice("AUTO", []), "", "keine Karte: wie in Blender");
  assert.equal(resolveBlenderDevice("AUTO", null), "", "älterer Worker ohne Meldung");
  assert.equal(resolveBlenderDevice("CUDA", nvidia), "CUDA", "feste Wahl bleibt");
  assert.equal(resolveBlenderDevice("", nvidia), "");
  const plan = blenderPlan("j1", { blend: "a.blend", output: "out/####", frame: 1, animation: false }, { device: resolveBlenderDevice("AUTO", nvidia), freeComfy: false });
  assert.deepEqual(plan.args.slice(-3), ["--", "--cycles-device", "OPTIX"]);
});
