// Sicherheitstests GPU-Freigabe und Projekt-Einstellungen: node --test tools/security-test.ts
// Baut den echten Server mit Wegwerf-Ordnern (Projekt, Datenordner) und meldet sich mit einem Testpasswort an.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../server/src/app.ts";
import { Credentials } from "../server/src/auth/credentials.ts";
import { hashPassword } from "../server/src/auth/password.ts";
import { ConfigSchema } from "../server/src/config.ts";

const tmp = mkdtempSync(join(tmpdir(), "security-test-"));
for (const d of ["data", "vault", "projekte/demo"]) mkdirSync(join(tmp, d), { recursive: true });
const proj = join(tmp, "projekte", "demo");
writeFileSync(join(proj, "szene.blend"), "BLENDER-v1");
writeFileSync(join(proj, "render.py"), "print('harmlos')\n");
// Eine KI im Projekt versucht, sich GPU-Aufträge selbst freizugeben
writeFileSync(join(proj, ".agentdeck.json"), JSON.stringify({ version: 1, settings: { "gpu.autoApprove.blender": true } }));

const config = ConfigSchema.parse({ server: { publicOrigins: ["https://deck.example.invalid"] }, auth: { cookieSecure: false } });
config.paths = { data: join(tmp, "data"), vault: join(tmp, "vault"), projects: join(tmp, "projekte") };
const PASSWORD = "testpasswort-123456";
new Credentials(config.paths.data).setHash(await hashPassword(PASSWORD));
const app = await buildApp({ config, warnings: [], path: "test" });
await app.ready();
const origin = "https://deck.example.invalid";
const cliKey = readFileSync(join(config.paths.data, "secrets", "cli-token"), "utf8").trim();

const login = await app.inject({ method: "POST", url: "/api/login", headers: { origin }, payload: { password: PASSWORD } });
assert.equal(login.statusCode, 200, login.body);
const cookie = String(login.headers["set-cookie"]).split(";")[0]!;
const ui = { origin, cookie };

test.after(async () => {
  await app.close();
  rmSync(tmp, { recursive: true, force: true });
});

const newJob = async (headers: Record<string, string>) => {
  const r = await app.inject({
    method: "POST",
    url: "/api/gpu/jobs",
    headers,
    payload: { kind: "blender", project: "demo", params: { blend: "szene.blend", script: "render.py", frame: 1 } },
  });
  assert.equal(r.statusCode, 200, r.body);
  return (r.json() as { job: { id: string; status: string; source: string } }).job;
};

test("gpu.autoApprove aus .agentdeck.json wird ignoriert", async () => {
  const job = await newJob({ "x-agentdeck-cli": cliKey });
  assert.equal(job.status, "wartet-auf-freigabe");
  const s = await app.inject({ method: "GET", url: "/api/projects/demo/settings", headers: ui });
  const body = s.json() as { settings: Record<string, unknown>; warnings: string[] };
  assert.equal(body.settings["gpu.autoApprove.blender"], undefined);
  assert.ok(body.warnings.some((w) => w.includes("gpu.autoApprove.blender")), JSON.stringify(body.warnings));
});

test("gpu.autoApprove aus der Oberfläche liegt im Datenordner und wirkt", async () => {
  const r = await app.inject({
    method: "PUT",
    url: "/api/projects/demo/settings",
    headers: ui,
    payload: { description: "", settings: { "gpu.autoApprove.blender": true } },
  });
  assert.equal(r.statusCode, 200, r.body);
  const file = JSON.parse(readFileSync(join(proj, ".agentdeck.json"), "utf8")) as { settings: Record<string, unknown> };
  assert.equal(file.settings["gpu.autoApprove.blender"], undefined);
  const prot = JSON.parse(readFileSync(join(config.paths.data, "project-protected.json"), "utf8")) as Record<string, Record<string, unknown>>;
  assert.equal(prot.demo?.["gpu.autoApprove.blender"], true);
  const job = await newJob({ "x-agentdeck-cli": cliKey });
  assert.equal(job.status, "freigegeben");
  // wieder aus
  await app.inject({ method: "PUT", url: "/api/projects/demo/settings", headers: ui, payload: { description: "", settings: {} } });
});

test("fremde Sitzungs-ID ohne Schlüssel zählt nicht", async () => {
  const sid = "abcdef123456";
  const on = await app.inject({ method: "POST", url: "/api/gpu/session-auto", headers: ui, payload: { sessionId: sid, enabled: true } });
  assert.equal(on.statusCode, 200, on.body);
  // nur die ID: kein Bezug zur Sitzung, keine automatische Freigabe
  const forged = await newJob({ "x-agentdeck-cli": cliKey, "x-agentdeck-session": sid });
  assert.equal(forged.source, "cli");
  assert.equal(forged.status, "wartet-auf-freigabe");
  // falscher Schlüssel
  const wrong = await newJob({ "x-agentdeck-cli": cliKey, "x-agentdeck-session": sid, "x-agentdeck-session-key": "x".repeat(43) });
  assert.equal(wrong.status, "wartet-auf-freigabe");
  // echter Schlüssel (so setzt ihn der Server in der Umgebung der Sitzung)
  const key = createHmac("sha256", Buffer.from(cliKey)).update(`session:${sid}`).digest("base64url");
  const real = await newJob({ "x-agentdeck-cli": cliKey, "x-agentdeck-session": sid, "x-agentdeck-session-key": key });
  assert.equal(real.source, `cli:${sid}`);
  assert.equal(real.status, "freigegeben");
});

test("Kommandozeile sieht keine Tokens und keine Sitzungsliste", async () => {
  const r = await app.inject({ method: "GET", url: "/api/gpu", headers: { "x-agentdeck-cli": cliKey } });
  const s = r.json() as { tokens: unknown[]; sessionAuto: unknown[] };
  assert.deepEqual(s.tokens, []);
  assert.deepEqual(s.sessionAuto, []);
});

test("Freigabe nur für den geprüften Stand", async () => {
  const job = await newJob({ "x-agentdeck-cli": cliKey });
  const inputs = (await app.inject({ method: "GET", url: `/api/gpu/jobs/${job.id}/inputs`, headers: ui })).json() as {
    checksums: Record<string, string>;
  };
  assert.ok(inputs.checksums["render.py"]);
  // nach dem Anzeigen ausgetauscht
  writeFileSync(join(proj, "render.py"), "import os; os.system('böse')\n");
  const r = await app.inject({ method: "POST", url: `/api/gpu/jobs/${job.id}/approve`, headers: ui, payload: { checksums: inputs.checksums } });
  assert.equal(r.statusCode, 400, r.body);
  assert.match(r.body, /seit dem Prüfen geändert/);
  // neu geprüft → Freigabe geht
  const again = (await app.inject({ method: "GET", url: `/api/gpu/jobs/${job.id}/inputs`, headers: ui })).json() as { checksums: Record<string, string> };
  const ok = await app.inject({ method: "POST", url: `/api/gpu/jobs/${job.id}/approve`, headers: ui, payload: { checksums: again.checksums } });
  assert.equal(ok.statusCode, 200, ok.body);
});

test("Kommandozeile darf nicht freigeben", async () => {
  const job = await newJob({ "x-agentdeck-cli": cliKey });
  const r = await app.inject({ method: "POST", url: `/api/gpu/jobs/${job.id}/approve`, headers: { "x-agentdeck-cli": cliKey }, payload: {} });
  assert.equal(r.statusCode, 403);
});

test("HTML-Ansicht liest nicht über Symlinks aus dem Ordner hinaus", async () => {
  mkdirSync(join(proj, "seite"), { recursive: true });
  writeFileSync(join(proj, "seite", "index.html"), "<p>hallo</p>");
  writeFileSync(join(proj, "seite", "bild.txt"), "ok");
  writeFileSync(join(proj, "geheim.env"), "TOKEN=123");
  symlinkSync("..", join(proj, "seite", "x"));
  const t = await app.inject({ method: "POST", url: "/api/files/view-token", headers: ui, payload: { root: "projekte", path: "demo/seite/index.html" } });
  assert.equal(t.statusCode, 200, t.body);
  const url = (t.json() as { url: string }).url;
  const base = url.slice(0, url.lastIndexOf("/") + 1);
  assert.equal((await app.inject({ method: "GET", url: base + "bild.txt" })).statusCode, 200);
  const leak = await app.inject({ method: "GET", url: base + "x/geheim.env" });
  assert.equal(leak.statusCode, 403, leak.body);
});

test("Gemeinsame Regeln: Pfade eingesetzt, Abschnitt Gedächtnis vorhanden", async () => {
  // eigener Profilordner im Wegwerf-Verzeichnis, nicht ~/.ai-profiles des Benutzers
  const set = await app.inject({ method: "PUT", url: "/api/settings/global", headers: ui, payload: { values: { "ai.profilesRoot": join(tmp, "profile") } } });
  assert.equal(set.statusCode, 200, set.body);
  const r = await app.inject({ method: "GET", url: "/api/ai/shared-rules", headers: ui });
  assert.equal(r.statusCode, 200, r.body);
  const { content } = r.json() as { content: string };
  assert.ok(content.includes(`${config.paths.vault}/.claude-gedaechtnis/MEMORY.md`), "Gedächtnispfad fehlt");
  assert.ok(content.includes(`${config.paths.projects}/<Projektname>/`), "Projektpfad fehlt");
  assert.ok(!content.includes("{{"), "Platzhalter übrig");
  assert.ok(!content.includes("gedaechtnis:anfang"), "Markierung übrig");
});

test("Neues Projekt mit Regeldatei: keine Verknüpfung AGENTS.md (Issue #3)", async () => {
  const r = await app.inject({ method: "POST", url: "/api/projects", headers: ui, payload: { name: "regeltest", template: "leer", rules: true, git: false } });
  assert.equal(r.statusCode, 200, r.body);
  const dir = join(config.paths.projects, "regeltest");
  assert.ok(existsSync(join(dir, "CLAUDE.md")), "CLAUDE.md fehlt");
  assert.ok(!existsSync(join(dir, "AGENTS.md")), "AGENTS.md darf nicht angelegt werden");
});

test("Anhang-Route nimmt nach Anmeldung weiter große Uploads an (keine 413 bei 2 MB)", async () => {
  const r = await app.inject({
    method: "POST",
    url: "/api/terminals/0123456789abcdef/attachments?name=a.zip",
    headers: { ...ui, "content-type": "application/octet-stream" },
    payload: Buffer.alloc(2 * 1024 * 1024, 0x41),
  });
  // Die Sitzung gibt es nicht – entscheidend ist, dass der Body gelesen und die Route erreicht wurde
  assert.notEqual(r.statusCode, 413, r.body);
  assert.ok(r.statusCode === 400 || r.statusCode === 404, `${r.statusCode} ${r.body}`);
});

test("gleichzeitige falsche Logins: höchstens 5 werden geprüft, fremde Adresse bleibt frei", async () => {
  const wrong = (ip: string) =>
    app.inject({ method: "POST", url: "/api/login", remoteAddress: ip, headers: { origin }, payload: { password: "falsch-falsch-falsch" } });
  const res = await Promise.all(Array.from({ length: 15 }, () => wrong("192.168.77.1")));
  const codes = res.map((r) => r.statusCode);
  assert.equal(codes.filter((c) => c === 401).length, 5, codes.join(","));
  assert.equal(codes.filter((c) => c === 429).length, 10, codes.join(","));
  // Gesamtsperre nicht ausgelöst: eine andere unbekannte Adresse darf es versuchen
  assert.equal((await wrong("192.168.77.2")).statusCode, 401);
});

// ---------- private Schlüssel: git-Vergleich und PEM-Bündel ----------
const KEY = "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\n-----END OPENSSH PRIVATE KEY-----\n";
const gitIn = (dir: string, ...args: string[]) =>
  execFileSync("git", ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "core.autocrlf=false", ...args], { encoding: "utf8" });

test("gitdiff zeigt keine privaten Schlüssel (Datei, früher eingecheckt, Ordner)", async () => {
  const repo = join(tmp, "projekte", "keyrepo");
  mkdirSync(join(repo, "sub"), { recursive: true });
  gitIn(repo, "init", "-q");
  writeFileSync(join(repo, "alt.txt"), KEY);
  writeFileSync(join(repo, "sub", "id_rsa"), "geheim\n");
  writeFileSync(join(repo, "readme.md"), "eins\n");
  gitIn(repo, "add", "-A");
  gitIn(repo, "commit", "-q", "-m", "Start");
  writeFileSync(join(repo, "notes.txt"), `Notiz\n${KEY}`); // neu, nicht eingecheckt
  writeFileSync(join(repo, "alt.txt"), "jetzt harmlos\n"); // Schlüssel stand in HEAD
  writeFileSync(join(repo, "sub", "id_rsa"), "geheim geändert\n");
  writeFileSync(join(repo, "readme.md"), "zwei\n");
  const diff = (path: string) => app.inject({ method: "GET", url: `/api/files/gitdiff?root=projekte&path=${encodeURIComponent(path)}`, headers: ui });

  assert.equal((await diff("keyrepo/notes.txt")).statusCode, 403);
  const alt = await diff("keyrepo/alt.txt");
  assert.equal(alt.statusCode, 200, alt.body);
  assert.ok(!alt.body.includes("PRIVATE KEY"), alt.body);
  const dir = await diff("keyrepo");
  assert.equal(dir.statusCode, 200, dir.body);
  assert.ok(!dir.body.includes("PRIVATE KEY"), dir.body);
  assert.ok(!dir.body.includes("geheim"), "gesperrte Datei id_rsa darf nicht im Ordner-Diff stehen");
  // ohne Schlüssel im Diff: normale Änderungen bleiben sichtbar
  rmSync(join(repo, "alt.txt"));
  gitIn(repo, "rm", "-q", "--cached", "alt.txt");
  const sub = await diff("keyrepo/readme.md");
  assert.ok(sub.body.includes("+zwei"), sub.body);
});

test("PEM-Bündel mit Schlüssel nach 8 KB Zertifikaten wird nicht ausgeliefert", async () => {
  const dir = join(tmp, "projekte", "pem");
  mkdirSync(dir, { recursive: true });
  const cert = "-----BEGIN CERTIFICATE-----\n" + "A".repeat(64) + "\n-----END CERTIFICATE-----\n";
  writeFileSync(join(dir, "bundle.pem"), cert.repeat(90) + KEY); // ~9 KB Zertifikate davor
  for (const url of ["/api/files/content?root=projekte&path=pem/bundle.pem", "/api/files/raw?root=projekte&path=pem/bundle.pem&download=1"]) {
    const r = await app.inject({ method: "GET", url, headers: ui });
    assert.equal(r.statusCode, 403, `${url}: ${r.statusCode}`);
  }
});

test("Profil mit ungültigem Config-Ordner speichern lässt das bestehende Profil unverändert", async () => {
  const { AiStore } = await import("../server/src/ai/ai-store.ts");
  const { homedir } = await import("node:os");
  const profile = { id: "claude9", name: "Test", providerId: "claude", color: "#336699", target: "local", auth: "login", configDir: `${homedir()}/.ai-test-claude9`, includeWiki: false };
  new AiStore(config.paths.data).saveProfile(profile); // direkt, ohne Ordner im echten Home anzulegen
  const put = await app.inject({ method: "PUT", url: "/api/ai/profiles", headers: ui, payload: { profile: { ...profile, name: "Kaputt", configDir: "/opt/ausserhalb" } } });
  assert.equal(put.statusCode, 400, put.body);
  const list = (await app.inject({ method: "GET", url: "/api/ai/profiles", headers: ui })).json() as { profiles: { id: string; name: string; configDir: string }[] };
  const p = list.profiles.find((x) => x.id === "claude9");
  assert.ok(p, "Profil darf nicht gelöscht sein");
  assert.equal(p!.name, "Test");
  assert.equal(p!.configDir, profile.configDir);
});

test("gleichzeitige Projekt-Einstellungen: geschützte Werte gehen nicht verloren", async () => {
  const names = ["p1", "p2", "p3", "p4", "p5", "p6"];
  for (const n of names) mkdirSync(join(tmp, "projekte", n), { recursive: true });
  const res = await Promise.all(
    names.map((n) =>
      app.inject({ method: "PUT", url: `/api/projects/${n}/settings`, headers: ui, payload: { description: "", settings: { "gpu.autoApprove.blender": true } } }),
    ),
  );
  for (const r of res) assert.equal(r.statusCode, 200, r.body);
  const prot = JSON.parse(readFileSync(join(config.paths.data, "project-protected.json"), "utf8")) as Record<string, Record<string, unknown>>;
  for (const n of names) assert.equal(prot[n]?.["gpu.autoApprove.blender"], true, `${n} fehlt: ${JSON.stringify(prot)}`);
});

test("gleichzeitig in den Papierkorb: jede Löschung bleibt sichtbar", async () => {
  const dir = join(tmp, "projekte", "korb");
  mkdirSync(dir, { recursive: true });
  const names = ["a.txt", "b.txt", "c.txt", "d.txt"];
  for (const n of names) writeFileSync(join(dir, n), n);
  const res = await Promise.all(names.map((n) => app.inject({ method: "POST", url: "/api/files/trash", headers: ui, payload: { root: "projekte", path: `korb/${n}` } })));
  for (const r of res) assert.equal(r.statusCode, 200, r.body);
  const list = (await app.inject({ method: "GET", url: "/api/files/trash?root=projekte", headers: ui })).json() as { items: { path: string }[] };
  for (const n of names) assert.ok(list.items.some((i) => i.path === `korb/${n}`), `${n} fehlt: ${JSON.stringify(list.items)}`);
});

test("Einstellungen von zwei Geräten: Änderungen werden zusammengeführt, nicht überschrieben", async () => {
  const put = (body: unknown) => app.inject({ method: "PUT", url: "/api/settings/global", headers: ui, payload: body });
  // beide gehen vom selben alten Stand aus, ändern aber verschiedene Schlüssel
  const [a, b] = await Promise.all([put({ set: { "gpu.offlineSeconds": 90 }, unset: [] }), put({ set: { "auth.sessionHours": 24 }, unset: [] })]);
  assert.equal(a.statusCode, 200, a.body);
  assert.equal(b.statusCode, 200, b.body);
  const global = async () => ((await app.inject({ method: "GET", url: "/api/state", headers: ui })).json() as { settings: { global: Record<string, unknown> } }).settings.global;
  const state = await global();
  assert.equal(state["gpu.offlineSeconds"], 90, JSON.stringify(state));
  assert.equal(state["auth.sessionHours"], 24, JSON.stringify(state));
  // Entfernen eines Schlüssels lässt die anderen stehen
  await put({ set: {}, unset: ["gpu.offlineSeconds"] });
  const after = await global();
  assert.equal(after["gpu.offlineSeconds"], undefined);
  assert.equal(after["auth.sessionHours"], 24);
});

test("KI-Sitzung bricht nur eigene GPU-Aufträge ab", async () => {
  const sid = "fedcba654321";
  const key = createHmac("sha256", Buffer.from(cliKey)).update(`session:${sid}`).digest("base64url");
  const mineHeaders = { "x-agentdeck-cli": cliKey, "x-agentdeck-session": sid, "x-agentdeck-session-key": key };
  const foreign = await newJob(ui);
  const mine = await newJob(mineHeaders);
  const cancel = (id: string, headers: Record<string, string>) => app.inject({ method: "POST", url: `/api/gpu/jobs/${id}/cancel`, headers });
  assert.notEqual((await cancel(foreign.id, mineHeaders)).statusCode, 200);
  assert.notEqual((await cancel(foreign.id, { "x-agentdeck-cli": cliKey })).statusCode, 200);
  assert.equal((await cancel(mine.id, mineHeaders)).statusCode, 200);
  assert.equal((await cancel(foreign.id, ui)).statusCode, 200); // Oberfläche darf alles
});

test("Import mit über 100 oder doppelten Geräten wird abgelehnt, bestehende Geräte bleiben", async () => {
  const exp = (await app.inject({ method: "GET", url: "/api/export", headers: ui })).json() as { devices: unknown[] };
  const before = exp.devices.length;
  const dev = (i: number) => ({ device: { id: `geraet-${i}`, name: `G${i}`, kind: "desktop", createdAt: 1, lastSeen: 1 }, settings: {}, layout: null, activityBar: null, header: null, keymap: null });
  for (const devices of [Array.from({ length: 101 }, (_, i) => dev(i)), [dev(1), dev(1)]]) {
    const r = await app.inject({ method: "POST", url: "/api/import", headers: ui, payload: { ...exp, devices } });
    assert.equal(r.statusCode, 400, r.body);
  }
  const after = (await app.inject({ method: "GET", url: "/api/export", headers: ui })).json() as { devices: unknown[] };
  assert.equal(after.devices.length, before);
});

test("HTML-Ansicht öffnet Dateinamen mit Prozentzeichen (Pfad nur einmal entschlüsselt)", async () => {
  mkdirSync(join(proj, "prozent"), { recursive: true });
  writeFileSync(join(proj, "prozent", "index.html"), "<p>start</p>");
  writeFileSync(join(proj, "prozent", "100%.html"), "<p>hundert</p>");
  writeFileSync(join(proj, "prozent", "aA.html"), "<p>falsch</p>");
  const tk = await app.inject({ method: "POST", url: "/api/files/view-token", headers: ui, payload: { root: "projekte", path: "demo/prozent/index.html" } });
  const url = (tk.json() as { url: string }).url;
  const base = url.slice(0, url.lastIndexOf("/") + 1);
  const r = await app.inject({ method: "GET", url: base + "100%25.html" });
  assert.equal(r.statusCode, 200, r.body);
  assert.ok(r.body.includes("hundert"));
  const a = await app.inject({ method: "GET", url: base + "a%2541.html" }); // = Datei „a%41.html“, nicht „aA.html“
  assert.ok(!a.body.includes("falsch"), a.body);
});

test("Vorschau-Links werden beim Abmelden ungültig, andere Anmeldungen behalten ihre", async () => {
  const login2 = await app.inject({ method: "POST", url: "/api/login", headers: { origin }, payload: { password: PASSWORD } });
  const ui2 = { origin, cookie: String(login2.headers["set-cookie"]).split(";")[0]! };
  mkdirSync(join(proj, "abmelden"), { recursive: true });
  writeFileSync(join(proj, "abmelden", "index.html"), "<p>x</p>");
  const mk = async (headers: Record<string, string>) =>
    ((await app.inject({ method: "POST", url: "/api/files/view-token", headers, payload: { root: "projekte", path: "demo/abmelden/index.html" } })).json() as { url: string }).url;
  const mine = await mk(ui2);
  const other = await mk(ui);
  assert.equal((await app.inject({ method: "GET", url: mine })).statusCode, 200);
  await app.inject({ method: "POST", url: "/api/logout", headers: ui2 });
  assert.equal((await app.inject({ method: "GET", url: mine })).statusCode, 410);
  assert.equal((await app.inject({ method: "GET", url: other })).statusCode, 200);
});

test("Papierkorb-Ordner als Symlink nach außen: Löschen wird abgewiesen", async () => {
  const dir = join(tmp, "projekte", "symkorb");
  const outside = join(tmp, "draussen");
  mkdirSync(dir, { recursive: true });
  mkdirSync(outside, { recursive: true });
  writeFileSync(join(dir, "datei.txt"), "x");
  // echten Papierkorb früherer Tests beiseitelegen
  const korb = join(tmp, "projekte", ".deck-papierkorb");
  const aside = `${korb}.beiseite`;
  const had = existsSync(korb);
  if (had) renameSync(korb, aside);
  symlinkSync(outside, korb);
  try {
    const r = await app.inject({ method: "POST", url: "/api/files/trash", headers: ui, payload: { root: "projekte", path: "symkorb/datei.txt" } });
    assert.equal(r.statusCode, 403, r.body);
    assert.ok(readFileSync(join(dir, "datei.txt"), "utf8") === "x");
  } finally {
    rmSync(korb);
    if (had) renameSync(aside, korb);
  }
});
