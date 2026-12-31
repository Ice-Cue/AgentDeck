// Projekte im Projektordner: Liste, neues Projekt aus Vorlage, Archivieren und
// Projekt-Einstellungen in <projekt>/.agentdeck.json.
// Grundsätze: nie etwas überschreiben, nichts löschen, nur direkte Unterordner des Projektordners.
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import builtinTemplates from "../../../shared/defaults/project-templates.json" with { type: "json" };
import {
  PROJECT_FILE,
  PROJECT_NAME_RE,
  ProjectDoc,
  type NewProjectRequest,
  type ProjectDetails,
  type ProjectInfo,
  type ProjectListResponse,
  type ProjectStats,
  type AllProjectsStats,
  type ProjectGitStatus,
  type PublishRequest,
  type PublishResult,
  type ProjectTemplate,
  type ProjectTemplates,
} from "../../../shared/src/projects.ts";
import { lang, t, tn } from "../../../shared/src/i18n.ts";
import { sanitizeSettings, type SettingValues } from "../../../shared/src/settings.ts";
import { gitInfo, gitInfoMany } from "../files/git.ts";
import type { ActivityTracker } from "./activity.ts";
import { type AiProfileRef, projectStats } from "./history.ts";
import { projectLineStats } from "./stats.ts";
import { gitStatus, publish } from "./publish.ts";
import { copiesDir, locate, Worktrees } from "./worktrees.ts";

// JSON in einem Projektordner (git-Repo, auch über SMB erreichbar) atomar schreiben. Scheitert das
// Umbenennen (Sperren unter Windows/SMB, parallele Zugriffe), wird die Temp-Datei entfernt, damit kein
// verwaistes "<datei>.<pid>.tmp" im Projekt liegen bleibt und mitcommittet wird.
async function writeJsonInProject(file: string, data: unknown): Promise<void> {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(data, null, 2) + "\n");
    await rename(tmp, file);
  } finally {
    await rm(tmp, { force: true }).catch(() => {});
  }
}

export class ProjectError extends Error {}

export const TEMPLATES = builtinTemplates as unknown as ProjectTemplates;

// Vorlage der Projektregeln (CLAUDE.md/AGENTS.md eines neuen Projekts), je Sprache
const RULES_TEMPLATE = {
  de: await readFile(new URL("../../../shared/defaults/project-rules.md", import.meta.url), "utf8"),
  en: await readFile(new URL("../../../shared/defaults/project-rules.en.md", import.meta.url), "utf8"),
};

function run(cmd: string, args: string[], cwd: string): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: 20_000 }, (e, stdout, stderr) => resolve({ ok: !e, out: stdout, err: stderr }));
  });
}

// gültiger Name für einen Ordner direkt unter dem Projektordner (auch für den Archiv-Ordner)
export function validFolderName(n: string): boolean {
  return n.length > 0 && n.length <= 255 && !n.includes("/") && !n.includes("\0") && n !== "." && n !== ".." && !/[\x00-\x1f]/.test(n);
}

// Einstellungen, die nicht in <projekt>/.agentdeck.json stehen dürfen: Die Datei kann jede KI-Sitzung
// im Projekt schreiben und sich so z. B. GPU-Aufträge selbst freigeben. Diese Werte setzt nur die
// Oberfläche; sie liegen im Datenordner (project-protected.json). Werte aus der Datei werden ignoriert.
// stats.*: Einstellungen nur für diese AgentDeck-Instanz, gehören nicht ins Projekt-Repo
export const isProtectedProjectKey = (key: string): boolean => key.startsWith("gpu.autoApprove.") || key.startsWith("stats.");

const splitProtected = (values: SettingValues): [SettingValues, SettingValues] => {
  const open: SettingValues = {};
  const prot: SettingValues = {};
  for (const [k, v] of Object.entries(values)) (isProtectedProjectKey(k) ? prot : open)[k] = v;
  return [open, prot];
};

export interface ProjectStoreDeps {
  dataDir: string; // für project-protected.json
  root: () => string; // Projektordner (absolut)
  setting: <T>(key: string) => T; // globale Einstellungen
  runningCwds: () => Promise<string[]>; // Ordner laufender Terminal-Sitzungen
  aiProfiles?: () => AiProfileRef[]; // für die Statistik (Verläufe der KI-Sitzungen)
  activity?: ActivityTracker; // eigene Zeiterfassung
  onRenamed?: (oldName: string, newName: string) => void; // Datenbank nachziehen
}

export class ProjectStore {
  private readonly deps: ProjectStoreDeps;
  readonly worktrees: Worktrees;
  constructor(deps: ProjectStoreDeps) {
    this.deps = deps;
    this.worktrees = new Worktrees({ root: deps.root, runningCwds: deps.runningCwds });
  }

  // Archiv-Ordner: vorhandene Schreibweise (z. B. _Archiv) gewinnt, sonst die Einstellung
  private async archiveFolder(): Promise<string> {
    const wanted = this.deps.setting<string>("projects.archiveFolder") || "_archiv";
    if (!validFolderName(wanted) || wanted.startsWith(".")) throw new ProjectError(t("Ungültiger Archiv-Ordner „{ordner}“ (Einstellung projects.archiveFolder).", { ordner: wanted }));
    const names = await readdir(this.deps.root()).catch(() => [] as string[]);
    return names.find((n) => n.toLowerCase() === wanted.toLowerCase()) ?? wanted;
  }

  // Pfad eines vorhandenen Projekts; muss ein echter Ordner direkt im Projektordner sein (kein Symlink)
  async projectPath(name: string, base?: string): Promise<string> {
    if (!validFolderName(name) || name.startsWith(".")) throw new ProjectError(t("Ungültiger Projektname."));
    const root = base ?? this.deps.root();
    const p = join(root, name);
    const st = await lstat(p).catch(() => null);
    if (!st) throw new ProjectError(t("Projekt „{name}“ gibt es nicht.", { name }));
    if (!st.isDirectory()) throw new ProjectError(t("„{name}“ ist kein Ordner.", { name }));
    return p;
  }

  // Name des Projekts, in dem ein Pfad liegt (oder null)
  async projectOf(absPath: string): Promise<string | null> {
    const root = await realpath(this.deps.root()).catch(() => this.deps.root());
    const real = await realpath(absPath).catch(() => absPath);
    return locate(root, real)?.project ?? null; // Arbeitskopien gehören zum Projekt
  }

  private async readDoc(dir: string): Promise<{ doc: ProjectDoc; exists: boolean; warnings: string[] }> {
    const file = join(dir, PROJECT_FILE);
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch {
      return { doc: ProjectDoc.parse({}), exists: false, warnings: [] };
    }
    try {
      const parsed = ProjectDoc.safeParse(JSON.parse(text));
      if (!parsed.success) return { doc: ProjectDoc.parse({}), exists: true, warnings: [t("{datei} hat ein ungültiges Format und wird ignoriert.", { datei: PROJECT_FILE })] };
      return { doc: parsed.data, exists: true, warnings: [] };
    } catch {
      return { doc: ProjectDoc.parse({}), exists: true, warnings: [t("{datei} ist kein gültiges JSON und wird ignoriert.", { datei: PROJECT_FILE })] };
    }
  }

  // jüngste Änderung: oberste Ebene des Ordners und letzter Commit
  private async lastChange(dir: string, isGit: boolean): Promise<number> {
    let newest = (await stat(dir).catch(() => null))?.mtimeMs ?? 0;
    const names = await readdir(dir).catch(() => [] as string[]);
    for (const n of names.slice(0, 500)) {
      if (n === ".git") continue;
      const st = await lstat(join(dir, n)).catch(() => null);
      if (st && st.mtimeMs > newest) newest = st.mtimeMs;
    }
    if (isGit) {
      // der git-Index zählt nicht: schon ein "git status" schreibt ihn neu
      const log = await run("git", ["--no-optional-locks", "log", "-1", "--format=%ct"], dir);
      const t = Number(log.out.trim()) * 1000;
      if (log.ok && t > newest) newest = t;
    }
    return Math.round(newest);
  }

  async list(): Promise<ProjectListResponse> {
    const root = this.deps.root();
    const archiveFolder = await this.archiveFolder();
    const rootExists = (await stat(root).catch(() => null))?.isDirectory() ?? false;
    if (!rootExists) return { root, rootExists, archiveFolder, projects: [], archived: [] };

    const dirs: string[] = [];
    for (const e of await readdir(root, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name.startsWith(".") || e.name === archiveFolder) continue;
      dirs.push(e.name);
    }
    dirs.sort((a, b) => a.localeCompare(b, "de"));
    const paths = dirs.map((d) => join(root, d));
    const isGit = await Promise.all(paths.map((p) => lstat(join(p, ".git")).then(() => true, () => false)));
    const infos = await gitInfoMany(paths.map((p, i) => (isGit[i] ? p : "")).filter(Boolean));
    let gi = 0;
    const prot = await this.readProtected();
    const projects: ProjectInfo[] = [];
    for (let i = 0; i < dirs.length; i++) {
      const p = paths[i]!;
      const git = isGit[i] ? infos[gi++] ?? null : null;
      const { doc, exists } = await this.readDoc(p);
      projects.push({
        name: dirs[i]!,
        path: p,
        lastChange: await this.lastChange(p, isGit[i]!),
        git,
        hasConfig: exists,
        excludedFromTotals: prot[dirs[i]!]?.["stats.excludeFromTotals"] === true,
        description: doc.description,
        template: doc.template,
        worktrees: await this.worktrees.count(dirs[i]!),
      });
    }

    const archived: ProjectListResponse["archived"] = [];
    const archDir = join(root, archiveFolder);
    for (const e of await readdir(archDir, { withFileTypes: true }).catch(() => [])) {
      if (!e.isDirectory() || e.name.startsWith(".")) continue;
      const st = await stat(join(archDir, e.name)).catch(() => null);
      archived.push({ name: e.name, lastChange: Math.round(st?.mtimeMs ?? 0) });
    }
    archived.sort((a, b) => a.name.localeCompare(b.name, "de"));
    return { root, rootExists, archiveFolder, projects, archived };
  }

  // ---------- neues Projekt ----------
  async create(req: NewProjectRequest): Promise<{ name: string; path: string; warnings: string[] }> {
    const root = this.deps.root();
    const warnings: string[] = [];
    const template = TEMPLATES.templates.find((t) => t.id === req.template);
    if (!template) throw new ProjectError(t("Vorlage „{vorlage}“ gibt es nicht.", { vorlage: req.template }));
    await mkdir(root, { recursive: true });

    // Windows (P:) unterscheidet Groß-/Kleinschreibung nicht: auch so nichts doppelt anlegen
    const existing = await readdir(root);
    const clash = existing.find((n) => n.toLowerCase() === req.name.toLowerCase());
    if (clash) throw new ProjectError(t("Es gibt schon einen Ordner „{name}“.", { name: clash }));
    const archiveFolder = await this.archiveFolder();
    if (req.name.toLowerCase() === archiveFolder.toLowerCase()) throw new ProjectError(t("Dieser Name ist für das Archiv reserviert."));
    // auch archivierte Namen sind belegt, sonst ließe sich das Archiv nicht mehr zurückholen
    const archived = await readdir(join(root, archiveFolder)).catch(() => [] as string[]);
    const archClash = archived.find((n) => n.toLowerCase() === req.name.toLowerCase());
    if (archClash) throw new ProjectError(t("Im Archiv gibt es schon „{name}“. Bitte einen anderen Namen wählen oder das Projekt zurückholen.", { name: archClash }));

    const dir = join(root, req.name);
    await mkdir(dir); // schlägt fehl, falls es ihn inzwischen gibt
    const slug = req.name.toLowerCase().replace(/_/g, "-");
    const date = new Date().toISOString().slice(0, 10);
    // Autor für Vorlagen aus der git-Einstellung des App-Benutzers (git config --global user.name), sonst Platzhalter
    const gitName = (await run("git", ["config", "--global", "user.name"], root)).out.trim().replace(/["\\<>\n\r]/g, "").slice(0, 100);
    const author = gitName || "Your Name";
    const authorSlug = author.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "your-name";
    const fill = (text: string) =>
      text
        .replaceAll("{{author}}", author)
        .replaceAll("{{authorSlug}}", authorSlug)
        .replaceAll("{{name}}", req.name)
        .replaceAll("{{slug}}", slug)
        .replaceAll("{{description}}", req.description || "")
        .replaceAll("{{path}}", dir)
        .replaceAll("{{date}}", date)
        .replaceAll("{{template}}", template.name);

    const parts: ProjectTemplate[] = [template];
    if (req.blender) parts.push(TEMPLATES.options.blender);
    if (req.comfyui) parts.push(TEMPLATES.options.comfyui);

    const writeNew = async (rel: string, content: string) => {
      const clean = fill(rel);
      if (clean.split("/").some((s) => !validFolderName(s))) throw new ProjectError(t("Ungültiger Pfad in der Vorlage: {pfad}", { pfad: clean }));
      const target = join(dir, clean);
      await mkdir(join(target, ".."), { recursive: true });
      await writeFile(target, content, { flag: "wx" }); // wx: nie überschreiben
    };

    for (const part of parts) {
      for (const d of part.dirs ?? []) {
        const rel = fill(d);
        await mkdir(join(dir, rel), { recursive: true });
        await writeFile(join(dir, rel, ".gitkeep"), "", { flag: "wx" }).catch(() => undefined);
      }
      for (const [rel, content] of Object.entries(part.files ?? {})) await writeNew(rel, fill(content));
    }

    const ignore = [...TEMPLATES.baseGitignore];
    for (const part of parts) if (part.gitignore?.length) ignore.push("", ...part.gitignore);
    await writeNew(".gitignore", ignore.join("\n") + "\n");
    await writeNew(".gitattributes", TEMPLATES.gitattributes.join("\n") + "\n");

    if (req.rules) {
      const rulesFile = this.deps.setting<string>("projects.rulesFile") || "CLAUDE.md";
      // Optionen wie Blender/ComfyUI ergänzen eigene Abschnitte (z. B. wie deck-blender funktioniert)
      const extra = parts.flatMap((p) => (p.rules?.length ? ["", ...p.rules] : []));
      await writeNew(rulesFile, (fill(RULES_TEMPLATE[lang()]).trimEnd() + "\n" + extra.join("\n") + "\n").replace(/\n{3,}/g, "\n\n"));
      // Keine Verknüpfung AGENTS.md → CLAUDE.md mehr (Windows kann sie über Samba nicht kopieren, Issue #3):
      // Die anderen Werkzeuge finden die Regeln beim Sitzungsstart (ai.linkInstructionFiles).
    }

    const doc: ProjectDoc = { version: 1, description: req.description, template: template.id, created: new Date().toISOString(), settings: {}, formerPaths: [] };
    await writeNew(PROJECT_FILE, JSON.stringify(doc, null, 2) + "\n");

    if (req.git) {
      const init = await run("git", ["init", "-q", "-b", "main"], dir);
      if (!init.ok) warnings.push(t("git init fehlgeschlagen: {fehler}", { fehler: init.err.trim() }));
      else {
        await run("git", ["add", "-A"], dir);
        const commit = await run("git", ["commit", "-q", "-m", "Projekt angelegt (AgentDeck, Vorlage " + template.name + ")"], dir);
        if (!commit.ok) warnings.push(t("Erster Commit fehlgeschlagen (git-Identität gesetzt?): {fehler}", { fehler: commit.err.trim().split("\n")[0] ?? "" }));
      }
    }
    // geschützte Werte eines früheren Projekts gleichen Namens gelten nicht für das neue
    await this.writeProtected(req.name, null).catch(() => {});
    return { name: req.name, path: dir, warnings };
  }

  // ---------- Archiv ----------
  private async assertIdle(dir: string, what: string): Promise<void> {
    const real = await realpath(dir).catch(() => dir);
    const cwds = await Promise.all((await this.deps.runningCwds()).map((c) => realpath(c).catch(() => c)));
    const running = cwds.filter((c) => c === real || c.startsWith(real + "/"));
    if (running.length) throw new ProjectError(
        tn(running.length, "In „{projekt}“ läuft noch eine Sitzung. Bitte zuerst beenden.", "In „{projekt}“ laufen noch {n} Sitzungen. Bitte zuerst beenden.", { projekt: what }),
      );
  }

  // git merkt sich für Arbeitskopien feste Pfade: vor dem Verschieben müssen sie weg sein
  private async assertNoCopies(name: string): Promise<void> {
    const n = await this.worktrees.count(name);
    if (n) throw new ProjectError(tn(n, "„{projekt}“ hat noch eine Arbeitskopie. Bitte zuerst übernehmen oder entfernen (Rechtsklick → Arbeitskopien).", "„{projekt}“ hat noch {n} Arbeitskopien. Bitte zuerst übernehmen oder entfernen (Rechtsklick → Arbeitskopien).", { projekt: name }));
  }

  async archive(name: string): Promise<string> {
    const root = this.deps.root();
    const archiveFolder = await this.archiveFolder();
    if (name.toLowerCase() === archiveFolder.toLowerCase()) throw new ProjectError(t("Das Archiv selbst lässt sich nicht archivieren."));
    const src = await this.projectPath(name);
    await this.assertIdle(src, name);
    await this.assertNoCopies(name);
    const archDir = join(root, archiveFolder);
    await mkdir(archDir, { recursive: true });
    const dest = join(archDir, name);
    if (await lstat(dest).then(() => true, () => false)) throw new ProjectError(t("Im Archiv gibt es schon „{name}“. Bitte dort zuerst umbenennen.", { name }));
    await rename(src, dest);
    return dest;
  }

  async restore(name: string): Promise<string> {
    const root = this.deps.root();
    const archDir = join(root, await this.archiveFolder());
    const src = await this.projectPath(name, archDir);
    const existing = await readdir(root);
    const clash = existing.find((n) => n.toLowerCase() === name.toLowerCase());
    if (clash) throw new ProjectError(t("Im Projektordner gibt es schon „{name}“.", { name: clash }));
    const dest = join(root, name);
    await rename(src, dest);
    return dest;
  }

  // ---------- Umbenennen ----------
  // Zieht mit: geschützte Einstellungen, Zeiterfassung/GPU-Aufträge (onRenamed) und den alten Pfad
  // in .agentdeck.json (formerPaths), damit die Statistik die KI-Verläufe weiter findet.
  async renameProject(oldName: string, newName: string): Promise<{ name: string; path: string; warnings?: string[] }> {
    if (!PROJECT_NAME_RE.test(newName)) throw new ProjectError(t("Nur Buchstaben, Ziffern, - und _ (höchstens 64 Zeichen, Anfang Buchstabe oder Ziffer)."));
    const root = this.deps.root();
    const archiveFolder = await this.archiveFolder();
    if (oldName.toLowerCase() === archiveFolder.toLowerCase() || newName.toLowerCase() === archiveFolder.toLowerCase())
      throw new ProjectError(t("Der Archiv-Ordner lässt sich so nicht umbenennen."));
    const src = await this.projectPath(oldName);
    if (oldName === newName) return { name: oldName, path: src };
    await this.assertIdle(src, oldName);
    await this.assertNoCopies(oldName);
    const clash = (await readdir(root)).find((n) => n !== oldName && n.toLowerCase() === newName.toLowerCase());
    if (clash) throw new ProjectError(t("Im Projektordner gibt es schon „{name}“.", { name: clash }));
    const archived = (await readdir(join(root, archiveFolder)).catch(() => [] as string[])).find((n) => n.toLowerCase() === newName.toLowerCase());
    if (archived) throw new ProjectError(t("„{name}“ gibt es schon im Archiv.", { name: archived }));

    // .agentdeck.json vorher lesen: ist sie beschädigt, nichts anfassen
    const { exists, warnings } = await this.readDoc(src);
    const dest = join(root, newName);
    await rename(src, dest);

    const warn: string[] = [];
    if (!exists || !warnings.length) {
      try {
        const file = join(dest, PROJECT_FILE);
        const raw = exists ? (JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>) : { version: 1 };
        const former = Array.isArray(raw.formerPaths) ? raw.formerPaths.filter((p): p is string => typeof p === "string") : [];
        const next = { ...raw, formerPaths: [...new Set([...former, src])].slice(-50) };
        await writeJsonInProject(file, next);
      } catch {
        warn.push(t("{datei} konnte nicht ergänzt werden; die Statistik findet ältere KI-Verläufe evtl. nicht mehr.", { datei: PROJECT_FILE }));
      }
    }
    const prot = (await this.readProtected())[oldName];
    if (prot) {
      await this.writeProtected(newName, prot);
      await this.writeProtected(oldName, null);
    }
    this.deps.onRenamed?.(oldName, newName);
    return { name: newName, path: dest, ...(warn.length ? { warnings: warn } : {}) };
  }

  // ---------- Geschützte Projekt-Einstellungen (Datenordner) ----------
  private get protectedFile(): string {
    return join(this.deps.dataDir, "project-protected.json");
  }

  private async readProtected(): Promise<Record<string, SettingValues>> {
    try {
      const raw = JSON.parse(await readFile(this.protectedFile, "utf8")) as Record<string, unknown>;
      const out: Record<string, SettingValues> = {};
      for (const [name, v] of Object.entries(raw)) {
        if (!validFolderName(name) || typeof v !== "object" || v === null) continue;
        out[name] = splitProtected(sanitizeSettings(v as Record<string, unknown>, "project", "project-protected.json").values)[1];
      }
      return out;
    } catch {
      return {};
    }
  }

  // Lesen → Ändern → Schreiben nacheinander: Gleichzeitige Aufrufe (z. B. GPU-Auto-Freigabe aus und Statistik
  // ausschließen) lasen sonst beide den alten Stand, und der letzte überschrieb die Änderung des anderen.
  private protectedQueue: Promise<unknown> = Promise.resolve();
  private writeProtected(name: string, values: SettingValues | null): Promise<void> {
    const run = async () => {
      const all = await this.readProtected();
      if (values && Object.keys(values).length) all[name] = values;
      else delete all[name];
      const tmp = `${this.protectedFile}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
      await writeFile(tmp, JSON.stringify(all, null, 2) + "\n", { mode: 0o600 });
      await rename(tmp, this.protectedFile);
    };
    const p = this.protectedQueue.then(run, run);
    this.protectedQueue = p.catch(() => {});
    return p;
  }

  // ---------- Projekt-Einstellungen ----------
  async settings(name: string): Promise<{ description: string; settings: SettingValues; warnings: string[] }> {
    const dir = await this.projectPath(name);
    const { doc, warnings } = await this.readDoc(dir);
    const r = sanitizeSettings(doc.settings, "project", PROJECT_FILE);
    const [open, fromFile] = splitProtected(r.values);
    const ignored = Object.keys(fromFile);
    if (ignored.length) warnings.push(t("{datei}: {schluessel} wird ignoriert (nur in der Oberfläche einstellbar).", { datei: PROJECT_FILE, schluessel: ignored.join(", ") }));
    const settings = { ...open, ...((await this.readProtected())[name] ?? {}) };
    return { description: doc.description, settings, warnings: [...warnings, ...r.warnings] };
  }

  async saveSettings(name: string, description: string, settings: Record<string, unknown>): Promise<{ warnings: string[] }> {
    const dir = await this.projectPath(name);
    const { doc, exists, warnings } = await this.readDoc(dir);
    if (exists && warnings.length) throw new ProjectError(t("{datei} ist beschädigt; bitte zuerst im Editor reparieren.", { datei: PROJECT_FILE }));
    const r = sanitizeSettings(settings, "project", t("Eingegebene Einstellungen"));
    if (r.warnings.length) throw new ProjectError(r.warnings.join("; "));
    // unbekannte Felder der Datei bleiben erhalten
    const raw = exists ? (JSON.parse(await readFile(join(dir, PROJECT_FILE), "utf8")) as Record<string, unknown>) : {};
    const [open, prot] = splitProtected(r.values);
    await this.writeProtected(name, prot);
    const next = { ...raw, version: 1, description, template: doc.template, created: doc.created, settings: open };
    const file = join(dir, PROJECT_FILE);
    await writeJsonInProject(file, next);
    return { warnings: [] };
  }

  // ---------- Infos (Rechtsklick → Infos) ----------
  async info(name: string): Promise<ProjectDetails> {
    const dir = await this.projectPath(name);
    const isGit = await lstat(join(dir, ".git")).then(() => true, () => false);
    const { doc } = await this.readDoc(dir);
    let git: ProjectDetails["git"] = null;
    if (isGit) {
      const [base, remote, count, first, last] = await Promise.all([
        gitInfo(dir),
        run("git", ["--no-optional-locks", "remote", "get-url", "origin"], dir),
        run("git", ["--no-optional-locks", "rev-list", "--count", "HEAD"], dir),
        run("git", ["--no-optional-locks", "log", "--reverse", "--format=%ct", "--max-parents=0", "HEAD"], dir),
        run("git", ["--no-optional-locks", "log", "-1", "--format=%ct"], dir),
      ]);
      if (base) {
        const ts = (r: { ok: boolean; out: string }) => {
          const t = Number(r.out.trim().split("\n")[0]);
          return r.ok && t > 0 ? t * 1000 : null;
        };
        git = {
          ...base,
          // Zugangsdaten in https-Adressen (https://token@host/…) nicht anzeigen
          remote: remote.ok ? remote.out.trim().replace(/^(https?:\/\/)[^@/]+@/, "$1") || null : null,
          commits: count.ok ? Number(count.out.trim()) || 0 : 0,
          firstCommit: ts(first),
          lastCommit: ts(last),
        };
      }
    }
    return {
      name,
      path: dir,
      description: doc.description,
      template: doc.template,
      created: doc.created,
      lastChange: await this.lastChange(dir, isGit),
      git,
      lines: await projectLineStats(dir, isGit),
    };
  }

  async stats(name: string): Promise<ProjectStats> {
    const { days: _days, ...rest } = await this.statsWithDays(name);
    return rest;
  }

  private async statsWithDays(name: string): Promise<ProjectStats & { days: string[] }> {
    const dir = await this.projectPath(name);
    const isGit = await lstat(join(dir, ".git")).then(() => true, () => false);
    const { doc } = await this.readDoc(dir);
    return projectStats({
      dir,
      formerPaths: [...doc.formerPaths, copiesDir(this.deps.root(), name)],
      isGit,
      docCreated: doc.created,
      profiles: this.deps.aiProfiles?.() ?? [],
      tracked: this.deps.activity?.minutes(name) ?? [],
      trackingSince: this.deps.activity?.since() ?? null,
    });
  }

  // Projekt aus der Gesamtstatistik nehmen bzw. wieder aufnehmen
  async setExcludedFromTotals(name: string, exclude: boolean): Promise<void> {
    await this.projectPath(name);
    const cur = { ...((await this.readProtected())[name] ?? {}) };
    if (exclude) cur["stats.excludeFromTotals"] = true;
    else delete cur["stats.excludeFromTotals"];
    await this.writeProtected(name, cur);
  }

  // ---------- Zu GitHub hochladen ----------
  async gitStatus(name: string): Promise<ProjectGitStatus> {
    return gitStatus(await this.projectPath(name), name);
  }

  async publish(name: string, req: PublishRequest): Promise<PublishResult> {
    return publish(await this.projectPath(name), name, req);
  }

  // ---------- Gesamtstatistik ----------
  // Rechnet jedes Projekt einzeln (mit Zwischenspeicher) und zählt zusammen; höchstens 3 gleichzeitig.
  async allStats(): Promise<AllProjectsStats> {
    const started = Date.now();
    const deadline = started + 90_000;
    const all = (await this.list()).projects;
    const names = all.filter((p) => !p.excludedFromTotals).map((p) => p.name);
    const excluded = all.filter((p) => p.excludedFromTotals).map((p) => p.name);
    const rows: AllProjectsStats["projects"] = [];
    const langs = new Map<string, AllProjectsStats["languages"][number]>();
    const days = new Set<string>();
    const weeks = new Map<number, { start: number; minutes: number; commits: number }>();
    const t: AllProjectsStats["totals"] = {
      projects: 0, code: 0, comment: 0, files: 0, totalMin: 0, aiMin: 0, commits: 0, added: 0, removed: 0,
      aiSessions: 0, prompts: 0, tokensIn: 0, tokensOut: 0, activeDays: 0,
    };
    let truncated = false;
    let next = 0;
    const worker = async () => {
      while (next < names.length) {
        const name = names[next++]!;
        if (Date.now() > deadline) {
          truncated = true;
          continue;
        }
        try {
          const dir = await this.projectPath(name);
          const isGit = await lstat(join(dir, ".git")).then(() => true, () => false);
          const [lines, st] = await Promise.all([projectLineStats(dir, isGit), this.statsWithDays(name)]);
          if (lines.truncated || st.truncated) truncated = true;
          rows.push({
            name,
            code: lines.totals.code,
            totalMin: st.time.totalMin,
            commits: st.git?.commits ?? 0,
            aiSessions: st.ai.sessions,
            created: st.created,
            lastActivity: st.lastActivity,
          });
          for (const l of lines.languages) {
            const cur = langs.get(l.name) ?? { name: l.name, category: l.category, files: 0, code: 0, comment: 0, blank: 0 };
            cur.files += l.files;
            cur.code += l.code;
            cur.comment += l.comment;
            cur.blank += l.blank;
            langs.set(l.name, cur);
          }
          for (const d of st.days) days.add(d);
          for (const w of st.weeks) {
            const cur = weeks.get(w.start) ?? { start: w.start, minutes: 0, commits: 0 };
            cur.minutes += w.minutes;
            cur.commits += w.commits;
            weeks.set(w.start, cur);
          }
          t.projects++;
          t.code += lines.totals.code;
          t.comment += lines.totals.comment;
          t.files += lines.totals.files;
          t.totalMin += st.time.totalMin;
          t.aiMin += st.time.aiMin;
          t.commits += st.git?.commits ?? 0;
          t.added += st.git?.added ?? 0;
          t.removed += st.git?.removed ?? 0;
          t.aiSessions += st.ai.sessions;
          t.prompts += st.ai.prompts;
          t.tokensIn += st.ai.tokensIn;
          t.tokensOut += st.ai.tokensOut;
        } catch {
          // einzelnes Projekt nicht lesbar: überspringen
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    t.activeDays = days.size;
    rows.sort((a, b) => b.totalMin - a.totalMin || b.code - a.code);
    return {
      projects: rows,
      languages: [...langs.values()].sort((a, b) => b.code - a.code),
      totals: t,
      weeks: [...weeks.values()].sort((a, b) => a.start - b.start),
      excluded,
      durationMs: Date.now() - started,
      truncated,
    };
  }

  // Werte der Projekt-Ebene für einen beliebigen Pfad (leer, wenn außerhalb eines Projekts)
  async layerFor(absPath: string): Promise<SettingValues> {
    const name = await this.projectOf(absPath);
    if (!name) return {};
    try {
      return (await this.settings(name)).settings;
    } catch {
      return {};
    }
  }
}
