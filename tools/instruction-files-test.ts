// Test der Projektregeln ohne Verknüpfung (Issue #3): node --test tools/instruction-files-test.ts
import assert from "node:assert/strict";
import { lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { ensureInstructionFile, POINTER_MARK } from "../server/src/ai/instruction-files.ts";

const tmp = mkdtempSync(join(tmpdir(), "adinstr-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const dir = (files: Record<string, string>) => {
  const d = mkdtempSync(join(tmp, `d${n++}-`));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(d, name), content);
  return d;
};

test("Codex und pi lesen CLAUDE.md selbst: keine Datei", () => {
  for (const id of ["codex", "pi"]) {
    const d = dir({ "CLAUDE.md": "# Regeln\n" });
    assert.deepEqual(ensureInstructionFile(d, "AGENTS.md", id, "de"), { action: "native", source: "CLAUDE.md" });
    assert.throws(() => lstatSync(join(d, "AGENTS.md")));
  }
});

test("Antigravity: echte Verweisdatei statt Verknüpfung, Sprache Englisch", () => {
  const d = dir({ "CLAUDE.md": "# Regeln\n" });
  assert.deepEqual(ensureInstructionFile(d, "AGENTS.md", "antigravity", "en"), { action: "pointer", source: "CLAUDE.md" });
  const st = lstatSync(join(d, "AGENTS.md"));
  assert.ok(st.isFile() && !st.isSymbolicLink());
  const text = readFileSync(join(d, "AGENTS.md"), "utf8");
  assert.ok(text.startsWith(POINTER_MARK));
  assert.match(text, /rules for this folder are in `CLAUDE\.md`/);
});

test("Antigravity mit GEMINI.md: nichts anlegen", () => {
  const d = dir({ "CLAUDE.md": "a", "GEMINI.md": "b" });
  assert.deepEqual(ensureInstructionFile(d, "AGENTS.md", "antigravity", "de"), { action: "native", source: "GEMINI.md" });
});

test("Claude in einem Codex-Projekt: CLAUDE.md importiert AGENTS.md", () => {
  const d = dir({ "AGENTS.md": "# Codex-Regeln\n" });
  assert.deepEqual(ensureInstructionFile(d, "CLAUDE.md", "claude", "de"), { action: "pointer", source: "AGENTS.md" });
  assert.match(readFileSync(join(d, "CLAUDE.md"), "utf8"), /^@AGENTS\.md$/m);
});

test("vorhandene Datei bleibt unberührt, ohne Quelle passiert nichts", () => {
  const d = dir({ "CLAUDE.md": "a", "AGENTS.md": "eigene" });
  assert.deepEqual(ensureInstructionFile(d, "AGENTS.md", "antigravity", "de"), { action: "none" });
  assert.equal(readFileSync(join(d, "AGENTS.md"), "utf8"), "eigene");
  assert.deepEqual(ensureInstructionFile(dir({}), "AGENTS.md", "antigravity", "de"), { action: "none" });
  assert.deepEqual(ensureInstructionFile(dir({ "CLAUDE.md": "a" }), "README.md", "antigravity", "de"), { action: "none" });
});
