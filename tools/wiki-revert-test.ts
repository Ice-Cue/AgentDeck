// Test „KI-Sitzung zurücksetzen“ im Wiki: node --test tools/wiki-revert-test.ts (braucht git)
// Zurücksetzen erfasst alles seit dem Startzustand, auch Hand-Änderungen (Obsidian) und Dateien
// anderer Sitzungen. Solche ungesicherten Inhalte müssen vorher in einem Commit landen,
// damit sie über den Verlauf zurückgeholt werden können.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { VaultGit } from "../server/src/wiki/vault-git.ts";

const tmp = mkdtempSync(join(tmpdir(), "wiki-revert-test-"));
test.after(() => rmSync(tmp, { recursive: true, force: true }));

const git = (dir: string, ...args: string[]) =>
  execFileSync("git", ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args], { encoding: "utf8" });

function setup(name: string): { vault: string; vg: VaultGit; base: string } {
  const vault = join(tmp, name, "vault");
  const data = join(tmp, name, "data");
  mkdirSync(vault, { recursive: true });
  mkdirSync(data, { recursive: true });
  git(vault, "init", "-q");
  git(vault, "config", "core.autocrlf", "false"); // Windows: Zeilenenden nicht umwandeln
  writeFileSync(join(vault, "Todo.md"), "alt\n");
  git(vault, "add", "-A");
  git(vault, "commit", "-q", "-m", "Start");
  const base = git(vault, "rev-parse", "HEAD").trim();
  const vg = new VaultGit(vault, data);
  vg.saveSnapshot("s1", { base, startedAt: Date.now(), backup: null, accepted: {} });
  return { vault, vg, base };
}

test("alles zurücksetzen: ungesicherte Änderung und neue Datei stehen danach im Verlauf", async () => {
  const { vault, vg } = setup("alles");
  // Hand-Änderung in Obsidian und eine neue Datei einer anderen Sitzung, beide nicht committet
  writeFileSync(join(vault, "Todo.md"), "Handarbeit des Nutzers\n");
  writeFileSync(join(vault, "Neu.md"), "von Sitzung B\n");

  const r = await vg.revert("s1", "Test", null);
  assert.equal(r.reverted, 2);
  // Arbeitskopie ist zurückgesetzt …
  assert.equal(readFileSync(join(vault, "Todo.md"), "utf8"), "alt\n");
  assert.equal(existsSync(join(vault, "Neu.md")), false);
  // … aber beide Inhalte sind über den Verlauf erreichbar
  const log = git(vault, "log", "--format=%H %s").trim().split("\n");
  const saved = log.find((l) => l.includes("Vor dem Zurücksetzen gesichert"));
  assert.ok(saved, log.join("\n"));
  const hash = saved!.split(" ")[0]!;
  assert.equal(git(vault, "show", `${hash}:Todo.md`), "Handarbeit des Nutzers\n");
  assert.equal(git(vault, "show", `${hash}:Neu.md`), "von Sitzung B\n");
  // Arbeitskopie danach sauber
  assert.equal(git(vault, "status", "--porcelain"), "");
});

test("einzelne Datei zurücksetzen sichert nur diese", async () => {
  const { vault, vg } = setup("einzeln");
  writeFileSync(join(vault, "Todo.md"), "geändert\n");
  writeFileSync(join(vault, "Anders.md"), "bleibt ungesichert liegen\n");
  await vg.revert("s1", "Test", ["Todo.md"]);
  assert.equal(readFileSync(join(vault, "Todo.md"), "utf8"), "alt\n");
  const hash = git(vault, "log", "--format=%H", "--grep=Vor dem Zurücksetzen gesichert").trim();
  assert.ok(hash);
  assert.equal(git(vault, "show", `${hash}:Todo.md`), "geändert\n");
  assert.equal(git(vault, "show", "--name-only", "--format=", hash).trim(), "Todo.md");
  // andere Datei unberührt und weiter ungesichert
  assert.equal(readFileSync(join(vault, "Anders.md"), "utf8"), "bleibt ungesichert liegen\n");
});

test("schon committete Änderungen brauchen keine zusätzliche Sicherung", async () => {
  const { vault, vg } = setup("committet");
  writeFileSync(join(vault, "Todo.md"), "committet\n");
  git(vault, "commit", "-q", "-am", "Sitzung");
  await vg.revert("s1", "Test", null);
  assert.equal(readFileSync(join(vault, "Todo.md"), "utf8"), "alt\n");
  assert.equal(git(vault, "log", "--format=%s", "--grep=Vor dem Zurücksetzen gesichert").trim(), "");
});
