// Gemeinsame Schnittstelle „Ziel“ für Explorer, Vorschau, Editor und Upload.
// Heute gibt es nur das lokale Ziel; in Phase 14 kommt SSH (SFTP) mit derselben
// Schnittstelle dazu, damit die Routen nicht doppelt geschrieben werden müssen.
// Alle Pfade sind absolute POSIX-Pfade auf dem Ziel. Die Prüfung, ob ein Pfad
// erlaubt ist, macht roots.ts, nicht das Ziel.
import { t } from "../../../shared/src/i18n.ts";
import { randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { chmod, link, lstat, mkdir, open, readdir, realpath, rename, rmdir, stat, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export type EntryType = "file" | "dir" | "symlink" | "other";

export interface TargetEntry {
  name: string;
  type: EntryType;
  size: number;
  mtime: number;
}

export interface TargetStat {
  type: EntryType;
  size: number;
  mtime: number;
  mode: number;
}

export class TargetError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface FileTarget {
  readonly id: string;
  readonly kind: "local" | "ssh";
  readonly label: string;
  realpath(path: string): Promise<string>;
  stat(path: string): Promise<TargetStat>; // folgt Symlinks
  lstat(path: string): Promise<TargetStat>;
  readdir(path: string): Promise<TargetEntry[]>; // Einträge ohne Symlink-Auflösung
  readHead(path: string, bytes: number): Promise<Buffer>;
  // maxBytes: höchstens so viele Bytes (passend zum angekündigten Content-Length, auch wenn die Datei wächst)
  // start: erst ab diesem Byte (Teilbereiche beim Spulen in Videos)
  readStream(path: string, maxBytes?: number, start?: number): Readable;
  // Schreibt den Datenstrom atomar nach path. Ohne overwrite schlägt es fehl,
  // wenn die Datei schon existiert (code EEXIST). maxBytes bricht zu große Uploads ab (code ETOOBIG).
  writeAtomic(path: string, data: Readable, opts: { overwrite: boolean; maxBytes: number }): Promise<number>;
  // Ordner anlegen (recursive: fehlende Eltern mit; sonst EEXIST, wenn vorhanden)
  mkdir(path: string, opts?: { recursive?: boolean }): Promise<void>;
  // Umbenennen/Verschieben ohne Überschreiben (Ziel darf nicht existieren)
  rename(from: string, to: string): Promise<void>;
  // Leeren Ordner entfernen (schlägt fehl, wenn er nicht leer ist)
  rmdirEmpty(path: string): Promise<void>;
  // Einzelne Datei löschen (nur für eigene Hilfsdateien wie den Papierkorb-Merkzettel)
  removeFile(path: string): Promise<void>;
}

function typeOf(st: { isFile(): boolean; isDirectory(): boolean; isSymbolicLink(): boolean }): EntryType {
  if (st.isSymbolicLink()) return "symlink";
  if (st.isDirectory()) return "dir";
  if (st.isFile()) return "file";
  return "other";
}

export class LocalTarget implements FileTarget {
  readonly id = "local";
  readonly kind = "local" as const;
  readonly label: string;

  constructor(hostname: string) {
    this.label = `Lokal (${hostname})`;
  }

  realpath(path: string): Promise<string> {
    return realpath(path);
  }

  async stat(path: string): Promise<TargetStat> {
    const st = await stat(path);
    return { type: typeOf(st), size: st.size, mtime: st.mtimeMs, mode: st.mode };
  }

  async lstat(path: string): Promise<TargetStat> {
    const st = await lstat(path);
    return { type: typeOf(st), size: st.size, mtime: st.mtimeMs, mode: st.mode };
  }

  async readdir(path: string): Promise<TargetEntry[]> {
    const names = await readdir(path);
    const out: TargetEntry[] = [];
    for (const name of names) {
      try {
        const st = await lstat(join(path, name));
        out.push({ name, type: typeOf(st), size: st.size, mtime: st.mtimeMs });
      } catch {
        /* zwischendurch gelöscht */
      }
    }
    return out;
  }

  async readHead(path: string, bytes: number): Promise<Buffer> {
    const fh = await open(path, "r");
    try {
      const buf = Buffer.alloc(bytes);
      const { bytesRead } = await fh.read(buf, 0, bytes, 0);
      return buf.subarray(0, bytesRead);
    } finally {
      await fh.close();
    }
  }

  readStream(path: string, maxBytes?: number, start = 0): Readable {
    return createReadStream(path, maxBytes !== undefined ? { start, end: Math.max(start, start + maxBytes - 1) } : { start });
  }

  async mkdir(path: string, opts: { recursive?: boolean } = {}): Promise<void> {
    await mkdir(path, { mode: 0o755, recursive: opts.recursive ?? false });
  }

  async rmdirEmpty(path: string): Promise<void> {
    await rmdir(path);
  }

  async removeFile(path: string): Promise<void> {
    await unlink(path);
  }

  // Nie überschreiben, auch nicht bei gleichzeitigen Aktionen: Erst prüfen, dann rename() hätte eine Lücke,
  // und rename ersetzt vorhandene Dateien und leere Ordner still. Dateien: link() schlägt atomar mit EEXIST
  // fehl, danach das Original entfernen. Ordner: leeren Platzhalter exklusiv anlegen, rename ersetzt nur ihn.
  async rename(from: string, to: string): Promise<void> {
    const taken = () => new TargetError("EEXIST", t("Der Name ist schon vergeben."));
    const isDir = (await lstat(from)).isDirectory();
    if (!isDir) {
      try {
        await link(from, to);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === "EEXIST") throw taken();
        // anderes Dateisystem oder keine Hardlinks: wie früher (prüfen, dann umbenennen)
        if (code !== "EXDEV" && code !== "EPERM" && code !== "ENOTSUP") throw err;
        if (await lstat(to).then(() => true, () => false)) throw taken();
        await rename(from, to);
        return;
      }
      await unlink(from);
      return;
    }
    try {
      await mkdir(to);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") throw taken();
      throw err;
    }
    try {
      await rename(from, to);
    } catch (err) {
      await rmdir(to).catch(() => {});
      throw err;
    }
  }

  async writeAtomic(path: string, data: Readable, opts: { overwrite: boolean; maxBytes: number }): Promise<number> {
    const tmp = join(dirname(path), `.${basename(path)}.upload-${randomBytes(4).toString("hex")}`);
    let size = 0;
    let previousMode: number | null = null;
    try {
      previousMode = (await stat(path)).mode & 0o777;
      if (!opts.overwrite) throw new TargetError("EEXIST", t("Die Datei existiert bereits."));
    } catch (err) {
      if (err instanceof TargetError) throw err;
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    try {
      const out = createWriteStream(tmp, { flags: "wx", mode: 0o644 });
      await pipeline(
        data,
        async function* (source: AsyncIterable<Buffer>) {
          for await (const chunk of source) {
            size += chunk.length;
            if (size > opts.maxBytes) throw new TargetError("ETOOBIG", t("Die Datei ist zu groß."));
            yield chunk;
          }
        },
        out,
      );
      if (opts.overwrite) {
        if (previousMode !== null) await chmod(tmp, previousMode);
        await rename(tmp, path);
      } else {
        // link schlägt fehl, wenn inzwischen jemand die Datei angelegt hat: nie still überschreiben
        try {
          await link(tmp, path);
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code === "EEXIST") throw new TargetError("EEXIST", t("Die Datei existiert bereits."));
          throw err;
        }
        await unlink(tmp);
      }
      return size;
    } catch (err) {
      await unlink(tmp).catch(() => {});
      throw err;
    }
  }
}
