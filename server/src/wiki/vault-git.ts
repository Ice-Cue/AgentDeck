// git im Vault: Vorab-Sicherung vor KI-Sitzungen mit Wiki-Zugriff, Änderungen einer Sitzung
// gegenüber ihrem Startzustand, Übernehmen/Zurücksetzen und Verlauf.
// Der Startzustand je Sitzung liegt in <data>/wiki-sessions.json (Commit-Hash beim Start).
import { execFile } from "node:child_process";
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { t } from "../../../shared/src/i18n.ts";
import { looksLikePrivateKey } from "../files/roots.ts";

export class WikiGitError extends Error {}

export interface ChangedFile {
  path: string;
  status: "A" | "M" | "D";
  committed: boolean; // Änderung ist schon in einem Commit (sonst nur in der Arbeitskopie)
}

export interface WikiSnapshot {
  base: string; // Commit beim Start der Sitzung
  startedAt: number;
  backup: string | null; // Commit der Vorab-Sicherung, falls eine nötig war
  accepted: Record<string, string>; // Pfad → Inhalt-Hash beim Übernehmen ("" = gelöscht)
}

export interface HistoryEntry {
  hash: string;
  author: string;
  time: number;
  subject: string;
  files: number;
}

const SEP = "\x1f";
const REC = "\x1e";

// Automatisch gepflegte Datei (Einstellung wiki.autoFiles): genauer Pfad relativ zum Wiki
export function isAutoFile(path: string, autoFiles: string[]): boolean {
  const p = path.replace(/^\.\//, "");
  return autoFiles.some((f) => f.trim() && p === f.trim().replace(/^\.\//, ""));
}

export class VaultGit {
  private readonly vault: string;
  private readonly file: string;
  private queue: Promise<unknown> = Promise.resolve();
  private identityArgs: string[] | null = null;

  constructor(vault: string, dataDir: string) {
    this.vault = vault;
    this.file = join(dataDir, "wiki-sessions.json");
  }

  get path(): string {
    return this.vault;
  }

  // git-Aufrufe nacheinander (sonst Konflikte um .git/index.lock)
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.queue.then(fn, fn);
    this.queue = p.catch(() => {});
    return p;
  }

  // GIT_LITERAL_PATHSPECS: Dateinamen aus dem Wiki (z. B. „*.md“ oder „:(glob)**“, von einer KI angelegt)
  // gelten wörtlich, nicht als Muster – sonst träfen Übernehmen/Zurücksetzen auch andere Dateien.
  private git(args: string[], opts: { allowFail?: boolean; maxBuffer?: number } = {}): Promise<{ ok: boolean; out: string; err: string }> {
    return new Promise((resolve, reject) => {
      execFile(
        "git",
        ["-C", this.vault, "-c", "core.quotepath=off", ...args],
        { timeout: 30_000, maxBuffer: opts.maxBuffer ?? 16 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C.UTF-8", GIT_LITERAL_PATHSPECS: "1", GIT_OPTIONAL_LOCKS: "0" } },
        (err, stdout, stderr) => {
          if (err && !opts.allowFail) return reject(new WikiGitError(`git ${args[0]}: ${String(stderr).trim() || err.message}`));
          resolve({ ok: !err, out: String(stdout), err: String(stderr) });
        },
      );
    });
  }

  // Ohne eingerichtete Identität (user.email) mit neutraler Kennung committen
  private async identity(): Promise<string[]> {
    if (this.identityArgs) return this.identityArgs;
    const r = await this.git(["config", "user.email"], { allowFail: true });
    this.identityArgs = r.ok && r.out.trim() ? [] : ["-c", "user.name=AgentDeck", "-c", "user.email=agentdeck@localhost.invalid"];
    return this.identityArgs;
  }

  async isRepo(): Promise<boolean> {
    if (!existsSync(this.vault)) return false;
    const r = await this.git(["rev-parse", "--is-inside-work-tree"], { allowFail: true });
    return r.ok && r.out.trim() === "true";
  }

  async head(): Promise<string | null> {
    const r = await this.git(["rev-parse", "--verify", "-q", "HEAD"], { allowFail: true });
    return r.ok ? r.out.trim() : null;
  }

  // Nicht gesicherte Änderungen (Arbeitskopie gegenüber HEAD, inkl. neuer Dateien)
  async dirty(): Promise<{ path: string; status: string }[]> {
    const r = await this.git(["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames"]);
    const out: { path: string; status: string }[] = [];
    for (const e of r.out.split("\0")) {
      if (e.length < 4) continue;
      const xy = e.slice(0, 2);
      out.push({ path: e.slice(3), status: xy.includes("?") ? "A" : xy.includes("D") ? "D" : xy.includes("A") ? "A" : "M" });
    }
    return out;
  }

  // Alles Ungesicherte mit eigener Meldung committen (nach dem Wiederherstellen einer Sicherung)
  commitAll(msg: string): Promise<string | null> {
    return this.serial(async () => {
      if ((await this.dirty()).length === 0) return null;
      await this.git(["add", "-A"]);
      await this.git([...(await this.identity()), "commit", "-q", "--no-verify", "-m", msg]);
      return this.head();
    });
  }

  // Vorab-Sicherung: alles Ungesicherte committen. Sind nur automatisch gepflegte Dateien
  // geändert (autoFiles, z. B. sessions.md), heißt der Commit „Automatisch aktualisiert – …“,
  // sonst „Manuelle Änderung – <datum>“. Rückgabe: Commit und ob Hand-Änderungen dabei waren.
  backup(now = new Date(), autoFiles: string[] = []): Promise<{ commit: string; manual: boolean } | null> {
    return this.serial(async () => {
      const dirty = await this.dirty();
      if (dirty.length === 0) return null;
      const manual = dirty.some((d) => !isAutoFile(d.path, autoFiles));
      const p = (n: number) => String(n).padStart(2, "0");
      const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}`;
      const msg = manual ? `Manuelle Änderung – ${stamp}` : `Automatisch aktualisiert – ${[...new Set(dirty.map((d) => d.path))].join(", ").slice(0, 120)} – ${stamp}`;
      await this.git(["add", "-A"]);
      await this.git([...(await this.identity()), "commit", "-q", "--no-verify", "-m", msg]);
      const head = await this.head();
      return head ? { commit: head, manual } : null;
    });
  }

  // ---------- Startzustände je Sitzung ----------
  private readAll(): Record<string, WikiSnapshot> {
    try {
      const data = JSON.parse(readFileSync(this.file, "utf8")) as unknown;
      return typeof data === "object" && data !== null && !Array.isArray(data) ? (data as Record<string, WikiSnapshot>) : {};
    } catch {
      return {};
    }
  }

  private writeAll(all: Record<string, WikiSnapshot>): void {
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(all, null, 1), { mode: 0o600 });
    renameSync(tmp, this.file);
  }

  snapshot(id: string): WikiSnapshot | null {
    return this.readAll()[id] ?? null;
  }

  snapshots(): Record<string, WikiSnapshot> {
    return this.readAll();
  }

  saveSnapshot(id: string, s: WikiSnapshot): void {
    const all = this.readAll();
    all[id] = s;
    this.writeAll(all);
  }

  dropSnapshots(keep: (id: string) => boolean): void {
    const all = this.readAll();
    let changed = false;
    for (const id of Object.keys(all)) {
      if (!keep(id)) {
        delete all[id];
        changed = true;
      }
    }
    if (changed) this.writeAll(all);
  }

  // Inhalt-Hash der aktuellen Dateien ("" = fehlt)
  private async currentHashes(paths: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const existing = paths.filter((p) => existsSync(join(this.vault, p)));
    for (const p of paths) map.set(p, "");
    for (let i = 0; i < existing.length; i += 200) {
      const chunk = existing.slice(i, i + 200);
      const r = await this.git(["hash-object", "--", ...chunk]);
      r.out
        .trim()
        .split("\n")
        .forEach((h, j) => map.set(chunk[j]!, h.trim()));
    }
    return map;
  }

  // Änderungen seit dem Startzustand; übernommene Dateien mit unverändertem Inhalt ausgeblendet
  async changes(s: WikiSnapshot): Promise<ChangedFile[]> {
    const diff = await this.git(["diff", "--name-status", "-z", "--no-renames", s.base]);
    const parts = diff.out.split("\0").filter((x) => x !== "");
    const files = new Map<string, ChangedFile>();
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const st = parts[i]!.charAt(0);
      files.set(parts[i + 1]!, { path: parts[i + 1]!, status: st === "A" ? "A" : st === "D" ? "D" : "M", committed: true });
    }
    const untracked = await this.git(["ls-files", "--others", "--exclude-standard", "-z"]);
    for (const p of untracked.out.split("\0").filter(Boolean)) files.set(p, { path: p, status: "A", committed: false });
    const dirty = new Set((await this.dirty()).map((d) => d.path));
    for (const f of files.values()) if (dirty.has(f.path)) f.committed = false;
    const accepted = Object.keys(s.accepted).filter((p) => files.has(p));
    if (accepted.length) {
      const now = await this.currentHashes(accepted);
      for (const p of accepted) if (now.get(p) === s.accepted[p]) files.delete(p);
    }
    return [...files.values()].sort((a, b) => a.path.localeCompare(b.path, "de"));
  }

  // Unified Diff einer Datei; enthält er einen privaten Schlüssel, wird er nicht gezeigt
  async fileDiff(opts: { base?: string; commit?: string; path: string }): Promise<string> {
    const d = await this.rawDiff(opts);
    return looksLikePrivateKey(Buffer.from(d)) ? `(${t("Die Änderung enthält einen privaten Schlüssel und wird nicht angezeigt.")})\n` : d;
  }

  // Nur vorhandene Dateien vormerken; gelöschte nimmt „git commit -- <pfade>“ selbst mit
  private async addExisting(paths: string[]): Promise<void> {
    const existing = paths.filter((p) => existsSync(join(this.vault, p)));
    if (existing.length) await this.git(["add", "-A", "--", ...existing]);
  }

  // Startzustand → jetzt, oder innerhalb eines Commits
  private async rawDiff(opts: { base?: string; commit?: string; path: string }): Promise<string> {
    if (opts.commit) {
      const r = await this.git(["--no-pager", "show", "--no-color", "--format=", opts.commit, "--", opts.path], { allowFail: true });
      return r.out;
    }
    const tracked = await this.git(["ls-files", "--error-unmatch", "--", opts.path], { allowFail: true });
    const inBase = opts.base ? (await this.git(["cat-file", "-e", `${opts.base}:${opts.path}`], { allowFail: true })).ok : false;
    if (!tracked.ok && !inBase && existsSync(join(this.vault, opts.path))) {
      const r = await this.git(["--no-pager", "diff", "--no-color", "--no-index", "--", "/dev/null", opts.path], { allowFail: true });
      return r.out;
    }
    const r = await this.git(["--no-pager", "diff", "--no-color", opts.base ?? "HEAD", "--", opts.path], { allowFail: true });
    return r.out;
  }

  // Übernehmen: ungesicherte Änderungen der Dateien committen und als erledigt merken.
  // Ohne Pfadliste: alles; der Startzustand rückt dann auf den neuen Stand vor.
  accept(id: string, title: string, paths: string[] | null): Promise<{ committed: number }> {
    return this.serial(async () => {
      const s = this.snapshot(id);
      if (!s) throw new WikiGitError(t("Für diese Sitzung gibt es keinen Startzustand."));
      const changed = await this.changes(s);
      const sel = paths === null ? changed : changed.filter((f) => paths.includes(f.path));
      const open = sel.filter((f) => !f.committed).map((f) => f.path);
      if (open.length) {
        await this.addExisting(open);
        await this.git([...(await this.identity()), "commit", "-q", "--no-verify", "-m", `KI-Sitzung übernommen: ${title}`, "--", ...open]);
      }
      if (paths === null) {
        s.base = (await this.head()) ?? s.base;
        s.accepted = {};
      } else {
        const hashes = await this.currentHashes(sel.map((f) => f.path));
        for (const [p, h] of hashes) s.accepted[p] = h;
      }
      this.saveSnapshot(id, s);
      return { committed: open.length };
    });
  }

  // Zurücksetzen auf den Startzustand (einzeln oder alles) und als Commit festhalten
  revert(id: string, title: string, paths: string[] | null): Promise<{ reverted: number }> {
    return this.serial(async () => {
      const s = this.snapshot(id);
      if (!s) throw new WikiGitError(t("Für diese Sitzung gibt es keinen Startzustand."));
      const changed = await this.changes(s);
      const sel = paths === null ? changed : changed.filter((f) => paths.includes(f.path));
      if (sel.length === 0) return { reverted: 0 };
      // Erst sichern: Zur Änderungsliste zählt alles seit dem Startzustand, auch Hand-Änderungen
      // (Obsidian) und Dateien anderer Sitzungen. Ungesichertes käme sonst nie wieder.
      const unsaved = sel.filter((f) => !f.committed).map((f) => f.path);
      if (unsaved.length) {
        await this.addExisting(unsaved);
        await this.git([...(await this.identity()), "commit", "-q", "--no-verify", "-m", `Vor dem Zurücksetzen gesichert: ${title}`, "--", ...unsaved]);
      }
      for (const f of sel) {
        const inBase = (await this.git(["cat-file", "-e", `${s.base}:${f.path}`], { allowFail: true })).ok;
        if (inBase) await this.git(["checkout", s.base, "--", f.path]);
        else {
          rmSync(join(this.vault, f.path), { force: true });
          await this.git(["rm", "-q", "--cached", "--ignore-unmatch", "--", f.path]);
        }
      }
      // nur Pfade committen, die sich gegenüber HEAD tatsächlich unterscheiden
      const dirty = new Set((await this.dirty()).map((d) => d.path));
      const toCommit = sel.map((f) => f.path).filter((p) => dirty.has(p));
      if (toCommit.length) {
        await this.addExisting(toCommit);
        await this.git([...(await this.identity()), "commit", "-q", "--no-verify", "-m", `KI-Sitzung zurückgesetzt: ${title}`, "--", ...toCommit]);
      }
      for (const f of sel) delete s.accepted[f.path];
      this.saveSnapshot(id, s);
      return { reverted: sel.length };
    });
  }

  async history(limit: number, path?: string): Promise<HistoryEntry[]> {
    const args = ["log", `-n${limit}`, `--format=${REC}%H${SEP}%an${SEP}%at${SEP}%s`, "--shortstat"];
    if (path) args.push("--", path);
    const r = await this.git(args, { allowFail: true });
    if (!r.ok) return [];
    return r.out
      .split(REC)
      .filter((x) => x.trim())
      .map((block) => {
        const [head, ...rest] = block.split("\n");
        const [hash = "", author = "", at = "0", subject = ""] = (head ?? "").split(SEP);
        const files = Number(/(\d+) files? changed/.exec(rest.join(" "))?.[1] ?? 0);
        return { hash, author, time: Number(at) * 1000, subject, files };
      });
  }

  async commitFiles(hash: string): Promise<{ path: string; status: string }[]> {
    const r = await this.git(["show", "--name-status", "-z", "--no-renames", "--format=", hash]);
    const parts = r.out.split("\0").map((x) => x.replace(/^\n+/, "")).filter((x) => x !== "");
    const out: { path: string; status: string }[] = [];
    for (let i = 0; i + 1 < parts.length; i += 2) out.push({ status: parts[i]!.charAt(0), path: parts[i + 1]! });
    return out;
  }

  async isCommit(hash: string): Promise<boolean> {
    if (!/^[0-9a-f]{7,40}$/.test(hash)) return false;
    return (await this.git(["cat-file", "-e", `${hash}^{commit}`], { allowFail: true })).ok;
  }
}
