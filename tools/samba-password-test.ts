// Samba-Passwort anzeigen: node --test tools/samba-password-test.ts
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { registerSambaRoutes } from "../server/src/routes-samba.ts";

const Fastify = createRequire(new URL("../server/package.json", import.meta.url))("fastify") as typeof import("fastify").default;

test("Passwort nur auf Abruf und nur für das richtige Konto", async (ctx) => {
  const dir = mkdtempSync(join(tmpdir(), "samba-test-"));
  const app = Fastify();
  ctx.after(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  mkdirSync(join(dir, "requests"));
  const sharesFile = join(dir, "shares.conf");
  const credFile = join(dir, "user.cred");
  registerSambaRoutes(app, { dataDir: dir, sharesFile, credFile });
  const info = async () => (await app.inject("/api/samba")).json() as Record<string, unknown>;
  const pw = () => app.inject("/api/samba/password");

  assert.deepEqual(await info(), { enabled: false });
  assert.equal((await pw()).statusCode, 404);
  writeFileSync(sharesFile, "[wiki]\n   path = /v\n   valid users = deck-smb deck-notify\n");
  assert.equal((await info()).passwordSaved, false);
  const secret = "geheim = mit Leerzeichen & „ß“";
  writeFileSync(credFile, `username = deck-smb\npassword = ${secret}\n`);
  const i = await info();
  assert.equal(i.passwordSaved, true);
  assert.ok(!JSON.stringify(i).includes("geheim"), "die Übersicht darf das Passwort nicht enthalten");
  const r = await pw();
  assert.deepEqual(r.json(), { password: secret });
  assert.equal(r.headers["cache-control"], "no-store");
  writeFileSync(credFile, `username = anderer\npassword = ${secret}\n`);
  assert.equal((await pw()).statusCode, 404);
});
