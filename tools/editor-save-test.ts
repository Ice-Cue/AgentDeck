// Test „Speichern im Editor“: node --test tools/editor-save-test.ts
// Was während des Speicherns getippt wird, darf nach der Antwort des Servers nicht verschwinden,
// und der Tab muss dann weiter als ungespeichert gelten.
import assert from "node:assert/strict";
import { test } from "node:test";
import { afterSave } from "../web/src/editor/afterSave.ts";

test("während des Speicherns weitergetippt: Editor bleibt, Tab bleibt ungespeichert", () => {
  const r = afterSave("Hallo", "Hallo", "Hallo Welt");
  assert.equal(r.replaceWith, null);
  assert.equal(r.dirty, true);
});

test("weitergetippt und .editorconfig hat bereinigt: trotzdem nicht ersetzen", () => {
  const r = afterSave("a  \nb", "a\nb\n", "a  \nb und mehr");
  assert.equal(r.replaceWith, null);
  assert.equal(r.dirty, true);
});

test("nicht weitergetippt, Bereinigung: Editor übernimmt den gespeicherten Text", () => {
  const r = afterSave("a  \nb", "a\nb\n", "a  \nb");
  assert.equal(r.replaceWith, "a\nb\n");
  assert.equal(r.dirty, false);
});

test("nicht weitergetippt, keine Bereinigung: nichts ersetzen, gespeichert", () => {
  assert.deepEqual(afterSave("x", "x", "x"), { replaceWith: null, dirty: false });
});

test("getippt und wieder zurückgenommen bis zum gespeicherten Stand: gespeichert", () => {
  assert.deepEqual(afterSave("x ", "x", "x"), { replaceWith: null, dirty: false });
});
