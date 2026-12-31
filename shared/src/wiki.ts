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
export type WikiSnapshotReason = "auto" | "manuell" | "vor-wiederherstellung";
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
