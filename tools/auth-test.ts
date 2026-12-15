// Test der Zugangsprüfung: node --test tools/auth-test.ts
// Baut den echten Server mit Wegwerf-Ordnern und prüft, dass keine API-Route ohne Anmeldung erreichbar ist,
// auch nicht über umkodierte Pfade wie /%61pi/… (Fastify entschlüsselt vor der Routensuche).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../server/src/app.ts";
import { ConfigSchema } from "../server/src/config.ts";

const tmp = mkdtempSync(join(tmpdir(), "auth-test-"));
for (const d of ["data", "vault", "projekte"]) mkdirSync(join(tmp, d));
const config = ConfigSchema.parse({ server: { publicOrigins: ["https://deck.example.invalid"] } });
// nach dem Parsen gesetzt, damit der Test auch unter Windows (Pfade ohne führenden /) läuft
config.paths = { data: join(tmp, "data"), vault: join(tmp, "vault"), projects: join(tmp, "projekte") };
const app = await buildApp({ config, warnings: [], path: "test" });
await app.ready();
const origin = "https://deck.example.invalid";

test.after(async () => {
  await app.close();
  rmSync(tmp, { recursive: true, force: true });
});

// Varianten derselben Adresse, die ein Angreifer schicken könnte
const variants = (p: string) => [
  p,
  p.replace("/api/", "/%61pi/"),
  p.replace("/api/", "/ap%69/"),
  p.replace("/api/", "/%61%70%69/"),
  p.replace(/\/([a-z])/g, (m, c: string, i: number) => (i > 4 ? `/%${c.charCodeAt(0).toString(16)}` : m)),
];

const protectedRoutes: [string, string][] = [
  ["GET", "/api/terminals"],
  ["POST", "/api/terminals"],
  ["GET", "/api/files/roots"],
  ["PUT", "/api/files/content"],
  ["GET", "/api/settings"],
  ["PUT", "/api/settings/global"],
  ["GET", "/api/ai/profiles"],
  ["PUT", "/api/ai/providers"],
  ["GET", "/api/wiki/status"],
  ["GET", "/api/gpu"],
  ["POST", "/api/gpu/tokens"],
  ["GET", "/api/system"],
  ["GET", "/api/export"],
];

test("geschützte Routen ohne Anmeldung: 401, auch umkodiert", async () => {
  for (const [method, path] of protectedRoutes) {
    for (const url of variants(path)) {
      const r = await app.inject({ method: method as "GET", url, headers: { origin }, payload: method === "GET" ? undefined : {} });
      assert.ok(r.statusCode === 401 || r.statusCode === 403, `${method} ${url} → ${r.statusCode} ${r.body.slice(0, 80)}`);
    }
  }
});

test("ohne Anmeldung wird kein großer Body eingelesen", async () => {
  const big = Buffer.alloc(3 * 1024 * 1024, 1);
  const r = await app.inject({ method: "POST", url: "/api/logout", headers: { origin, "content-type": "application/octet-stream" }, payload: big });
  assert.equal(r.statusCode, 401);
});

test("öffentliche Routen bleiben erreichbar", async () => {
  assert.equal((await app.inject({ method: "GET", url: "/api/health" })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/api/session" })).statusCode, 200);
  const login = await app.inject({ method: "POST", url: "/api/login", headers: { origin }, payload: { password: "x".repeat(12) } });
  assert.equal(login.statusCode, 503); // noch kein Passwort gesetzt, aber die Route ist erreichbar
});

test("Login ohne erlaubten Origin wird abgelehnt", async () => {
  const r = await app.inject({ method: "POST", url: "/%61pi/login", payload: { password: "x".repeat(12) } });
  assert.equal(r.statusCode, 403);
});

test("Worker-Routen verlangen ihr Token", async () => {
  const r = await app.inject({ method: "POST", url: "/%61pi/worker/claim", remoteAddress: "192.168.1.50", payload: {} });
  assert.ok(r.statusCode === 401 || r.statusCode === 403, String(r.statusCode));
});

// Der Upload-Parser für Anhänge (octet-stream, Bilder, PDF) gilt serverweit. Seine 500-MB-Grenze darf
// nicht für Routen ohne Anmeldung gelten, sonst füllt ein anonymer Aufruf den Arbeitsspeicher.
test("große Bodys an Routen ohne Anmeldung werden vor dem Lesen abgewiesen (413)", async () => {
  const big = Buffer.alloc(2 * 1024 * 1024, 0x41);
  for (const [url, type] of [
    ["/api/login", "application/octet-stream"],
    ["/api/login", "image/png"],
    ["/api/worker/claim", "application/octet-stream"],
  ] as const) {
    const res = await app.inject({ method: "POST", url, headers: { origin, "content-type": type }, payload: big });
    assert.equal(res.statusCode, 413, `${url} (${type}): ${res.statusCode} ${res.body.slice(0, 120)}`);
  }
});
