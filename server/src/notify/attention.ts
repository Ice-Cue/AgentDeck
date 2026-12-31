// Benachrichtigungen „KI ist fertig“ / „KI wartet auf dich“.
// Quellen: Hooks der Werkzeuge (Claude: Notification/Stop, Codex: notify, pi: Erweiterung agentdeck-tasten)
// melden über POST /api/ai/attention (cli/notify.ts); Werkzeuge ohne Hook (Antigravity) erkennt die
// Stille-Erkennung: Die Sitzung hat nach der letzten Eingabe noch Ausgabe erzeugt und ist dann still.
// Zustellung: Live-Ereignis an alle offenen Oberflächen (Popup) und Web Push an Geräte, die AgentDeck gerade
// nicht sichtbar offen haben. Wer die Sitzung gerade vor sich hat und tippt, bekommt keine Meldung.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ServerEvent } from "../../../shared/src/api.ts";
import { PushError, type PushSubscriptionData, sendPush, validEndpoint, Vapid } from "./webpush.ts";
import { t } from "../../../shared/src/i18n.ts";

export type AttentionKind = "done" | "waiting";

interface Presence {
  device: string;
  visible: boolean;
  terminal: string | null;
  at: number;
}

interface StoredSub extends PushSubscriptionData {
  device: string;
  created: number;
  agent: string;
}

export interface AttentionDeps {
  dataDir: string;
  // Absender für Web Push (VAPID "sub"): https-Adresse von AgentDeck oder mailto:
  pushSubject: string;
  setting: <T>(key: string) => T;
  describe: (terminalId: string) => { title: string; providerId: string | null } | null;
  sendAll: (ev: ServerEvent) => void;
  log: (msg: string, extra?: Record<string, unknown>) => void;
  // Stille-Erkennung: laufende KI-Sitzungen und Prüfwert des sichtbaren Bildschirms je tmux-Sitzung
  aiSessions: () => { id: string; tmuxName: string; providerId: string | null }[];
  screenHashes: (tmuxNames: string[]) => Promise<Map<string, string>>;
}

// Werkzeuge ohne eigenen Hook: Stille-Erkennung
const SILENCE_PROVIDERS = new Set(["antigravity"]);
const DEBOUNCE_MS = 5000;
const LOOKING_MS = 60_000;

export class AttentionHub {
  private readonly deps: AttentionDeps;
  private readonly subsFile: string;
  private subs: StoredSub[];
  private readonly presence = new Map<object, Presence>();
  private readonly lastInput = new Map<string, number>();
  private readonly lastSent = new Map<string, number>();
  private readonly silence = new Map<string, { hash: string; lastChange: number; notified: boolean }>();
  // Letzte Meldung „fertig“ je Sitzung samt Sitzungs-ID des Werkzeugs (für den automatischen Profilwechsel)
  private readonly turns = new Map<string, { doneAt: number; sessionId: string | null }>();
  private vapidCache: Vapid | null = null;
  // setzt routes-ai.ts: nach „fertig“ (z. B. Kontingent einer Codex-Runde dem Profil zuordnen)
  onTurnDone?: (terminalId: string, sessionId: string | null) => void;
  // setzt routes-ai.ts: Stille-Erkennung auch ohne Benachrichtigungen (Profilwechsel braucht „fertig“)
  wantTurns?: () => boolean;
  private timer: NodeJS.Timeout | null = null;

  constructor(deps: AttentionDeps) {
    this.deps = deps;
    this.subsFile = join(deps.dataDir, "push-subscriptions.json");
    this.subs = this.readSubs();
  }

  get vapid(): Vapid {
    this.vapidCache ??= new Vapid(join(this.deps.dataDir, "secrets", "vapid.json"));
    return this.vapidCache;
  }

  private readSubs(): StoredSub[] {
    try {
      const list = JSON.parse(readFileSync(this.subsFile, "utf8")) as StoredSub[];
      return Array.isArray(list) ? list.filter((s) => validEndpoint(s.endpoint)) : [];
    } catch {
      return [];
    }
  }

  private writeSubs(): void {
    const tmp = `${this.subsFile}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.subs, null, 1), { mode: 0o600 });
    renameSync(tmp, this.subsFile);
  }

  // ---------- Geräte und Anwesenheit ----------
  setPresence(owner: object, p: Omit<Presence, "at">): void {
    this.presence.set(owner, { ...p, at: Date.now() });
  }

  dropPresence(owner: object): void {
    this.presence.delete(owner);
  }

  input(terminalId: string): void {
    this.lastInput.set(terminalId, Date.now());
  }

  // Hook meldet „fertig“: ab dann ruht die Sitzung, bis wieder etwas eingegeben wird. „wartet“ ändert nichts:
  // Eine Rückfrage mitten in einer Runde folgt immer auf eine Eingabe (Sitzung gilt schon als beschäftigt),
  // Claudes Hinweis nach längerem Leerlauf folgt auf „fertig“ (Sitzung ruht weiter).
  turn(terminalId: string, kind: AttentionKind, sessionId: string | null): void {
    if (kind !== "done") return;
    const prev = this.turns.get(terminalId);
    const sid = sessionId ?? prev?.sessionId ?? null;
    this.turns.set(terminalId, { doneAt: Date.now(), sessionId: sid });
    try {
      this.onTurnDone?.(terminalId, sid);
    } catch {
      /* darf die Meldung nie stören */
    }
  }

  // Ruht die Sitzung (KI fertig, seitdem keine Eingabe)? idleSince = Zeitpunkt von „fertig“, sonst null.
  turnState(terminalId: string): { sessionId: string | null; idleSince: number | null } {
    const t = this.turns.get(terminalId);
    if (!t) return { sessionId: null, idleSince: null };
    const idle = t.doneAt > 0 && t.doneAt > (this.lastInput.get(terminalId) ?? 0);
    return { sessionId: t.sessionId, idleSince: idle ? t.doneAt : null };
  }

  forgetTurn(terminalId: string): void {
    this.turns.delete(terminalId);
  }

  subscribe(device: string, sub: PushSubscriptionData, agent: string): void {
    if (!validEndpoint(sub.endpoint)) throw new PushError(t("Unbekannter Push-Dienst."));
    if (typeof sub.keys?.p256dh !== "string" || typeof sub.keys?.auth !== "string") throw new PushError(t("Abo ohne Schlüssel."));
    // Schlüssel mit falscher Länge scheitern bei jeder Meldung, ohne je als „gone“ entfernt zu werden
    const len = (s: string) => Buffer.from(s, "base64url").length;
    if (len(sub.keys.p256dh) !== 65 || len(sub.keys.auth) < 16) throw new PushError(t("Abo mit ungültigen Schlüsseln."));
    // höchstens 50 Abos (älteste fallen weg)
    const rest = this.subs.filter((s) => s.endpoint !== sub.endpoint).slice(-49);
    this.subs = [...rest, { device, endpoint: sub.endpoint, keys: sub.keys, created: Date.now(), agent: agent.slice(0, 200) }];
    this.writeSubs();
  }

  unsubscribe(endpoint: string): void {
    this.subs = this.subs.filter((s) => s.endpoint !== endpoint);
    this.writeSubs();
  }

  devicesWithPush(): string[] {
    return [...new Set(this.subs.map((s) => s.device))];
  }

  // Testmeldung an alle Abos eines Geräts (auch wenn es gerade sichtbar ist)
  async test(device: string): Promise<{ sent: number; errors: string[] }> {
    const list = this.subs.filter((s) => s.device === device);
    return this.push(list, { title: "AgentDeck", body: t("Testmeldung: Benachrichtigungen funktionieren."), tag: "agentdeck-test", url: "/" });
  }

  // Meldung ohne Sitzung (z. B. Wiki-Sicherung schlägt fehl): nur Push, die Oberfläche zeigt es an Ort und Stelle
  async system(title: string, body: string, tag: string): Promise<void> {
    if (!this.deps.setting<boolean>("notify.enabled") || this.deps.setting<boolean>("notify.muted")) return;
    await this.push(this.subs, { title, body: body.replace(/\s+/g, " ").trim().slice(0, 180), tag, url: "/" });
  }

  // ---------- Meldung ----------
  async notify(terminalId: string, kind: AttentionKind, text: string): Promise<void> {
    const s = this.deps.setting;
    if (!s<boolean>("notify.enabled") || s<boolean>("notify.muted")) return;
    if (kind === "done" && !s<boolean>("notify.onDone")) return;
    if (kind === "waiting" && !s<boolean>("notify.onWaiting")) return;
    const info = this.deps.describe(terminalId);
    if (!info) return;
    const key = `${terminalId}:${kind}`;
    const now = Date.now();
    if (now - (this.lastSent.get(key) ?? 0) < DEBOUNCE_MS) return;
    this.lastSent.set(key, now);

    // Jemand hat die Sitzung gerade vor sich und tippt dort: keine Meldung
    const presences = [...this.presence.values()];
    const looking = presences.some((p) => p.visible && p.terminal === terminalId) && now - (this.lastInput.get(terminalId) ?? 0) < LOOKING_MS;
    if (looking) return;

    const body = (text || (kind === "done" ? t("ist fertig") : t("wartet auf dich"))).replace(/\s+/g, " ").trim().slice(0, 180);
    const title = kind === "done" ? t("✓ Fertig · {titel}", { titel: info.title }) : t("⏸ Wartet · {titel}", { titel: info.title });
    this.deps.sendAll({ type: "ai-attention", terminalId, kind, title, body, at: now });

    // Push nur an Geräte, die AgentDeck gerade nicht sichtbar offen haben (dort erscheint das Popup)
    const visibleDevices = new Set(presences.filter((p) => p.visible).map((p) => p.device));
    const targets = this.subs.filter((sub) => !visibleDevices.has(sub.device));
    if (targets.length) {
      const r = await this.push(targets, { title, body, tag: `agentdeck-${terminalId}`, url: `/?terminal=${terminalId}` });
      if (r.errors.length) this.deps.log("Push nicht zugestellt", { errors: r.errors });
    }
  }

  private async push(list: StoredSub[], data: { title: string; body: string; tag: string; url: string }): Promise<{ sent: number; errors: string[] }> {
    let sent = 0;
    const errors: string[] = [];
    const gone: string[] = [];
    await Promise.all(
      list.map(async (sub) => {
        try {
          await sendPush(this.vapid, this.deps.pushSubject, sub, data);
          sent++;
        } catch (err) {
          errors.push((err as Error).message);
          if (err instanceof PushError && err.gone) gone.push(sub.endpoint);
        }
      }),
    );
    if (gone.length) {
      this.subs = this.subs.filter((s) => !gone.includes(s.endpoint));
      this.writeSubs();
    }
    return { sent, errors };
  }

  // ---------- Stille-Erkennung ----------
  start(): void {
    this.timer ??= setInterval(() => void this.checkSilence().catch(() => {}), 5000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async checkSilence(): Promise<void> {
    if (!this.deps.setting<boolean>("notify.enabled") && !this.wantTurns?.()) return;
    const sessions = this.deps.aiSessions().filter((x) => x.providerId && SILENCE_PROVIDERS.has(x.providerId));
    if (!sessions.length) {
      this.silence.clear();
      return;
    }
    const hashes = await this.deps.screenHashes(sessions.map((x) => x.tmuxName));
    const quietMs = Math.max(5, this.deps.setting<number>("notify.silenceSeconds")) * 1000;
    const now = Date.now();
    const alive = new Set<string>();
    for (const x of sessions) {
      alive.add(x.id);
      const hash = hashes.get(x.tmuxName);
      if (!hash) continue;
      const st = this.silence.get(x.id);
      if (!st) {
        // erster Blick auf die Sitzung: nichts melden, nur merken
        this.silence.set(x.id, { hash, lastChange: now, notified: true });
        continue;
      }
      if (hash !== st.hash) {
        st.hash = hash;
        st.lastChange = now;
        st.notified = false;
        continue;
      }
      // Bildschirm still seit quietMs, und er hat sich deutlich nach der letzten Eingabe noch geändert (die KI hat gearbeitet)
      const lastIn = this.lastInput.get(x.id) ?? 0;
      if (!st.notified && now - st.lastChange >= quietMs && st.lastChange - lastIn > 3000) {
        st.notified = true;
        this.turn(x.id, "done", null);
        await this.notify(x.id, "waiting", t("ist fertig oder wartet auf dich"));
      }
    }
    for (const id of this.silence.keys()) if (!alive.has(id)) this.silence.delete(id);
  }

}
