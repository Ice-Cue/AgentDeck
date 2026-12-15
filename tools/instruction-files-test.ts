// Test der Projektregeln ohne Verknüpfung (Issue #3): node --test tools/instruction-files-test.ts
import assert from "node:assert/strict";
import { lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { ensureInstructionFile, migrateSharedRules, POINTER_MARK } from "../server/src/ai/instruction-files.ts";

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

test("gemeinsame Regeln: alte Anweisung „ln -s CLAUDE.md AGENTS.md“ wird ersetzt, Rest bleibt", () => {
  const old = [
    "# Gemeinsame Regeln",
    "",
    "- Das Wiki (Obsidian-Vault) liegt unter `/home/deck/vault`. Seine Regeln stehen in `/home/deck/vault/CLAUDE.md` (für Codex verknüpft als `AGENTS.md`).",
    "- Projekte liegen unter `/home/deck/projekte`.",
    "- Projektregeln stehen in der `CLAUDE.md` bzw. `AGENTS.md` des Projektordners (beide zeigen auf dieselbe Datei). Legst du in einem Projekt eine dieser Dateien an, die jeweils andere als Verknüpfung darauf anlegen (`ln -s CLAUDE.md AGENTS.md`).",
    "- Eigene Regel des Nutzers bleibt.",
    "",
  ].join("\n");
  const next = migrateSharedRules(old);
  assert.ok(!next.includes("ln -s"));
  assert.match(next, /Lege \*\*keine\*\* Verknüpfungen/);
  assert.match(next, /Seine Regeln stehen in `\/home\/deck\/vault\/CLAUDE\.md`\.\n/);
  assert.match(next, /Eigene Regel des Nutzers bleibt\./);
  assert.match(next, /Lege \*\*keine\*\* Verknüpfungen[^\n]*\n- Neue Projekte legst du mit `deck-project new <Name>` an/);
  assert.equal(migrateSharedRules(next), next, "zweiter Lauf ändert nichts");
  // Vorlagen enthalten die Anweisung nicht mehr, und eine umformulierte Zeile bleibt unberührt
  for (const f of ["shared-rules.md", "shared-rules.en.md"]) assert.ok(!readFileSync(new URL(`../shared/defaults/${f}`, import.meta.url), "utf8").includes("ln -s"), f);
  const own = "- Meine Regel: ln -s ist hier erlaubt.";
  assert.equal(migrateSharedRules(own), own);
  // Englisch und Windows-Zeilenenden
  const en = "- Project rules are in the `CLAUDE.md` or `AGENTS.md` of the project folder. Both point to the same file: if you create one of them in a project, create the other as a link to it (`ln -s CLAUDE.md AGENTS.md`). AgentDeck creates missing links itself when a session starts.\r\nx\r\n";
  const enNext = migrateSharedRules(en);
  assert.match(enNext, /Do \*\*not\*\* create links[^\r]*\r\n- Create new projects with `deck-project new <name>`/);
  assert.ok(enNext.endsWith("\r\nx\r\n"));
});
