// Sicherungen des ganzen Wikis (Vault samt .git) als Schnappschüsse: je Sicherung ein Ordner <Zeit>/ mit inhalt/ und
// info.json. Unveränderte Dateien sind harte Verknüpfungen auf die vorige Sicherung und brauchen keinen Platz;
// kann das Ziel das nicht (z. B. Netzlaufwerk), werden sie kopiert. Mit dem Vault selbst wird nie verknüpft: Dort
// ändern Werkzeuge Dateien an Ort und Stelle, das würde die Sicherung mitverändern.
import { constants, existsSync } from "node:fs";
import { copyFile, chmod, link, lstat, lutimes, mkdir, readdir, readFile, readlink, realpath, rename, rm, rmdir, statfs, symlink, unlink, utimes, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { t } from "../../../shared/src/i18n.ts";
import type { WikiSnapshotChange, WikiSnapshotInfo, WikiSnapshotReason, WikiSnapshotUsage } from "../../../shared/src/wiki.ts";

export class SnapshotError extends Error {}

interface Entry {
  type: "file" | "link";
  size: number;
  mtime: number;
  mode: number;
}
type Tree = Map<string, Entry>;

const ID = /^\d{4}-\d\d-\d\d_\d{6}(-\d+)?$/;
const PART = ".teil-";
const KEEP_SAFETY = 3; // Sicherungen „vor dem Wiederherstellen“
const RESERVE = 1024 ** 3; // so viel bleibt auf dem Datenträger mindestens frei
const same = (a: Entry, b: Entry) => a.type === b.type && a.size === b.size && Math.abs(a.mtime - b.mtime) < 2;
const inGit = (p: string) => p === ".git" || p.startsWith(".git/");
const code = (err: unknown) => (err as NodeJS.ErrnoException).code ?? "";

async function each<T>(items: Iterable<T>, fn: (x: T) => Promise<void>, parallel = 8): Promise<void> {
  const it = items[Symbol.iterator]();
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      for (let n = it.next(); !n.done; n = it.next()) await fn(n.value);
    }),
  );
}

// Alle Dateien und Verknüpfungen (nicht verfolgt), Pfade mit „/“ relativ zu dir. git-Sperrdateien zählen nicht.
async function walk(dir: string, skipGit = false): Promise<{ files: Tree; dirs: string[] }> {
  const files: Tree = new Map();
  const dirs: string[] = [];
  const visit = async (rel: string): Promise<void> => {
    for (const e of await readdir(join(dir, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (inGit(p) && (skipGit || p.endsWith(".lock"))) continue;
      if (e.isDirectory()) {
        dirs.push(p);
        await visit(p);
      } else if (e.isFile() || e.isSymbolicLink()) {
        const st = await lstat(join(dir, p)).catch(() => null); // gerade gelöscht
        if (st) files.set(p, { type: e.isFile() ? "file" : "link", size: st.size, mtime: st.mtimeMs, mode: st.mode & 0o777 });
      }
    }
  };
  await visit("");
  return { files, dirs };
}

async function copyEntry(from: string, to: string, e: Entry): Promise<void> {
  if (e.type === "link") {
    await symlink(await readlink(from), to);
    return lutimes(to, e.mtime / 1000, e.mtime / 1000);
  }
  await copyFile(from, to, constants.COPYFILE_FICLONE | constants.COPYFILE_EXCL);
  await utimes(to, e.mtime / 1000, e.mtime / 1000);
  await chmod(to, e.mode);
}

// Datei ersetzen, ohne dass zwischendurch eine halbe dasteht
async function replaceEntry(from: string, to: string, e: Entry): Promise<void> {
  const tmp = `${to}.agentdeck-${process.pid}.tmp`;
  await rm(tmp, { force: true });
  try {
    await copyEntry(from, tmp, e);
    await rename(tmp, to);
  } finally {
    await rm(tmp, { force: true });
  }
}

export class WikiSnapshots {
  private readonly vault: string;
  private readonly targetDir: () => string;
  private running: "backup" | "restore" | null = null;
  private lastError: string | null = null;
  readonly pinned = new Set<string>(); // werden gerade hochgeladen: nicht löschen

  constructor(vault: string, targetDir: () => string) {
    this.vault = vault;
    this.targetDir = targetDir;
  }

  get dir(): string {
    return resolve(this.targetDir());
  }
  get busy(): "backup" | "restore" | null {
    return this.running;
  }
  get error(): string | null {
    return this.lastError;
  }

  private content(id: string): string {
    if (!ID.test(id)) throw new SnapshotError(t("Unbekannte Sicherung."));
    const dir = join(this.dir, id, "inhalt");
    if (!existsSync(dir)) throw new SnapshotError(t("Unbekannte Sicherung."));
    return dir;
  }

  async list(): Promise<WikiSnapshotInfo[]> {
    const names = await readdir(this.dir).catch(() => [] as string[]);
    const out: WikiSnapshotInfo[] = [];
    for (const id of names.filter((n) => ID.test(n))) {
      try {
        out.push({ ...(JSON.parse(await readFile(join(this.dir, id, "info.json"), "utf8")) as WikiSnapshotInfo), id });
      } catch {
        /* unvollständiger Ordner: nicht anbieten */
      }
    }
    return out.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  }

  // Belegter Platz nach heutigem Stand: Eine Datei gehört einer Sicherung allein, sobald keine andere sie mehr teilt.
  // Neu gemessen wird nur, wenn sich die Liste geändert hat.
  private measured: { key: string; value: Promise<WikiSnapshotUsage> } | null = null;
  async usage(): Promise<WikiSnapshotUsage | null> {
    if (this.running) return null;
    const ids = (await this.list()).map((s) => s.id);
    const key = `${this.dir}\0${ids.join(" ")}`;
    if (this.measured?.key !== key) this.measured = { key, value: this.measure(ids) };
    const cur = this.measured;
    try {
      return await cur.value;
    } catch {
      // währenddessen gelöscht: beim nächsten Abruf neu
      if (this.measured === cur) this.measured = null;
      return null;
    }
  }

  private async measure(ids: string[]): Promise<WikiSnapshotUsage> {
    const seen = new Map<string, { size: number; owner: string | null }>();
    for (const id of ids) {
      const base = join(this.dir, id, "inhalt");
      await each((await walk(base)).files.keys(), async (p) => {
        const st = await lstat(join(base, p));
        const inode = `${st.dev}:${st.ino}`;
        const known = seen.get(inode);
        if (!known) seen.set(inode, { size: st.size, owner: id });
        else if (known.owner !== id) known.owner = null; // geteilt
      });
    }
    const own: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
    let total = 0;
    for (const f of seen.values()) {
      total += f.size;
      if (f.owner !== null) own[f.owner]! += f.size;
    }
    return { total, own };
  }

  // Wann zuletzt gesichert oder geprüft (ohne Änderung entsteht keine neue Sicherung)
  async lastCheck(): Promise<number | null> {
    const st = await readFile(join(this.dir, "geprueft.txt"), "utf8").catch(() => "");
    return Number(st) || null;
  }

  // Eine Aufgabe zur Zeit; Fehler bleiben für die Anzeige stehen, bis die nächste gelingt
  private async exclusive<T>(what: "backup" | "restore", fn: () => Promise<T>): Promise<T> {
    if (this.running) throw new SnapshotError(t("Es läuft schon eine Sicherung oder Wiederherstellung."));
    this.running = what;
    try {
      const r = await fn();
      this.lastError = null;
      return r;
    } catch (err) {
      this.lastError = (err as Error).message;
      throw err;
    } finally {
      this.running = null;
    }
  }

  create(reason: WikiSnapshotReason, keep: number, now = new Date()): Promise<WikiSnapshotInfo | null> {
    return this.exclusive("backup", () => this.make(reason, keep, now));
  }

  private async make(reason: WikiSnapshotReason, keep: number, now: Date): Promise<WikiSnapshotInfo | null> {
    if (!existsSync(this.vault)) throw new SnapshotError(t("Der Vault ist noch nicht eingerichtet."));
    const dir = this.dir;
    const vaultReal = await realpath(this.vault);
    try {
      await mkdir(dir, { recursive: true, mode: 0o700 });
    } catch (err) {
      throw new SnapshotError(t("Der Sicherungsordner {ordner} ist nicht beschreibbar ({fehler}).", { ordner: dir, fehler: code(err) }));
    }
    if (`${await realpath(dir)}${sep}`.startsWith(`${vaultReal}${sep}`)) throw new SnapshotError(t("Der Sicherungsordner darf nicht im Wiki liegen."));
    // Reste einer abgebrochenen Sicherung
    for (const n of await readdir(dir)) if (n.startsWith(PART)) await rm(join(dir, n), { recursive: true, force: true });

    const cur = await walk(this.vault);
    // Schutz: ein plötzlich leeres Wiki (nicht eingehängt, versehentlich geleert) verdrängt keine guten Sicherungen
    if (cur.files.size === 0) throw new SnapshotError(t("Das Wiki ist leer, es wurde nichts gesichert."));
    const prev = (await this.list())[0];
    const prevDir = prev ? join(dir, prev.id, "inhalt") : null;
    const old: Tree = prevDir ? (await walk(prevDir)).files : new Map();
    const fresh = [...cur.files].filter(([p, e]) => !(old.has(p) && same(e, old.get(p)!)));
    const checked = () => writeFile(join(dir, "geprueft.txt"), String(now.getTime()), { mode: 0o600 });
    if (reason === "auto" && prev && fresh.length === 0 && old.size === cur.files.size) {
      await checked();
      return null;
    }
    const newBytes = fresh.reduce((n, [, e]) => n + e.size, 0);
    const fs = await statfs(dir);
    if (fs.bavail * fs.bsize < newBytes + RESERVE) throw new SnapshotError(t("Zu wenig Speicherplatz für die Wiki-Sicherung: {n} MB nötig.", { n: Math.ceil((newBytes + RESERVE) / 1024 ** 2) }));

    const id = this.freeId(now);
    const part = join(dir, `${PART}${id}`);
    const to = join(part, "inhalt");
    try {
      await mkdir(to, { recursive: true, mode: 0o700 });
      for (const d of cur.dirs) await mkdir(join(to, d), { mode: 0o700 });
      const changed = new Set(fresh.map(([p]) => p));
      let copied = 0;
      await each(cur.files, async ([p, e]) => {
        if (prevDir && !changed.has(p) && e.type === "file") {
          try {
            return await link(join(prevDir, p), join(to, p));
          } catch (err) {
            if (!["EPERM", "ENOTSUP", "EOPNOTSUPP", "EMLINK", "EXDEV", "ENOSYS", "EINVAL"].includes(code(err))) throw err;
          }
        }
        try {
          await copyEntry(join(this.vault, p), join(to, p), e);
          copied += e.size;
        } catch (err) {
          if (code(err) !== "ENOENT") throw err; // während der Sicherung gelöscht
          cur.files.delete(p);
        }
      });
      const bytes = [...cur.files.values()].reduce((n, e) => n + e.size, 0);
      const info: WikiSnapshotInfo = { id, createdAt: now.getTime(), reason, files: [...cur.files.keys()].filter((p) => !inGit(p)).length, bytes, newBytes: copied };
      await writeFile(join(part, "info.json"), `${JSON.stringify(info, null, 2)}\n`, { mode: 0o600 });
      await rename(part, join(dir, id));
      await checked();
      await this.prune(keep);
      return info;
    } catch (err) {
      await rm(part, { recursive: true, force: true });
      throw err;
    }
  }

  // Automatische bis zur eingestellten Zahl, Sicherheitskopien die letzten drei; von Hand angelegte bleiben
  private async prune(keep: number): Promise<void> {
    const all = await this.list();
    const drop = [...all.filter((s) => s.reason === "auto").slice(Math.max(1, keep)), ...all.filter((s) => s.reason === "vor-wiederherstellung").slice(KEEP_SAFETY)];
    for (const s of drop) if (!this.pinned.has(s.id)) await this.erase(s.id);
  }

  private async erase(id: string): Promise<void> {
    // erst umbenennen: ein Abbruch lässt so nie eine halbe Sicherung in der Liste stehen
    const gone = join(this.dir, `${PART}weg-${id}`);
    await rename(join(this.dir, id), gone);
    await rm(gone, { recursive: true, force: true });
  }

  remove(id: string): Promise<void> {
    return this.exclusive("backup", async () => {
      this.content(id);
      if (this.pinned.has(id)) throw new SnapshotError(t("Diese Sicherung wird gerade hochgeladen."));
      await this.erase(id);
    });
  }

  // Von einem anderen Ort geholte Sicherung einreihen: fill schreibt den Inhalt in den Ordner
  adopt(createdAt: number, bytes: number, fill: (dir: string) => Promise<void>): Promise<WikiSnapshotInfo> {
    return this.exclusive("restore", async () => {
      const dir = this.dir;
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const fs = await statfs(dir);
      if (fs.bavail * fs.bsize < bytes + RESERVE) throw new SnapshotError(t("Zu wenig Speicherplatz für die Wiki-Sicherung: {n} MB nötig.", { n: Math.ceil((bytes + RESERVE) / 1024 ** 2) }));
      const id = this.freeId(new Date(createdAt));
      const part = join(dir, `${PART}${id}`);
      const to = join(part, "inhalt");
      try {
        await mkdir(to, { recursive: true, mode: 0o700 });
        await fill(to);
        const { files } = await walk(to);
        if (files.size === 0) throw new SnapshotError(t("Die geholte Sicherung ist leer."));
        const size = [...files.values()].reduce((n, e) => n + e.size, 0);
        const info: WikiSnapshotInfo = { id, createdAt, reason: "geholt", files: [...files.keys()].filter((p) => !inGit(p)).length, bytes: size, newBytes: size };
        await writeFile(join(part, "info.json"), `${JSON.stringify(info, null, 2)}\n`, { mode: 0o600 });
        await rename(part, join(dir, id));
        return info;
      } catch (err) {
        await rm(part, { recursive: true, force: true });
        throw err;
      }
    });
  }

  private freeId(now: Date): string {
    const p2 = (n: number) => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}_${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
    let id = stamp;
    for (let i = 2; existsSync(join(this.dir, id)); i++) id = `${stamp}-${i}`;
    return id;
  }

  // Was ist heute anders als in der Sicherung? (ohne .git) A = fehlt heute, M = geändert, D = seither neu
  async compare(id: string): Promise<WikiSnapshotChange[]> {
    const from = this.content(id);
    const [then, now] = await Promise.all([walk(from, true), walk(this.vault, true)]);
    const out: WikiSnapshotChange[] = [];
    await each(then.files, async ([p, e]) => {
      const cur = now.files.get(p);
      if (!cur) out.push({ path: p, status: "fehlt" });
      else if (!same(e, cur) && !(await this.equal(join(from, p), join(this.vault, p), e, cur))) out.push({ path: p, status: "geaendert" });
    });
    for (const p of now.files.keys()) if (!then.files.has(p)) out.push({ path: p, status: "neu" });
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }

  // nur die Zeit verschieden: Inhalt entscheidet
  private async equal(a: string, b: string, ea: Entry, eb: Entry): Promise<boolean> {
    if (ea.type !== eb.type) return false;
    if (ea.type === "link") return (await readlink(a)) === (await readlink(b));
    return ea.size === eb.size && (await readFile(a)).equals(await readFile(b));
  }

  // Pfad einer Datei in der Sicherung; nur echte Dateien, kein .git, keine Umwege über Verknüpfungen
  async file(id: string, path: string): Promise<{ abs: string; rel: string; entry: Entry }> {
    const base = this.content(id);
    const abs = resolve(base, path);
    const rel = relative(base, abs).split(sep).join("/");
    const bad = () => new SnapshotError(t("Die Datei gibt es in dieser Sicherung nicht."));
    if (!rel || rel === ".." || rel.startsWith("../") || path.includes("\0") || inGit(rel)) throw bad();
    const st = await lstat(abs).catch(() => null);
    if (!st?.isFile() || (await realpath(abs)) !== join(await realpath(base), rel)) throw bad();
    return { abs, rel, entry: { type: "file", size: st.size, mtime: st.mtimeMs, mode: st.mode & 0o777 } };
  }

  // Einzelne Datei zurückholen (der heutige Stand bleibt über git bzw. die Sicherung davor erhalten)
  restoreFile(id: string, path: string, before: () => Promise<unknown>): Promise<void> {
    return this.exclusive("restore", async () => {
      const f = await this.file(id, path);
      await before();
      const to = join(this.vault, f.rel);
      const parent = dirname(to);
      // Verknüpfte Ordner im Wiki könnten aus ihm hinausführen: den ersten vorhandenen Ordner prüfen, dann erst anlegen
      let probe = parent;
      while (!existsSync(probe)) probe = dirname(probe);
      const root = await realpath(this.vault);
      const real = await realpath(probe);
      if (real !== root && !real.startsWith(root + sep)) throw new SnapshotError(t("Der Zielordner liegt außerhalb des Wikis."));
      await mkdir(parent, { recursive: true });
      await replaceEntry(f.abs, to, f.entry);
    });
  }

  // Ganzes Wiki auf den Stand der Sicherung bringen. Vorher entsteht eine Sicherheitskopie. withGit: auch .git
  // ersetzen (nur wenn es im Wiki fehlt oder kaputt ist, sonst bliebe der seitherige Verlauf auf der Strecke).
  restoreAll(id: string, keep: number, o: { withGit: boolean; after: () => Promise<unknown> }): Promise<{ restored: number; removed: number }> {
    return this.exclusive("restore", async () => {
      const from = this.content(id);
      const empty = !existsSync(this.vault) || (await readdir(this.vault)).length === 0;
      if (empty) await mkdir(this.vault, { recursive: true });
      else await this.make("vor-wiederherstellung", keep, new Date());
      const [then, now] = await Promise.all([walk(from, !o.withGit), walk(this.vault, !o.withGit)]);
      let removed = 0;
      for (const p of now.files.keys()) {
        if (then.files.has(p)) continue;
        await unlink(join(this.vault, p));
        removed++;
      }
      // tiefste zuerst; auch Ordner, wo jetzt eine Datei hinkommt
      const want = new Set(then.dirs);
      for (const d of now.dirs.reverse()) if (!want.has(d)) await rmdir(join(this.vault, d)).catch(() => {});
      for (const d of then.dirs) {
        const at = join(this.vault, d);
        const st = await lstat(at).catch(() => null);
        if (st && !st.isDirectory()) await unlink(at);
        await mkdir(at, { recursive: true });
      }
      let restored = 0;
      await each(then.files, async ([p, e]) => {
        const cur = now.files.get(p);
        if (cur && same(e, cur)) return;
        await replaceEntry(join(from, p), join(this.vault, p), e);
        restored++;
      });
      await o.after();
      return { restored, removed };
    });
  }

  tarSource(id: string): string {
    return this.content(id);
  }
}
