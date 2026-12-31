// Typen für Wiki-Panel, Vorab-Sicherung, Änderungsansicht je Sitzung und Suche (Server und Web).

export interface WikiTodo {
  title: string;
  since: string | null;
  due: string | null;
  tags: string[];
  line: number; // Zeile in Todo.md (zum Springen im Editor)
}

export interface WikiOverview {
  exists: boolean;
  recent: { path: string; mtime: number }[];
  questions: WikiTodo[];
  open: WikiTodo[];
  openCount: number;
  due: WikiTodo[];
  log: { date: string; kind: string; title: string; line: number }[];
  links: { path: string; exists: boolean }[];
}

export interface WikiStatus {
  exists: boolean;
  git: boolean;
  head: string | null;
  dirty: { path: string; status: string }[]; // nur Hand-Änderungen (lösen die Rückfrage aus)
  autoDirty: string[]; // geänderte automatisch gepflegte Dateien (wiki.autoFiles), werden still mitgesichert
  backupEnabled: boolean;
}

export interface WikiSessionInfo {
  id: string; // Terminal-ID
  title: string;
  running: boolean;
  startedAt: number;
  base: string;
  backup: string | null;
  changes: number;
}

export interface WikiChange {
  path: string;
  status: "A" | "M" | "D";
  committed: boolean;
}

// Sicherung des ganzen Wikis (Schnappschuss)
export type WikiSnapshotReason = "auto" | "manuell" | "vor-wiederherstellung" | "geholt";
export interface WikiSnapshotInfo {
  id: string;
  createdAt: number;
  reason: WikiSnapshotReason;
  files: number; // ohne .git
  bytes: number; // Größe des ganzen Stands
  newBytes: number; // beim Anlegen kopiert (Rest geteilt mit der Sicherung davor); ändert sich später nicht
}
export interface WikiSnapshotUsage {
  total: number; // belegen alle Sicherungen zusammen
  own: Record<string, number>; // je Sicherung: wird frei, wenn man nur sie löscht
}
export interface WikiSnapshotState {
  snapshots: WikiSnapshotInfo[];
  usage: WikiSnapshotUsage | null; // null = wird gerade verändert
  dir: string;
  schedule: string; // off | daily | weekly
  lastCheck: number | null;
  busy: "backup" | "restore" | null;
  error: string | null;
}
// Kopien der Sicherungen an anderen Orten (verschlüsselt mit restic, übertragen mit rclone)
export const WIKI_CLOUD_TYPES = ["drive", "dropbox", "onedrive"] as const;
export type WikiCloudType = (typeof WIKI_CLOUD_TYPES)[number];
export const isWikiCloud = (type: string): type is WikiCloudType => (WIKI_CLOUD_TYPES as readonly string[]).includes(type);
// Cloud-Dienste: Zugang entsteht vorher über die Anmeldung im Browser (POST /api/wiki/targets/login)
export type WikiTargetType = "webdav" | "sftp" | "s3" | WikiCloudType;
export interface WikiTargetInput {
  name: string;
  type: WikiTargetType;
  path: string; // Ordner am Ziel; bei S3 „bucket/ordner“
  url?: string; // webdav
  vendor?: "nextcloud" | "owncloud" | "other"; // webdav
  host?: string; // sftp
  port?: number; // sftp
  user?: string; // webdav, sftp
  pass?: string; // webdav, sftp (statt keyName)
  keyName?: string; // sftp: Schlüssel aus ~/.ssh ohne Passphrase
  hostKeys?: string[]; // sftp: bestätigte Zeilen von ssh-keyscan
  endpoint?: string; // s3
  region?: string; // s3
  accessKey?: string; // s3
  secretKey?: string; // s3
  repoPassword?: string; // nur für eine schon vorhandene Sicherung am Ziel
}
export interface WikiTargetInfo {
  id: string;
  name: string;
  type: WikiTargetType;
  where: string; // Anzeige, ohne Zugangsdaten
  enabled: boolean;
  lastOk: number | null;
  lastBytes: number | null; // zuletzt übertragen
  lastError: string | null;
  upToDate: boolean; // neueste lokale Sicherung liegt am Ziel
}
export interface WikiTargetJob {
  what: "add" | "upload" | "fetch";
  target: string; // Name
  step: string;
  percent: number | null;
}
export interface WikiTargetState {
  targets: WikiTargetInfo[];
  job: WikiTargetJob | null;
  last: { what: WikiTargetJob["what"]; ok: boolean; targetId: string | null; error: string | null; at: number; newPassword: boolean } | null;
}
export interface WikiRemoteSnapshot {
  id: string;
  time: number;
}

export interface WikiSnapshotChange {
  path: string;
  status: "fehlt" | "geaendert" | "neu"; // heute gegenüber der Sicherung
}

export interface WikiHistoryEntry {
  hash: string;
  author: string;
  time: number;
  subject: string;
  files: number;
}

export interface SearchMatch {
  line: number;
  text: string;
  ranges: [number, number][]; // Zeichenbereiche des Treffers in text
}

export interface SearchResponse {
  files: { path: string; matches: SearchMatch[] }[];
  total: number;
  truncated: boolean;
}
