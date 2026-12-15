// Test der Dialog-Warteschlange (web/src/ui/dialogQueue.ts): node --test tools/dialog-queue-test.ts
// Ein zweiter Dialog darf den offenen nicht verdrängen.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DialogQueue } from "../web/src/ui/dialogQueue.ts";

test("zweiter Dialog wartet, bis der erste beantwortet ist", () => {
  const q = new DialogQueue<string>();
  let renders = 0;
  q.subscribe(() => renders++);
  q.open("Löschen?");
  q.open(".gitignore ergänzen?");
  assert.equal(q.shown, "Löschen?");
  q.done();
  assert.equal(q.shown, ".gitignore ergänzen?");
  q.done();
  assert.equal(q.shown, null);
  assert.equal(renders, 3);
});
