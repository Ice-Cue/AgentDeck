// Stammordner des Explorers und Pfadprüfung.
// Zugriff ist nur innerhalb eines Stammordners möglich: Jeder Pfad wird per
// realpath aufgelöst und muss danach noch im (ebenfalls aufgelösten) Stammordner
// liegen. Symlinks, die hinausführen, sind sichtbar, aber nicht benutzbar.
// Gesperrte Bereiche (private Schlüssel, Profil- und App-Daten) sind unsichtbar.
import { hostname } from "node:os";
import { t } from "../../../shared/src/i18n.ts";
import { createHash } from "node:crypto";
import { basename, extname, join } from "node:path";
import type { FileEntry, FileRoot } from "../../../shared/src/api.ts";
import { type FileTarget, TargetError } from "./target.ts";

export class FileAccessError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface RootDef {
  id: string;
  label: string;
  path: string; // wie konfiguriert
  kind: FileRoot["kind"];
  target: FileTarget;
  host?: string;
}

export interface RemoteRootSource {
  host: string;
  label: string;
  folders: string[];
}

export interface Resolved {
  root: RootDef;
  rootReal: string;
  abs: string; // aufgelöster Pfad (realpath), sofern vorhanden
  rel: string; // normalisierter Pfad relativ zum Stammordner ("" = Stammordner)
}

// Namen privater Schlüssel (die .pub-Dateien bleiben sichtbar)
const PRIVATE_KEY_NAME = /^(id_(rsa|dsa|ecdsa|ed25519)(_sk)?|.*\.ppk|.*\.key)$/i;
// Inhaltsprüfung: Kopf einer Datei mit privatem Schlüssel
const PRIVATE_KEY_CONTENT = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|PuTTY-User-Key-File-\d/;
// Kleine Dateien ohne oder mit typischer Schlüssel-Endung werden beim Auflisten geprüft
const SNIFF_EXT = new Set(["", ".pem", ".key", ".txt", ".priv", ".ppk", ".asc"]);
const SNIFF_MAX = 16 * 1024;

// So viel einer Datei wird vor dem Ausliefern nach einem privaten Schlüssel durchsucht. Nicht nur der Kopf:
// In PEM-Bündeln (Zertifikatskette + Schlüssel, z. B. für HAProxy) steht der Schlüssel oft erst nach mehreren KB.
export const KEY_SCAN_BYTES = 256 * 1024;

export function looksLikePrivateKey(head: Buffer): boolean {
  return PRIVATE_KEY_CONTENT.test(head.toString("latin1"));
}

function inside(path: string, dir: string): boolean {
  return path === dir || path.startsWith(dir.endsWith("/") ? dir : `${dir}/`);
}

// Zerlegt einen relativen Pfad aus dem Browser. Kein "..", keine leeren oder "."-Teile.
export function splitRel(rel: unknown): string[] {
  if (typeof rel !== "string" || rel.length > 4096 || rel.includes("\0")) throw new FileAccessError(400, t("Ungültiger Pfad."));
  const parts = rel.split("/").filter((p) => p !== "" && p !== ".");
  if (parts.some((p) => p === "..")) throw new FileAccessError(400, t("Ungültiger Pfad."));
  return parts;
}

export function validName(name: unknown): name is string {
  return typeof name === "string" && name.length > 0 && name.length <= 255 && !/[/\0]/.test(name) && name !== "." && name !== "..";
}

// Einfache Platzhalter: * und ? (nur im Namen, ohne Pfad)
export function globToRegExp(pattern: string): RegExp {
  const re = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${re}$`);
}

export class FileRoots {
  private readonly target: FileTarget;
  private readonly fixed: RootDef[];
  private readonly extra: () => string[];
  private readonly blocked: () => string[];
  private readonly home: string;
  private readonly remote: () => RemoteRootSource[];
  private readonly targetFor: (host: string, label: string) => FileTarget;

  constructor(opts: {
    target: FileTarget;
    vault: string;
    projects: string;
    home: string;
    extraRoots: () => string[];
    blockedDirs: () => string[];
    remote?: () => RemoteRootSource[];
    targetFor?: (host: string, label: string) => FileTarget;
  }) {
    this.remote = opts.remote ?? (() => []);
    this.targetFor = opts.targetFor ?? (() => opts.target);
    this.target = opts.target;
    this.home = opts.home;
    this.extra = opts.extraRoots;
    this.blocked = opts.blockedDirs;
    this.fixed = [
      { id: "wiki", label: "Wiki", path: opts.vault, kind: "wiki", target: opts.target },
      { id: "projekte", label: "Projekte", path: opts.projects, kind: "projects", target: opts.target },
    ];
  }

  all(warnings: string[] = []): RootDef[] {
    const out = [...this.fixed];
    for (const p of this.extra()) {
      const path = p.replace(/\/+$/, "") || "/";
      // weitere Stammordner nur im Home des App-Benutzers
      if (!inside(path, this.home) || path === this.home) {
        warnings.push(t("Weiterer Stammordner {pfad} liegt nicht unter {home}/ und wird nicht angezeigt.", { pfad: p, home: this.home }));
        continue;
      }
      if (out.some((r) => r.path === path)) continue;
      const id = `x-${createHash("sha1").update(path).digest("hex").slice(0, 10)}`;
      out.push({ id, label: basename(path), path, kind: "extra", target: this.target });
    }
    // Ordner auf SSH-Hosts (Panel „SSH-Hosts“, Feld „Ordner“)
    for (const h of this.remote()) {
      for (const folder of h.folders) {
        const path = folder === "~" || folder === "/" ? folder : folder.replace(/\/+$/, "");
        const id = `h-${createHash("sha1").update(`${h.host}:${path}`).digest("hex").slice(0, 10)}`;
        if (out.some((r) => r.id === id)) continue;
        out.push({ id, label: `${h.label} · ${basename(path) || path}`, path, kind: "remote", host: h.host, target: this.targetFor(h.host, h.label) });
      }
    }
    return out;
  }

  async list(): Promise<{ roots: FileRoot[]; warnings: string[] }> {
    const warnings: string[] = [];
    const roots: FileRoot[] = [];
    for (const r of this.all(warnings)) {
      let exists = false;
      // Entfernte Ordner nicht beim Auflisten verbinden (langsam/offline); geprüft wird beim Aufklappen
      if (r.target.kind === "local") {
        try {
          const real = await r.target.realpath(r.path);
          exists = (await r.target.stat(real)).type === "dir" && !this.isBlocked(real, r.target);
        } catch {
          /* fehlt */
        }
      } else exists = true;
      roots.push({
        id: r.id,
        // feste Stammordner in der Sprache der Anfrage („Projekte“ → „Projects“)
        label: r.kind === "projects" || r.kind === "wiki" ? t(r.label) : r.label,
        path: r.path,
        kind: r.kind,
        highlight: r.kind === "wiki" || r.kind === "projects",
        target: { id: r.target.id, kind: r.target.kind, label: r.target.kind === "local" ? t("Lokal ({rechner})", { rechner: hostname() }) : r.target.label },
        exists,
        ...(r.host ? { host: r.host } : {}),
      });
    }
    return { roots, warnings };
  }

  get(id: unknown): RootDef {
    const r = this.all().find((x) => x.id === id);
    if (!r) throw new FileAccessError(404, t("Stammordner nicht gefunden."));
    return r;
  }

  isBlocked(real: string, target: FileTarget = this.target): boolean {
    // Auf Hosts: jeder .ssh-Ordner (Schlüssel, authorized_keys) ist gesperrt
    if (target.kind !== "local") {
      if (real.split("/").includes(".ssh")) return true;
    } else if (this.blocked().some((b) => inside(real, b))) return true;
    return PRIVATE_KEY_NAME.test(basename(real)) && !real.endsWith(".pub");
  }

  private async rootReal(root: RootDef): Promise<string> {
    let real: string;
    try {
      real = await root.target.realpath(root.path);
    } catch {
      throw new FileAccessError(404, t("Der Stammordner {pfad} existiert nicht.", { pfad: root.path }));
    }
    // Weitere Stammordner: auch der echte Pfad muss im Home liegen (ein Symlink ~/x → / wäre sonst ganz /)
    if (root.kind === "extra") {
      const home = await this.target.realpath(this.home).catch(() => this.home);
      if (!inside(real, home) || real === home) throw new FileAccessError(403, t("Der Stammordner {pfad} führt aus {home}/ hinaus.", { pfad: root.path, home: this.home }));
    }
    return real;
  }

  // Löst einen vorhandenen Pfad auf und prüft, ob er erlaubt ist.
  async resolve(rootId: unknown, rel: unknown): Promise<Resolved> {
    const root = this.get(rootId);
    const parts = splitRel(rel);
    const rootReal = await this.rootReal(root);
    let abs: string;
    try {
      abs = await root.target.realpath(join(rootReal, ...parts));
    } catch {
      throw new FileAccessError(404, t("Nicht gefunden."));
    }
    if (!inside(abs, rootReal)) throw new FileAccessError(403, t("Der Pfad führt aus dem Stammordner hinaus."));
    if (this.isBlocked(abs, root.target)) throw new FileAccessError(403, t("Dieser Bereich ist gesperrt."));
    return { root, rootReal, abs, rel: parts.join("/") };
  }

  // Ziel für eine neue Datei: der Ordner muss erlaubt sein, der Name gültig.
  async resolveNew(rootId: unknown, dirRel: unknown, name: unknown): Promise<Resolved> {
    if (!validName(name)) throw new FileAccessError(400, t("Ungültiger Dateiname."));
    const dir = await this.resolve(rootId, dirRel);
    if ((await dir.root.target.stat(dir.abs)).type !== "dir") throw new FileAccessError(400, t("Das Ziel ist kein Ordner."));
    const abs = join(dir.abs, name);
    if (this.isBlocked(abs, dir.root.target)) throw new FileAccessError(403, t("Dieser Name ist gesperrt."));
    // Vorhandener Symlink an dieser Stelle: nur, wenn er im Stammordner bleibt
    try {
      const st = await dir.root.target.lstat(abs);
      if (st.type === "symlink") {
        const real = await dir.root.target.realpath(abs).catch(() => null);
        if (!real || !inside(real, dir.rootReal) || this.isBlocked(real, dir.root.target)) throw new FileAccessError(403, t("Ein Verweis an dieser Stelle führt aus dem Stammordner hinaus."));
      } else if (st.type !== "file") {
        throw new FileAccessError(409, t("An dieser Stelle liegt ein Ordner."));
      }
    } catch (err) {
      if (err instanceof FileAccessError) throw err;
    }
    return { root: dir.root, rootReal: dir.rootReal, abs, rel: dir.rel ? `${dir.rel}/${name}` : name };
  }

  // Prüft eine Datei vor dem Lesen auf privaten Schlüssel (Inhaltsprüfung).
  async assertReadable(r: Resolved): Promise<void> {
    const head = await r.root.target.readHead(r.abs, KEY_SCAN_BYTES).catch(() => Buffer.alloc(0));
    if (looksLikePrivateKey(head)) throw new FileAccessError(403, t("Die Datei enthält einen privaten Schlüssel und ist gesperrt."));
  }

  async listDir(r: Resolved, opts: { hidden: RegExp[]; maxEntries: number }): Promise<{ entries: FileEntry[]; truncated: boolean; total: number }> {
    const t = r.root.target;
    const raw = await t.readdir(r.abs);
    const entries: FileEntry[] = [];
    for (const e of raw) {
      const abs = join(r.abs, e.name);
      if (this.isBlocked(abs, t)) continue;
      const entry: FileEntry = { name: e.name, type: e.type, size: e.size, mtime: e.mtime, ignored: opts.hidden.some((re) => re.test(e.name)) };
      if (e.type === "symlink") {
        try {
          const real = await t.realpath(abs);
          if (!inside(real, r.rootReal) || this.isBlocked(real, t)) entry.outside = true;
          else {
            const st = await t.stat(real);
            entry.linkType = st.type;
            entry.size = st.size;
          }
        } catch {
          entry.broken = true;
        }
      }
      const kind = e.type === "symlink" ? entry.linkType : e.type;
      if (kind === "file" && entry.size <= SNIFF_MAX && SNIFF_EXT.has(extname(e.name).toLowerCase())) {
        // SNIFF_MAX (16 KB) ist kleiner als KEY_SCAN_BYTES: die ganze Datei prüfen
        const head = await t.readHead(abs, SNIFF_MAX).catch(() => Buffer.alloc(0));
        if (looksLikePrivateKey(head)) continue;
      }
      if (kind === "dir" && !entry.outside) {
        entry.git = await t.lstat(join(abs, ".git")).then(
          () => true,
          () => false,
        );
      }
      entries.push(entry);
    }
    entries.sort((a, b) => {
      const da = (a.type === "dir" || a.linkType === "dir") ? 0 : 1;
      const db = (b.type === "dir" || b.linkType === "dir") ? 0 : 1;
      return da - db || a.name.localeCompare(b.name, "de", { numeric: true, sensitivity: "base" });
    });
    const total = entries.length;
    return { entries: entries.slice(0, opts.maxEntries), truncated: total > opts.maxEntries, total };
  }

  isTargetError(err: unknown): err is TargetError {
    return err instanceof TargetError;
  }
}
