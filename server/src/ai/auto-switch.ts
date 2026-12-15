// Automatischer Profilwechsel (Einstellung ai.autoSwitch): Hat das Konto einer laufenden KI-Sitzung ein
// Kontingent fast verbraucht (5 Stunden, Woche, Monat …), setzt AgentDeck das Gespräch mit einem anderen
// Profil desselben Anbieters fort, dessen Kontingente noch frei sind (z. B. claude1 → claude2).
//
// Voraussetzungen je Anbieter: resumeArgs und sessionsDir in providers.json (Claude, Codex, Antigravity) und der gemeinsame
// Sitzungsverlauf (ai.sharedSessions), damit das andere Profil den Verlauf findet. Die Sitzungs-ID und den
// Zustand „KI ist fertig“ melden die Hooks (cli/notify.ts → AttentionHub.turn); bei Antigravity (keine Hooks)
// die Stille-Erkennung und der Verlauf history.jsonl im Home des Profils.
//
// Gewechselt wird automatisch nur, wenn die KI fertig ist und seitdem nichts eingegeben wurde. Startet die neue
// Sitzung nicht (z. B. lehnt das Werkzeug das Gespräch mit dem anderen Konto ab), wird das Gespräch mit dem
// bisherigen Profil wieder aufgenommen.
import type { UsageWindow } from "../../../shared/src/usage.ts";
import { fmtDateTime, t } from "../../../shared/src/i18n.ts";

export type SwitchMode = "off" | "ask" | "auto";

export interface Thresholds {
  short: number; // % für Fenster bis 1 Tag
  long: number; // % für Woche, Monat
}

export interface SwitchCandidate {
  profileId: string;
  name: string;
  windows: UsageWindow[];
}

export interface FullWindow {
  label: string;
  usedPercent: number;
  resetsAt: number | null;
  long: boolean;
}

const DAY_MIN = 1440;
// Nach „fertig“ kurz warten: Statuszeile/Kontingent der letzten Antwort sind dann geschrieben
const SETTLE_MS = 5000;
// Mindestabstand zwischen zwei Wechseln derselben Sitzung (kein Hin und Her)
const COOLDOWN_MS = 10 * 60_000;
// Endet die neue Sitzung innerhalb dieser Zeit, gilt der Wechsel als gescheitert
const VERIFY_MS = 15_000;
// nach gescheitertem Wechsel und Rückkehr zum alten Profil: so lange nicht erneut automatisch wechseln
const RESTORE_COOLDOWN_MS = 6 * 3600_000;

// Langes Fenster: Länge über einem Tag; ohne Längenangabe zählt der Abstand bis zum Zurücksetzen
export function isLongWindow(w: UsageWindow, now: number): boolean {
  if (w.minutes !== null && w.minutes !== undefined) return w.minutes > DAY_MIN;
  return w.resetsAt !== null && w.resetsAt - now > (DAY_MIN + 120) * 60_000;
}

// Fenster, deren Verbrauch die Schwelle erreicht. Ein Fenster, dessen Zurücksetzen schon vorbei ist, zählt als frei
// (die gespeicherte Angabe eines länger nicht benutzten Kontos ist dann veraltet).
export function fullWindows(windows: UsageWindow[], now: number, th: Thresholds): FullWindow[] {
  const out: FullWindow[] = [];
  for (const w of windows) {
    if (w.resetsAt !== null && w.resetsAt <= now) continue;
    const long = isLongWindow(w, now);
    if (w.usedPercent >= (long ? th.long : th.short)) out.push({ label: w.label, usedPercent: w.usedPercent, resetsAt: w.resetsAt, long });
  }
  return out;
}

// Höchster noch gültiger Verbrauch (für die Reihenfolge der Ziele)
function peak(windows: UsageWindow[], now: number): number {
  let m = 0;
  for (const w of windows) if (w.resetsAt === null || w.resetsAt > now) m = Math.max(m, w.usedPercent);
  return m;
}

// Ziel wählen: anderes Profil ohne knappes Fenster, das mit dem niedrigsten Höchstverbrauch zuerst; Profile ohne
// jede Angabe (noch nie benutzt) zuletzt. Keins frei → freeAt = frühester Zeitpunkt, zu dem eins frei wird.
export function pickTarget(currentProfileId: string, candidates: SwitchCandidate[], now: number, th: Thresholds): { target: SwitchCandidate | null; freeAt: number | null } {
  const others = candidates.filter((c) => c.profileId !== currentProfileId);
  const free = others.filter((c) => fullWindows(c.windows, now, th).length === 0);
  free.sort((a, b) => {
    const ua = a.windows.length === 0;
    const ub = b.windows.length === 0;
    if (ua !== ub) return ua ? 1 : -1;
    return peak(a.windows, now) - peak(b.windows, now);
  });
  if (free[0]) return { target: free[0], freeAt: null };
  let freeAt: number | null = null;
  for (const c of others) {
    const full = fullWindows(c.windows, now, th);
    if (full.some((w) => w.resetsAt === null)) continue;
    const at = Math.max(...full.map((w) => w.resetsAt as number));
    freeAt = freeAt === null ? at : Math.min(freeAt, at);
  }
  return { target: null, freeAt };
}

export function describeFull(full: FullWindow[]): string {
  return full.map((w) => `${w.label} ${Math.round(w.usedPercent)} %`).join(", ");
}

// ---------- Wächter ----------
export interface SwitchSession {
  id: string;
  tmuxName: string;
  cwd: string;
  profileId: string;
  providerId: string;
  includeWiki: boolean;
  customTitle: string | null;
  createdAt: number;
}

export interface SwitchOffer {
  profileId: string;
  profileName: string;
  reason: string;
}

export interface SwitchDeps {
  mode: () => SwitchMode;
  thresholds: () => Thresholds;
  sharedSessions: () => boolean;
  // laufende KI-Sitzungen (nur lokale)
  sessions: () => SwitchSession[];
  // Anbieter kann fortsetzen (resumeArgs + sessionsDir)?
  canResume: (providerId: string) => boolean;
  profileName: (profileId: string) => string;
  // alle Profile des Anbieters mit Anmeldung (Konto, kein API-Schlüssel) samt Kontingenten
  candidates: (providerId: string) => SwitchCandidate[] | Promise<SwitchCandidate[]>;
  turnState: (terminalId: string) => { sessionId: string | null; idleSince: number | null };
  // Ersatz, wenn kein Hook die Sitzungs-ID gemeldet hat (z. B. Claudes Prozessdatei)
  fallbackSessionId: (s: SwitchSession) => string | null;
  // Zeigt das Terminal gerade eine offene Rückfrage (Freigabe, Auswahl)? Dann nicht automatisch wechseln.
  screenWaiting?: (s: SwitchSession) => Promise<boolean>;
  forgetTurn: (terminalId: string) => void;
  start: (opts: { profileId: string; cwd: string; includeWiki: boolean; resume: string }) => Promise<{ id: string; warnings: string[] }>;
  end: (terminalId: string) => Promise<void>;
  forget: (terminalId: string) => void;
  isRunning: (terminalId: string) => Promise<boolean>;
  // Sitzung vom Menschen beendet oder entfernt (nicht von selbst)? Dann nach einem Wechsel nicht zurückholen.
  endedByUser?: (terminalId: string) => boolean;
  rename: (terminalId: string, title: string) => void;
  // Ereignis an alle Oberflächen; changed = Terminal-Liste neu laden (Angebote, Hinweise)
  switched: (ev: { oldId: string; newId: string | null; from: string; to: string; reason: string; ok: boolean; message: string; warnings: string[] }) => void;
  changed: () => void;
  log: (msg: string, extra?: Record<string, unknown>) => void;
}

export class SwitchError extends Error {}

export class AutoSwitch {
  private readonly deps: SwitchDeps;
  private readonly offers = new Map<string, SwitchOffer>();
  private readonly notices = new Map<string, string>();
  private readonly cooldown = new Map<string, number>();
  private readonly busy = new Set<string>();
  // letzter protokollierter Grund, warum ein fälliger Wechsel wartet (nur bei Änderung ins Protokoll)
  private readonly waiting = new Map<string, string>();
  private timer: NodeJS.Timeout | null = null;

  constructor(deps: SwitchDeps) {
    this.deps = deps;
  }

  start(): void {
    // nie zwei Durchläufe gleichzeitig: Kontingentabfragen (agy) können länger als 30 s dauern
    let running = false;
    this.timer ??= setInterval(() => {
      if (running) return;
      running = true;
      void this.tick()
        .catch((err: Error) => this.deps.log("Profilwechsel: Prüfung fehlgeschlagen", { error: err.message }))
        .finally(() => (running = false));
    }, 30_000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  // Anzeige je Sitzung (TerminalInfo.autoSwitch)
  stateFor(terminalId: string, providerId: string | null): { offer: SwitchOffer | null; notice: string | null; possible: boolean } | null {
    if (!providerId || !this.deps.canResume(providerId)) return null;
    return { offer: this.offers.get(terminalId) ?? null, notice: this.notices.get(terminalId) ?? null, possible: this.deps.sharedSessions() };
  }

  // Fälliger Wechsel wartet: Grund ins Protokoll, aber nur, wenn er sich ändert (Prüfung alle 30 s)
  private waitLog(terminalId: string, why: string, full: FullWindow[]): void {
    if (this.waiting.get(terminalId) === why) return;
    this.waiting.set(terminalId, why);
    this.deps.log("Profilwechsel fällig, wartet", { terminal: terminalId, why, windows: describeFull(full) });
  }

  dismiss(terminalId: string): void {
    if (this.offers.delete(terminalId) || this.notices.delete(terminalId)) this.deps.changed();
    // nicht gleich wieder anbieten
    this.cooldown.set(terminalId, Date.now() + COOLDOWN_MS);
  }

  async tick(now = Date.now()): Promise<void> {
    const mode = this.deps.mode();
    const alive = new Set<string>();
    let changed = false;
    if (mode !== "off" && this.deps.sharedSessions()) {
      const th = this.deps.thresholds();
      for (const s of this.deps.sessions()) {
        if (!this.deps.canResume(s.providerId)) continue;
        alive.add(s.id);
        const all = await this.deps.candidates(s.providerId);
        const own = all.find((c) => c.profileId === s.profileId);
        const full = own ? fullWindows(own.windows, now, th) : [];
        if (!full.length) {
          this.waiting.delete(s.id);
          changed = this.offers.delete(s.id) || changed;
          changed = this.notices.delete(s.id) || changed;
          continue;
        }
        if ((this.cooldown.get(s.id) ?? 0) > now) continue;
        const reason = t("Kontingent von {profil} knapp ({fenster})", { profil: this.deps.profileName(s.profileId), fenster: describeFull(full) });
        const { target, freeAt } = pickTarget(s.profileId, all, now, th);
        if (!target) {
          const when = freeAt ? ` ${t("Frei ab {zeit}.", { zeit: fmtDateTime(freeAt, { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) })}` : "";
          const notice = t("{grund}. Alle anderen Konten sind ebenfalls knapp, es wird nicht gewechselt.", { grund: reason }) + when;
          if (this.notices.get(s.id) !== notice) {
            this.notices.set(s.id, notice);
            changed = true;
          }
          changed = this.offers.delete(s.id) || changed;
          continue;
        }
        changed = this.notices.delete(s.id) || changed;
        if (mode === "ask") {
          const prev = this.offers.get(s.id);
          if (prev?.profileId !== target.profileId || prev.reason !== reason) {
            this.offers.set(s.id, { profileId: target.profileId, profileName: target.name, reason });
            changed = true;
          }
          continue;
        }
        // automatisch: nur, wenn die KI fertig ist und seitdem nichts eingegeben wurde
        const ts = this.deps.turnState(s.id);
        if (ts.idleSince === null) {
          this.waitLog(s.id, ts.sessionId === null ? "noch keine Fertig-Meldung bekannt (z. B. seit dem Serverstart)" : "KI arbeitet oder seit „fertig“ wurde eingegeben", full);
          continue;
        }
        if (now - ts.idleSince < SETTLE_MS) continue;
        if (await this.deps.screenWaiting?.(s).catch(() => true)) {
          this.waitLog(s.id, "offene Rückfrage auf dem Bildschirm", full);
          continue;
        }
        this.waiting.delete(s.id);
        await this.switchSession(s.id, target.profileId, reason, false).catch((err: Error) => this.deps.log("Profilwechsel fehlgeschlagen", { terminal: s.id, error: err.message }));
      }
    }
    for (const id of [...this.offers.keys()]) if (!alive.has(id)) changed = this.offers.delete(id) || changed;
    for (const id of [...this.notices.keys()]) if (!alive.has(id)) changed = this.notices.delete(id) || changed;
    for (const id of [...this.waiting.keys()]) if (!alive.has(id)) this.waiting.delete(id);
    for (const [id, until] of this.cooldown) if (until < now && !alive.has(id)) this.cooldown.delete(id);
    if (changed) this.deps.changed();
  }

  // Wechsel ausführen (automatisch oder per Knopf). targetProfileId fehlt → bestes freies Profil.
  async switchSession(terminalId: string, targetProfileId: string | null, reason: string | null, manual: boolean): Promise<{ id: string; warnings: string[] }> {
    if (this.busy.has(terminalId)) throw new SwitchError(t("Der Wechsel läuft bereits."));
    // sofort sperren, nicht erst nach candidates(): Das kann bei Antigravity bis zu 20 s dauern, und ein
    // zweiter Klick (oder der Wächter) käme sonst durch – zwei neue Sitzungen auf demselben Gespräch
    this.busy.add(terminalId);
    try {
      return await this.doSwitch(terminalId, targetProfileId, reason, manual);
    } finally {
      this.busy.delete(terminalId);
    }
  }

  private async doSwitch(terminalId: string, targetProfileId: string | null, reason: string | null, manual: boolean): Promise<{ id: string; warnings: string[] }> {
    const s = this.deps.sessions().find((x) => x.id === terminalId);
    if (!s) throw new SwitchError(t("Die Sitzung läuft nicht (mehr)."));
    if (!this.deps.canResume(s.providerId)) throw new SwitchError(t("Dieser Anbieter kann ein Gespräch nicht mit einem anderen Profil fortsetzen."));
    if (!this.deps.sharedSessions()) throw new SwitchError(t("Dafür muss der gemeinsame Sitzungsverlauf eingeschaltet sein (Einstellungen → KI-Sitzungen → Gedächtnis und Regeln)."));
    const now = Date.now();
    const all = await this.deps.candidates(s.providerId);
    let target: SwitchCandidate | null;
    if (targetProfileId) {
      target = all.find((c) => c.profileId === targetProfileId) ?? null;
      if (!target || target.profileId === s.profileId) throw new SwitchError(t("Dieses Profil kommt als Ziel nicht in Frage."));
    } else {
      target = pickTarget(s.profileId, all, now, this.deps.thresholds()).target;
      if (!target && manual) target = all.find((c) => c.profileId !== s.profileId) ?? null;
      if (!target) throw new SwitchError(t("Kein anderes Profil dieses Anbieters mit freiem Kontingent."));
    }
    const ts = this.deps.turnState(s.id);
    const sessionId = ts.sessionId ?? this.deps.fallbackSessionId(s);
    if (!sessionId) {
      throw new SwitchError(t("Die Sitzungs-ID ist noch nicht bekannt. Sie wird gemeldet, sobald die KI in dieser Sitzung einmal fertig war (Hooks, beim Sitzungsstart eingetragen)."));
    }
    const from = this.deps.profileName(s.profileId);
    const why = reason ?? (manual ? t("von Hand gewechselt") : t("Kontingent knapp"));
    try {
      // Erst die alte Sitzung beenden: Zwei Prozesse auf demselben Gespräch schrieben sonst durcheinander
      await this.deps.end(s.id);
      this.deps.forgetTurn(s.id);
      this.offers.delete(s.id);
      this.notices.delete(s.id);
      let res: { id: string; warnings: string[] };
      try {
        res = await this.deps.start({ profileId: target.profileId, cwd: s.cwd, includeWiki: s.includeWiki, resume: sessionId });
      } catch (err) {
        const restored = await this.restore(s, sessionId);
        const message = t("Wechsel zu {ziel} gescheitert: {fehler}", { ziel: target.name, fehler: (err as Error).message }) + (restored ? ` ${t("Das Gespräch läuft wieder mit {profil}.", { profil: from })}` : "");
        this.deps.switched({ oldId: s.id, newId: restored, from: target.name, to: from, reason: t("Wechsel gescheitert"), ok: false, message, warnings: [] });
        this.deps.changed();
        throw new SwitchError(message);
      }
      if (s.customTitle) this.deps.rename(res.id, s.customTitle);
      this.deps.forget(s.id);
      this.cooldown.set(res.id, Date.now() + COOLDOWN_MS);
      this.deps.log("Profil gewechselt", { from: s.profileId, to: target.profileId, oldId: s.id, newId: res.id, reason: why });
      this.deps.switched({ oldId: s.id, newId: res.id, from, to: target.name, reason: why, ok: true, message: t("Gespräch läuft jetzt mit {ziel} weiter ({grund}).", { ziel: target.name, grund: why }), warnings: res.warnings });
      this.deps.changed();
      void this.verify(res.id, s, sessionId, from, target.name);
      return res;
    } finally {
      this.busy.delete(terminalId);
    }
  }

  // Neue Sitzung gleich wieder beendet (z. B. Gespräch für das andere Konto gesperrt): mit dem alten Profil weiter
  private async verify(newId: string, old: SwitchSession, sessionId: string, from: string, to: string): Promise<void> {
    await new Promise((r) => setTimeout(r, VERIFY_MS));
    if (await this.deps.isRunning(newId).catch(() => true)) return;
    // vom Menschen beendet oder weitergewechselt: nicht das alte Profil auf dasselbe Gespräch zurückholen
    if (this.deps.endedByUser?.(newId)) return;
    const restored = await this.restore(old, sessionId);
    this.deps.switched({
      oldId: newId,
      newId: restored,
      from: to,
      to: from,
      reason: t("Wechsel gescheitert"),
      ok: false,
      message:
        t("Die Sitzung mit {profil} hat sich sofort wieder beendet (Gespräch vermutlich für dieses Konto nicht verfügbar).", { profil: to }) +
        (restored ? ` ${t("Das Gespräch läuft wieder mit {profil}.", { profil: from })}` : ""),
      warnings: [],
    });
    if (restored) {
      this.deps.forget(newId);
      // dieses Gespräch nicht noch einmal automatisch wechseln
      this.cooldown.set(restored, Date.now() + 6 * 3600_000);
    }
    this.deps.changed();
  }

  private async restore(s: SwitchSession, sessionId: string): Promise<string | null> {
    try {
      const r = await this.deps.start({ profileId: s.profileId, cwd: s.cwd, includeWiki: s.includeWiki, resume: sessionId });
      if (s.customTitle) this.deps.rename(r.id, s.customTitle);
      this.deps.forget(s.id);
      // Sperrzeit: sonst wechselte der Wächter beim nächsten Durchlauf erneut auf dasselbe (z. B. nicht
      // angemeldete) Ziel, scheiterte wieder und holte zurück – endlos alle 30–60 s
      this.cooldown.set(r.id, Date.now() + RESTORE_COOLDOWN_MS);
      return r.id;
    } catch (err) {
      this.deps.log("Profilwechsel: Wiederaufnahme mit dem alten Profil gescheitert", { error: (err as Error).message });
      return null;
    }
  }
}
