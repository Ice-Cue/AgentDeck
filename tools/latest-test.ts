// Test „nur die neueste Antwort zählt“ (web/src/ui/latest.ts): node --test tools/latest-test.ts
// Vorschau und Anhänge-Panel: Kommt die Antwort für Datei/Sitzung A nach der für B an, gilt B.
import assert from "node:assert/strict";
import { test } from "node:test";
import { latestOnly } from "../web/src/ui/latest.ts";

test("ältere Antwort nach der neueren wird verworfen", async () => {
  const begin = latestOnly();
  let shown = "";
  const deferred = () => {
    let resolve!: (v: string) => void;
    const p = new Promise<string>((r) => (resolve = r));
    return { p, resolve };
  };
  const a = deferred();
  const b = deferred();
  const load = async (d: { p: Promise<string> }) => {
    const isLatest = begin();
    const v = await d.p;
    if (isLatest()) shown = v;
  };
  const la = load(a);
  const lb = load(b);
  b.resolve("B");
  a.resolve("A");
  await Promise.all([la, lb]);
  assert.equal(shown, "B");
});
