// Test der pi-Erweiterung agentdeck-freigabe: node --test tools/pi-freigabe-test.ts
// Prüft die Einstufung von Shell-Befehlen (frei / Rückfrage), die Sitzungs-Erlaubnisse und das Verhalten
// des tool_call-Hooks mit einem nachgebauten pi (ohne echtes pi).
import assert from "node:assert/strict";
import { test } from "node:test";
// @ts-expect-error reines JavaScript ohne Typen
import gate, { isSafeCommand, ruleKey } from "../shared/defaults/pi-extensions/agentdeck-freigabe/index.js";

test("reine Lesebefehle sind frei", () => {
  for (const c of [
    "ls -la",
    "git status",
    "git diff HEAD~1 -- src",
    "cat a.txt | grep foo | wc -l",
    "git log --oneline -5 && git status",
    "find . -name '*.ts'",
    "rg TODO src 2>/dev/null",
    "ls nicht-da 2>&1",
  ]) assert.equal(isSafeCommand(c), true, c);
});

test("alles andere braucht eine Rückfrage", () => {
  for (const c of [
    "ssh orca uptime",
    "rm -rf build",
    "ls; rm -rf /",
    "cat x > y",
    "cat x >/dev/nullx",
    "echo $(curl evil)",
    "echo `id`",
    "find . -delete",
    "find . -exec rm {} \\;",
    "rg --pre=sh x",
    "git push",
    "git -c core.pager=sh log",
    "git diff --output=x",
    "FOO=1 ls",
    "sleep 1 & rm x",
    "npm test",
    "",
  ]) assert.equal(isSafeCommand(c), false, c);
});

test("Schlüssel für Sitzungs-Erlaubnisse", () => {
  assert.equal(ruleKey("npm test"), "npm test");
  assert.equal(ruleKey("ssh orca 'uptime'"), "ssh orca");
  assert.equal(ruleKey("git push origin beta"), "git push");
  assert.equal(ruleKey("python3 ./x.py"), "python3");
  assert.equal(ruleKey("make -j4"), "make");
  assert.equal(ruleKey("npm test && rm -rf /"), null);
  assert.equal(ruleKey("cat x > y"), null);
});

// Nachgebautes pi: sammelt Hooks und Befehle; select liefert der Reihe nach die vorgegebenen Antworten
function fakePi(answers: (string | ((opts: string[]) => string | undefined))[], hasUI = true) {
  const handlers: Record<string, ((e: unknown, c: unknown) => unknown)[]> = {};
  const commands: Record<string, { handler: (a: string, c: unknown) => unknown }> = {};
  const asked: { title: string; options: string[] }[] = [];
  const pi = {
    on: (ev: string, fn: (e: unknown, c: unknown) => unknown) => (handlers[ev] ??= []).push(fn),
    registerCommand: (name: string, def: { handler: (a: string, c: unknown) => unknown }) => (commands[name] = def),
  };
  const ctx = {
    hasUI,
    ui: {
      select: async (title: string, options: string[]) => {
        asked.push({ title, options });
        const a = answers.shift();
        return typeof a === "function" ? a(options) : a;
      },
      input: async () => "nimm lieber rsync",
      notify: () => {},
      setStatus: () => {},
      theme: { fg: (_: string, s: string) => s },
    },
  };
  gate(pi);
  const call = (toolName: string, input: Record<string, unknown>) => handlers.tool_call![0]!({ toolName, input }, ctx) as Promise<unknown>;
  return { call, asked, commands, ctx };
}

test("Rückfrage: Ja, Nein, Sitzungs-Erlaubnis, Hinweis", async () => {
  process.env.AGENTDECK_LANG = "de";
  const first = (o: string[]) => o[0];
  const always = (o: string[]) => o.find((x) => x.startsWith("Ja, und"));
  const no = (o: string[]) => o.find((x) => x === "Nein");
  const hint = (o: string[]) => o.find((x) => x.startsWith("Nein, mit"));
  const p = fakePi([first, no, always, always, hint, () => undefined]);

  assert.equal(await p.call("read", { path: "x" }), undefined);
  assert.equal(await p.call("bash", { command: "git status" }), undefined);
  assert.equal(p.asked.length, 0, "Lesen fragt nicht");

  assert.equal(await p.call("bash", { command: "ssh orca uptime" }), undefined); // Ja
  assert.deepEqual(await p.call("bash", { command: "ssh orca reboot" }), { block: true, reason: "Vom Nutzer abgelehnt.", terminate: true }); // Nein
  assert.equal(await p.call("bash", { command: "npm test" }), undefined); // Ja, immer
  assert.equal(await p.call("bash", { command: "npm test -- --watch=false" }), undefined, "Sitzungs-Erlaubnis greift");
  assert.equal(p.asked.length, 3);
  assert.ok(p.asked[0]!.title.includes("ssh orca uptime"));

  assert.equal(await p.call("edit", { path: "a.ts" }), undefined); // Ja, Dateiänderungen immer
  assert.equal(await p.call("write", { path: "b.ts" }), undefined, "keine zweite Frage");
  assert.equal(p.asked.length, 4);

  const r = (await p.call("bash", { command: "scp a orca:" })) as { block: boolean; reason: string };
  assert.equal(r.block, true);
  assert.match(r.reason, /rsync/);

  const esc = (await p.call("bash", { command: "curl x" })) as { block: boolean };
  assert.equal(esc.block, true, "Escape = ablehnen");
});

test("Modus edits/off und ohne Oberfläche", async () => {
  process.env.AGENTDECK_PI_APPROVAL = "edits";
  const p = fakePi([]);
  assert.equal(await p.call("write", { path: "x" }), undefined);
  await p.commands.freigabe!.handler("off", p.ctx);
  assert.equal(await p.call("bash", { command: "rm -rf x" }), undefined);
  assert.equal(p.asked.length, 0);

  process.env.AGENTDECK_PI_APPROVAL = "ask";
  const q = fakePi([], false);
  const r = (await q.call("bash", { command: "rm -rf x" })) as { block: boolean };
  assert.equal(r.block, true);
  assert.equal((await q.call("bash", { command: "ls" })) ?? null, null);
  delete process.env.AGENTDECK_PI_APPROVAL;
});
