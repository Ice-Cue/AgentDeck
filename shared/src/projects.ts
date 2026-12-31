// Projekte (Phase 8): Typen und Schemas für Server und Browser.
import { z } from "zod";
import { t } from "./i18n.ts";
import type { GitInfo } from "./api.ts";
import type { SettingValues } from "./settings.ts";

// Name eines NEUEN Projekts: Buchstaben, Ziffern, - und _ (bestehende Ordner dürfen anders heißen)
export const PROJECT_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

// Ein vorhandener Projektordner: genau ein Pfadteil, kein Punkt-Ordner, keine Steuerzeichen
export const ExistingProjectName = z
  .string()
  .min(1)
  .max(255)
  .refine((n) => !n.includes("/") && !n.includes("\0") && !n.startsWith(".") && !/[\x00-\x1f]/.test(n), { error: () => t("Ungültiger Projektname") });

export const PROJECT_FILE = ".agentdeck.json";

// ---------- Arbeitskopien (git worktree) ----------
export const WORKTREES_DIR = ".worktrees"; // im Projektordner: .worktrees/<projekt>/<name>

export interface WorktreeInfo {
  name: string;
  path: string;
  branch: string | null; // deck/<name>, außer die KI hat gewechselt; null = losgelöst
  ahead: number; // Commits, die im Projektordner fehlen
  behind: number; // neuere Commits im Projektordner
  dirty: number; // nicht eingecheckte Dateien
  files: string[]; // durch Commits geänderte Dateien (höchstens 200)
  filesTotal: number;
  lastCommit: number;
  sessions: number; // laufende Sitzungen
  conflict: boolean; // offene Konflikte
}
export interface WorktreeListResponse {
  branch: string | null; // Branch des Projektordners
  copies: WorktreeInfo[];
}
export interface WorktreeMergeResult {
  merged: boolean;
  target: string;
  commits: number; // 0 und merged=false: war schon übernommen
  conflicts: string[]; // nicht leer: nichts geändert
}
// Ordner für eine neue Sitzung: gehört er zu einem Projekt, das eine Arbeitskopie erlaubt?
export interface FolderInfo {
  project: string | null;
  copy: string | null; // Ordner liegt schon in dieser Arbeitskopie
  canCopy: boolean;
  changes: number; // nicht eingecheckte Änderungen in diesem Ordner
  copyByDefault: boolean; // Einstellung ai.worktreeDefault
}

export interface ProjectInfo {
  name: string;
  path: string; // absolut auf dem Server
  lastChange: number; // ms; jüngste Änderung (oberste Ebene des Ordners, letzter git-Commit)
  git: GitInfo | null;
  hasConfig: boolean; // .agentdeck.json vorhanden
  excludedFromTotals: boolean; // zählt nicht in der Gesamtstatistik
  description: string;
  template: string | null;
  worktrees: number; // Zahl der Arbeitskopien
}

export interface ProjectListResponse {
  root: string;
  rootExists: boolean;
  archiveFolder: string; // tatsächlicher Ordnername (vorhandene Schreibweise wird übernommen)
  projects: ProjectInfo[];
  archived: { name: string; lastChange: number }[];
}

// ---------- Projekt-Infos (Rechtsklick → Infos) ----------
export interface LineCount {
  files: number;
  code: number; // Zeilen mit Code (ohne Kommentar- und Leerzeilen)
  comment: number;
  blank: number;
}

export interface LineStats {
  // nach code absteigend; Kategorie code = Programmcode, daten = JSON/YAML/…, text = Markdown/Text
  languages: (LineCount & { name: string; category: "code" | "daten" | "text" })[];
  totals: LineCount; // nur Kategorie code
  files: number; // alle betrachteten Dateien (auch ohne bekannte Sprache)
  bytes: number; // Größe aller betrachteten Dateien
  skipped: number; // binär oder zu groß
  truncated: boolean; // Zeit- oder Dateigrenze erreicht
  source: "git" | "ordner"; // Dateiliste aus git ls-files oder aus dem Ordner
  durationMs: number;
}

export interface ProjectDetails {
  name: string;
  path: string;
  description: string;
  template: string | null;
  created: string | null;
  lastChange: number;
  git: (GitInfo & { remote: string | null; commits: number; firstCommit: number | null; lastCommit: number | null }) | null;
  lines: LineStats;
}

// ---------- Projekt-Statistik (Info-Dialog, Reiter „Statistik“) ----------
export interface ProjectStats {
  created: number | null; // frühestes bekanntes Datum
  createdSource: string; // woher: „erster Commit“, „.agentdeck.json“, „KI-Sitzung“, „Ordner“
  firstActivity: number | null;
  lastActivity: number | null;
  time: {
    totalMin: number; // Vereinigung aller Quellen (Überschneidungen nur einmal)
    aiMin: number; // aus den Verläufen der KI-Sitzungen
    gitMin: number; // Schätzung aus Commit-Abständen
    trackedMin: number; // in AgentDeck gemessen (Eingaben, Speichern)
    trackedSince: number | null;
  };
  activeDays: number;
  longestStreak: number; // aufeinanderfolgende aktive Tage
  git: {
    commits: number;
    added: number;
    removed: number;
    authors: { name: string; commits: number }[];
    topFiles: { path: string; changes: number }[];
  } | null;
  ai: {
    sessions: number;
    prompts: number;
    tokensIn: number; // inkl. Cache
    tokensOut: number;
    profiles: { name: string; sessions: number }[];
    models: { name: string; count: number }[];
  };
  weeks: { start: number; minutes: number; commits: number }[]; // letzte 26 Wochen, älteste zuerst
  durationMs: number;
  truncated: boolean;
}

// ---------- Zu GitHub hochladen ----------
export interface ProjectGitStatus {
  isGit: boolean;
  branch: string | null;
  remote: string | null; // ohne Zugangsdaten
  remoteUrl: string | null; // https-Adresse zum Öffnen
  upstream: boolean;
  hasCommits: boolean;
  ahead: number;
  behind: number;
  changes: { status: string; path: string }[]; // höchstens 200
  changesTotal: number;
  sensitive: string[]; // geänderte Dateien, die nach Schlüssel/Zugangsdaten aussehen
  gh: { available: boolean; user: string | null };
  suggestedName: string;
}

export const PublishRequest = z.strictObject({
  message: z.string().trim().min(1).max(2000).optional(), // Änderungen damit committen
  allowSensitive: z.boolean().optional(), // verdächtige Dateien (Schlüssel, .env …) ausdrücklich mit committen
  create: z
    .strictObject({
      name: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/, { error: () => t("Repo-Name: Buchstaben, Ziffern, . _ - (Anfang Buchstabe oder Ziffer)") }),
      visibility: z.enum(["private", "public"]),
    })
    .optional(),
});
export type PublishRequest = z.infer<typeof PublishRequest>;

export interface PublishResult {
  ok: boolean;
  error?: string;
  log: string;
  remoteUrl: string | null;
}

// ---------- Gesamtstatistik über alle Projekte ----------
export interface AllProjectsStats {
  projects: {
    name: string;
    code: number; // Codezeilen ohne Kommentare/Leerzeilen
    totalMin: number;
    commits: number;
    aiSessions: number;
    created: number | null;
    lastActivity: number | null;
  }[];
  languages: LineStats["languages"]; // über alle Projekte zusammengezählt
  totals: {
    projects: number;
    code: number;
    comment: number;
    files: number;
    totalMin: number; // Summe je Projekt (parallele Arbeit an zwei Projekten zählt doppelt)
    aiMin: number;
    commits: number;
    added: number;
    removed: number;
    aiSessions: number;
    prompts: number;
    tokensIn: number;
    tokensOut: number;
    activeDays: number; // Tage mit Aktivität in irgendeinem Projekt
  };
  weeks: ProjectStats["weeks"];
  excluded: string[]; // bewusst ausgenommene Projekte
  durationMs: number;
  truncated: boolean;
}

// Inhalt von <projekt>/.agentdeck.json
export const ProjectDoc = z.object({
  version: z.literal(1).default(1),
  description: z.string().max(500).default(""),
  template: z.string().max(64).nullable().default(null),
  created: z.string().max(40).nullable().default(null),
  settings: z.record(z.string(), z.unknown()).default({}),
  // frühere absolute Pfade nach Umbenennen (für die Statistik: KI-Verläufe am alten Ort)
  formerPaths: z.array(z.string().max(4096)).max(50).default([]),
});

export const RenameProjectRequest = z.strictObject({ name: z.string().min(1).max(64) });
export type ProjectDoc = z.infer<typeof ProjectDoc>;

export interface ProjectSettingsResponse {
  name: string;
  description: string;
  settings: SettingValues; // nur gültige Werte der Ebene "project"
  warnings: string[];
}

export const SaveProjectSettingsRequest = z.strictObject({
  description: z.string().max(500),
  settings: z.record(z.string(), z.unknown()),
});

// ---------- Vorlagen (shared/defaults/project-templates.json) ----------
export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  dirs?: string[]; // leere Ordner (bekommen eine .gitkeep)
  files?: Record<string, string>; // relativer Pfad → Inhalt; {{name}} wird ersetzt
  gitignore?: string[];
  rules?: string[]; // Zeilen, die an die Regeldatei angehängt werden (nur Optionen wie Blender/ComfyUI)
}

export interface ProjectTemplates {
  baseGitignore: string[];
  gitattributes: string[];
  templates: ProjectTemplate[];
  options: { blender: ProjectTemplate; comfyui: ProjectTemplate };
}

export const NewProjectRequest = z.strictObject({
  name: z.string().regex(PROJECT_NAME_RE, { error: () => t("Nur Buchstaben, Ziffern, - und _ (höchstens 64 Zeichen, nicht mit - oder _ beginnen)") }),
  template: z.string().regex(/^[a-z0-9-]{1,64}$/),
  description: z.string().max(500).default(""),
  rules: z.boolean().default(false),
  blender: z.boolean().default(false),
  comfyui: z.boolean().default(false),
  git: z.boolean().default(true),
});
export type NewProjectRequest = z.infer<typeof NewProjectRequest>;

export interface NewProjectResponse {
  name: string;
  path: string;
  warnings: string[];
}
