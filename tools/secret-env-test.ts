// Test: API-Schlüssel (secretEnv) nicht in der tmux-Befehlszeile oder Sitzungsumgebung (server/src/terminals/manager.ts)
// node --test tools/secret-env-test.ts (Linux mit tmux)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../server/src/db.ts";
import { TerminalManager } from "../server/src/terminals/manager.ts";

const tmp = mkdtempSync(join(tmpdir(), "secret-env-test-"));
mkdirSync(join(tmp, "tmux"));
const socket = join(tmp, "tmux", "tmux.sock");
test.after(() => {
  try { execFileSync("tmux", ["-S", socket, "kill-server"]); } catch { /* schon weg */ }
  rmSync(tmp, { recursive: true, force: true });
});

test("geheimer Wert kommt beim Programm an, steht aber nicht in tmux und die Datei ist danach weg", { skip: process.platform === "win32" }, async () => {
  // eigener tmux-Server (sonst stellt ihn der Dienst agentdeck-tmux)
  execFileSync("tmux", ["-S", socket, "new-session", "-d", "-s", "halten", "sleep 60"]);
  const db = openDatabase(join(tmp, "data"));
  const tm = new TerminalManager(db, socket, () => {});
  const out = join(tmp, "out.txt");
  const id = await tm.create({ kind: "shell", title: "t", cwd: homedir(), command: ["/bin/sh", "-c", `printf %s "$GEHEIM" > ${out}; sleep 3`], secretEnv: { GEHEIM: "s3cr'et wert" } });
  for (let i = 0; i < 30 && !existsSync(out); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(readFileSync(out, "utf8"), "s3cr'et wert");
  const envOfSession = execFileSync("tmux", ["-S", socket, "show-environment", "-t", `ad-${id}`], { encoding: "utf8" });
  assert.ok(!envOfSession.includes("s3cr"), envOfSession);
  assert.deepEqual(readdirSync(join(tmp, "tmux")).filter((n) => n.startsWith(".env-")), []);
  db.close();
});
