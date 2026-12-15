// Test der Login-Sperre: node --test tools/login-guard-test.ts
// Gleichzeitige Versuche: Laufende Prüfungen (Passwort-Hash dauert) müssen mitzählen, sonst kommen viele
// parallele Anfragen alle an der Sperre vorbei – und eine einzige Adresse löst die Gesamtsperre aus.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LoginGuard } from "../server/src/auth/login-guard.ts";

const opts = { maxFailuresPerIp: 5, maxFailuresGlobal: 20, lockMinutes: 15 };

test("gleichzeitig: höchstens maxFailuresPerIp Prüfungen je Adresse", () => {
  const g = new LoginGuard(opts);
  const started = Array.from({ length: 20 }, () => g.begin("10.0.0.1"));
  assert.equal(started.filter((a) => a.allowed).length, 5);
  for (const a of started) if (a.allowed) a.finish(false);
  assert.equal(g.check("10.0.0.1").allowed, false); // jetzt richtig gesperrt
});

test("eine Adresse allein löst die Gesamtsperre nicht aus", () => {
  const g = new LoginGuard(opts);
  for (const a of Array.from({ length: 20 }, () => g.begin("10.0.0.1"))) if (a.allowed) a.finish(false);
  assert.equal(g.check("10.0.0.2").allowed, true);
  assert.equal(g.begin("10.0.0.2").allowed, true);
});

test("Gesamtsperre zählt laufende Prüfungen verschiedener Adressen mit", () => {
  const g = new LoginGuard(opts);
  const started = Array.from({ length: 30 }, (_, i) => g.begin(`10.0.1.${i}`));
  assert.equal(started.filter((a) => a.allowed).length, 20);
  // bekannte Adresse (früher erfolgreich angemeldet) bleibt von der Gesamtsperre ausgenommen
  g.markKnown("192.168.1.10");
  assert.equal(g.begin("192.168.1.10").allowed, true);
});

test("finish ist mehrfach aufrufbar; ohne Ergebnis wird nur freigegeben", () => {
  const g = new LoginGuard(opts);
  const a = g.begin("10.0.0.3");
  assert.ok(a.allowed);
  a.finish(null);
  a.finish(false); // zweiter Aufruf ohne Wirkung
  for (let i = 0; i < 5; i++) {
    const b = g.begin("10.0.0.3");
    assert.ok(b.allowed, `Versuch ${i + 1}`);
    b.finish(null);
  }
});

test("Erfolg setzt den Zähler der Adresse zurück", () => {
  const g = new LoginGuard(opts);
  for (let i = 0; i < 4; i++) {
    const a = g.begin("10.0.0.4");
    if (a.allowed) a.finish(false);
  }
  const ok = g.begin("10.0.0.4");
  assert.ok(ok.allowed);
  ok.finish(true);
  for (let i = 0; i < 4; i++) {
    const a = g.begin("10.0.0.4");
    assert.ok(a.allowed);
    a.finish(false);
  }
});
