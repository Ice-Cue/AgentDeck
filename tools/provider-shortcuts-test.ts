// Test der Tastenkürzel bei Anbietern (Vorlage, Übersetzung, Speichern): node --test tools/provider-shortcuts-test.ts
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { AiStore } from "../server/src/ai/ai-store.ts";
import { type Lang, setLangSource } from "../shared/src/i18n.ts";
import builtin from "../shared/defaults/providers.json" with { type: "json" };

const dir = mkdtempSync(join(tmpdir(), "ad-kb-"));
after(() => rmSync(dir, { recursive: true, force: true }));
let current: Lang = "de";
setLangSource(() => current);
const store = new AiStore(dir);
const stored = () => JSON.parse(readFileSync(join(dir, "config", "providers.json"), "utf8")) as Record<string, unknown>[];

test("alle mitgelieferten Anbieter haben Kürzel und Hilfe", () => {
  for (const p of store.providers().filter((x) => x.builtin)) {
    assert.ok((p.shortcuts?.length ?? 0) > 5, p.id);
    assert.ok(p.shortcutsHelp, p.id);
  }
});

test("Kürzel werden übersetzt, Tasten bleiben", () => {
  current = "en";
  const claude = store.localizeProvider(store.provider("claude")!);
  const orig = builtin.find((b) => b.id === "claude")!;
  assert.equal(claude.shortcuts![0]!.keys[0], orig.shortcuts[0]!.keys[0]);
  assert.equal(claude.shortcuts![0]!.group, "Controls");
  assert.match(claude.shortcutsHelp!, /shows all shortcuts/);
  current = "de";
});

test("angepasster Anbieter speichert die (übersetzten) Vorlagen-Kürzel nicht mit und bekommt sie trotzdem", () => {
  current = "en";
  const list = store.providers().map((p) => store.localizeProvider(p));
  const next = list.map((p) => (p.id === "codex" ? { ...p, args: ["--no-alt-screen"] } : p));
  store.setProviders(next);
  current = "de";
  const saved = stored();
  assert.equal(saved.length, 1);
  assert.equal(saved[0]!.id, "codex");
  assert.equal(saved[0]!.shortcuts, undefined);
  assert.equal(saved[0]!.shortcutsHelp, undefined);
  const codex = store.provider("codex")!;
  assert.equal(codex.modified, true);
  assert.deepEqual(codex.shortcuts, builtin.find((b) => b.id === "codex")!.shortcuts);
  // auf Englisch auch beim angepassten Anbieter übersetzt
  current = "en";
  assert.equal(store.localizeProvider(codex).shortcuts![0]!.group, "Input");
  current = "de";
});

test("eigene Kürzel bleiben gespeichert", () => {
  const list = store.providers().map((p) => (p.id === "pi" ? { ...p, shortcuts: [{ group: "Eigene", keys: ["Ctrl+Q"], label: "Test" }] } : p));
  store.setProviders(list);
  const pi = stored().find((p) => p.id === "pi")!;
  assert.deepEqual(pi.shortcuts, [{ group: "Eigene", keys: ["Ctrl+Q"], label: "Test" }]);
  assert.equal(store.provider("pi")!.shortcuts![0]!.label, "Test");
});

test("unveränderte Anbieter werden nicht gespeichert", () => {
  store.setProviders(store.providers().filter((p) => p.builtin).map((p) => (p.id === "codex" || p.id === "pi" ? builtin.find((b) => b.id === p.id)! : p)));
  assert.deepEqual(stored(), []);
});
