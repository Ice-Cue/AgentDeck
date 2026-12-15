// Test der smbclient-Befehle von agentdeck-smbnotify: node --test tools/smbnotify-test.ts
// smbclient trennt -c an jedem „;“ (auch in Anführungszeichen). Ein Dateiname mit „;“ darf
// deshalb nie in die Befehlsliste gelangen, sonst läuft der Rest des Namens als Befehl.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSmbCommands } from "../server/src/cli/smbnotify-cmds.ts";

test("Dateiname mit ; erzeugt keinen Befehl", () => {
  const { cmds, reported } = buildSmbCommands(["t/a;mkdir INJIZIERT;b", "a;deltree *;b"]);
  assert.deepEqual(cmds, []);
  assert.deepEqual(reported, []);
});

test("Anführungszeichen, Zeilenumbruch und Steuerzeichen werden übersprungen", () => {
  const { cmds } = buildSmbCommands(['a"b.md', "a\nb.md", "a\rb.md", "a\tb.md", "a\x7fb.md"]);
  assert.deepEqual(cmds, []);
});

test("normale Namen (auch mit Leerzeichen und Umlauten) werden gemeldet", () => {
  const { cmds, reported } = buildSmbCommands(["Projekt A/Größe 1.md"]);
  assert.deepEqual(cmds, ['setmode "Projekt A\\Größe 1.md" +a', 'setmode "Projekt A\\Größe 1.md" -a']);
  assert.deepEqual(reported, ["Projekt A/Größe 1.md"]);
});

test("git-Dateien: Hilfsordner statt setmode, nur sichere Ordnernamen", () => {
  const { cmds } = buildSmbCommands(["p/.git/refs/heads/main", "x;y/.git/HEAD"]);
  assert.deepEqual(cmds, ['mkdir "p\\.git\\refs\\heads\\.agentdeck-notify"', 'rmdir "p\\.git\\refs\\heads\\.agentdeck-notify"']);
});

test("kein Befehl enthält ein ; außerhalb des Trenners", () => {
  const names = ["a.md", "b c.md", "d;e.md", "f/g.md", 'h"i', "j/.git/index"];
  for (const c of buildSmbCommands(names).cmds) assert.ok(!c.includes(";"), c);
});
