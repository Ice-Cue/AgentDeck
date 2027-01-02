// SQLite-Datenbank im Datenordner (eingebautes node:sqlite, keine Zusatzbibliothek).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

// Jede Migration genau einmal, Reihenfolge nie ändern, nur anhängen.
const MIGRATIONS: string[] = [
  `CREATE TABLE sessions (
     id          TEXT PRIMARY KEY,   -- SHA-256 des Tokens, nie das Token selbst
     created_at  INTEGER NOT NULL,
     expires_at  INTEGER NOT NULL,
     last_seen   INTEGER NOT NULL,
     ip          TEXT,
     user_agent  TEXT
   );
   CREATE INDEX sessions_expires ON sessions(expires_at);`,
  // Terminal-Sitzungen (je eine tmux-Sitzung). Beendete bleiben sichtbar, bis man sie entfernt.
  `CREATE TABLE terminals (
     id          TEXT PRIMARY KEY,
     tmux_name   TEXT NOT NULL UNIQUE,
     kind        TEXT NOT NULL,        -- shell | ai
     title       TEXT NOT NULL,
     cwd         TEXT NOT NULL,
     command     TEXT NOT NULL,        -- JSON-Argumentliste
     env         TEXT NOT NULL,        -- JSON-Objekt (ohne Geheimnisse)
     created_at  INTEGER NOT NULL,
     ended_at    INTEGER,
     end_reason  TEXT
   );`,
  // KI-Sitzungen: Profil, Anbieter, Wiki eingebunden
  `ALTER TABLE terminals ADD COLUMN profile_id TEXT;
   ALTER TABLE terminals ADD COLUMN provider_id TEXT;
   ALTER TABLE terminals ADD COLUMN include_wiki INTEGER NOT NULL DEFAULT 0;`,
  // GPU-Aufträge (Phase 10) und Worker-Token (nur Hash)
  `CREATE TABLE gpu_jobs (
     id               TEXT PRIMARY KEY,
     kind             TEXT NOT NULL,        -- blender | comfy | video | ping
     project          TEXT,                 -- Ordnername im Projektordner
     title            TEXT NOT NULL,
     params           TEXT NOT NULL,        -- JSON
     inputs           TEXT NOT NULL,        -- JSON-Liste relativer Pfade
     checksums        TEXT,                 -- JSON {pfad: sha256}, bei der Freigabe
     status           TEXT NOT NULL,
     position         REAL,                 -- Reihenfolge der freigegebenen Aufträge
     created_at       INTEGER NOT NULL,
     approved_at      INTEGER,
     approved_by      TEXT,                 -- ui | auto
     started_at       INTEGER,
     finished_at      INTEGER,
     cancel_requested INTEGER NOT NULL DEFAULT 0,
     worker_token     TEXT,                 -- Token-ID des ausführenden Workers
     error            TEXT,
     log              TEXT NOT NULL DEFAULT '',
     result           TEXT,                 -- JSON
     source           TEXT NOT NULL DEFAULT 'ui'
   );
   CREATE INDEX gpu_jobs_status ON gpu_jobs(status, position);
   CREATE TABLE worker_tokens (
     id          TEXT PRIMARY KEY,
     name        TEXT NOT NULL,
     hash        TEXT NOT NULL UNIQUE,      -- SHA-256 des Tokens
     created_at  INTEGER NOT NULL,
     last_used   INTEGER,
     revoked_at  INTEGER
   );`,
  // Sitzungen auf SSH-Hosts (Phase 14): cwd ist dann ein Pfad auf dem Host
  `ALTER TABLE terminals ADD COLUMN host TEXT;`,
  // zuletzt gesehener Fenstertitel des Programms (z. B. Claude-Sitzungsname)
  `ALTER TABLE terminals ADD COLUMN live_title TEXT;`,
  // vom Nutzer vergebener Name; hat Vorrang vor live_title und title
  `ALTER TABLE terminals ADD COLUMN custom_title TEXT;`,
  // Zeiterfassung je Projekt: eine Zeile je Minute mit Eingabe im Terminal oder gespeicherter Datei
  `CREATE TABLE project_activity (
     project  TEXT NOT NULL,      -- Ordnername im Projektordner
     minute   INTEGER NOT NULL,   -- Unix-Zeit in Minuten
     PRIMARY KEY (project, minute)
   ) WITHOUT ROWID;`,
  // Anmeldung „unbegrenzt“: Ablauf verschiebt sich bei Nutzung (Einstellung auth.sessionHours = 0)
  `ALTER TABLE sessions ADD COLUMN sliding INTEGER NOT NULL DEFAULT 0;`,
];

export function openDatabase(dataDir: string): DatabaseSync {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dataDir, "agentdeck.db"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
  for (let v = row.user_version; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[v]!);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
  return db;
}
