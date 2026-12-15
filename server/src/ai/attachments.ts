// Bilder, PDF-Dokumente und Archive für KI-Sitzungen: Prüfung per Magic Bytes, Ablage im versteckten
// Anhang-Ordner des Arbeitsordners, serverseitig erzeugte Dateinamen.
import { execFile } from "node:child_process";
import { appendFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ARCHIVE_EXTS, type ArchiveExt, archiveExt } from "../../../shared/src/attachments.ts";
import { t } from "../../../shared/src/i18n.ts";

export class AttachmentError extends Error {}

const TYPES = [
  { ext: "png", mime: "image/png", test: (b: Buffer) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: "jpg", mime: "image/jpeg", test: (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "gif", mime: "image/gif", test: (b: Buffer) => b.length > 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString("latin1")) },
  { ext: "webp", mime: "image/webp", test: (b: Buffer) => b.length > 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
];

export function detectImage(buf: Buffer): { ext: string; mime: string } | null {
  const t = TYPES.find((x) => x.test(buf));
  return t ? { ext: t.ext, mime: t.mime } : null;
}

export function mimeForName(name: string): string | null {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  // beliebige Dateien („datei-…“): nur als Download ausliefern
  if (name.startsWith("datei-")) return "application/octet-stream";
  return TYPES.find((t) => t.ext === ext)?.mime ?? (archiveExt(name) ? "application/octet-stream" : null);
}

// PDF: beginnt mit „%PDF-“ (manche Erzeuger setzen davor ein paar Bytes, daher die ersten 1024 prüfen)
export function detectPdf(buf: Buffer): boolean {
  return buf.subarray(0, 1024).includes(Buffer.from("%PDF-", "latin1"));
}

// Archive: Endung kommt vom Dateinamen, die Magic Bytes müssen dazu passen.
const ascii = (b: Buffer, at: number, s: string) => b.length >= at + s.length && b.subarray(at, at + s.length).toString("latin1") === s;
const bytes = (b: Buffer, sig: number[]) => b.length >= sig.length && sig.every((x, i) => b[i] === x);
const GZ = (b: Buffer) => bytes(b, [0x1f, 0x8b]);
const BZ2 = (b: Buffer) => ascii(b, 0, "BZh");
const XZ = (b: Buffer) => bytes(b, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00]);
const ZST = (b: Buffer) => bytes(b, [0x28, 0xb5, 0x2f, 0xfd]);
const ARCHIVE_TEST: Record<ArchiveExt, (b: Buffer) => boolean> = {
  zip: (b) => ascii(b, 0, "PK\x03\x04") || ascii(b, 0, "PK\x05\x06") || ascii(b, 0, "PK\x07\x08"),
  rar: (b) => ascii(b, 0, "Rar!\x1a\x07"),
  "7z": (b) => bytes(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]),
  gz: GZ,
  tgz: GZ,
  "tar.gz": GZ,
  bz2: BZ2,
  tbz2: BZ2,
  "tar.bz2": BZ2,
  xz: XZ,
  txz: XZ,
  "tar.xz": XZ,
  zst: ZST,
  "tar.zst": ZST,
  tar: (b) => ascii(b, 257, "ustar"),
  zim: (b) => bytes(b, [0x5a, 0x49, 0x4d, 0x04]),
};

export function detectArchive(buf: Buffer, originalName: string): ArchiveExt | null {
  const ext = archiveExt(originalName);
  return ext && ARCHIVE_TEST[ext](buf) ? ext : null;
}

const ARCHIVE_EXT_RE = ARCHIVE_EXTS.map((e) => e.replace(".", "\\.")).join("|");
const NAME_RE = new RegExp(
  String.raw`^(?:(?:bild|screenshot)-\d{4}-\d{2}-\d{2}-\d{6}-\d{2}\.(?:png|jpg|gif|webp)|datei-\d{4}-\d{2}-\d{2}-\d{6}-\d{2}(?:-[A-Za-z0-9_-]{1,60})?(?:\.[A-Za-z0-9]{1,10})?|dokument-\d{4}-\d{2}-\d{2}-\d{6}-\d{2}(?:-[A-Za-z0-9_-]{1,60})?\.pdf|archiv-\d{4}-\d{2}-\d{2}-\d{6}-\d{2}(?:-[A-Za-z0-9_-]{1,60})?\.(?:${ARCHIVE_EXT_RE}))$`,
);
export function validFolderName(name: string): boolean {
  return /^\.?[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}$/.test(name) && name !== "." && name !== "..";
}

function folder(cwd: string, folderName: string): string {
  if (!validFolderName(folderName)) throw new AttachmentError(t("Ungültiger Name für den Anhang-Ordner."));
  return join(cwd, folderName);
}

function pad(n: number, w = 2): string {
  return String(n).padStart(w, "0");
}

export interface SavedAttachment {
  name: string;
  relPath: string; // relativ zum Arbeitsordner
  size: number;
  mime: string;
}

// Lesbarer Rest des Originalnamens (ohne Endung), nur sichere Zeichen.
function safeBase(originalName: string, ext: string): string {
  const base = originalName.replace(/^.*[\\/]/, "").slice(0, -(ext.length + 1));
  return base
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

export function saveAttachment(cwd: string, folderName: string, data: Buffer, kind: "bild" | "screenshot", originalName = ""): SavedAttachment {
  const image = detectImage(data);
  const archive = image ? null : detectArchive(data, originalName);
  const pdf = !image && !archive && detectPdf(data);
  // Archiv- oder PDF-Endung mit falschem Inhalt: ablehnen (sonst stünde z. B. eine getarnte Datei als .zip da)
  if (!image && !archive && !pdf && archiveExt(originalName)) throw new AttachmentError(t("Der Inhalt passt nicht zur Dateiendung (kein gültiges Archiv)."));
  if (!image && !archive && !pdf && originalName.toLowerCase().endsWith(".pdf")) throw new AttachmentError(t("Der Inhalt passt nicht zur Dateiendung (kein gültiges PDF)."));
  // alles andere: als beliebige Datei („datei-…“) mit bereinigtem Namen und Endung
  const other = !image && !archive && !pdf;
  const otherExt = other ? (/\.([A-Za-z0-9]{1,10})$/.exec(originalName.replace(/^.*[\\/]/, ""))?.[1]?.toLowerCase() ?? "") : "";
  const dir = folder(cwd, folderName);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const d = new Date();
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const base = archive
    ? safeBase(originalName, archive)
    : pdf && originalName.toLowerCase().endsWith(".pdf")
      ? safeBase(originalName, "pdf")
      : other
        ? otherExt
          ? safeBase(originalName, otherExt)
          : safeBase(`${originalName}.x`, "x")
        : "";
  for (let n = 1; n < 100; n++) {
    const name = archive
      ? `archiv-${stamp}-${pad(n)}${base ? `-${base}` : ""}.${archive}`
      : pdf
        ? `dokument-${stamp}-${pad(n)}${base ? `-${base}` : ""}.pdf`
        : other
          ? `datei-${stamp}-${pad(n)}${base ? `-${base}` : ""}${otherExt ? `.${otherExt}` : ""}`
          : `${kind}-${stamp}-${pad(n)}.${image!.ext}`;
    try {
      writeFileSync(join(dir, name), data, { mode: 0o600, flag: "wx" });
      return { name, relPath: `${folderName}/${name}`, size: data.length, mime: image ? image.mime : pdf ? "application/pdf" : "application/octet-stream" };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    }
  }
  throw new AttachmentError(t("Zu viele Anhänge in derselben Sekunde."));
}

export function listAttachments(cwd: string, folderName: string): { name: string; size: number; mtime: number }[] {
  const dir = folder(cwd, folderName);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => NAME_RE.test(n))
    .map((name) => {
      const st = statSync(join(dir, name));
      return { name, size: st.size, mtime: st.mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);
}

export function readAttachment(cwd: string, folderName: string, name: string): { data: Buffer; mime: string } {
  if (!NAME_RE.test(name)) throw new AttachmentError(t("Ungültiger Dateiname."));
  const mime = mimeForName(name);
  if (!mime) throw new AttachmentError(t("Unbekannter Dateityp."));
  // keinem Symlink folgen (Ordner oder Datei, z. B. aus einem git-Repo auf ~/.ssh/id_ed25519)
  const dir = folder(cwd, folderName);
  const file = join(dir, name);
  if (!lstatSync(dir).isDirectory() || !lstatSync(file).isFile()) throw new AttachmentError(t("Anhang nicht gefunden."));
  return { data: readFileSync(file), mime };
}

export function deleteAttachment(cwd: string, folderName: string, name: string): void {
  if (!NAME_RE.test(name)) throw new AttachmentError(t("Ungültiger Dateiname."));
  rmSync(join(folder(cwd, folderName), name), { force: true });
}

// Löscht Anhänge, die älter als maxAgeDays sind. Gibt die Anzahl zurück.
export function cleanupAttachments(cwd: string, folderName: string, maxAgeDays: number): number {
  if (maxAgeDays <= 0) return 0;
  const limit = Date.now() - maxAgeDays * 86_400_000;
  let n = 0;
  for (const a of listAttachments(cwd, folderName)) {
    if (a.mtime < limit) {
      deleteAttachment(cwd, folderName, a.name);
      n++;
    }
  }
  return n;
}

function git(cwd: string, args: string[]): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    execFile("git", ["-C", cwd, ...args], { timeout: 10_000 }, (err, stdout) => resolve({ ok: !err, out: stdout.trim() }));
  });
}

// Liegt der Ordner in einem git-Projekt, ohne dass der Anhang-Ordner ignoriert wird?
export async function gitignoreStatus(cwd: string, folderName: string): Promise<{ repoRoot: string; line: string } | null> {
  const root = await git(cwd, ["rev-parse", "--show-toplevel"]);
  if (!root.ok || !root.out) return null;
  const ignored = await git(cwd, ["check-ignore", "-q", `${folderName}/probe.png`]);
  if (ignored.ok) return null;
  return { repoRoot: root.out, line: `${folderName}/` };
}

export function appendGitignore(repoRoot: string, line: string): void {
  const file = join(repoRoot, ".gitignore");
  const current = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (current.split(/\r?\n/).includes(line)) return;
  appendFileSync(file, `${current && !current.endsWith("\n") ? "\n" : ""}${line}\n`);
}

export async function gitDirtyCount(cwd: string): Promise<number | null> {
  const st = await git(cwd, ["status", "--porcelain"]);
  if (!st.ok) return null;
  return st.out ? st.out.split("\n").length : 0;
}
