// Speicherplatz: findet große Ordner und Dateien sowie Dinge, die sich gefahrlos löschen lassen, weil sie von selbst
// bzw. mit einem Befehl zurückkommen (node_modules, Python-Umgebungen, bekannte Zwischenspeicher, Papierkorb).
// Gelöscht wird nur, was der letzte Durchlauf gefunden hat und was die Prüfung unmittelbar davor noch einmal besteht.
// Eigene Dateien löscht dieses Modul nie; die Oberfläche schiebt sie höchstens in den Papierkorb.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { lstat, readdir, realpath, rm, stat } from "node:fs/promises";
import { basename, dirname, join, relative, sep } from "node:path";
import { t } from "../../../shared/src/i18n.ts";
import type { CleanItem, CleanKind, CleanResult, StorageEntry, StorageState } from "../../../shared/src/storage.ts";

export class StorageError extends Error {}

const MIN_ITEM = 1024 ** 2;
const MIN_FOLDER = "10M";
const MIN_FILE = "+50M";
const MAX_LIST = 3000;
const SHELLS = /^-?(bash|sh|zsh|fish|dash|tmux.*|login|systemd|sd-pam|\(sd-pam\))$/;

// Bekannte Zwischenspeicher im Home-Ordner. Unbekannte Ordner in ~/.cache stehen nur in der Größenliste.
// busy: läuft ein Programm mit diesem Muster in der Befehlszeile, wird nicht gelöscht
const CACHES: { path: string; label: string; busy?: RegExp }[] = [
  { path: ".npm/_cacache", label: "npm" },
  { path: ".npm/_npx", label: "npx", busy: /\/_npx\// },
  { path: ".cache/yarn", label: "Yarn" },
  { path: ".cache/pnpm", label: "pnpm" },
  { path: ".cache/pip", label: "pip" },
  { path: ".cache/uv", label: "uv", busy: /(^|\/)uvx?( |$)/ },
  { path: ".cache/composer", label: "Composer" },
  { path: ".cache/electron", label: "Electron" },
  { path: ".cache/electron-builder", label: "electron-builder" },
  { path: ".cache/node-gyp", label: "node-gyp" },
  { path: ".cache/go-build", label: "Go (Build)" },
  { path: "go/pkg/mod", label: "Go (Module)", busy: /(^|\/)go (build|run|test|mod|install)/ },
  { path: ".cache/ms-playwright", label: "Playwright-Browser", busy: /ms-playwright/ },
  { path: ".cache/thumbnails", label: "Vorschaubilder" },
  { path: ".cache/mesa_shader_cache", label: "Mesa-Shader" },
  { path: ".gradle/caches", label: "Gradle", busy: /gradle/i },
  { path: ".cargo/registry", label: "Cargo", busy: /(^|\/)cargo / },
];

const within = (p: string, dir: string) => p === dir || p.startsWith(dir.endsWith(sep) ? dir : dir + sep);
const idOf = (kind: CleanKind, path: string) => createHash("sha256").update(`${kind}\0${path}`).digest("hex").slice(0, 20);

// du/find enden mit Status 1, wenn einzelne Ordner nicht lesbar sind oder gerade verschwinden: Ausgabe trotzdem nutzen
function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile("nice", ["-n", "15", cmd, ...args], { maxBuffer: 256 * 1024 * 1024, timeout: 10 * 60_000, env: { ...process.env, LC_ALL: "C" } }, (err, out) => {
      const e = err as (Error & { code?: number | string; killed?: boolean }) | null;
      if (e && (e.killed || e.code !== 1)) return reject(new StorageError(`${cmd}: ${e.message.split("\n")[0]}`));
      resolve(out);
    });
  });
}

interface Proc {
  cwd: string;
  cmd: string;
  name: string;
}
// Laufende Programme (Linux); fremde Prozesse sind nicht lesbar und zählen nicht
function processes(): Proc[] {
  const out: Proc[] = [];
  let pids: string[] = [];
  try {
    pids = readdirSync("/proc").filter((p) => /^\d+$/.test(p) && Number(p) !== process.pid);
  } catch {
    return out;
  }
  for (const pid of pids) {
    try {
      const args = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").filter(Boolean);
      if (args.length) out.push({ cwd: readlinkSync(`/proc/${pid}/cwd`), cmd: args.join(" "), name: basename(args[0]!) });
    } catch {
      /* beendet oder nicht erlaubt */
    }
  }
  return out;
}

export interface StorageOptions {
  home: string;
  projects: string;
  vault: string;
  dataDir: string;
  trashName: () => string;
}

export class Storage {
  private readonly o: StorageOptions;
  private busy: StorageState["busy"] = null;
  private error: string | null = null;
  private scannedAt: number | null = null;
  private items: CleanItem[] = [];
  private folders: StorageEntry[] = [];
  private files: StorageEntry[] = [];
  private bases: string[] = [];

  constructor(o: StorageOptions) {
    this.o = o;
  }

  state(): StorageState {
    return { busy: this.busy, scannedAt: this.scannedAt, error: this.error, bases: this.bases, items: this.items, folders: this.folders, files: this.files };
  }

  private async exclusive<T>(what: "scan" | "clean", fn: () => Promise<T>): Promise<T> {
    if (this.busy) throw new StorageError(t("Es läuft schon eine Suche oder ein Aufräumen."));
    this.busy = what;
    try {
      const r = await fn();
      this.error = null;
      return r;
    } catch (err) {
      this.error = (err as Error).message;
      throw err;
    } finally {
      this.busy = null;
    }
  }

  private async realBases(): Promise<string[]> {
    const real = (await Promise.all([this.o.home, this.o.projects, this.o.vault, this.o.dataDir].map((p) => realpath(p).catch(() => null)))).filter((p): p is string => p !== null);
    const uniq = [...new Set(real)];
    return uniq.filter((p) => !uniq.some((q) => q !== p && within(p, q)));
  }

  scan(): Promise<void> {
    return this.exclusive("scan", async () => {
      const bases = await this.realBases();
      const roots: [string, string][] = [];
      for (const [id, p] of [["wiki", this.o.vault], ["projects", this.o.projects]] as const) {
        const real = await realpath(p).catch(() => null);
        if (real) roots.push([id, real]);
      }
      const entry = (path: string, size: number, mtime: number | null): StorageEntry => {
        const r = roots.find(([, dir]) => path !== dir && within(path, dir));
        return { path, size, mtime, root: r?.[0] ?? null, rel: r ? relative(r[1], path) : null };
      };
      const [du, big, found] = await Promise.all([
        // je Pfad ein Eintrag mit NUL am Ende: Dateinamen dürfen Zeilenumbrüche enthalten
        run("du", ["-x0", "-B1", `--threshold=${MIN_FOLDER}`, "--", ...bases]),
        run("find", [...bases, "-xdev", "-type", "f", "-size", MIN_FILE, "-printf", "%b\t%T@\t%p\\0"]),
        run("find", [...bases, "-xdev", "-name", ".git", "-prune", "-o", "-type", "d", "-name", "node_modules", "-print0", "-prune", "-o", "-type", "f", "-name", "pyvenv.cfg", "-print0"]),
      ]);
      const sizes = new Map<string, number>();
      for (const l of du.split("\0")) {
        const i = l.indexOf("\t");
        if (i > 0) sizes.set(l.slice(i + 1), Number(l.slice(0, i)));
      }
      const files: StorageEntry[] = [];
      for (const l of big.split("\0")) {
        const [blocks, time, ...rest] = l.split("\t");
        if (rest.length) files.push(entry(rest.join("\t"), Number(blocks) * 512, Number(time) * 1000));
      }

      const candidates: { kind: CleanKind; path: string; label: string }[] = [];
      for (const p of found.split("\0").filter(Boolean)) {
        const dir = basename(p) === "pyvenv.cfg" ? dirname(p) : p;
        const project = dirname(dir);
        const r = roots.find(([, d]) => within(project, d));
        // nur in Projekten bzw. im Wiki: Programme unter ~/.local & Co. brauchen ihre node_modules
        if (r) candidates.push({ kind: basename(p) === "pyvenv.cfg" ? "venv" : "node_modules", path: dir, label: relative(r[1], project) || basename(project) });
      }
      const home = await realpath(this.o.home).catch(() => this.o.home);
      for (const c of CACHES) candidates.push({ kind: "cache", path: join(home, c.path), label: c.label });
      for (const [, dir] of roots) candidates.push({ kind: "trash", path: join(dir, this.o.trashName()), label: basename(dir) });

      const items: CleanItem[] = [];
      for (const c of candidates) {
        if (await this.problem(c.kind, c.path, null)) continue;
        const size = sizes.get(c.path) ?? (Number((await run("du", ["-xs0", "-B1", "--", c.path])).split("\t")[0]) || 0);
        if (size < MIN_ITEM) continue;
        items.push({ ...c, id: idOf(c.kind, c.path), size, usedAt: c.kind === "node_modules" || c.kind === "venv" ? await this.usedAt(dirname(c.path), c.path) : null, hint: this.hint(c.kind, c.path) });
      }
      this.bases = bases;
      this.items = items.sort((a, b) => b.size - a.size);
      this.folders = [...sizes].map(([p, n]) => entry(p, n, null)).sort((a, b) => b.size - a.size).slice(0, MAX_LIST);
      this.files = files.sort((a, b) => b.size - a.size).slice(0, 200);
      this.scannedAt = Date.now();
    });
  }

  private hint(kind: CleanKind, path: string): string {
    if (kind === "node_modules") return existsSync(join(dirname(path), "package-lock.json")) ? t("Kommt mit „npm ci“ im Projekt zurück.") : t("Kommt mit „npm install“ zurück, ohne package-lock.json evtl. in neueren Versionen.");
    if (kind === "venv") return t("Python-Umgebung: neu anlegen und Pakete aus der Liste des Projekts installieren.");
    if (kind === "cache") return t("Wird bei Bedarf neu heruntergeladen oder berechnet.");
    return t("Gelöschte Dateien, danach nicht mehr wiederherstellbar.");
  }

  // letzte Änderung direkt im Projektordner (ohne den Ordner selbst)
  private async usedAt(project: string, skip: string): Promise<number | null> {
    let max = 0;
    for (const n of await readdir(project).catch(() => [] as string[])) {
      const p = join(project, n);
      if (p === skip) continue;
      const st = await stat(p).catch(() => null);
      if (st && st.mtimeMs > max) max = st.mtimeMs;
    }
    return max || null;
  }

  // Warum darf der Ordner nicht weg? null = darf. procs: laufende Programme (nur unmittelbar vor dem Löschen geprüft)
  private async problem(kind: CleanKind, path: string, procs: Proc[] | null): Promise<string | null> {
    const st = await lstat(path).catch(() => null);
    if (!st?.isDirectory() || (await realpath(path)) !== path) return t("Den Ordner gibt es nicht mehr.");
    const project = dirname(path);
    if (kind === "node_modules" || kind === "venv") {
      const lists = kind === "node_modules" ? ["package.json"] : ["requirements.txt", "pyproject.toml", "Pipfile"];
      if (!lists.some((f) => existsSync(join(project, f)))) return t("Es fehlt die Paketliste, um den Ordner wiederherzustellen.");
      if (kind === "node_modules" && basename(path) !== "node_modules") return t("Unerwarteter Ordner.");
      if (kind === "venv" && !existsSync(join(path, "pyvenv.cfg"))) return t("Unerwarteter Ordner.");
      if (await this.tracked(project, basename(path))) return t("Der Ordner ist in git eingecheckt.");
      const p = procs?.find((x) => (within(x.cwd, project) || x.cmd.includes(`${path}/`)) && !SHELLS.test(x.name));
      if (p) return t("Im Projekt läuft gerade „{programm}“.", { programm: p.name });
      return null;
    }
    if (kind === "cache") {
      const home = await realpath(this.o.home).catch(() => this.o.home);
      const c = CACHES.find((x) => join(home, x.path) === path);
      if (!c) return t("Unerwarteter Ordner.");
      const p = c.busy && procs?.find((x) => c.busy!.test(x.cmd));
      return p ? t("Wird gerade benutzt („{programm}“).", { programm: p.name }) : null;
    }
    if (basename(path) !== this.o.trashName()) return t("Unerwarteter Ordner.");
    return null;
  }

  private tracked(project: string, name: string): Promise<boolean> {
    return new Promise((resolve) => {
      execFile("git", ["-C", project, "ls-files", "-z", "--", name], { timeout: 20_000, maxBuffer: 64 * 1024, env: { ...process.env, GIT_LITERAL_PATHSPECS: "1", GIT_OPTIONAL_LOCKS: "0" } }, (err, out) => {
        if (out) return resolve(true);
        // 128 = kein git-Repository; alles andere unklar → lieber nicht löschen
        resolve(err ? (err as Error & { code?: number }).code !== 128 : false);
      });
    });
  }

  clean(ids: string[]): Promise<CleanResult> {
    return this.exclusive("clean", async () => {
      const result: CleanResult = { freed: 0, failed: [] };
      const procs = processes();
      for (const id of new Set(ids)) {
        const item = this.items.find((x) => x.id === id);
        if (!item) {
          result.failed.push({ path: id, error: t("Bitte neu suchen, die Liste ist überholt.") });
          continue;
        }
        try {
          const why = await this.problem(item.kind, item.path, procs);
          if (why) throw new StorageError(why);
          if (item.kind === "trash") for (const n of await readdir(item.path)) await this.remove(join(item.path, n));
          else await this.remove(item.path);
          result.freed += item.size;
          this.items = this.items.filter((x) => x.id !== id);
          this.forget(item.path, item.size);
        } catch (err) {
          result.failed.push({ path: item.path, error: (err as Error).message });
        }
      }
      return result;
    });
  }

  // Größenlisten nachführen, ohne alles neu zu messen
  private forget(path: string, size: number): void {
    this.folders = this.folders.filter((f) => !within(f.path, path)).map((f) => (within(path, f.path) ? { ...f, size: Math.max(0, f.size - size) } : f));
    this.files = this.files.filter((f) => !within(f.path, path));
  }

  // rm folgt Verknüpfungen nicht. Der Go-Modulspeicher ist schreibgeschützt: Rechte setzen und noch einmal
  private async remove(path: string): Promise<void> {
    try {
      await rm(path, { recursive: true, force: true });
    } catch (err) {
      if (!["EACCES", "EPERM"].includes((err as NodeJS.ErrnoException).code ?? "")) throw err;
      await new Promise<void>((r) => execFile("chmod", ["-R", "u+rwX", "--", path], { timeout: 120_000 }, () => r()));
      await rm(path, { recursive: true, force: true });
    }
  }
}
