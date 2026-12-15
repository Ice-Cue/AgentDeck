// Login-Sitzungen. In der Datenbank steht nur der SHA-256 des Tokens;
// wer die Datenbank liest, kann sich damit nicht anmelden.
import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export interface Session {
  id: string;
  createdAt: number;
  expiresAt: number;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const LAST_SEEN_INTERVAL_MS = 60_000;

export class SessionStore {
  private readonly db: DatabaseSync;
  private readonly lifetimeMs: number;

  constructor(db: DatabaseSync, sessionHours: number) {
    this.db = db;
    this.lifetimeMs = Math.round(sessionHours * 3600_000);
  }

  // lifetimeHours überschreibt die Vorgabe aus der Konfiguration (Einstellung auth.sessionHours).
  create(ip: string | undefined, userAgent: string | undefined, lifetimeHours?: number): { token: string; expiresAt: number } {
    this.purgeExpired();
    const token = randomBytes(32).toString("base64url");
    const now = Date.now();
    const expiresAt = now + (lifetimeHours ? Math.round(lifetimeHours * 3600_000) : this.lifetimeMs);
    this.db
      .prepare("INSERT INTO sessions (id, created_at, expires_at, last_seen, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)")
      .run(sha256(token), now, expiresAt, now, ip ?? null, (userAgent ?? "").slice(0, 300));
    return { token, expiresAt };
  }

  validate(token: string | undefined): Session | null {
    if (!token || token.length > 100) return null;
    const id = sha256(token);
    const row = this.db
      .prepare("SELECT id, created_at, expires_at, last_seen FROM sessions WHERE id = ?")
      .get(id) as { id: string; created_at: number; expires_at: number; last_seen: number } | undefined;
    if (!row) return null;
    const now = Date.now();
    if (row.expires_at <= now) {
      this.db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
      return null;
    }
    if (now - row.last_seen > LAST_SEEN_INTERVAL_MS) {
      this.db.prepare("UPDATE sessions SET last_seen = ? WHERE id = ?").run(now, id);
    }
    return { id: row.id, createdAt: row.created_at, expiresAt: row.expires_at };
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
