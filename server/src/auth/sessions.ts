// Login-Sitzungen. In der Datenbank steht nur der SHA-256 des Tokens;
// wer die Datenbank liest, kann sich damit nicht anmelden.
import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export interface Session {
  id: string;
  createdAt: number;
  expiresAt: number;
  sliding: boolean; // „unbegrenzt“: Ablauf wird bei Nutzung verschoben
  renewed?: boolean; // gerade verlängert: Cookie neu setzen
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const LAST_SEEN_INTERVAL_MS = 60_000;
// „Unbegrenzt“: Browser lassen ein Cookie höchstens 400 Tage gelten (Chrome/Edge). Darum gilt die Anmeldung
// 400 Tage ab der letzten Nutzung und wird höchstens einmal am Tag verlängert.
export const SLIDING_MS = 400 * 24 * 3600_000;
const SLIDING_RENEW_MS = 24 * 3600_000;

export class SessionStore {
  private readonly db: DatabaseSync;
  private readonly lifetimeMs: number;

  constructor(db: DatabaseSync, sessionHours: number) {
    this.db = db;
    this.lifetimeMs = Math.round(sessionHours * 3600_000);
  }

  // lifetimeHours überschreibt die Vorgabe aus der Konfiguration (Einstellung auth.sessionHours).
  // sliding: Anmeldung „unbegrenzt“ (auth.sessionHours = 0), läuft erst nach SLIDING_MS ohne Nutzung ab.
  create(ip: string | undefined, userAgent: string | undefined, lifetimeHours?: number, sliding = false): { token: string; expiresAt: number } {
    this.purgeExpired();
    const token = randomBytes(32).toString("base64url");
    const now = Date.now();
    const expiresAt = now + (sliding ? SLIDING_MS : lifetimeHours ? Math.round(lifetimeHours * 3600_000) : this.lifetimeMs);
    this.db
      .prepare("INSERT INTO sessions (id, created_at, expires_at, last_seen, ip, user_agent, sliding) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(sha256(token), now, expiresAt, now, ip ?? null, (userAgent ?? "").slice(0, 300), sliding ? 1 : 0);
    return { token, expiresAt };
  }

  validate(token: string | undefined): Session | null {
    if (!token || token.length > 100) return null;
    const id = sha256(token);
    const row = this.db
      .prepare("SELECT id, created_at, expires_at, last_seen, sliding FROM sessions WHERE id = ?")
      .get(id) as { id: string; created_at: number; expires_at: number; last_seen: number; sliding: number } | undefined;
    if (!row) return null;
    const now = Date.now();
    if (row.expires_at <= now) {
      this.db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
      return null;
    }
    if (now - row.last_seen > LAST_SEEN_INTERVAL_MS) {
      this.db.prepare("UPDATE sessions SET last_seen = ? WHERE id = ?").run(now, id);
    }
    if (row.sliding && now + SLIDING_MS - row.expires_at >= SLIDING_RENEW_MS) {
      const expiresAt = now + SLIDING_MS;
      this.db.prepare("UPDATE sessions SET expires_at = ? WHERE id = ?").run(expiresAt, id);
      return { id: row.id, createdAt: row.created_at, expiresAt, sliding: true, renewed: true };
    }
    return { id: row.id, createdAt: row.created_at, expiresAt: row.expires_at, sliding: !!row.sliding };
  }

  delete(token: string | undefined): void {
    if (token) this.db.prepare("DELETE FROM sessions WHERE id = ?").run(sha256(token));
  }

  deleteAll(): number {
    return Number(this.db.prepare("DELETE FROM sessions").run().changes);
  }

  // Alle Sitzungen außer der angegebenen (ID = Hash des Tokens) löschen.
  deleteOthers(keepId: string): number {
    return Number(this.db.prepare("DELETE FROM sessions WHERE id <> ?").run(keepId).changes);
  }

  count(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE expires_at > ?").get(Date.now()) as { n: number };
    return row.n;
  }

  purgeExpired(): void {
    this.db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
  }
}
