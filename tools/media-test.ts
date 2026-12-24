// Videos/Audio ausliefern (Range, MIME, Vorschau-Art): node --test tools/media-test.ts
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../server/src/app.ts";
import { Credentials } from "../server/src/auth/credentials.ts";
import { hashPassword } from "../server/src/auth/password.ts";
import { ConfigSchema } from "../server/src/config.ts";
import { parseRange } from "../server/src/files/range.ts";

test("parseRange", () => {
  assert.deepEqual(parseRange("bytes=0-", 100), { start: 0, length: 100 });
  assert.deepEqual(parseRange("bytes=10-19", 100), { start: 10, length: 10 });
  assert.deepEqual(parseRange("bytes=90-500", 100), { start: 90, length: 10 });
  assert.deepEqual(parseRange("bytes=-5", 100), { start: 95, length: 5 });
  assert.deepEqual(parseRange("bytes=-500", 100), { start: 0, length: 100 });
  for (const h of [undefined, "", "bytes=-", "bytes=0-1,5-6", "zeilen=0-1", "bytes=9-3"]) assert.equal(parseRange(h, 100), null, String(h));
  for (const h of ["bytes=100-", "bytes=-0"]) assert.equal(parseRange(h, 100), "invalid", h);
  assert.equal(parseRange("bytes=0-", 0), "invalid");
});

const tmp = mkdtempSync(join(tmpdir(), "media-test-"));
for (const d of ["data", "vault", "projekte/demo"]) mkdirSync(join(tmp, d), { recursive: true });
const data = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));
for (const n of ["film.mp4", "Ton.MP3", "daten.bin"]) writeFileSync(join(tmp, "projekte/demo", n), data);
writeFileSync(join(tmp, "projekte/demo/seite.html"), "<video src=film.mp4></video>");
const config = ConfigSchema.parse({ server: { publicOrigins: ["https://deck.example.invalid"] }, auth: { cookieSecure: false } });
config.paths = { data: join(tmp, "data"), vault: join(tmp, "vault"), projects: join(tmp, "projekte") };
new Credentials(config.paths.data).setHash(await hashPassword("testpasswort-123456"));
const app = await buildApp({ config, warnings: [], path: "test" });
await app.ready();
const origin = "https://deck.example.invalid";
const login = await app.inject({ method: "POST", url: "/api/login", headers: { origin }, payload: { password: "testpasswort-123456" } });
const cookie = String(login.headers["set-cookie"]).split(";")[0]!;
test.after(async () => {
  await app.close();
  rmSync(tmp, { recursive: true, force: true });
});
const get = (url: string, headers: Record<string, string> = {}) => app.inject({ method: "GET", url, headers: { origin, cookie, ...headers } });
const raw = (name: string, headers?: Record<string, string>, extra = "") => get(`/api/files/raw?root=projekte&path=demo/${name}${extra}`, headers);

test("ganze Datei und Teilbereiche", async () => {
  const full = await raw("film.mp4");
  assert.equal(full.statusCode, 200, full.body);
  assert.equal(full.headers["content-type"], "video/mp4");
  assert.equal(full.headers["accept-ranges"], "bytes");
  assert.match(String(full.headers["content-disposition"]), /^inline/);
  assert.deepEqual(full.rawPayload, data);

  const part = await raw("film.mp4", { range: "bytes=300-399" });
  assert.equal(part.statusCode, 206);
  assert.equal(part.headers["content-range"], "bytes 300-399/1000");
  assert.equal(part.headers["content-length"], "100");
  assert.deepEqual(part.rawPayload, data.subarray(300, 400));

  const bad = await raw("film.mp4", { range: "bytes=1000-" });
  assert.equal(bad.statusCode, 416);
  assert.equal(bad.headers["content-range"], "bytes */1000");

  const same = await raw("film.mp4", { range: "bytes=0-9", "if-range": String(full.headers["last-modified"]) });
  assert.equal(same.statusCode, 206);
  const changed = await raw("film.mp4", { range: "bytes=0-9", "if-range": "Thu, 01 Jan 1970 00:00:00 GMT" });
  assert.equal(changed.statusCode, 200);
});

test("Herunterladen und Binärdateien bleiben Anhang", async () => {
  for (const r of [await raw("film.mp4", {}, "&download=1"), await raw("daten.bin")]) {
    assert.equal(r.headers["content-type"], "application/octet-stream");
    assert.match(String(r.headers["content-disposition"]), /^attachment/);
  }
});

test("Vorschau-Art und Anmeldung", async () => {
  const kind = async (n: string) => (await get(`/api/files/content?root=projekte&path=demo/${n}`)).json() as { kind: string; mime?: string };
  assert.deepEqual([(await kind("film.mp4")).kind, (await kind("film.mp4")).mime], ["media", "video/mp4"]);
  assert.deepEqual([(await kind("Ton.MP3")).kind, (await kind("Ton.MP3")).mime], ["media", "audio/mpeg"]);
  assert.equal((await kind("daten.bin")).kind, "binary");
  assert.equal((await app.inject({ method: "GET", url: "/api/files/raw?root=projekte&path=demo/film.mp4", headers: { range: "bytes=0-9" } })).statusCode, 401);
});

test("Video in der HTML-Ansicht", async () => {
  const v = await app.inject({ method: "POST", url: "/api/files/view-token", headers: { origin, cookie }, payload: { root: "projekte", path: "demo/seite.html" } });
  const url = (v.json() as { url: string }).url.replace("seite.html", "film.mp4");
  const r = await get(url, { range: "bytes=-10" });
  assert.equal(r.statusCode, 206, r.body);
  assert.equal(r.headers["content-type"], "video/mp4");
  assert.deepEqual(r.rawPayload, data.subarray(990));
});
