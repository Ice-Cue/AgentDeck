// Arbeitskopien (git worktree): Eine KI-Sitzung bekommt einen eigenen Ordner mit eigenem Branch und kommt so
// anderen Sitzungen im selben Projekt nicht in die Quere.
// Ablage: <Projektordner>/.worktrees/<projekt>/<name>, Branch deck/<name>. Der Punkt-Ordner taucht in der
// Projektliste nicht auf, liegt aber im Home (Terminals) und im Stammordner „Projekte“ (Explorer, Änderungen).
// Grundsätze: Im Projektordner wird nur beim Übernehmen etwas geändert, und nur, wenn es ohne Konflikt geht.
// Entfernt wird nur, was übernommen ist – oder ausdrücklich verworfen wird.
import { execFile } from "node:child_process";
import { cp, lstat, mkdir, readdir, realpath, rmdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { t, tn } from "../../../shared/src/i18n.ts";
import { WORKTREES_DIR, type WorktreeInfo, type WorktreeMergeResult } from "../../../shared/src/projects.ts";

export class WorktreeError extends Error {}

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
const INCLUDE_FILE = ".worktreeinclude";
const MAX_COPY_FILES = 2000;
const MAX_COPY_BYTES = 200 * 1024 * 1024;

interface GitResult {
  code: number;
  out: string;
  err: string;
}

function git(dir: string, args: string[], timeout = 60_000): Promise<GitResult> {
  return new Promise((resolve) => {
    // Ohne Rückfragen: kein Editor, keine Passwortabfrage. LC_ALL=C: Meldungen werden ausgewertet
    const env = { ...process.env, LC_ALL: "C", GIT_EDITOR: "true", GIT_TERMINAL_PROMPT: "0" };
    execFile("git", ["-C", dir, ...args], { timeout, maxBuffer: 32 * 1024 * 1024, env }, (err, stdout, stderr) => {
      const code = err ? (typeof err.code === "number" ? err.code : 255) : 0;
      resolve({ code, out: stdout, err: (stderr || (err && code === 255 ? err.message : "")).trim() });
    });
  });
}

const zlist = (s: string) => s.split("\0").filter(Boolean);
const short = (s: string) => s.split("\n").filter(Boolean).slice(0, 6).join("\n").slice(0, 600);

// Projekt und Arbeitskopie zu einem absoluten Pfad (nur Textvergleich); null = außerhalb des Projektordners
export function locate(root: string, absPath: string): { project: string; copy: string | null } | null {
  const base = root.replace(/\/+$/, "");
  if (!absPath.startsWith(base + "/")) return null;
  const parts = absPath.slice(base.length + 1).split("/");
  if (parts[0] === WORKTREES_DIR) return parts[1] && parts[2] ? { project: parts[1], copy: parts[2] } : null;
  const name = parts[0] ?? "";
  return name && !name.startsWith(".") ? { project: name, copy: null } : null;
}

export const copiesDir = (root: string, project: string) => join(root, WORKTREES_DIR, project);

// Name für Ordner und Branch: Kleinbuchstaben, Ziffern, Bindestrich
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");
}

function defaultName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `kopie-${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`;
}

export class Worktrees {
  private readonly root: () => string;
  private readonly runningCwds: () => Promise<string[]>;
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(deps: { root: () => string; runningCwds: () => Promise<string[]> }) {
    this.root = deps.root;
    this.runningCwds = deps.runningCwds;
  }

  // Schreibende Schritte je Projekt nacheinander (zwei Klicks auf „Übernehmen“, zwei Sitzungsstarts zugleich)
  private locked<T>(project: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(project) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    this.queues.set(
      project,
      run.catch(() => {}),
    );
    return run;
  }

  // Projektordner mit eigenem git-Repo und mindestens einem Commit, sonst null
  async repoDir(project: string): Promise<string | null> {
    const dir = join(this.root(), project);
    const st = await lstat(join(dir, ".git")).catch(() => null);
    if (!st) return null;
    return (await git(dir, ["rev-parse", "--verify", "-q", "HEAD"])).code === 0 ? dir : null;
  }

  private async mustRepo(project: string): Promise<string> {
    const dir = await this.repoDir(project);
    if (!dir) throw new WorktreeError(t("Eine Arbeitskopie braucht ein git-Projekt mit mindestens einem Commit."));
    return dir;
  }

  async count(project: string): Promise<number> {
    const list = await readdir(copiesDir(this.root(), project), { withFileTypes: true }).catch(() => []);
    return list.filter((e) => e.isDirectory()).length;
  }

  private async entries(project: string, repo: string): Promise<{ name: string; path: string; branch: string | null }[]> {
    const base = copiesDir(this.root(), project);
    const real = await realpath(base).catch(() => base);
    const r = await git(repo, ["worktree", "list", "--porcelain"]);
    if (r.code !== 0) throw new WorktreeError(t("Arbeitskopien nicht lesbar: {fehler}", { fehler: short(r.err) }));
    const out: { name: string; path: string; branch: string | null }[] = [];
    for (const block of r.out.split("\n\n")) {
      const path = /^worktree (.+)$/m.exec(block)?.[1];
      if (!path) continue;
      const name = [base, real].filter((b) => path.startsWith(b + "/")).map((b) => path.slice(b.length + 1))[0];
      if (!name || name.includes("/") || !NAME_RE.test(name)) continue;
      if (!(await lstat(path).catch(() => null))) continue; // Ordner von Hand gelöscht
      out.push({ name, path: join(base, name), branch: /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] ?? null });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  private async entry(project: string, name: string): Promise<{ repo: string; path: string; branch: string | null }> {
    if (!NAME_RE.test(name)) throw new WorktreeError(t("Ungültiger Name der Arbeitskopie."));
    const repo = await this.mustRepo(project);
    const e = (await this.entries(project, repo)).find((x) => x.name === name);
    if (!e) throw new WorktreeError(t("Arbeitskopie „{name}“ gibt es nicht.", { name }));
    return { repo, path: e.path, branch: e.branch };
  }

  private async sessionsIn(path: string): Promise<number> {
    const real = await realpath(path).catch(() => path);
    return (await this.runningCwds()).filter((c) => [path, real].some((p) => c === p || c.startsWith(p + "/"))).length;
  }

  private async dirty(path: string): Promise<string[]> {
    const r = await git(path, ["--no-optional-locks", "status", "--porcelain=v1", "-z", "--no-renames"]);
    if (r.code !== 0) throw new WorktreeError(t("git-Stand nicht lesbar: {fehler}", { fehler: short(r.err) }));
    return zlist(r.out).map((l) => l.slice(3));
  }

  private async currentBranch(dir: string): Promise<string | null> {
    const r = await git(dir, ["symbolic-ref", "--short", "-q", "HEAD"]);
    return r.code === 0 ? r.out.trim() : null;
  }

  async list(project: string): Promise<{ branch: string | null; copies: WorktreeInfo[] }> {
    const repo = await this.mustRepo(project);
    const [branch, mainHead, entries] = await Promise.all([this.currentBranch(repo), git(repo, ["rev-parse", "HEAD"]), this.entries(project, repo)]);
    const head = mainHead.out.trim();
    const copies = await Promise.all(
      entries.map(async (e): Promise<WorktreeInfo> => {
        const [counts, dirty, log, files, sessions, conflicts] = await Promise.all([
          git(e.path, ["rev-list", "--left-right", "--count", `${head}...HEAD`]),
          this.dirty(e.path),
          git(e.path, ["log", "-1", "--format=%ct"]),
          git(e.path, ["diff", "--name-only", "-z", "--no-renames", `${head}...HEAD`]),
          this.sessionsIn(e.path),
          git(e.path, ["ls-files", "-u", "-z"]),
        ]);
        const [behind, ahead] = counts.out.trim().split(/\s+/).map(Number);
        const list = zlist(files.out);
        return {
          name: e.name,
          path: e.path,
          branch: e.branch,
          ahead: ahead || 0,
          behind: behind || 0,
          dirty: dirty.length,
          files: list.slice(0, 200),
          filesTotal: list.length,
          lastCommit: (Number(log.out.trim()) || 0) * 1000,
          sessions,
          conflict: conflicts.out.length > 0,
        };
      }),
    );
    return { branch, copies };
  }

  // Neue Arbeitskopie vom Stand (HEAD) des Ordners `from` (Projektordner oder eine andere Kopie).
  // carry: nicht eingecheckte Änderungen und neue Dateien von dort mitnehmen (dort bleibt alles, wie es ist).
  create(project: string, opts: { name?: string; from?: string; carry?: boolean } = {}): Promise<{ name: string; path: string; branch: string; warnings: string[] }> {
    return this.locked(project, async () => {
      const repo = await this.mustRepo(project);
      const from = opts.from ?? repo;
      const warnings: string[] = [];
      const base = copiesDir(this.root(), project);
      const wanted = slug(opts.name ?? "") || defaultName();
      let name = wanted;
      for (let i = 2; ; i++) {
        const exists = await lstat(join(base, name)).then(() => true, () => false);
        if (!exists && (await git(repo, ["show-ref", "--verify", "-q", `refs/heads/deck/${name}`])).code !== 0) break;
        name = `${wanted}-${i}`;
      }
      const path = join(base, name);
      const branch = `deck/${name}`;
      const head = await git(from, ["rev-parse", "HEAD"]);
      if (head.code !== 0) throw new WorktreeError(t("git-Stand nicht lesbar: {fehler}", { fehler: short(head.err) }));
      await mkdir(base, { recursive: true });
      const add = await git(repo, ["worktree", "add", "-q", "-b", branch, path, head.out.trim()], 300_000);
      if (add.code !== 0) {
        await rmdir(base).catch(() => {});
        throw new WorktreeError(t("Arbeitskopie konnte nicht angelegt werden: {fehler}", { fehler: short(add.err) }));
      }
      try {
        if (opts.carry) await this.carryOver(from, path);
        const skipped = await this.copyIncluded(from, path);
        if (skipped) warnings.push(t("Nicht alle Dateien aus {datei} kopiert (Grenze: {n} Dateien bzw. 200 MB).", { datei: INCLUDE_FILE, n: MAX_COPY_FILES }));
      } catch (err) {
        await this.drop(project, repo, path, branch);
        throw err;
      }
      return { name, path, branch, warnings };
    });
  }

  private async carryOver(from: string, to: string): Promise<void> {
    // „stash create“ schreibt nur ein Commit-Objekt; Arbeitsordner, Index und Stash-Liste der Quelle bleiben
    const stash = await git(from, ["stash", "create"]);
    if (stash.code !== 0) throw new WorktreeError(t("Offene Änderungen konnten nicht mitgenommen werden: {fehler}", { fehler: short(stash.err) }));
    const sha = stash.out.trim();
    if (sha) {
      const apply = await git(to, ["stash", "apply", "-q", sha]);
      if (apply.code !== 0) throw new WorktreeError(t("Offene Änderungen konnten nicht mitgenommen werden: {fehler}", { fehler: short(apply.err) }));
    }
    const fresh = zlist((await git(from, ["ls-files", "-z", "--others", "--exclude-standard", "--full-name", ":/"])).out);
    if (await this.copyFiles(from, to, fresh)) {
      throw new WorktreeError(t("Zu viele oder zu große neue Dateien zum Mitnehmen. Bitte vorher einchecken oder ohne offene Änderungen starten."));
    }
  }

  // .worktreeinclude (gleiches Format wie .gitignore, auch Claude Code kennt es): nicht eingecheckte Dateien,
  // die jede Kopie braucht, z. B. .env. true = Grenze erreicht
  private async copyIncluded(from: string, to: string): Promise<boolean> {
    const top = (await git(from, ["rev-parse", "--show-toplevel"])).out.trim();
    const file = join(top, INCLUDE_FILE);
    if (!top || !(await lstat(file).catch(() => null))?.isFile()) return false;
    const list = zlist((await git(top, ["ls-files", "-z", "--others", "--ignored", `--exclude-from=${file}`])).out);
    return this.copyFiles(top, to, list);
  }

  private async copyFiles(from: string, to: string, files: string[]): Promise<boolean> {
    const top = (await git(from, ["rev-parse", "--show-toplevel"])).out.trim() || from;
    let bytes = 0;
    let n = 0;
    for (const rel of files) {
      const src = join(top, rel);
      const st = await lstat(src).catch(() => null);
      if (!st || (!st.isFile() && !st.isSymbolicLink())) continue; // z. B. eingebettete Repos
      bytes += st.size;
      if (++n > MAX_COPY_FILES || bytes > MAX_COPY_BYTES) return true;
      const dest = join(to, rel);
      await mkdir(dirname(dest), { recursive: true });
      // Verknüpfungen bleiben Verknüpfungen; Vorhandenes (aus dem Commit) nie überschreiben
      await cp(src, dest, { force: false, errorOnExist: false, verbatimSymlinks: true, preserveTimestamps: true });
    }
    return false;
  }

  // Branch der Kopie in den Projektordner übernehmen. commitMessage: offene Änderungen der Kopie vorher einchecken.
  merge(project: string, name: string, commitMessage: string | null): Promise<WorktreeMergeResult> {
    return this.locked(project, async () => {
      const { repo, path, branch } = await this.entry(project, name);
      if (!branch) throw new WorktreeError(t("Die Arbeitskopie steht auf keinem Branch."));
      const target = await this.currentBranch(repo);
      if (!target) throw new WorktreeError(t("Der Projektordner steht auf keinem Branch (losgelöster Stand)."));
      await this.assertNoMergeRunning(repo, t("Im Projektordner ist ein Merge oder Rebase offen. Bitte zuerst abschließen."));
      await this.assertNoMergeRunning(path, t("In der Arbeitskopie ist ein Merge oder Rebase offen. Bitte dort zuerst abschließen (Konflikte lösen und einchecken)."));
      const dirty = await this.dirty(path);
      if (dirty.length) {
        if (!commitMessage) throw new WorktreeError(t("In der Arbeitskopie gibt es nicht eingecheckte Änderungen."));
        const add = await git(path, ["add", "-A"]);
        const commit = add.code === 0 ? await git(path, ["commit", "-q", "-m", commitMessage]) : add;
        if (commit.code !== 0) throw new WorktreeError(t("Einchecken in der Arbeitskopie fehlgeschlagen: {fehler}", { fehler: short(commit.err || commit.out) }));
      }
      if ((await git(repo, ["merge-base", "--is-ancestor", branch, "HEAD"])).code === 0) return { merged: false, target, commits: 0, conflicts: [] };
      const commits = Number((await git(repo, ["rev-list", "--count", `HEAD..${branch}`])).out.trim()) || 0;

      // Erst trocken prüfen (git ab 2.38): So wird der Projektordner bei Konflikten gar nicht angefasst
      const probe = await git(repo, ["merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", "HEAD", branch]);
      if (probe.code === 1) return { merged: false, target, commits, conflicts: zlist(probe.out).slice(1, 101) };
      if (probe.code !== 0 && (await this.dirty(repo)).length) {
        throw new WorktreeError(t("Dieses git kann Konflikte nicht vorab prüfen. Bitte zuerst die offenen Änderungen im Projektordner einchecken."));
      }
      const m = await git(repo, ["merge", "--no-ff", "-m", `Arbeitskopie ${name} übernommen`, branch], 300_000);
      if (m.code !== 0) {
        const conflicts = zlist((await git(repo, ["diff", "--name-only", "--diff-filter=U", "-z"])).out);
        // nur den eigenen Versuch zurücknehmen
        if ((await git(repo, ["rev-parse", "-q", "--verify", "MERGE_HEAD"])).code === 0) await git(repo, ["merge", "--abort"]);
        if (conflicts.length) return { merged: false, target, commits, conflicts: conflicts.slice(0, 100) };
        const overlap = /would be overwritten|local changes/i.test(m.err + m.out);
        // git rückt die betroffenen Dateien mit einem Tab ein
        const blocked = (m.err + "\n" + m.out).split("\n").filter((l) => l.startsWith("\t")).map((l) => l.trim());
        throw new WorktreeError(
          overlap
            ? t("Im Projektordner gibt es offene Änderungen an denselben Dateien. Bitte dort zuerst einchecken.") + (blocked.length ? `\n${blocked.slice(0, 10).join("\n")}` : "")
            : t("Übernehmen fehlgeschlagen: {fehler}", { fehler: short(m.err || m.out) }),
        );
      }
      return { merged: true, target, commits, conflicts: [] };
    });
  }

  // Aktuellen Stand des Projektordners in die Kopie holen. Konflikte bleiben dort stehen, damit die KI sie löst.
  update(project: string, name: string): Promise<{ updated: boolean; conflicts: string[] }> {
    return this.locked(project, async () => {
      const { repo, path } = await this.entry(project, name);
      await this.assertNoMergeRunning(path, t("In der Arbeitskopie ist ein Merge oder Rebase offen. Bitte dort zuerst abschließen (Konflikte lösen und einchecken)."));
      if ((await this.dirty(path)).length) throw new WorktreeError(t("In der Arbeitskopie gibt es nicht eingecheckte Änderungen. Bitte dort zuerst einchecken."));
      const head = (await git(repo, ["rev-parse", "HEAD"])).out.trim();
      if ((await git(path, ["merge-base", "--is-ancestor", head, "HEAD"])).code === 0) return { updated: false, conflicts: [] };
      const m = await git(path, ["merge", "-m", "Stand des Projektordners geholt", head], 300_000);
      if (m.code === 0) return { updated: true, conflicts: [] };
      const conflicts = zlist((await git(path, ["diff", "--name-only", "--diff-filter=U", "-z"])).out);
      if (!conflicts.length) throw new WorktreeError(t("Stand holen fehlgeschlagen: {fehler}", { fehler: short(m.err || m.out) }));
      return { updated: true, conflicts: conflicts.slice(0, 100) };
    });
  }

  private async assertNoMergeRunning(dir: string, message: string): Promise<void> {
    if ((await git(dir, ["ls-files", "-u"])).out.trim()) throw new WorktreeError(message);
    for (const ref of ["MERGE_HEAD", "REBASE_HEAD", "CHERRY_PICK_HEAD"]) {
      if ((await git(dir, ["rev-parse", "-q", "--verify", ref])).code === 0) throw new WorktreeError(message);
    }
  }

  // Kopie samt Branch entfernen. Ohne discard nur, wenn nichts verloren geht.
  remove(project: string, name: string, discard: boolean): Promise<void> {
    return this.locked(project, async () => {
      const { repo, path, branch } = await this.entry(project, name);
      const n = await this.sessionsIn(path);
      if (n) throw new WorktreeError(tn(n, "In der Arbeitskopie läuft noch eine Sitzung. Bitte zuerst beenden.", "In der Arbeitskopie laufen noch {n} Sitzungen. Bitte zuerst beenden."));
      if (!discard) {
        const merged = (await git(path, ["rev-parse", "HEAD"])).out.trim();
        const contained = (await git(repo, ["merge-base", "--is-ancestor", merged, "HEAD"])).code === 0;
        if (!contained || (await this.dirty(path)).length) throw new WorktreeError(t("Die Arbeitskopie enthält Änderungen, die noch nicht übernommen sind."));
      }
      await this.drop(project, repo, path, branch);
    });
  }

  private async drop(project: string, repo: string, path: string, branch: string | null): Promise<void> {
    // --force: auch mit ignorierten Dateien (node_modules, .env-Kopie); geprüft ist vorher
    const r = await git(repo, ["worktree", "remove", "--force", path], 300_000);
    if (r.code !== 0) throw new WorktreeError(t("Arbeitskopie konnte nicht entfernt werden: {fehler}", { fehler: short(r.err) }));
    // nur eigene Branches löschen; hat die KI in der Kopie gewechselt, bleibt der andere stehen
    if (branch?.startsWith("deck/")) await git(repo, ["branch", "-D", branch]);
    await rmdir(copiesDir(this.root(), project)).catch(() => {}); // nur wenn leer
  }
}
