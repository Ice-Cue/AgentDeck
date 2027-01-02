// GPU-Warteschlange in SQLite: Aufträge, Freigabe, Reihenfolge, Worker-Token und Worker-Zustand.
// Immer nur ein Auftrag gleichzeitig; das Abholen ist ein einziges UPDATE mit Bedingung (atomar).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { BlenderGpu, GpuJob, GpuJobKind, GpuJobStatus, GpuTokenInfo, GpuWorkerState } from "../../../shared/src/gpu.ts";
import { t } from "../../../shared/src/i18n.ts";

export class GpuError extends Error {}

interface JobRow {
  id: string;
  kind: string;
  project: string | null;
  title: string;
  params: string;
  inputs: string;
  checksums: string | null;
  status: string;
  position: number | null;
  created_at: number;
  approved_at: number | null;
  approved_by: string | null;
  started_at: number | null;
  finished_at: number | null;
  cancel_requested: number;
  worker_token: string | null;
  error: string | null;
  log: string;
  result: string | null;
  source: string;
}

interface TokenRow {
  id: string;
  name: string;
  hash: string;
  created_at: number;
  last_used: number | null;
  revoked_at: number | null;
}

const LOG_MAX = 200_000; // Zeichen je Auftrag; ältere Zeilen fallen vorne weg
// Läuft ein Auftrag und sein Worker meldet sich so lange nicht (PC aus, Token widerrufen), gilt er als verloren.
// Sonst sperrte er die Warteschlange für immer: Abholen geht nur, solange nichts „läuft“.
const WORKER_GONE_MS = 10 * 60_000;

const parse = <T,>(s: string | null, fallback: T): T => {
  if (s === null) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function toJob(r: JobRow): GpuJob {
  return {
    id: r.id,
    kind: r.kind as GpuJobKind,
    project: r.project,
    title: r.title,
    params: parse(r.params, {}),
    inputs: parse(r.inputs, [] as string[]),
    checksums: parse(r.checksums, null as Record<string, string> | null),
    status: r.status as GpuJobStatus,
    position: r.position,
    createdAt: r.created_at,
    approvedAt: r.approved_at,
    approvedBy: r.approved_by === "ui" || r.approved_by === "auto" ? r.approved_by : null,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    cancelRequested: r.cancel_requested === 1,
    error: r.error,
    log: r.log,
    result: parse(r.result, null as Record<string, unknown> | null),
    source: r.source,
  };
}

interface WorkerSeen {
  tokenId: string;
  tokenName: string;
  lastSeen: number;
  ip: string;
  hostname: string | null;
  workerVersion: string | null;
  blenderVersion: string | null;
  blenderDevices: BlenderGpu[] | null;
  comfyReachable: boolean | null;
  comfyInfo: string | null;
  comfyAutostart: boolean | null;
  comfyByWorker: boolean | null;
  ffmpegVersion: string | null;
  currentJob: string | null;
}

export class GpuQueue {
  private readonly db: DatabaseSync;
  private readonly onChange: () => void;
  // Zustand des zuletzt gemeldeten Workers (nur im Speicher; nach Neustart meldet er sich binnen Sekunden)
  private seen: WorkerSeen | null = null;
  // letzte Meldung je Token (Herzschlag, Protokoll, Fortschritt); nach einem Neustart zählt der Startzeitpunkt
  private readonly tokenSeen = new Map<string, number>();
  private readonly bootAt = Date.now();
  private readonly goneMs: number;

  constructor(db: DatabaseSync, onChange: () => void, opts: { workerGoneMs?: number } = {}) {
    this.db = db;
    this.onChange = onChange;
    this.goneMs = opts.workerGoneMs ?? WORKER_GONE_MS;
  }

  private workerGone(token: string | null, now: number): boolean {
    const last = (token ? this.tokenSeen.get(token) : undefined) ?? this.bootAt;
    return now - last > this.goneMs;
  }

  // Laufende Aufträge verschwundener Worker beenden; true, wenn sich etwas geändert hat
  expireLost(now = Date.now()): boolean {
    const rows = this.db.prepare("SELECT id, worker_token FROM gpu_jobs WHERE status = 'laeuft'").all() as { id: string; worker_token: string | null }[];
    let changed = false;
    for (const r of rows) {
      if (!this.workerGone(r.worker_token, now)) continue;
      const min = Math.round(this.goneMs / 60_000);
      const u = this.db
        .prepare("UPDATE gpu_jobs SET status = 'fehler', error = ?, finished_at = ? WHERE id = ? AND status = 'laeuft'")
        .run(t("Der Worker hat sich seit über {min} Minuten nicht gemeldet (PC aus oder Token widerrufen).", { min }), now, r.id);
      changed = u.changes === 1 || changed;
    }
    if (changed) this.onChange();
    return changed;
  }

  // Änderung melden (z. B. Worker online/offline ohne andere Änderung)
  notify(): void {
    this.onChange();
  }

  // ---------- Aufträge ----------
  list(keepFinished: number): GpuJob[] {
    this.expireLost(); // verlorene Aufträge auch ohne neuen Worker als beendet zeigen
    const active = this.db
      .prepare(
        `SELECT * FROM gpu_jobs WHERE status IN ('laeuft','freigegeben','wartet-auf-freigabe')
         ORDER BY CASE status WHEN 'laeuft' THEN 0 WHEN 'freigegeben' THEN 1 ELSE 2 END, position, created_at`,
      )
      .all() as unknown as JobRow[];
    const done = this.db
      .prepare(`SELECT * FROM gpu_jobs WHERE status NOT IN ('laeuft','freigegeben','wartet-auf-freigabe') ORDER BY COALESCE(finished_at, created_at) DESC LIMIT ?`)
      .all(keepFinished) as unknown as JobRow[];
    return [...active, ...done].map(toJob);
  }

  get(id: string): GpuJob | null {
    const r = this.db.prepare("SELECT * FROM gpu_jobs WHERE id = ?").get(id) as unknown as JobRow | undefined;
    return r ? toJob(r) : null;
  }

  private must(id: string): GpuJob {
    const j = this.get(id);
    if (!j) throw new GpuError(t("Auftrag nicht gefunden."));
    return j;
  }

  pendingCount(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM gpu_jobs WHERE status = 'wartet-auf-freigabe'").get() as { n: number }).n;
  }

  create(j: { kind: GpuJobKind; project: string | null; title: string; params: Record<string, unknown>; inputs: string[]; source: string }): GpuJob {
    const id = randomBytes(6).toString("hex");
    this.db
      .prepare("INSERT INTO gpu_jobs (id, kind, project, title, params, inputs, status, created_at, source) VALUES (?, ?, ?, ?, ?, ?, 'wartet-auf-freigabe', ?, ?)")
      .run(id, j.kind, j.project, j.title, JSON.stringify(j.params), JSON.stringify(j.inputs), Date.now(), j.source);
    this.onChange();
    return this.must(id);
  }

  // Freigabe: Prüfsummen festhalten, hinten in die Reihenfolge der freigegebenen Aufträge
  approve(id: string, checksums: Record<string, string>, by: "ui" | "auto"): GpuJob {
    const max = (this.db.prepare("SELECT MAX(position) AS m FROM gpu_jobs WHERE status = 'freigegeben'").get() as { m: number | null }).m ?? 0;
    const r = this.db
      .prepare("UPDATE gpu_jobs SET status = 'freigegeben', checksums = ?, position = ?, approved_at = ?, approved_by = ? WHERE id = ? AND status = 'wartet-auf-freigabe'")
      .run(JSON.stringify(checksums), max + 1, Date.now(), by, id);
    if (r.changes !== 1) throw new GpuError(t("Der Auftrag wartet nicht (mehr) auf Freigabe."));
    this.onChange();
    return this.must(id);
  }

  reject(id: string): void {
    const r = this.db.prepare("UPDATE gpu_jobs SET status = 'abgelehnt', finished_at = ? WHERE id = ? AND status = 'wartet-auf-freigabe'").run(Date.now(), id);
    if (r.changes !== 1) throw new GpuError(t("Der Auftrag wartet nicht (mehr) auf Freigabe."));
    this.onChange();
  }

  // Noch nicht gestartet → sofort abgebrochen; läuft → Signal an den Worker
  cancel(id: string): "abgebrochen" | "angefordert" {
    const now = Date.now();
    const r = this.db
      .prepare("UPDATE gpu_jobs SET status = 'abgebrochen', finished_at = ?, error = ? WHERE id = ? AND status IN ('wartet-auf-freigabe','freigegeben')")
      .run(now, t("In der Oberfläche abgebrochen."), id);
    if (r.changes === 1) {
      this.onChange();
      return "abgebrochen";
    }
    // Läuft, aber der Worker ist verschwunden: niemand holt das Signal ab – gleich beenden
    const lost = this.db.prepare("SELECT worker_token FROM gpu_jobs WHERE id = ? AND status = 'laeuft'").get(id) as { worker_token: string | null } | undefined;
    if (lost && this.workerGone(lost.worker_token, now)) {
      this.db.prepare("UPDATE gpu_jobs SET status = 'abgebrochen', finished_at = ?, error = ? WHERE id = ? AND status = 'laeuft'").run(now, t("In der Oberfläche abgebrochen (Worker nicht erreichbar)."), id);
      this.onChange();
      return "abgebrochen";
    }
    const r2 = this.db.prepare("UPDATE gpu_jobs SET cancel_requested = 1 WHERE id = ? AND status = 'laeuft'").run(id);
    if (r2.changes !== 1) throw new GpuError(t("Der Auftrag ist schon beendet."));
    this.appendLog(id, null, `[AgentDeck] ${t("Abbruch angefordert.")}\n`);
    this.onChange();
    return "angefordert";
  }

  // Freigegebenen Auftrag eine Stelle nach oben/unten schieben
  move(id: string, dir: "up" | "down"): void {
    const rows = this.db.prepare("SELECT id, position FROM gpu_jobs WHERE status = 'freigegeben' ORDER BY position, created_at").all() as { id: string; position: number }[];
    const i = rows.findIndex((r) => r.id === id);
    if (i < 0) throw new GpuError(t("Nur freigegebene, noch nicht gestartete Aufträge lassen sich umsortieren."));
    const j = dir === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= rows.length) return;
    const [a, b] = [rows[i]!, rows[j]!];
    // Positionen neu durchzählen, damit gleiche Werte nicht stören
    this.db.exec("BEGIN");
    try {
      const order = rows.map((r) => r.id);
      order[i] = b.id;
      order[j] = a.id;
      const st = this.db.prepare("UPDATE gpu_jobs SET position = ? WHERE id = ?");
      order.forEach((oid, k) => st.run(k + 1, oid));
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    this.onChange();
  }

  remove(id: string): void {
    const r = this.db.prepare("DELETE FROM gpu_jobs WHERE id = ? AND status NOT IN ('laeuft','freigegeben','wartet-auf-freigabe')").run(id);
    if (r.changes !== 1) throw new GpuError(t("Nur beendete Aufträge lassen sich entfernen."));
    this.onChange();
  }

  clearFinished(): number {
    const r = this.db.prepare("DELETE FROM gpu_jobs WHERE status NOT IN ('laeuft','freigegeben','wartet-auf-freigabe')").run();
    if (r.changes) this.onChange();
    return Number(r.changes);
  }

  // ---------- Worker ----------
  // Nächsten freigegebenen Auftrag holen. verify prüft die Eingaben (Prüfsummen);
  // ein Fehler dort beendet den Auftrag mit dieser Meldung, der nächste wird versucht.
  // kinds: Auftragsarten, die der Worker gerade annehmen kann (z. B. ohne laufendes ComfyUI kein „comfy“);
  // andere Aufträge bleiben in der Warteschlange stehen.
  async claim(tokenId: string, verify: (job: GpuJob) => Promise<string | null>, kinds: GpuJobKind[] = ["ping", "blender", "comfy", "video"]): Promise<GpuJob | null> {
    if (!kinds.length) return null;
    const marks = kinds.map(() => "?").join(",");
    this.tokenSeen.set(tokenId, Date.now());
    this.expireLost();
    for (let attempt = 0; attempt < 10; attempt++) {
      if (this.db.prepare("SELECT 1 FROM gpu_jobs WHERE status = 'laeuft' LIMIT 1").get()) return null;
      const row = this.db
        .prepare(`SELECT * FROM gpu_jobs WHERE status = 'freigegeben' AND kind IN (${marks}) ORDER BY position, approved_at LIMIT 1`)
        .get(...kinds) as unknown as JobRow | undefined;
      if (!row) return null;
      const job = toJob(row);
      const problem = await verify(job);
      if (problem) {
        this.db.prepare("UPDATE gpu_jobs SET status = 'fehler', error = ?, finished_at = ? WHERE id = ? AND status = 'freigegeben'").run(problem, Date.now(), job.id);
        this.onChange();
        continue;
      }
      // atomar: nur wenn er noch freigegeben ist und nichts anderes läuft
      const r = this.db
        .prepare(
          `UPDATE gpu_jobs SET status = 'laeuft', started_at = ?, worker_token = ?
           WHERE id = ? AND status = 'freigegeben' AND NOT EXISTS (SELECT 1 FROM gpu_jobs WHERE status = 'laeuft')`,
        )
        .run(Date.now(), tokenId, job.id);
      if (r.changes === 1) {
        this.onChange();
        return this.must(job.id);
      }
    }
    return null;
  }

  // Auftrag, den dieser Worker gerade ausführt (sonst Fehler)
  private running(id: string, tokenId: string): GpuJob {
    const j = this.must(id);
    if (j.status !== "laeuft") throw new GpuError(t("Der Auftrag läuft nicht."));
    const row = this.db.prepare("SELECT worker_token FROM gpu_jobs WHERE id = ?").get(id) as { worker_token: string | null };
    if (row.worker_token !== tokenId) throw new GpuError(t("Der Auftrag gehört einem anderen Worker."));
    this.tokenSeen.set(tokenId, Date.now());
    return j;
  }

  appendLog(id: string, tokenId: string | null, text: string): { cancel: boolean } {
    if (tokenId !== null) this.running(id, tokenId);
    const row = this.db.prepare("SELECT log, cancel_requested FROM gpu_jobs WHERE id = ?").get(id) as { log: string; cancel_requested: number } | undefined;
    if (!row) throw new GpuError(t("Auftrag nicht gefunden."));
    let log = row.log + text;
    if (log.length > LOG_MAX) log = `[${t("… gekürzt")}]\n` + log.slice(log.length - LOG_MAX);
    this.db.prepare("UPDATE gpu_jobs SET log = ? WHERE id = ?").run(log, id);
    if (tokenId !== null) this.onChange();
    return { cancel: row.cancel_requested === 1 };
  }

  finish(id: string, tokenId: string, f: { status: "fertig" | "fehler" | "abgebrochen"; error?: string; result?: Record<string, unknown>; log?: string }): void {
    this.running(id, tokenId);
    if (f.log) this.appendLog(id, null, f.log);
    this.db
      .prepare("UPDATE gpu_jobs SET status = ?, error = ?, result = ?, finished_at = ? WHERE id = ? AND status = 'laeuft'")
      .run(f.status, f.error ?? null, f.result ? JSON.stringify(f.result) : null, Date.now(), id);
    this.onChange();
  }

  // Herzschlag: Zustand merken; laufende Aufträge dieses Workers, die er nicht mehr kennt, beenden.
  heartbeat(token: { id: string; name: string }, ip: string, hb: Omit<WorkerSeen, "tokenId" | "tokenName" | "lastSeen" | "ip">): { cancel: string[] } {
    const before = JSON.stringify(this.publicSeen());
    this.seen = { tokenId: token.id, tokenName: token.name, lastSeen: Date.now(), ip, ...hb };
    this.tokenSeen.set(token.id, Date.now());
    const mine = this.db.prepare("SELECT id, started_at, cancel_requested FROM gpu_jobs WHERE status = 'laeuft' AND worker_token = ?").all(token.id) as {
      id: string;
      started_at: number;
      cancel_requested: number;
    }[];
    let changed = false;
    for (const j of mine) {
      if (j.id !== hb.currentJob && Date.now() - j.started_at > 30_000) {
        this.db
          .prepare("UPDATE gpu_jobs SET status = 'fehler', error = ?, finished_at = ? WHERE id = ? AND status = 'laeuft'")
          .run(t("Der Worker kennt den Auftrag nicht mehr (Neustart oder Absturz)."), Date.now(), j.id);
        changed = true;
      }
    }
    if (changed || before !== JSON.stringify(this.publicSeen())) this.onChange();
    return { cancel: mine.filter((j) => j.cancel_requested === 1 && j.id === hb.currentJob).map((j) => j.id) };
  }

  // Vergleichswerte für „hat sich am Worker etwas geändert“ (ohne lastSeen)
  private publicSeen() {
    if (!this.seen) return null;
    const { lastSeen: _l, ...rest } = this.seen;
    return rest;
  }

  workerState(offlineSeconds: number): GpuWorkerState {
    const s = this.seen;
    const online = !!s && Date.now() - s.lastSeen < offlineSeconds * 1000;
    return {
      online,
      lastSeen: s?.lastSeen ?? null,
      hostname: s?.hostname ?? null,
      ip: s?.ip ?? null,
      workerVersion: s?.workerVersion ?? null,
      blenderVersion: s?.blenderVersion ?? null,
      blenderDevices: s?.blenderDevices ?? null,
      comfyReachable: s?.comfyReachable ?? null,
      comfyInfo: s?.comfyInfo ?? null,
      comfyAutostart: s?.comfyAutostart ?? null,
      comfyByWorker: s?.comfyByWorker ?? null,
      ffmpegVersion: s?.ffmpegVersion ?? null,
      currentJob: s?.currentJob ?? null,
      tokenName: s?.tokenName ?? null,
    };
  }

  // ---------- Token ----------
  createToken(name: string): { id: string; token: string } {
    const id = randomBytes(4).toString("hex");
    const token = `adw_${randomBytes(32).toString("base64url")}`;
    this.db.prepare("INSERT INTO worker_tokens (id, name, hash, created_at) VALUES (?, ?, ?, ?)").run(id, name, sha256(token), Date.now());
    this.onChange();
    return { id, token };
  }

  listTokens(): GpuTokenInfo[] {
    const rows = this.db.prepare("SELECT * FROM worker_tokens ORDER BY created_at DESC").all() as unknown as TokenRow[];
    return rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsed: r.last_used, revokedAt: r.revoked_at }));
  }

  revokeToken(id: string): void {
    const r = this.db.prepare("UPDATE worker_tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(Date.now(), id);
    if (r.changes !== 1) throw new GpuError(t("Token nicht gefunden oder schon widerrufen."));
    if (this.seen?.tokenId === id) this.seen = null;
    // Ein widerrufener Worker kann nichts mehr melden: seine laufenden Aufträge sofort beenden
    this.tokenSeen.delete(id);
    this.db
      .prepare("UPDATE gpu_jobs SET status = 'fehler', error = ?, finished_at = ? WHERE status = 'laeuft' AND worker_token = ?")
      .run(t("Das Token des Workers wurde widerrufen."), Date.now(), id);
    this.onChange();
  }

  deleteToken(id: string): void {
    const r = this.db.prepare("DELETE FROM worker_tokens WHERE id = ? AND revoked_at IS NOT NULL").run(id);
    if (r.changes !== 1) throw new GpuError(t("Nur widerrufene Token lassen sich löschen."));
    this.onChange();
  }

  // Token prüfen: nur Hash vergleichen; widerrufene zählen nicht
  verifyToken(token: string): { id: string; name: string } | null {
    if (!/^adw_[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
    const h = sha256(token);
    const r = this.db.prepare("SELECT * FROM worker_tokens WHERE hash = ? AND revoked_at IS NULL").get(h) as unknown as TokenRow | undefined;
    if (!r || !timingSafeEqual(Buffer.from(r.hash), Buffer.from(h))) return null;
    // letzte Nutzung höchstens einmal pro Minute schreiben
    if (!r.last_used || Date.now() - r.last_used > 60_000) this.db.prepare("UPDATE worker_tokens SET last_used = ? WHERE id = ?").run(Date.now(), r.id);
    return { id: r.id, name: r.name };
  }
}
