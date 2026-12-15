// Sperre nach Fehlversuchen: pro Absender-IP und zusätzlich gesamt
// (gegen verteiltes Raten). Zählt im Arbeitsspeicher.
interface Counter {
  count: number;
  windowStart: number;
  lockedUntil: number;
}

export interface GuardOptions {
  maxFailuresPerIp: number;
  maxFailuresGlobal: number;
  lockMinutes: number;
}

export type GuardResult = { allowed: true } | { allowed: false; retryAfterSec: number };
// Laufender Versuch: finish(true) = richtig, finish(false) = falsch, finish(null) = ohne Ergebnis (nur freigeben).
// Mehrfacher Aufruf ist harmlos (für finally).
export type Attempt = { allowed: true; finish: (ok: boolean | null) => void } | { allowed: false; retryAfterSec: number };

// Wartezeit, wenn nur laufende Prüfungen (noch ohne Ergebnis) die Grenze erreichen
const PENDING_RETRY_SEC = 5;

export class LoginGuard {
  private readonly perIp = new Map<string, Counter>();
  private readonly global: Counter = { count: 0, windowStart: 0, lockedUntil: 0 };
  // Adressen mit erfolgreicher Anmeldung: Für sie gilt die Gesamtsperre nicht (nur die Sperre je Adresse),
  // sonst könnte jeder im Netz mit 20 Fehlversuchen den Besitzer aussperren.
  private readonly known = new Set<string>();
  private readonly opts: GuardOptions;
  // Prüfungen, die gerade laufen (Passwort-Hash braucht Zeit): zählen wie Fehlversuche mit, sonst kämen viele
  // gleichzeitige Anfragen alle an der Sperre vorbei, bevor der erste Fehlversuch gezählt ist.
  private readonly pending = new Map<string, number>();
  private pendingGlobal = 0;

  constructor(opts: GuardOptions) {
    this.opts = opts;
  }

  private get windowMs(): number {
    return this.opts.lockMinutes * 60_000;
  }

  markKnown(ip: string): void {
    if (this.known.size < 1000) this.known.add(ip);
  }

  check(ip: string, now = Date.now()): GuardResult {
    const locked = Math.max(this.perIp.get(ip)?.lockedUntil ?? 0, this.known.has(ip) ? 0 : this.global.lockedUntil);
    if (locked > now) return { allowed: false, retryAfterSec: Math.ceil((locked - now) / 1000) };
    return { allowed: true };
  }

  private fresh(c: Counter | undefined, now: number): number {
    return c && now - c.windowStart <= this.windowMs ? c.count : 0;
  }

  // Prüfen und den Versuch vormerken, bis finish() aufgerufen wird
  begin(ip: string, now = Date.now()): Attempt {
    const r = this.check(ip, now);
    if (!r.allowed) return r;
    const mine = this.pending.get(ip) ?? 0;
    if (this.fresh(this.perIp.get(ip), now) + mine >= this.opts.maxFailuresPerIp) return { allowed: false, retryAfterSec: PENDING_RETRY_SEC };
    if (!this.known.has(ip) && this.fresh(this.global, now) + this.pendingGlobal >= this.opts.maxFailuresGlobal) return { allowed: false, retryAfterSec: PENDING_RETRY_SEC };
    this.pending.set(ip, mine + 1);
    this.pendingGlobal++;
    let open = true;
    return {
      allowed: true,
      finish: (ok) => {
        if (!open) return;
        open = false;
        const n = (this.pending.get(ip) ?? 1) - 1;
        if (n > 0) this.pending.set(ip, n);
        else this.pending.delete(ip);
        this.pendingGlobal = Math.max(0, this.pendingGlobal - 1);
        if (ok === true) this.recordSuccess(ip);
        else if (ok === false) this.recordFailure(ip);
      },
    };
  }

  private bump(c: Counter, max: number, now: number): void {
    if (now - c.windowStart > this.windowMs) {
      c.count = 0;
      c.windowStart = now;
    }
    c.count++;
    if (c.count >= max) {
      c.lockedUntil = now + this.windowMs;
      c.count = 0;
      c.windowStart = now;
    }
  }

  recordFailure(ip: string, now = Date.now()): void {
    let c = this.perIp.get(ip);
    if (!c) {
      c = { count: 0, windowStart: now, lockedUntil: 0 };
      this.perIp.set(ip, c);
    }
    this.bump(c, this.opts.maxFailuresPerIp, now);
    this.bump(this.global, this.opts.maxFailuresGlobal, now);
    if (this.perIp.size > 10_000) this.prune(now);
  }

  recordSuccess(ip: string): void {
    this.perIp.delete(ip);
    this.markKnown(ip);
  }

  private prune(now: number): void {
    for (const [ip, c] of this.perIp) {
      if (c.lockedUntil < now && now - c.windowStart > this.windowMs) this.perIp.delete(ip);
    }
  }
}
