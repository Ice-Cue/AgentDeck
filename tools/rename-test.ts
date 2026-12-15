// Test „nie überschreiben“ beim Umbenennen (server/src/files/target.ts): node --test tools/rename-test.ts (Linux)
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LocalTarget } from "../server/src/files/target.ts";

const tmp = mkdtempSync(join(tmpdir(), "rename-test-"));
test.after(() => rmSync(tmp, { recursive: true, force: true }));
const tg = new LocalTarget("test");

test("zwei gleichzeitige Umbenennungen auf denselben Namen: keine Datei geht verloren", async () => {
  writeFileSync(join(tmp, "a.txt"), "A");
  writeFileSync(join(tmp, "b.txt"), "B");
  const r = await Promise.allSettled([tg.rename(join(tmp, "a.txt"), join(tmp, "ziel.txt")), tg.rename(join(tmp, "b.txt"), join(tmp, "ziel.txt"))]);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  // die unterlegene Datei liegt noch unter ihrem alten Namen
  const left = ["a.txt", "b.txt"].filter((n) => existsSync(join(tmp, n)));
  assert.equal(left.length, 1, "genau eine Datei muss unter ihrem alten Namen bleiben");
  assert.notEqual(readFileSync(join(tmp, "ziel.txt"), "utf8"), readFileSync(join(tmp, left[0]!), "utf8"));
});

test("Ordner auf leeren vorhandenen Ordner: wird nicht ersetzt", async () => {
  mkdirSync(join(tmp, "quelle"));
  writeFileSync(join(tmp, "quelle", "x"), "x");
  mkdirSync(join(tmp, "leer"));
  await assert.rejects(tg.rename(join(tmp, "quelle"), join(tmp, "leer")), /vergeben/);
  assert.ok(existsSync(join(tmp, "quelle", "x")));
  await tg.rename(join(tmp, "quelle"), join(tmp, "neu"));
  assert.ok(existsSync(join(tmp, "neu", "x")));
});
