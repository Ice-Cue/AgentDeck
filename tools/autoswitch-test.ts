// Tests für den automatischen Profilwechsel (server/src/ai/auto-switch.ts).
// Aufruf: node --test tools/autoswitch-test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { AutoSwitch, fullWindows, pickTarget, type SwitchDeps, type SwitchSession } from "../server/src/ai/auto-switch.ts";
import type { UsageWindow } from "../shared/src/usage.ts";

const NOW = Date.parse("2026-12-14T12:00:00Z");
const H = 3600_000;
const th = { short: 90, long: 90 };
const w = (label: string, usedPercent: number, minutes: number | null, resetsIn: number | null): UsageWindow => ({
  label,
  usedPercent,
  minutes,
  resetsAt: resetsIn === null ? null : NOW + resetsIn,
});

test("kurzes und langes Fenster mit eigenen Schwellen", () => {
  const ws = [w("5h", 85, 300, 2 * H), w("7d", 92, 10_080, 50 * H)];
  assert.deepEqual(
    fullWindows(ws, NOW, { short: 80, long: 95 }).map((x) => x.label),
    ["5h"],
  );
  assert.deepEqual(
    fullWindows(ws, NOW, { short: 90, long: 90 }).map((x) => x.label),
    ["7d"],
  );
});

test("Monatsfenster ohne Länge: über den Abstand bis zum Zurücksetzen als lang erkannt", () => {
  const full = fullWindows([w("30 Tage", 91, null, 20 * 24 * H)], NOW, { short: 99, long: 90 });
  assert.equal(full.length, 1);
  assert.equal(full[0]!.long, true);
});

test("abgelaufenes Fenster zählt als frei", () => {
  assert.equal(fullWindows([w("7d", 100, 10_080, -1 * H)], NOW, th).length, 0);
});

test("Ziel: niedrigster Verbrauch, unbekannte zuletzt, knappe nie", () => {
  const cands = [
    { profileId: "a", name: "A", windows: [w("5h", 95, 300, H)] },
    { profileId: "b", name: "B", windows: [w("5h", 40, 300, H), w("7d", 60, 10_080, 48 * H)] },
    { profileId: "c", name: "C", windows: [w("5h", 20, 300, H)] },
    { profileId: "d", name: "D", windows: [] },
    { profileId: "e", name: "E", windows: [w("Monat", 93, 43_200, 10 * 24 * H)] },
  ];
  assert.equal(pickTarget("a", cands, NOW, th).target?.profileId, "c");
  assert.equal(pickTarget("a", cands.filter((c) => c.profileId !== "c" && c.profileId !== "b"), NOW, th).target?.profileId, "d");
});

test("alle knapp: kein Ziel, frühester Freizeitpunkt", () => {
  const cands = [
    { profileId: "a", name: "A", windows: [w("5h", 95, 300, H)] },
    { profileId: "b", name: "B", windows: [w("5h", 99, 300, 3 * H), w("7d", 95, 10_080, 30 * H)] },
    { profileId: "c", name: "C", windows: [w("5h", 91, 300, 2 * H)] },
  ];
  const r = pickTarget("a", cands, NOW, th);
  assert.equal(r.target, null);
  assert.equal(r.freeAt, NOW + 2 * H);
});

// ---------- Wächter mit nachgebildeten Abhängigkeiten ----------
// Alle Zeiten relativ zu NOW (auch tick), sonst gelten die Kontingente je nach Uhrzeit als abgelaufen.
function harness(opts: { mode: "ask" | "auto"; idleSince: number | null; running?: boolean; failStart?: string; candidatesDelayMs?: number; endedByUser?: boolean }) {
  const session: SwitchSession = { id: "t1", tmuxName: "ad-t1", cwd: "/home/deck/vault", profileId: "claude1", providerId: "claude", includeWiki: false, customTitle: "Mein Titel", createdAt: 0 };
  const log: string[] = [];
  let sessions = [session];
  const deps: SwitchDeps = {
    mode: () => opts.mode,
    thresholds: () => th,
    sharedSessions: () => true,
    sessions: () => sessions,
    canResume: (p) => p === "claude",
    profileName: (id) => id,
    candidates: async () => {
      if (opts.candidatesDelayMs) await new Promise((r) => setTimeout(r, opts.candidatesDelayMs));
      return [
        { profileId: "claude1", name: "claude1", windows: [w("5h", 96, 300, H)] },
        { profileId: "claude2", name: "claude2", windows: [w("5h", 10, 300, H)] },
      ];
    },
    turnState: () => ({ sessionId: "11111111-2222-3333-4444-555555555555", idleSince: opts.idleSince }),
    fallbackSessionId: () => null,
    forgetTurn: () => {},
    start: async (o) => {
      log.push(`start ${o.profileId} resume=${o.resume}`);
      if (opts.failStart === o.profileId) throw new Error("noch nicht angemeldet");
      const id = `neu-${o.profileId}`;
      sessions = [...sessions, { ...session, id, profileId: o.profileId }];
      return { id, warnings: [] };
    },
    end: async (id) => {
      log.push(`end ${id}`);
      sessions = sessions.filter((s) => s.id !== id);
    },
    forget: (id) => log.push(`forget ${id}`),
    isRunning: async () => opts.running ?? true,
    endedByUser: () => opts.endedByUser ?? false,
    rename: (id, t) => log.push(`rename ${id} ${t}`),
    switched: (ev) => log.push(`switched ${ev.oldId}->${ev.newId} ok=${ev.ok}`),
    changed: () => {},
    log: () => {},
  };
  return { sw: new AutoSwitch(deps), log };
}

test("automatisch: wechselt nur, wenn die KI fertig ist", async () => {
  const busy = harness({ mode: "auto", idleSince: null });
  await busy.sw.tick(NOW);
  assert.deepEqual(busy.log, []);

  const idle = harness({ mode: "auto", idleSince: NOW - 10_000 });
  await idle.sw.tick(NOW);
  assert.deepEqual(idle.log.slice(0, 5), [
    "end t1",
    "start claude2 resume=11111111-2222-3333-4444-555555555555",
    "rename neu-claude2 Mein Titel",
    "forget t1",
    "switched t1->neu-claude2 ok=true",
  ]);
});

test("offene Rückfrage auf dem Bildschirm: kein automatischer Wechsel", async () => {
  const h = harness({ mode: "auto", idleSince: NOW - 10_000 });
  (h.sw as unknown as { deps: { screenWaiting: () => Promise<boolean> } }).deps.screenWaiting = async () => true;
  await h.sw.tick(NOW);
  assert.deepEqual(h.log, []);
});

test("nachfragen: nur Angebot, kein Wechsel", async () => {
  const h = harness({ mode: "ask", idleSince: NOW - 10_000 });
  await h.sw.tick(NOW);
  assert.deepEqual(h.log, []);
  assert.equal(h.sw.stateFor("t1", "claude")?.offer?.profileId, "claude2");
});

test("Wechsel gescheitert, Rückkehr zum alten Profil: keine Endlosschleife (Sperrzeit)", async () => {
  const h = harness({ mode: "auto", idleSince: NOW - 10_000, failStart: "claude2" });
  await h.sw.tick(NOW);
  await h.sw.tick(NOW + 60_000);
  await h.sw.tick(NOW + 120_000);
  assert.equal(h.log.filter((l) => l.startsWith("start claude2")).length, 1, h.log.join("\n"));
  assert.equal(h.log.filter((l) => l.startsWith("start claude1")).length, 1, h.log.join("\n"));
});

test("zwei Wechsel gleichzeitig (langsame Kontingentabfrage): nur einer läuft", async () => {
  const h = harness({ mode: "ask", idleSince: NOW - 10_000, candidatesDelayMs: 50 });
  const r = await Promise.allSettled([h.sw.switchSession("t1", "claude2", null, true), h.sw.switchSession("t1", "claude2", null, true)]);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(h.log.filter((l) => l.startsWith("start ")).length, 1, h.log.join("\n"));
});

test("neue Sitzung vom Menschen beendet: altes Profil wird nicht zurückgeholt", async () => {
  const h = harness({ mode: "ask", idleSince: NOW - 10_000, running: false, endedByUser: true });
  await h.sw.switchSession("t1", "claude2", null, true);
  await new Promise((r) => setTimeout(r, 15_500)); // VERIFY_MS
  assert.equal(h.log.filter((l) => l.startsWith("start claude1")).length, 0, h.log.join("\n"));
});
