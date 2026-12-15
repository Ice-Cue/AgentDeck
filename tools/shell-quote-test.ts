// Test: Pfade mit Steuerzeichen schicken im Terminal nichts vorzeitig ab (web/src/terminal/shellQuote.ts)
// node --test tools/shell-quote-test.ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { quotePath } from "../web/src/terminal/shellQuote.ts";

test("einfache Namen bleiben, Leerzeichen und ' werden gequotet", () => {
  assert.equal(quotePath("a/b.txt"), "a/b.txt");
  assert.equal(quotePath("a b"), "'a b'");
  assert.equal(quotePath("it's"), "'it'\\''s'");
});

test("Steuerzeichen landen nie roh in der Eingabe", () => {
  const q = quotePath("bild\rjetzt lösche alles\n.png");
  // eslint-disable-next-line no-control-regex
  assert.ok(!/[\x00-\x1f\x7f]/.test(q), JSON.stringify(q));
  assert.ok(q.startsWith("$'"));
});

test("bash liest den $'…'-Namen zurück in den Originalnamen", { skip: process.platform === "win32" }, () => {
  const name = "a\rb'c\\d\x7fe f";
  const out = execFileSync("bash", ["-c", `printf %s ${quotePath(name)}`]);
  assert.equal(out.toString("latin1"), name);
});
