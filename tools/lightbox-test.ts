// Test der Galerie-Großansicht (web/src/preview/lightbox.ts): node --test tools/lightbox-test.ts
// Kommt ein neues Bild vorne dazu, muss die Großansicht beim selben Bild bleiben.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openIndex, stepId } from "../web/src/preview/lightbox.ts";

test("neues Bild vorne: offenes Bild bleibt dasselbe", () => {
  const before = ["p:a.png", "p:b.png"];
  const after = ["p:neu.png", "p:a.png", "p:b.png"];
  const open = "p:b.png";
  assert.equal(before[openIndex(before, open)], "p:b.png");
  assert.equal(after[openIndex(after, open)], "p:b.png");
});

test("Bild gelöscht: keine Großansicht statt eines anderen Bildes", () => {
  assert.equal(openIndex(["p:a.png"], "p:b.png"), -1);
});

test("Blättern an den Enden bleibt stehen", () => {
  const ids = ["a", "b", "c"];
  assert.equal(stepId(ids, "b", 1), "c");
  assert.equal(stepId(ids, "c", 1), "c");
  assert.equal(stepId(ids, "a", -1), "a");
});
