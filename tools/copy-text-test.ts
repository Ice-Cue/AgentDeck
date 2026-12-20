// Test: Kopierter Terminal-Text kommt ohne Claude-Einrückung in die Zwischenablage (web/src/terminal/copyText.ts)
// node --test tools/copy-text-test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { tidyCopiedText } from "../web/src/terminal/copyText.ts";

test("Claude-Antwort ab Satzanfang: Einrückung der Folgezeilen fällt weg", () => {
  const sel = "Das Setup ist fertig.   \n  Es liegt unter P:\\x.  \n\n  1.4.5 enthält:\n  - Vorschau\n    vor dem Druck";
  assert.equal(tidyCopiedText(sel), "Das Setup ist fertig.\nEs liegt unter P:\\x.\n\n1.4.5 enthält:\n- Vorschau\n  vor dem Druck");
});

test("ganze Zeilen markiert: gemeinsame Einrückung weg, relative bleibt", () => {
  assert.equal(tidyCopiedText("    if (a) {\n      b();\n    }\n"), "if (a) {\n  b();\n}\n");
});

test("mit Punkt am Anfang: erste Zeile bleibt, Rest rückt nach links", () => {
  assert.equal(tidyCopiedText("● Fertig.\n  Bitte prüfen."), "● Fertig.\nBitte prüfen.");
});

test("eine Zeile, CRLF und Text ohne Einrückung", () => {
  assert.equal(tidyCopiedText("   hallo  "), "hallo");
  assert.equal(tidyCopiedText("  a\r\n  b"), "a\nb");
  assert.equal(tidyCopiedText("a\n  b\nc"), "a\n  b\nc");
});
