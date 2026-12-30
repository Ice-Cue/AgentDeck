// Test der Antigravity-Statuszeile (Eintrag im Profil und Ausgabe): node --test tools/agy-statusline-test.ts
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { AGY_STATUSLINE_MARK, applyAgySettings } from "../server/src/ai/agy.ts";

const tmp = mkdtempSync(join(tmpdir(), "adagy-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const script = fileURLToPath(new URL(`../shared/defaults/statusline/${AGY_STATUSLINE_MARK}`, import.meta.url));
const CMD = `/opt/node /opt/app/${AGY_STATUSLINE_MARK}`;
let n = 0;
function home(settings?: unknown) {
  const h = join(tmp, `h${n++}`);
  const dir = join(h, ".gemini", "antigravity-cli");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "settings.json");
  if (settings !== undefined) writeFileSync(file, typeof settings === "string" ? settings : JSON.stringify(settings));
  return { h, file, read: () => JSON.parse(readFileSync(file, "utf8")) };
}
const run = (input: unknown, lang = "de") => {
  const r = spawnSync(process.execPath, [script], { input: typeof input === "string" ? input : JSON.stringify(input), encoding: "utf8", env: { ...process.env, AGENTDECK_LANG: lang } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, "");
  // eslint-disable-next-line no-control-regex
  return r.stdout.replace(/\x1b\[\d+m/g, "");
};

test("neues Profil bekommt die Statuszeile, Übriges bleibt", () => {
  const p = home({ trustedWorkspaces: ["/x"], altScreenMode: "always" });
  assert.deepEqual(applyAgySettings(null, p.h, CMD), []);
  assert.deepEqual(p.read(), { trustedWorkspaces: ["/x"], altScreenMode: "always", statusLine: { type: "command", command: CMD } });
});

test("eigene Statuszeile bleibt unverändert", () => {
  const own = { type: "command", command: "~/.local/bin/agy-statusline.sh" };
  const p = home({ altScreenMode: "never", statusLine: own });
  applyAgySettings(null, p.h, CMD);
  assert.deepEqual(p.read().statusLine, own);
});

test("mitgelieferte Statuszeile folgt einem neuen Pfad, Zusätze bleiben", () => {
  const p = home({ altScreenMode: "never", statusLine: { type: "command", command: `/alt/${AGY_STATUSLINE_MARK}`, padding: 1 } });
  applyAgySettings(null, p.h, CMD);
  assert.deepEqual(p.read().statusLine, { type: "command", command: CMD, padding: 1 });
});

test("kaputte settings.json wird nicht überschrieben", () => {
  const p = home("{ kaputt");
  assert.equal(applyAgySettings(null, p.h, CMD).length, 1);
  assert.equal(readFileSync(p.file, "utf8"), "{ kaputt");
});

test("Ausgabe: Projekt, Modell, Balken; Gemini vor anderen Kontingenten, abgeschaltete zählen nicht", () => {
  const out = run({
    workspace: { current_dir: "/home/deck/vault/" },
    model: { display_name: "Gemini Pro" },
    context_window: { used_percentage: 34.6 },
    quota: {
      "other-5h": { remaining_fraction: 0.1, reset_in_seconds: 60 },
      "gemini-5h": { remaining_fraction: 0.25, reset_in_seconds: 3725 },
      "gemini-off-weekly": { remaining_fraction: 0.01, reset_in_seconds: 90_000, disabled: true },
      "gemini-weekly": { remaining_fraction: 0.92, reset_time: "2027-01-04T10:00:00" },
    },
  });
  assert.match(out, /^vault \| Gemini Pro \| Ctx \[▓▓▓░{7}\] 35%/);
  assert.match(out, /5h \[▓{7}░░░\] 75% {3}↻ 1h0[12]m \(\d\d:\d\d\)/);
  assert.match(out, /7d \[░{10}\] 8% {3}↻ Mo 10:00$/);
});

test("Englisch: Wochentag; fehlende Werte: n/a; Müll: leer", () => {
  assert.match(run({ quota: { weekly: { remaining_fraction: 1, reset_time: "2027-01-04T10:00:00" } } }, "en"), /Mon 10:00$/);
  assert.match(run({ cwd: "C:\\Projekte\\Demo" }), /^Demo \|  \| Ctx \[░{10}\] n\/a$/);
  assert.equal(run(""), "");
  assert.equal(run("kein json"), "");
});
