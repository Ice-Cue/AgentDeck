// API für Explorer, Vorschau, Editor, Galerie und Änderungsansicht.
// Jeder Zugriff geht über FileRoots (Stammordner, realpath, Sperren) und die
// Schnittstelle „Ziel“ (heute lokal, später SSH).
import { t } from "../../shared/src/i18n.ts";
import { execFile } from "node:child_process";
import { stat as fsStat } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { basename, dirname, extname, join, relative } from "node:path";
import { Readable } from "node:stream";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { type FileContent, type FileListResponse, type GalleryImage, type GalleryImagesResponse, SaveFileRequest, type SaveFileResponse } from "../../shared/src/api.ts";
import { mediaMime } from "../../shared/src/media.ts";
import { FIXED, resolveSetting } from "../../shared/src/settings.ts";
import type { SearchResponse } from "../../shared/src/wiki.ts";
import { detectImage } from "./ai/attachments.ts";
import type { ConfigStore } from "./config-store.ts";
import { editorConfigFor } from "./files/editorconfig.ts";
import { gitInfoMany } from "./files/git.ts";
import { readPngMeta } from "./files/pngmeta.ts";
import { parseRange } from "./files/range.ts";
import { FileAccessError, type FileRoots, globToRegExp, looksLikePrivateKey, type Resolved, validName } from "./files/roots.ts";
import { TargetError, type TargetStat } from "./files/target.ts";

const MB = 1024 * 1024;
const HARD_TEXT_LIMIT = 20 * MB;
const IMAGE_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
};
// Eigene CSP für ausgelieferte Dateien: nichts ausführen (auch nicht in SVG)
const RAW_CSP = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox";

type Q = { root?: string; path?: string };

// Galerie: Endungen wie IMAGE_EXTS im Browser
const GALLERY_EXTS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp", "ico"];
const GALLERY_EXT = new RegExp(`\\.(${GALLERY_EXTS.join("|")})$`, "i");
const GALLERY_SCAN_MAX = 20_000; // höchstens so viele Treffer werden angesehen
const GALLERY_MAX = 3_000; // höchstens so viele Bilder gehen an die Galerie

function run(cmd: string, args: string[], cwd: string, maxBuffer = 4 * MB): Promise<{ ok: boolean; code: number | null; out: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: 15_000, maxBuffer }, (err, stdout) =>
      resolve({ ok: !err, code: err ? ((err as { code?: number }).code ?? null) : 0, out: String(stdout) }),
    );
  });
}

// Datei ausliefern, bei „Range“ nur den verlangten Teil (Spulen in Videos).
// If-Range: hat sich die Datei seitdem geändert, kommt sie wieder ganz.
function sendFile(req: FastifyRequest, reply: FastifyReply, r: Resolved, st: TargetStat): FastifyReply {
  const modified = new Date(st.mtime).toUTCString();
  const ifRange = req.headers["if-range"];
  const range = ifRange && ifRange !== modified ? null : parseRange(req.headers.range, st.size);
  reply.header("Accept-Ranges", "bytes");
  reply.header("Last-Modified", modified);
  if (range === "invalid") {
    reply.removeHeader("Content-Disposition");
    return reply.code(416).header("Content-Range", `bytes */${st.size}`).type("text/plain; charset=utf-8").send("");
  }
  if (range) {
    reply.code(206).header("Content-Range", `bytes ${range.start}-${range.start + range.length - 1}/${st.size}`);
    reply.header("Content-Length", String(range.length));
    return reply.send(r.root.target.readStream(r.abs, range.length, range.start));
  }
  reply.header("Content-Length", String(st.size));
  return reply.send(r.root.target.readStream(r.abs, st.size));
}

function sha256(buf: Buffer | string): string {
  return createHash("sha256").update(buf).digest("hex");
}

function inside(rel: string, dir: string): boolean {
  return !dir || rel === dir || rel.startsWith(`${dir}/`);
}

// Merkzettel im Zeitstempel-Ordner des Papierkorbs: {"path": "<ursprünglicher Pfad>"}
const TRASH_NOTE = ".agentdeck-papierkorb.json";

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// Rust-Regex (rg): Sonderzeichen maskieren
function rgEscape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\#&~-]/g, "\\$&");
}

// Papierkorb-Ordner muss ein echter Ordner sein: Als Symlink (z. B. aus einem git-Repo oder auf einem Host)
// verschöbe „In den Papierkorb“ Dateien aus dem Stammordner hinaus, und die Liste zeigte fremde Namen
async function assertRealDir(target: { lstat(p: string): Promise<{ type: string }> }, abs: string): Promise<void> {
  if ((await target.lstat(abs)).type !== "dir") throw new FileAccessError(403, t("Der Papierkorb-Ordner ist kein echter Ordner (Verknüpfung?)."));
}

export function registerFileRoutes(
  app: FastifyInstance,
  deps: { roots: FileRoots; store: ConfigStore; onSaved?: (absPath: string) => void },
): { dropViews: (match: (session: string) => boolean) => void } {
  const { roots, store } = deps;
  const setting = <T,>(key: string) => resolveSetting(key, { global: store.getGlobalSettings() }).value as T;
  const hiddenPatterns = () => setting<string[]>("files.hiddenPatterns").map(globToRegExp);
  const trashName = () => {
    const n = setting<string>("editor.trashFolder");
    return validName(n) ? n : ".deck-papierkorb";
  };

  const fail = (reply: FastifyReply, err: unknown) => {
    if (err instanceof FileAccessError) return reply.code(err.status).send({ error: err.message });
    if (err instanceof TargetError) {
      const status = err.code === "EEXIST" ? 409 : err.code === "ETOOBIG" ? 413 : 400;
      return reply.code(status).send({ error: err.message, ...(err.code === "EEXIST" ? { exists: true } : {}) });
    }
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return reply.code(404).send({ error: t("Nicht gefunden.") });
    if (code === "EACCES" || code === "EPERM") return reply.code(403).send({ error: t("Keine Berechtigung (Dateirechte).") });
    if (code === "ENOTDIR") return reply.code(400).send({ error: t("Kein Ordner.") });
    if (code === "EXDEV") return reply.code(400).send({ error: t("Verschieben über Laufwerksgrenzen ist nicht möglich.") });
    throw err;
  };

  // rg und git laufen nur auf der VM, nicht über SFTP
  const localOnly = (r: Resolved, message: () => string) => {
    if (r.root.target.kind !== "local") throw new FileAccessError(400, message());
  };

  const ensureFile = async (r: Resolved) => {
    const st = await r.root.target.stat(r.abs);
    if (st.type !== "file") throw new FileAccessError(400, t("Das ist keine Datei."));
    return st;
  };

  // ---------- Stammordner und Ordnerinhalt ----------
  app.get("/api/files/roots", async () => roots.list());

  app.get<{ Querystring: Q }>("/api/files/list", async (req, reply): Promise<FileListResponse | undefined> => {
    try {
      const r = await roots.resolve(req.query.root, req.query.path ?? "");
      const st = await r.root.target.stat(r.abs);
      if (st.type !== "dir") throw new FileAccessError(400, t("Das ist kein Ordner."));
      const res = await roots.listDir(r, { hidden: hiddenPatterns(), maxEntries: setting<number>("files.listMaxEntries") });
      const git = await r.root.target.lstat(join(r.abs, ".git")).then(
        () => true,
        () => false,
      );
      return { root: r.root.id, path: r.rel, ...res, watchable: r.root.target.kind === "local" && res.total <= FIXED.watchMaxEntries, git };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // git-Stand mehrerer Projekte auf einmal
  app.post("/api/files/git", async (req, reply) => {
    const body = req.body as { root?: unknown; paths?: unknown };
    if (!Array.isArray(body?.paths) || body.paths.length > 200) return reply.code(400).send({ error: t("Ungültige Angaben.") });
    const resolved: (Resolved | null)[] = [];
    for (const p of body.paths) resolved.push(await roots.resolve(body.root, p).then((r) => (r.root.target.kind === "local" ? r : null), () => null));
    const infos = await gitInfoMany(resolved.map((r) => r?.abs ?? "/nonexistent"));
    const results: Record<string, unknown> = {};
    body.paths.forEach((p, i) => {
      results[String(p)] = resolved[i] ? infos[i] : null;
    });
    return { results };
  });

  // ---------- Herunterladen / Bild anzeigen ----------
  app.get<{ Querystring: Q & { download?: string } }>("/api/files/raw", async (req, reply) => {
    try {
      const r = await roots.resolve(req.query.root, req.query.path);
      const st = await ensureFile(r);
      await roots.assertReadable(r);
      const name = basename(r.abs);
      const media = mediaMime(extname(name));
      let mime = media ?? IMAGE_EXT[extname(name).toLowerCase()];
      if (mime && !media && mime !== "image/svg+xml") {
        const head = await r.root.target.readHead(r.abs, 16);
        mime = detectImage(head)?.mime ?? (mime === "image/avif" || mime === "image/bmp" || mime === "image/x-icon" ? mime : undefined);
      }
      const download = req.query.download === "1" || !mime;
      reply.header("Content-Security-Policy", RAW_CSP);
      reply.header("Cache-Control", "private, no-cache");
      reply.header(
        "Content-Disposition",
        `${download ? "attachment" : "inline"}; filename="${name.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      );
      reply.type(download ? "application/octet-stream" : mime!);
      return sendFile(req, reply, r, st);
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Hochladen (Datenstrom, nie ohne Rückfrage überschreiben) ----------
  app.addContentTypeParser("application/x-agentdeck-upload", (_req, payload, done) => done(null, payload));
  app.post<{ Querystring: Q & { name?: string; overwrite?: string } }>("/api/files/upload", async (req, reply) => {
    try {
      const max = setting<number>("files.uploadMaxMB") * MB;
      const len = Number(req.headers["content-length"]);
      if (Number.isFinite(len) && len > max) throw new FileAccessError(413, t("Die Datei ist größer als {mb} MB.", { mb: setting<number>("files.uploadMaxMB") }));
      const r = await roots.resolveNew(req.query.root, req.query.path ?? "", req.query.name);
      const size = await r.root.target.writeAtomic(r.abs, req.body as Readable, { overwrite: req.query.overwrite === "1", maxBytes: max });
      req.log.info({ root: r.root.id, path: r.rel, size }, "Datei hochgeladen");
      return { ok: true, path: r.rel, size };
    } catch (err) {
      // Rest des Uploads verwerfen, damit die Verbindung sauber endet
      (req.body as Readable | undefined)?.resume?.();
      if (err instanceof TargetError && err.code === "ETOOBIG") return reply.code(413).send({ error: t("Die Datei ist größer als {mb} MB.", { mb: setting<number>("files.uploadMaxMB") }) });
      return fail(reply, err);
    }
  });

  // ---------- Ordner, Umbenennen, Papierkorb ----------
  app.post("/api/files/mkdir", async (req, reply) => {
    const b = req.body as { root?: unknown; path?: unknown; name?: unknown };
    try {
      const r = await roots.resolveNew(b?.root, b?.path ?? "", b?.name);
      await r.root.target.mkdir(r.abs);
      return { ok: true, path: r.rel };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") return reply.code(409).send({ error: t("Der Name ist schon vergeben."), exists: true });
      return fail(reply, err);
    }
  });

  app.post("/api/files/rename", async (req, reply) => {
    const b = req.body as { root?: unknown; path?: unknown; name?: unknown };
    try {
      const from = await roots.resolve(b?.root, b?.path);
      if (!from.rel) throw new FileAccessError(400, t("Der Stammordner lässt sich nicht umbenennen."));
      const parentRel = from.rel.includes("/") ? from.rel.slice(0, from.rel.lastIndexOf("/")) : "";
      const to = await roots.resolveNew(b?.root, parentRel, b?.name);
      const exists = await to.root.target.lstat(to.abs).then(
        () => true,
        () => false,
      );
      if (exists) return reply.code(409).send({ error: t("Der Name ist schon vergeben."), exists: true });
      // Symlinks selbst umbenennen, nicht ihr Ziel
      const src = join(dirname(join(from.rootReal, from.rel)), basename(from.rel));
      await to.root.target.rename(src, to.abs);
      return { ok: true, path: to.rel };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/files/trash", async (req, reply) => {
    const b = req.body as { root?: unknown; path?: unknown };
    try {
      const r = await roots.resolve(b?.root, b?.path);
      if (!r.rel) throw new FileAccessError(400, t("Der Stammordner lässt sich nicht löschen."));
      const trash = trashName();
      if (r.rel === trash || r.rel.startsWith(`${trash}/`)) throw new FileAccessError(400, t("Liegt schon im Papierkorb. Endgültig löschen bitte von Hand."));
      // eigener Zeitstempel-Ordner je Löschung (genau ein Eintrag mit Merkzettel); in derselben Sekunde mit
      // Zusatz -2, -3 … Der Ordner wird exklusiv angelegt (mkdir ohne recursive): Bei zwei gleichzeitigen
      // Löschungen landeten sonst beide im selben Ordner, und der zweite Merkzettel verdeckte den ersten.
      const base = stamp();
      await r.root.target.mkdir(join(r.rootReal, trash), { recursive: true });
      await assertRealDir(r.root.target, join(r.rootReal, trash));
      let stampName = "";
      for (let n = 1; n <= 999 && !stampName; n++) {
        const name = n === 1 ? base : `${base}-${n}`;
        try {
          await r.root.target.mkdir(join(r.rootReal, trash, name));
          stampName = name;
        } catch (err) {
          const taken = await r.root.target.lstat(join(r.rootReal, trash, name)).then(
            () => true,
            () => false,
          );
          if (!taken) throw err;
        }
      }
      if (!stampName) throw new FileAccessError(409, t("Zu viele Löschungen in derselben Sekunde. Bitte gleich noch einmal versuchen."));
      const dest = join(r.rootReal, trash, stampName, r.rel);
      await r.root.target.mkdir(dirname(dest), { recursive: true });
      await r.root.target.rename(join(r.rootReal, r.rel), dest);
      // Merkzettel: was genau in diesem Zeitstempel-Ordner gelöscht wurde (für „Wiederherstellen“)
      const stampDir = join(r.rootReal, trash, stampName);
      await r.root.target
        .writeAtomic(join(stampDir, TRASH_NOTE), Readable.from([JSON.stringify({ path: r.rel })]), { overwrite: true, maxBytes: 64 * 1024 })
        .catch(() => {});
      req.log.info({ root: r.root.id, path: r.rel }, "In den Papierkorb verschoben");
      return { ok: true, trashPath: relative(r.rootReal, dest) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Verschieben ----------
  // Datei oder Ordner in einen anderen Ordner verschieben (gleicher Stammordner oder anderer Stammordner auf
  // demselben Rechner). Nie überschreiben; Projektordner selbst nur über die Projekt-Funktionen.
  app.post("/api/files/move", async (req, reply) => {
    const b = req.body as { root?: unknown; path?: unknown; toRoot?: unknown; toDir?: unknown };
    try {
      const from = await roots.resolve(b?.root, b?.path);
      if (!from.rel) throw new FileAccessError(400, t("Der Stammordner lässt sich nicht verschieben."));
      const fromIsDir = (await from.root.target.lstat(join(from.rootReal, from.rel))).type === "dir";
      if (from.root.kind === "projects" && !from.rel.includes("/") && fromIsDir)
        throw new FileAccessError(400, t("Projektordner bitte über die Projekt-Funktionen umbenennen oder archivieren."));
      const trash = trashName();
      if (from.rel === trash) throw new FileAccessError(400, t("Der Papierkorb lässt sich nicht verschieben."));
      const name = basename(from.rel);
      const to = await roots.resolveNew(b?.toRoot ?? b?.root, b?.toDir ?? "", name);
      if (to.root.target.id !== from.root.target.id) throw new FileAccessError(400, t("Verschieben zwischen verschiedenen Rechnern ist nicht möglich."));
      const src = join(dirname(join(from.rootReal, from.rel)), name);
      if (to.abs === src) return { ok: true, path: to.rel };
      // nicht in sich selbst oder einen eigenen Unterordner
      if (fromIsDir && (to.abs === src || to.abs.startsWith(`${src}/`))) throw new FileAccessError(400, t("Ein Ordner lässt sich nicht in sich selbst verschieben."));
      const exists = await to.root.target.lstat(to.abs).then(
        () => true,
        () => false,
      );
      if (exists) return reply.code(409).send({ error: t("Im Zielordner gibt es schon „{name}“.", { name }), exists: true });
      await to.root.target.rename(src, to.abs);
      req.log.info({ from: `${from.root.id}:${from.rel}`, to: `${to.root.id}:${to.rel}` }, "Verschoben");
      return { ok: true, path: to.rel, root: to.root.id };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Papierkorb: anzeigen und wiederherstellen ----------
  // Aufbau: <Stammordner>/<Papierkorb>/<Zeitstempel>/<ursprünglicher Pfad>. Ein Eintrag ist der tiefste Teil, dessen
  // Elternordner im Stammordner noch existiert (so werden mehrere gleichzeitig gelöschte Dateien einzeln gezeigt).
  const stampTime = (s: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})/.exec(s);
    return m ? new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!).getTime() : 0;
  };
  app.get<{ Querystring: { root?: string } }>("/api/files/trash", async (req, reply) => {
    try {
      const top = await roots.resolve(req.query.root, "");
      const target = top.root.target;
      const trashAbs = join(top.rootReal, trashName());
      if ((await target.lstat(trashAbs).catch(() => null))?.type === "symlink") await assertRealDir(target, trashAbs);
      const items: { id: string; path: string; deletedAt: number; isDir: boolean }[] = [];
      const stamps = await target.readdir(trashAbs).catch(() => []);
      for (const s of stamps) {
        if (s.type !== "dir") continue;
        // neuere Einträge: Merkzettel sagt, was gelöscht wurde
        const note = await target
          .readHead(join(trashAbs, s.name, TRASH_NOTE), 64 * 1024)
          .then((b) => JSON.parse(b.toString("utf8")) as { path?: unknown })
          .catch(() => null);
        if (note && typeof note.path === "string" && note.path) {
          const st = await target.lstat(join(trashAbs, s.name, note.path)).catch(() => null);
          if (st) items.push({ id: `${s.name}/${note.path}`, path: note.path, deletedAt: stampTime(s.name), isDir: st.type === "dir" });
          continue;
        }
        // ältere Einträge ohne Merkzettel: tiefster Teil, dessen Elternordner im Stammordner noch existiert
        const walk = async (rel: string, depth: number) => {
          for (const e of await target.readdir(join(trashAbs, s.name, rel)).catch(() => [])) {
            if (!rel && e.name === TRASH_NOTE) continue;
            const childRel = rel ? `${rel}/${e.name}` : e.name;
            const stillThere = e.type === "dir" && depth < 40 && (await target.stat(join(top.rootReal, childRel)).then((st) => st.type === "dir", () => false));
            if (stillThere) await walk(childRel, depth + 1);
            else items.push({ id: `${s.name}/${childRel}`, path: childRel, deletedAt: stampTime(s.name), isDir: e.type === "dir" });
            if (items.length >= 2000) return;
          }
        };
        await walk("", 0);
      }
      items.sort((a, c) => c.deletedAt - a.deletedAt || a.path.localeCompare(c.path));
      return { trash: trashName(), items };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/files/trash/restore", async (req, reply) => {
    const b = req.body as { root?: unknown; id?: unknown };
    try {
      const trash = trashName();
      const id = typeof b?.id === "string" ? b.id : "";
      const [stampDir, ...rest] = id.split("/");
      const rel = rest.join("/");
      if (!stampDir || !rel) throw new FileAccessError(400, t("Ungültiger Eintrag im Papierkorb."));
      const item = await roots.resolve(b?.root, `${trash}/${id}`);
      const target = item.root.target;
      const src = join(item.rootReal, trash, stampDir, ...rel.split("/"));
      // Elternordner anlegen (falls inzwischen gelöscht), dann unter freiem Namen zurückverschieben
      const parentRel = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
      if (parentRel) {
        // nächsten vorhandenen Elternordner prüfen (muss im Stammordner liegen), erst dann fehlende anlegen –
        // die fehlenden Teile können keine Verweise nach außen sein
        let have = parentRel;
        for (;;) {
          const ok = await roots.resolve(b?.root, have).then(
            () => true,
            (err: unknown) => {
              if (err instanceof FileAccessError && err.status === 404) return false;
              throw err;
            },
          );
          if (ok || !have) break;
          have = have.includes("/") ? have.slice(0, have.lastIndexOf("/")) : "";
        }
        await target.mkdir(join(item.rootReal, parentRel), { recursive: true });
      }
      const name = basename(rel);
      const dot = name.lastIndexOf(".");
      const stem = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : "";
      let dest: Resolved | null = null;
      for (let n = 1; n <= 50 && !dest; n++) {
        const candidate = n === 1 ? name : `${stem} (${t("wiederhergestellt")}${n > 2 ? ` ${n - 1}` : ""})${ext}`;
        const r = await roots.resolveNew(b?.root, parentRel, candidate);
        const taken = await target.lstat(r.abs).then(
          () => true,
          () => false,
        );
        if (!taken) dest = r;
      }
      if (!dest) throw new FileAccessError(409, t("Kein freier Name zum Wiederherstellen."));
      await target.rename(src, dest.abs);
      // Merkzettel entfernen, wenn er zu diesem Eintrag gehört, dann leer gewordene Ordner aufräumen
      const notePath = join(item.rootReal, trash, stampDir, TRASH_NOTE);
      const note = await target
        .readHead(notePath, 64 * 1024)
        .then((b) => JSON.parse(b.toString("utf8")) as { path?: unknown })
        .catch(() => null);
      if (note?.path === rel) await target.removeFile(notePath).catch(() => {});
      let dir = dirname(src);
      const stop = join(item.rootReal, trash);
      while (dir.startsWith(`${stop}/`)) {
        const ok = await target.rmdirEmpty(dir).then(
          () => true,
          () => false,
        );
        if (!ok) break;
        dir = dirname(dir);
      }
      req.log.info({ root: item.root.id, path: dest.rel }, "Aus dem Papierkorb wiederhergestellt");
      return { ok: true, path: dest.rel, renamed: dest.rel !== rel };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Inhalt lesen und speichern ----------
  app.get<{ Querystring: Q & { force?: string } }>("/api/files/content", async (req, reply): Promise<FileContent | undefined> => {
    try {
      const r = await roots.resolve(req.query.root, req.query.path);
      const st = await ensureFile(r);
      await roots.assertReadable(r);
      const base = { root: r.root.id, path: r.rel, size: st.size, mtime: st.mtime };
      // Video/Audio: ohne Größengrenze, der Browser holt sich nur die Teile, die er braucht
      const media = mediaMime(extname(r.abs));
      if (media) return { ...base, kind: "media", hash: "", mime: media };
      const mime = IMAGE_EXT[extname(r.abs).toLowerCase()];
      if (mime) {
        const limit = setting<number>("preview.imageMaxMB") * MB;
        if (st.size > limit) return { ...base, kind: "too-large", hash: "", limit, mime };
        return { ...base, kind: "image", hash: "", mime };
      }
      const limit = req.query.force === "1" ? HARD_TEXT_LIMIT : Math.round(setting<number>("preview.maxMB") * MB);
      if (st.size > limit) return { ...base, kind: "too-large", hash: "", limit };
      const buf = await r.root.target.readHead(r.abs, st.size);
      // assertReadable prüft nur den Anfang; die ganze Datei liegt hier ohnehin im Speicher
      if (looksLikePrivateKey(buf)) throw new FileAccessError(403, t("Die Datei enthält einen privaten Schlüssel und ist gesperrt."));
      const sniff = buf.subarray(0, 8000);
      let text: string | null = null;
      if (!sniff.includes(0)) {
        try {
          text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
        } catch {
          text = null;
        }
      }
      if (text === null) return { ...base, kind: "binary", hash: sha256(buf) };
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      return { ...base, kind: "text", hash: sha256(buf), text, editorconfig: await editorConfigFor(r.root.target, r.rootReal, r.abs) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.put("/api/files/content", { bodyLimit: HARD_TEXT_LIMIT + MB }, async (req, reply): Promise<SaveFileResponse | undefined> => {
    const body = SaveFileRequest.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: t("Ungültige Angaben.") });
    const { root, path, content, baseHash, force } = body.data;
    try {
      let r: Resolved;
      let currentHash: string | null = null;
      let currentText: string | null = null;
      try {
        r = await roots.resolve(root, path);
        const st = await ensureFile(r);
        await roots.assertReadable(r);
        const buf = await r.root.target.readHead(r.abs, Math.min(st.size, HARD_TEXT_LIMIT));
        currentHash = sha256(buf);
        currentText = st.size <= setting<number>("preview.maxMB") * MB ? buf.toString("utf8") : null;
      } catch (err) {
        if (!(err instanceof FileAccessError) || err.status !== 404) throw err;
        const parts = path.split("/").filter(Boolean);
        const name = parts.pop();
        r = await roots.resolveNew(root, parts.join("/"), name);
      }
      if (!force && currentHash !== baseHash) {
        const st = currentHash ? await r.root.target.stat(r.abs) : null;
        return reply.code(409).send({
          ok: false,
          mtime: st?.mtime ?? 0,
          hash: currentHash ?? "",
          conflict: { mtime: st?.mtime ?? 0, hash: currentHash ?? "", text: currentText },
        } satisfies SaveFileResponse);
      }
      const data = Buffer.from(content, "utf8");
      await r.root.target.writeAtomic(r.abs, Readable.from([data]), { overwrite: currentHash !== null, maxBytes: HARD_TEXT_LIMIT });
      const st = await r.root.target.stat(r.abs);
      req.log.info({ root: r.root.id, path: r.rel, size: data.length }, "Datei gespeichert");
      if (r.root.target.kind === "local") deps.onSaved?.(r.abs);
      return { ok: true, mtime: st.mtime, hash: sha256(data) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Dateiliste eines Stammordners (Wikilinks, Autovervollständigung) ----------
  const indexCache = new Map<string, { at: number; files: string[] }>();
  app.get<{ Querystring: { root?: string } }>("/api/files/index", async (req, reply) => {
    try {
      const r = await roots.resolve(req.query.root, "");
      if (r.root.target.kind !== "local") return { files: [] }; // Wikilinks nur lokal (rg)
      const cached = indexCache.get(r.root.id);
      if (cached && Date.now() - cached.at < 10_000) return { files: cached.files };
      const globs = [...setting<string[]>("files.hiddenPatterns"), trashName()].flatMap((p) => ["-g", `!${p}`]);
      const res = await run("rg", ["--files", "--hidden", "--no-ignore-vcs", ...globs], r.abs, 32 * MB);
      const files = res.out
        .split("\n")
        .filter(Boolean)
        .filter((f) => !roots.isBlocked(join(r.abs, f)))
        .slice(0, 100_000);
      indexCache.set(r.root.id, { at: Date.now(), files });
      return { files };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Bilder für die Galerie ----------
  // Ohne root: alle lokalen Stammordner. Mit root/path: dieser Ordner, mit recursive=1 samt Unterordnern.
  // Neueste zuerst, höchstens GALLERY_MAX Bilder. Ordner wie node_modules und versteckte Ordner bleiben außen vor.
  app.get<{ Querystring: Q & { recursive?: string } }>("/api/files/images", async (req, reply): Promise<GalleryImagesResponse | undefined> => {
    try {
      const recursive = !req.query.root || req.query.recursive === "1";
      const targets = req.query.root ? [{ id: req.query.root, path: req.query.path ?? "" }] : roots.all().map((d) => ({ id: d.id, path: "" }));
      const found: GalleryImage[] = [];
      let truncated = false;
      const hidden = hiddenPatterns();
      for (const t of targets) {
        let r: Resolved;
        try {
          r = await roots.resolve(t.id, t.path);
        } catch (err) {
          if (req.query.root) throw err;
          continue; // fehlender Stammordner: bei "alle" einfach überspringen
        }
        if (r.root.target.kind !== "local") {
          if (!req.query.root) continue; // entfernte Hosts nicht komplett durchsuchen
          const res = await roots.listDir(r, { hidden, maxEntries: setting<number>("files.listMaxEntries") });
          for (const e of res.entries) {
            if ((e.type === "file" || e.linkType === "file") && !e.outside && GALLERY_EXT.test(e.name)) found.push({ root: r.root.id, path: r.rel ? `${r.rel}/${e.name}` : e.name, size: e.size, mtime: e.mtime });
          }
          continue;
        }
        const globs = [...setting<string[]>("files.hiddenPatterns"), trashName(), "node_modules"].flatMap((p) => ["-g", `!${p}`]);
        const exts = GALLERY_EXTS.flatMap((x) => ["--iglob", `*.${x}`]);
        const res = await run("rg", ["--files", "--no-ignore-vcs", ...(recursive ? [] : ["--max-depth", "1"]), ...globs, ...exts], r.abs, 32 * MB);
        const files = res.out.split("\n").filter(Boolean);
        if (files.length > GALLERY_SCAN_MAX) truncated = true;
        const batch = 64;
        const list = files.slice(0, GALLERY_SCAN_MAX);
        for (let i = 0; i < list.length; i += batch) {
          const part = await Promise.all(
            list.slice(i, i + batch).map(async (f) => {
              const abs = join(r.abs, f);
              if (roots.isBlocked(abs)) return null;
              const st = await fsStat(abs).catch(() => null);
              if (!st?.isFile()) return null;
              return { root: r.root.id, path: r.rel ? `${r.rel}/${f}` : f, size: st.size, mtime: st.mtimeMs };
            }),
          );
          for (const x of part) if (x) found.push(x);
        }
      }
      found.sort((a, b) => b.mtime - a.mtime);
      if (found.length > GALLERY_MAX) truncated = true;
      return { images: found.slice(0, GALLERY_MAX), truncated };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Rückverweise auf eine Notiz (rg) ----------
  app.get<{ Querystring: Q }>("/api/files/backlinks", async (req, reply) => {
    try {
      const r = await roots.resolve(req.query.root, req.query.path);
      if (r.root.target.kind !== "local") return { files: [] }; // Rückverweise nur lokal (rg)
      const name = basename(r.rel).replace(/\.md$/i, "");
      const n = rgEscape(name);
      const pattern = `\\[\\[([^\\]|#]*/)?${n}(\\.md)?([#|][^\\]]*)?\\]\\]|\\]\\(([^)]*/)?${rgEscape(encodeURIComponent(name).replace(/%2F/g, "/"))}(\\.md)?\\)|\\]\\(([^)]*/)?${n}(\\.md)?\\)`;
      const res = await run("rg", ["-l", "-i", "--hidden", "-g", "*.md", "-g", `!${trashName()}`, "-g", "!.obsidian", "-e", pattern, "."], r.rootReal);
      const files = res.out
        .split("\n")
        .filter(Boolean)
        .map((f) => f.replace(/^\.\//, ""))
        .filter((f) => f !== r.rel)
        .sort((a, b) => a.localeCompare(b, "de"));
      return { files };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Volltextsuche (rg) in einem Stammordner oder Unterordner ----------
  app.get<{ Querystring: Q & { q?: string; regex?: string; case?: string; word?: string; glob?: string } }>("/api/files/search", async (req, reply): Promise<SearchResponse | undefined> => {
    try {
      const q = req.query.q ?? "";
      if (!q.trim() || q.length > 500) return reply.code(400).send({ error: t("Suchbegriff fehlt oder ist zu lang.") });
      const r = await roots.resolve(req.query.root, req.query.path ?? "");
      localOnly(r, () => t("Die Volltextsuche gibt es nur für Ordner auf der VM, nicht auf SSH-Hosts."));
      if ((await r.root.target.stat(r.abs)).type !== "dir") throw new FileAccessError(400, t("Gesucht wird nur in Ordnern."));
      const max = setting<number>("files.searchMaxResults");
      const args = ["--json", "--hidden", "--no-ignore-vcs", "--max-columns", "400", "--max-columns-preview", "--max-filesize", "8M", "--max-count", "50"];
      if (req.query.regex !== "1") args.push("--fixed-strings");
      args.push(req.query.case === "1" ? "--case-sensitive" : "--ignore-case");
      if (req.query.word === "1") args.push("--word-regexp");
      for (const p of [...setting<string[]>("files.hiddenPatterns"), trashName()]) args.push("-g", `!${p}`);
      const glob = (req.query.glob ?? "").trim();
      if (glob) {
        if (glob.length > 200) throw new FileAccessError(400, t("Dateifilter ist zu lang."));
        for (const g of glob.split(/[,\s]+/).filter(Boolean)) args.push("-g", g);
      }
      args.push("-e", q, ".");
      const res = await run("rg", args, r.abs, 64 * MB);
      // rg: 0 = Treffer, 1 = keine Treffer, 2 = Fehler (z. B. ungültiger Ausdruck)
      if (res.code === 2 && !res.out) return reply.code(400).send({ error: t("Suche fehlgeschlagen (ungültiger regulärer Ausdruck?).") });
      const files = new Map<string, SearchResponse["files"][number]>();
      // Dateien mit privatem Schlüssel nie zeigen (gleiche Inhaltsprüfung wie Explorer/Editor)
      const keyCheck = new Map<string, boolean>();
      const isKeyFile = async (abs: string, text: string) => {
        let v = keyCheck.get(abs);
        if (v === undefined) {
          v = await r.root.target.readHead(abs, 64 * 1024).then(looksLikePrivateKey, () => true);
          keyCheck.set(abs, v);
        }
        if (!v && looksLikePrivateKey(Buffer.from(text))) keyCheck.set(abs, (v = true));
        return v;
      };
      let total = 0;
      let truncated = false;
      for (const line of res.out.split("\n")) {
        if (!line.startsWith('{"type":"match"')) continue;
        let m: { data?: { path?: { text?: string }; line_number?: number; lines?: { text?: string }; submatches?: { start: number; end: number }[] } };
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        const rel = (m.data?.path?.text ?? "").replace(/^\.\//, "");
        const abs = join(r.abs, rel);
        if (!rel || roots.isBlocked(abs)) continue;
        if (await isKeyFile(abs, m.data?.lines?.text ?? "")) {
          const k = join(r.rel, rel).replace(/^\.\//, "");
          total -= files.get(k)?.matches.length ?? 0;
          files.delete(k);
          continue;
        }
        if (total >= max) {
          truncated = true;
          break;
        }
        const text = (m.data?.lines?.text ?? "").replace(/\r?\n$/, "");
        // rg liefert Byte-Positionen; in Zeichen-Positionen umrechnen
        const buf = Buffer.from(text, "utf8");
        const toChar = (b: number) => buf.subarray(0, b).toString("utf8").length;
        const ranges = (m.data?.submatches ?? []).map((s) => [toChar(s.start), toChar(s.end)] as [number, number]);
        const key = join(r.rel, rel).replace(/^\.\//, "");
        const f = files.get(key) ?? { path: key, matches: [] };
        f.matches.push({ line: m.data?.line_number ?? 0, text: text.slice(0, 400), ranges });
        files.set(key, f);
        total++;
      }
      return { files: [...files.values()].sort((a, b) => a.path.localeCompare(b.path, "de")), total, truncated };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Änderungen einer Datei gegenüber git (HEAD) ----------
  app.get<{ Querystring: Q }>("/api/files/gitdiff", async (req, reply) => {
    try {
      const r = await roots.resolve(req.query.root, req.query.path);
      localOnly(r, () => t("Der git-Vergleich gibt es nur für Ordner auf der VM, nicht auf SSH-Hosts."));
      const dir = (await r.root.target.stat(r.abs)).type === "dir" ? r.abs : dirname(r.abs);
      const top = await run("git", ["-C", dir, "rev-parse", "--show-toplevel"], dir);
      if (!top.ok) return { diff: "", repo: null, untracked: false };
      const repo = top.out.trim();
      const rel = relative(repo, r.abs) || ".";
      const isFile = (await r.root.target.stat(r.abs)).type === "file";
      // Wie /content: Dateien mit privatem Schlüssel nicht zeigen (auch nicht als Diff)
      if (isFile) await roots.assertReadable(r);
      // Diff mit privatem Schlüssel (z. B. in HEAD noch enthalten) nicht ausliefern
      const safe = (diff: string) => (looksLikePrivateKey(Buffer.from(diff)) ? `(${t("Die Änderung enthält einen privaten Schlüssel und wird nicht angezeigt.")})\n` : diff);
      const tracked = await run("git", ["-C", repo, "ls-files", "--error-unmatch", "--", rel], repo);
      if (!tracked.ok && isFile) {
        const res = await run("git", ["-C", repo, "--no-pager", "diff", "--no-color", "--no-index", "--", "/dev/null", rel], repo);
        return { diff: safe(res.out), repo, untracked: true };
      }
      // Ordner: gesperrte Pfade (z. B. .ssh, Schlüsseldateien wie id_rsa) auslassen
      let specs = [rel];
      if (!isFile) {
        const names = await run("git", ["-C", repo, "--no-optional-locks", "diff", "--name-only", "-z", "HEAD", "--", rel], repo);
        const all = names.out.split("\0").filter(Boolean);
        const allowed = all.filter((p) => !roots.isBlocked(join(repo, p), r.root.target));
        if (allowed.length === 0) return { diff: "", repo, untracked: false };
        if (allowed.length < all.length) specs = allowed.slice(0, 2000).map((p) => `:(literal)${p}`);
      }
      const res = await run("git", ["-C", repo, "--no-pager", "--no-optional-locks", "diff", "--no-color", "HEAD", "--", ...specs], repo);
      return { diff: safe(res.out), repo, untracked: false };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- HTML-Ansicht (abgeschottet) ----------
  // Ein kurzlebiger Link gilt nur für den Ordner der HTML-Datei (und darunter).
  // Ausgeliefert wird mit CSP-Sandbox: eigene, „undurchsichtige“ Herkunft, also
  // keine Cookies und kein Zugriff auf die API, egal was die Seite ausführt.
  // Der Link verlängert sich bei Nutzung um VIEW_TTL, gilt aber höchstens VIEW_MAX ab dem Erzeugen.
  const VIEW_TTL = 2 * 60 * 60 * 1000;
  const VIEW_MAX = 12 * 60 * 60 * 1000;
  // dirAbs: echter Pfad (realpath) des Ordners der HTML-Datei; jede ausgelieferte Datei muss dort liegen,
  // sonst könnte die Seite über einen Symlink im Ordner (z. B. aus einem geklonten Repo) andere Dateien lesen.
  // session: Anmeldung, die den Link erzeugt hat – beim Abmelden werden ihre Links ungültig
  const views = new Map<string, { root: string; dir: string; dirAbs: string; created: number; expires: number; scripts: boolean; session: string }>();
  const underDir = (abs: string, dirAbs: string) => abs === dirAbs || abs.startsWith(dirAbs.endsWith("/") ? dirAbs : `${dirAbs}/`);
  const VIEW_MIME: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".svg": "image/svg+xml",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".wasm": "application/wasm",
    ...IMAGE_EXT,
  };
  const viewCsp = (scripts: boolean) =>
    [
      "default-src 'self' data: blob:",
      `script-src ${scripts ? "'self' 'unsafe-inline' 'unsafe-eval' https: blob:" : "'none'"}`,
      "style-src 'self' 'unsafe-inline' https:",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https:",
      "media-src 'self' data: blob:",
      "connect-src 'self'",
      "form-action 'none'",
      "frame-ancestors 'self'",
      `sandbox${scripts ? " allow-scripts" : ""} allow-popups allow-popups-to-escape-sandbox`,
    ].join("; ");

  app.post("/api/files/view-token", async (req, reply) => {
    const b = req.body as { root?: unknown; path?: unknown; scripts?: unknown };
    try {
      const r = await roots.resolve(b?.root, b?.path);
      await ensureFile(r);
      const now = Date.now();
      for (const [k, v] of views) if (v.expires < now) views.delete(k);
      if (views.size > 500) views.delete(views.keys().next().value!);
      const token = randomBytes(24).toString("base64url");
      const dir = r.rel.includes("/") ? r.rel.slice(0, r.rel.lastIndexOf("/")) : "";
      const dirAbs = r.abs.slice(0, r.abs.lastIndexOf("/")) || "/";
      views.set(token, { root: r.root.id, dir, dirAbs, created: now, expires: now + VIEW_TTL, scripts: b?.scripts !== false, session: req.session?.id ?? "" });
      return { url: `/view/${token}/${basename(r.rel).split("/").map(encodeURIComponent).join("/")}` };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get<{ Params: { token: string; "*": string } }>("/view/:token/*", async (req, reply) => {
    const v = views.get(req.params.token);
    if (!v || v.expires < Date.now()) return reply.code(410).type("text/plain; charset=utf-8").send(t("Link abgelaufen – Vorschau neu laden."));
    v.expires = Math.min(Date.now() + VIEW_TTL, v.created + VIEW_MAX);
    try {
      // Der Router hat den Pfad schon entschlüsselt; ein zweites decodeURIComponent machte aus „100%.html“
      // einen Fehler und aus „a%41.html“ eine andere Datei
      let rel = req.params["*"] ?? "";
      const base = v.dir ? `${v.dir}/` : "";
      let r = await roots.resolve(v.root, base + rel);
      if (!inside(r.rel, v.dir) || !underDir(r.abs, v.dirAbs)) throw new FileAccessError(403, t("Außerhalb des Ordners."));
      if ((await r.root.target.stat(r.abs)).type === "dir") {
        rel = `${rel.replace(/\/$/, "")}/index.html`;
        r = await roots.resolve(v.root, base + rel);
        if (!underDir(r.abs, v.dirAbs)) throw new FileAccessError(403, t("Außerhalb des Ordners."));
      }
      const st = await ensureFile(r);
      await roots.assertReadable(r);
      reply.header("Content-Security-Policy", viewCsp(v.scripts));
      reply.header("Cache-Control", "no-store");
      reply.type(VIEW_MIME[extname(r.abs).toLowerCase()] ?? mediaMime(extname(r.abs)) ?? "application/octet-stream");
      return sendFile(req, reply, r, st);
    } catch (err) {
      if (err instanceof FileAccessError) return reply.code(err.status).type("text/plain; charset=utf-8").send(err.message);
      return reply.code(404).type("text/plain; charset=utf-8").send(t("Nicht gefunden."));
    }
  });

  // ---------- PNG-Metadaten (Galerie) ----------
  app.get<{ Querystring: Q }>("/api/files/pngmeta", async (req, reply) => {
    try {
      const r = await roots.resolve(req.query.root, req.query.path);
      const st = await ensureFile(r);
      const head = await r.root.target.readHead(r.abs, Math.min(st.size, 8 * MB));
      return { meta: readPngMeta(head) };
    } catch (err) {
      return fail(reply, err);
    }
  });
  // Abmelden: Vorschau-Links der betroffenen Anmeldungen ungültig machen
  return {
    dropViews: (match) => {
      for (const [k, v] of views) if (match(v.session)) views.delete(k);
    },
  };
}
