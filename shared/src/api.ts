// Gemeinsame Typen und Schemas für die HTTP-API (Server und Browser).
import { z } from "zod";

export const LoginRequest = z.strictObject({
  password: z.string().min(1).max(1024),
  // Haken „Angemeldet bleiben (unbegrenzt)“: nur diese Anmeldung läuft wie auth.sessionHours = 0
  remember: z.boolean().optional(),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const ChangePasswordRequest = z.strictObject({
  current: z.string().min(1).max(1024),
  password: z.string().min(1).max(1024),
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequest>;

export interface SessionInfo {
  authenticated: boolean;
  passwordSet: boolean;
  expiresAt?: number;
  sessionUnlimited?: boolean; // auth.sessionHours = 0: jede Anmeldung ist unbegrenzt (Haken im Anmeldefenster fest gesetzt)
}

// Hinweis auf neue Versionen (GET /api/update)
export interface UpdateStatus {
  supported: boolean; // false ohne Update-Helfer (VM: install.sh, Docker: Host-Helfer)
  mode: "vm" | "docker";
  current: string; // laufende Version
  checkedAt: number | null;
  error: string | null;
  available: boolean; // neuer, signierter Stand auf GitHub
  version: string | null; // Version des neuen Stands
  signed: boolean;
  commitDate: number | null;
  changelog: { version: string; date: string; items: string[]; items_en?: string[] }[]; // nur Versionen neuer als die laufende; items_en = englische Fassung
  checking: boolean; // Prüfauftrag liegt noch an
  installing: boolean; // Einspiel-Auftrag liegt noch an
  installLog: string | null; // Protokoll des laufenden bzw. letzten Einspielens (jünger als 1 Tag)
  // Schrittzeiten des letzten erfolgreichen Einspielens (Sekunden seit Start) für den Fortschrittsbalken
  installProfile: { total: number; steps: { at: number; title: string }[] } | null;
  // Zweig auf GitHub: gewählter (geprüft/eingespielt wird dieser), eingespielter und alle vorhandenen (nur VM)
  branch: string | null;
  deployedBranch: string | null;
  branches: string[];
  note: string | null; // Hinweis der Prüfung, z. B. gewählter Zweig verschwunden
  // alle Versionen auf GitHub (Git-Tags v…), neueste zuerst; test = Vorabstand (Zweig beta, früher test)
  versions: { version: string; commit: string; test: boolean }[];
  choice: boolean; // Zweig und Version wählbar (VM; Docker mit aktuellem Host-Helfer)
  // Docker: Der Host-Helfer muss einmal neu eingerichtet werden (sudo ./host/install-host-helper.sh).
  // Markierung <data>/host-helper-erneuern legt der Host ab, wenn er es ohne root nicht selbst kann.
  helperRefresh: boolean;
}

export interface SystemInfo {
  version: string;
  // git-Stand (Kurz-Hash aus REVISION, von install.sh bzw. Docker-Build geschrieben) und Zeitpunkt des Einspielens
  revision: string | null;
  deployedAt: number | null;
  hostname: string;
  warnings: string[];
  rebootRequired: boolean;
}

// Auslastung des Rechners (Kopfzeile), siehe server/src/system-load.ts; Größen in Byte
export type DiskPlace = "system" | "daten" | "projekte" | "wiki";
export interface SystemLoadDisk {
  // Ordner, die auf diesem Datenträger liegen
  places: DiskPlace[];
  total: number;
  used: number;
  percent: number;
}
export interface SystemLoad {
  cpu: { percent: number; cores: number };
  memory: { total: number; used: number; percent: number };
  disks: SystemLoadDisk[];
}

// Systempakete (apt) und Neustart der VM, siehe server/src/routes-system.ts
export interface AptPackage {
  name: string;
  // Quelle laut apt, z. B. noble-updates oder noble-security
  suite: string;
  from: string;
  to: string;
  security: boolean;
}

export interface SystemPackagesStatus {
  // Helfer installiert (VM); im Docker-Container nicht verfügbar
  supported: boolean;
  rebootSupported: boolean;
  rebootRequired: boolean;
  // Pakete, die einen Neustart verlangen (/run/reboot-required.pkgs)
  rebootPackages: string[];
  running: boolean;
  // Zeitpunkt der letzten Paketlisten (apt update), null = unbekannt
  listsUpdatedAt: number | null;
  packages: AptPackage[];
  // Protokoll des letzten Laufs aus der Oberfläche
  log: string | null;
  logAt: number | null;
}

// AgentDeck Desktop: neuestes Release desktop-v<version> (server/src/desktop.ts)
export interface DesktopRelease {
  version: string;
  setupUrl: string | null; // Windows-Installer (NSIS)
  portableUrl: string | null; // Windows ohne Installation
  appImageUrl: string | null; // Linux, ohne Installation
  debUrl: string | null; // Linux, Paket für Debian/Ubuntu
  releaseUrl: string | null; // Release-Seite auf GitHub
  publishedAt: number | null;
}
export interface DesktopReleaseInfo {
  release: DesktopRelease | null; // null = noch keins veröffentlicht (oder nicht abrufbar)
  checkedAt: number;
  error: string | null;
}

export interface ApiError {
  error: string;
  retryAfter?: number;
}

export interface TerminalInfo {
  id: string;
  kind: "shell" | "ai";
  title: string;
  cwd: string;
  createdAt: number;
  endedAt: number | null;
  endReason: string | null; // beendet | beendet-ui | vm-neustart
  viewers: string[]; // Namen der Geräte, die gerade zusehen
  profileId: string | null;
  profileName: string | null;
  providerId: string | null;
  providerName: string | null;
  color: string | null;
  host: string | null; // läuft per ssh auf diesem Host
  includeWiki: boolean;
  isWiki: boolean; // läuft direkt im Vault
  liveTitle: string | null; // vom Programm gesetzter Titel (z. B. Claude-Sitzungsname), bleibt nach dem Ende erhalten
  customTitle: string | null; // vom Nutzer vergebener Name, hat Vorrang vor liveTitle
  // Profilwechsel bei knappem Kontingent; null = Anbieter kann nicht mit anderem Profil fortsetzen
  autoSwitch?: AutoSwitchState | null;
  worktree?: { project: string; name: string } | null; // läuft in einer Arbeitskopie (git worktree)
  canFork?: "copy" | "folder" | null; // Gespräch lässt sich abzweigen (folder: nur im selben Ordner)
}

export interface AutoSwitchState {
  offer: { profileId: string; profileName: string; reason: string } | null; // Modus „nachfragen“
  notice: string | null; // z. B. alle Konten knapp
  possible: boolean; // gemeinsamer Sitzungsverlauf an
}

// Eigene Arbeitskopie für die Sitzung: carry = offene Änderungen mitnehmen
export const WorktreeOption = z.strictObject({ name: z.string().max(80).optional(), carry: z.boolean().optional() });
export type WorktreeOption = z.infer<typeof WorktreeOption>;
export const MAX_PROMPT = 60_000;

export const NewAiSessionRequest = z.strictObject({
  kind: z.literal("ai"),
  profileId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  cwd: z.string().max(1000).optional(),
  includeWiki: z.boolean().optional(),
  wiki: z.boolean().optional(), // Wiki-Sitzung: direkt im Vault
  worktree: WorktreeOption.optional(),
  prompt: z.string().trim().min(1).max(MAX_PROMPT).optional(), // erste Nachricht (Übergabe)
  backup: z.boolean().optional(), // Vorab-Sicherung des Vaults (Standard: Einstellung wiki.backupBeforeSession)
  cols: z.number().int().min(10).max(1000).optional(),
  rows: z.number().int().min(5).max(500).optional(),
});

export interface NewAiSessionResponse {
  id: string;
  warnings: string[];
}

// Übergabe: letzte Antwort der KI aus dem Verlauf, sonst der sichtbare Bildschirm
export interface HandoffInfo {
  text: string;
  source: "answer" | "screen";
}

export interface AttachmentUploadResponse {
  name: string;
  relPath: string;
  size: number;
  insert: string | null; // Text, der ins Terminal eingefügt wird (ohne Enter)
  hint: string | null;
  metadata: string | null; // Hinweis, welche Bildinfos entfernt wurden
  metadataWarn?: boolean; // true: Bildinfos konnten nicht geprüft werden (als Warnung zeigen)
  gitignore: { repoRoot: string; line: string } | null;
}

export const NewTerminalRequest = z.strictObject({
  kind: z.literal("shell"),
  cwd: z.string().max(1000).optional(),
  host: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/).optional(), // SSH-Host (Phase 14)
  title: z.string().trim().min(1).max(120).optional(),
  cols: z.number().int().min(10).max(1000).optional(),
  rows: z.number().int().min(5).max(500).optional(),
});

// Steuernachrichten im Terminal-WebSocket (Textrahmen; Terminaldaten laufen als Binärrahmen)
// claim: Dieses Gerät wird gerade benutzt; tmux soll das Fenster nach seiner Größe richten (window-size latest)
// Markieren per Finger (Handy): Punkte im ganzen Verlauf (abs: x ab 0, y ab 0 = oberste Verlaufszeile) oder auf dem
// Bildschirm (screen: Spalte/Zeile ab 1). scroll: vorher eine Zeile hoch (-1) bzw. runter (1) blättern.
export type SelPoint = { abs: { x: number; y: number } } | { screen: { c: number; r: number } };
export type TermClientMsg =
  | { type: "resize"; cols: number; rows: number }
  | { type: "claim" }
  | { type: "sel-set"; a: SelPoint; b: SelPoint; scroll?: number }
  | { type: "sel-info" };
// sel: Markierung in tmux, a = Anfang, b = Grenze hinter dem letzten Zeichen (beide abs); oy = Blätterposition,
// hs = Länge des Verlaufs. Oberste sichtbare Zeile ist hs - oy.
export interface SelInfo {
  mode: boolean;
  present: boolean;
  a: { x: number; y: number };
  b: { x: number; y: number };
  oy: number;
  hs: number;
}
// paused: Markiermodus von tmux ist an; tmux zeigt dann keine neue Ausgabe (Anzeige steht). present = Markierung da,
// oy = Blätterposition. Kommt bei jeder Änderung.
export type TermServerMsg =
  | { type: "exit"; reason: string }
  | { type: "error"; message: string }
  | ({ type: "sel" } & SelInfo)
  | { type: "paused"; mode: boolean; present: boolean; oy: number };

// ---------- Dateien (Explorer, Vorschau, Editor) ----------
export interface FileTargetInfo {
  id: string; // "local", später SSH-Hosts
  kind: "local" | "ssh";
  label: string;
}

export interface FileRoot {
  id: string;
  label: string;
  path: string;
  kind: "wiki" | "projects" | "extra" | "remote";
  host?: string; // bei kind "remote": SSH-Host
  highlight: boolean;
  target: FileTargetInfo;
  exists: boolean;
}

// Galerie: Bilder aus einem oder allen Stammordnern
export interface GalleryImage {
  root: string;
  path: string;
  size: number;
  mtime: number;
}

export interface GalleryImagesResponse {
  images: GalleryImage[];
  truncated: boolean; // mehr Bilder vorhanden als geliefert
}

export interface FileEntry {
  name: string;
  type: "file" | "dir" | "symlink" | "other";
  size: number;
  mtime: number;
  ignored: boolean; // passt auf ein Ausblende-Muster
  linkType?: "file" | "dir" | "symlink" | "other"; // Ziel eines Symlinks im Stammordner
  outside?: boolean; // Symlink führt aus dem Stammordner hinaus (nicht benutzbar)
  broken?: boolean;
  git?: boolean; // Ordner ist ein git-Projekt
}

export interface FileListResponse {
  root: string;
  path: string;
  entries: FileEntry[];
  truncated: boolean;
  total: number;
  watchable: boolean; // klein genug für Live-Aktualisierung
  git: boolean; // der Ordner selbst ist ein git-Projekt
}

export interface GitInfo {
  branch: string;
  changes: number;
  ahead: number;
  behind: number;
}

// Inhalt einer Datei für Vorschau und Editor
export interface FileContent {
  root: string;
  path: string;
  kind: "text" | "image" | "media" | "binary" | "too-large"; // media: Video oder Audio (siehe mime)
  size: number;
  mtime: number;
  hash: string; // sha256 des Inhalts (nur bei text), für die Versionsprüfung
  text?: string;
  mime?: string;
  limit?: number; // Grenze in Bytes, wenn zu groß
  editorconfig?: EditorConfigInfo;
}

export interface EditorConfigInfo {
  indent_style?: "space" | "tab";
  indent_size?: number;
  tab_width?: number;
  end_of_line?: "lf" | "crlf" | "cr";
  insert_final_newline?: boolean;
  trim_trailing_whitespace?: boolean;
  charset?: string;
}

export const SaveFileRequest = z.strictObject({
  root: z.string().min(1).max(100),
  path: z.string().min(1).max(4096),
  content: z.string().max(20 * 1024 * 1024),
  // Versionsprüfung: Stand, auf dem die Änderung beruht (null = neue Datei)
  baseHash: z.string().max(100).nullable(),
  force: z.boolean().optional(),
});

export interface SaveFileResponse {
  ok: boolean;
  mtime: number;
  hash: string;
  conflict?: { mtime: number; hash: string; text: string | null };
}

// Nachrichten über den Live-WebSocket
export type ServerEvent =
  | { type: "hello"; serverTime: number; version: string }
  | { type: "pong"; t: number }
  | { type: "terminals-changed" }
  | { type: "cli-install" }
  | { type: "gpu-changed" }
  | { type: "ssh-changed" }
  // laufende Test-Server haben sich geändert (Popup, Einstellungen → Firewall)
  | { type: "devservers-changed" }
  | { type: "files-changed"; root: string; path: string }
  // Firewall: Ports von Test-Servern geöffnet/geschlossen (Text je Port, z. B. „8080 (node, demo-server)“)
  | { type: "firewall-changed"; opened: string[]; closed: string[] }
  // KI ist fertig oder wartet auf eine Eingabe (Benachrichtigungen)
  | { type: "ai-attention"; terminalId: string; kind: "done" | "waiting"; title: string; body: string; at: number }
  // Gespräch mit anderem Profil fortgesetzt (oder Wechsel gescheitert); Panels mit oldId zeigen danach newId
  | { type: "ai-switched"; oldId: string; newId: string | null; from: string; to: string; reason: string; ok: boolean; message: string; warnings: string[] };

export type ClientEvent =
  | { type: "ping"; t: number }
  // Anwesenheit: Gerät, Seite sichtbar, zuletzt benutzte Sitzung (Benachrichtigungen)
  | { type: "presence"; device: string; visible: boolean; terminal: string | null }
  | { type: "watch"; root: string; path: string }
  | { type: "unwatch"; root: string; path: string };
