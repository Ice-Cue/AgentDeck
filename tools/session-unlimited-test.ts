// Test der Anmeldung „unbegrenzt“ (auth.sessionHours = 0): node --test tools/session-unlimited-test.ts
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { SessionStore, SLIDING_MS } from "../server/src/auth/sessions.ts";
import { openDatabase } from "../server/src/db.ts";

const tmp = mkdtempSync(join(tmpdir(), "adsess-"));
const db = openDatabase(tmp);
after(() => {
  db.close();
  rmSync(tmp, { recursive: true, force: true });
});
const store = new SessionStore(db, 12);
const DAY = 24 * 3600_000;
const setExpiry = (token: string, expiresAt: number) => {
  const id = store.validate(token)!.id;
  db.prepare("UPDATE sessions SET expires_at = ? WHERE id = ?").run(expiresAt, id);
};

test("normale Anmeldung: feste Laufzeit, keine Verlängerung", () => {
  const { token, expiresAt } = store.create("1.2.3.4", "t", 48);
  assert.ok(Math.abs(expiresAt - (Date.now() + 48 * 3600_000)) < 5000);
  const s = store.validate(token)!;
  assert.equal(s.sliding, false);
  assert.equal(s.renewed, undefined);
  setExpiry(token, Date.now() + 1000);
  assert.ok(store.validate(token)!.expiresAt < Date.now() + 2000, "nicht verlängert");
  setExpiry(token, Date.now() - 1);
  assert.equal(store.validate(token), null, "abgelaufen");
});

test("unbegrenzt: 400 Tage, Verlängerung höchstens einmal am Tag", () => {
  const { token, expiresAt } = store.create("1.2.3.4", "t", 48, true);
  assert.ok(Math.abs(expiresAt - (Date.now() + SLIDING_MS)) < 5000);
  // frisch: keine Verlängerung (weniger als ein Tag seit dem Setzen)
  assert.equal(store.validate(token)!.renewed, undefined);
  // vor 2 Tagen zuletzt verlängert: jetzt wieder auf 400 Tage
  setExpiry(token, Date.now() + SLIDING_MS - 2 * DAY);
  const s = store.validate(token)!;
  assert.equal(s.renewed, true);
  assert.ok(Math.abs(s.expiresAt - (Date.now() + SLIDING_MS)) < 5000);
  assert.equal(store.validate(token)!.renewed, undefined, "gleich danach nicht noch einmal");
  // über 400 Tage unbenutzt: abgelaufen wie jede Anmeldung
  setExpiry(token, Date.now() - 1);
  assert.equal(store.validate(token), null);
});

test("Abmelden beendet auch eine unbegrenzte Anmeldung", () => {
  const { token } = store.create(undefined, undefined, undefined, true);
  store.delete(token);
  assert.equal(store.validate(token), null);
});

test("Einstellung: 0 heißt unbegrenzt, sonst gilt der Bereich", async () => {
  const { SETTINGS, checkSettingValue } = await import("../shared/src/settings.ts");
  const def = SETTINGS.find((d) => d.key === "auth.sessionHours")!;
  assert.equal(def.unlimited?.value, 0);
  assert.equal(checkSettingValue(def, 0), null);
  assert.equal(checkSettingValue(def, 48), null);
  assert.notEqual(checkSettingValue(def, 0.1), null);
  assert.notEqual(checkSettingValue(def, 721), null);
  assert.equal(SETTINGS.some((d) => d.key === "auth.sessionUnlimited"), false);
});

test("Anmeldung: Haken „Angemeldet bleiben“ ist optional und nur ein Wahrheitswert", async () => {
  const { LoginRequest } = await import("../shared/src/api.ts");
  assert.equal(LoginRequest.safeParse({ password: "x" }).success, true);
  assert.equal(LoginRequest.safeParse({ password: "x", remember: true }).data?.remember, true);
  assert.equal(LoginRequest.safeParse({ password: "x", remember: "ja" }).success, false);
});
