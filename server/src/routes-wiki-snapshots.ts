// API und Zeitplan der Wiki-Sicherungen (wiki/snapshots.ts): Liste, jetzt sichern, vergleichen, zurückholen, laden, löschen.
import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { basename, isAbsolute, join } from "node:path";
import type { FastifyInstance, FastifyReply } from "fastify";
import { fmtDateTime, t } from "../../shared/src/i18n.ts";
import type { WikiSnapshotChange, WikiSnapshotState } from "../../shared/src/wiki.ts";
import type { TerminalManager } from "./terminals/manager.ts";
import { SnapshotError, WikiSnapshots } from "./wiki/snapshots.ts";
import { type VaultGit, WikiGitError } from "./wiki/vault-git.ts";

const PERIOD: Record<string, number> = { daily: 24 * 3600_000, weekly: 7 * 24 * 3600_000 };

export function registerWikiSnapshotRoutes(
  app: FastifyInstance,
  deps: { git: VaultGit; terminals: TerminalManager; setting: <T>(key: string) => T; dataDir: string },
): void {
  const { git, terminals, setting } = deps;
  const snapshots = new WikiSnapshots(git.path, () => {
    const own = setting<string>("wiki.snapshotDir").trim();
    if (own && !isAbsolute(own)) throw new SnapshotError(t("Der Ordner für Wiki-Sicherungen muss ein vollständiger Pfad sein."));
    return own || join(deps.dataDir, "wiki-sicherungen");
  });
  const keep = () => setting<number>("wiki.snapshotKeep");
  const fail = (reply: FastifyReply, err: unknown) => {
    if (err instanceof SnapshotError || err instanceof WikiGitError) return reply.code(400).send({ error: err.message });
    throw err;
  };
  // Große Aufgaben laufen im Hintergrund weiter (Proxy-Zeitgrenze); Stand und Fehler zeigt GET /api/wiki/snapshots
  const background = (p: Promise<unknown>) => void p.catch((err: Error) => app.log.warn(`Wiki-Sicherung: ${err.message}`));
  const wikiBusy = () => Object.keys(git.snapshots()).some((id) => terminals.getRow(id)?.ended_at === null);
  const guard = () => {
    if (snapshots.busy) throw new SnapshotError(t("Es läuft schon eine Sicherung oder Wiederherstellung."));
  };

  app.get("/api/wiki/snapshots", async (_req, reply): Promise<WikiSnapshotState | undefined> => {
    try {
      return {
        snapshots: await snapshots.list(),
        usage: await snapshots.usage(),
        dir: snapshots.dir,
        schedule: setting<string>("wiki.snapshots"),
        lastCheck: await snapshots.lastCheck(),
        busy: snapshots.busy,
        error: snapshots.error,
      };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/wiki/snapshots", async (_req, reply) => {
    try {
      guard();
      background(snapshots.create("manuell", keep()));
      return { started: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.delete<{ Params: { id: string } }>("/api/wiki/snapshots/:id", async (req, reply) => {
    try {
      await snapshots.remove(req.params.id);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get<{ Params: { id: string } }>("/api/wiki/snapshots/:id/changes", async (req, reply): Promise<{ files: WikiSnapshotChange[]; total: number } | undefined> => {
    try {
      const files = await snapshots.compare(req.params.id);
      return { files: files.slice(0, 2000), total: files.length };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // path gesetzt: nur diese Datei, sonst das ganze Wiki
  app.post<{ Params: { id: string }; Body: { path?: unknown } }>("/api/wiki/snapshots/:id/restore", async (req, reply) => {
    try {
      guard();
      const path = req.body?.path;
      if (path !== undefined && (typeof path !== "string" || !path || path.length > 1000)) throw new SnapshotError(t("Ungültiger Pfad."));
      const info = (await snapshots.list()).find((s) => s.id === req.params.id);
      if (!info) throw new SnapshotError(t("Unbekannte Sicherung."));
      const repo = existsSync(join(git.path, ".git")) && (await git.isRepo()) && (await git.head()) !== null;
      // heutigen Stand vorher im Verlauf festhalten
      const before = async () => (repo ? git.backup(new Date(), setting<string[]>("wiki.autoFiles")) : null);
      const when = fmtDateTime(info.createdAt);
      if (path !== undefined) {
        await snapshots.restoreFile(req.params.id, path, before);
        if (repo) await git.commitAll(t("Aus Sicherung vom {zeit} zurückgeholt: {datei}", { zeit: when, datei: path }));
        return { ok: true };
      }
      if (wikiBusy()) throw new SnapshotError(t("Im Wiki läuft gerade eine KI-Sitzung. Bitte zuerst beenden."));
      await before();
      const msg = t("Wiki auf die Sicherung vom {zeit} zurückgesetzt", { zeit: when });
      background(snapshots.restoreAll(req.params.id, keep(), { withGit: !repo, after: async () => (repo ? git.commitAll(msg) : null) }));
      return { started: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // path gesetzt: nur diese Datei, sonst alles als .tar.gz; immer als Download, nie als Seite
  app.get<{ Params: { id: string }; Querystring: { path?: string } }>("/api/wiki/snapshots/:id/download", async (req, reply) => {
    try {
      if (req.query.path !== undefined) {
        const f = await snapshots.file(req.params.id, String(req.query.path));
        const name = encodeURIComponent(basename(f.rel)).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
        return reply.type("application/octet-stream").header("Content-Length", f.entry.size).header("Content-Disposition", `attachment; filename*=UTF-8''${name}`).send(createReadStream(f.abs));
      }
      const tar = spawn("tar", ["-C", snapshots.tarSource(req.params.id), "-cz", "."], { stdio: ["ignore", "pipe", "ignore"] });
      tar.on("error", (err) => tar.stdout.destroy(err));
      // Abbruch im Browser: tar nicht weiterlaufen lassen. Bricht tar ab, darf der Download nicht als fertig gelten.
      reply.raw.on("close", () => tar.kill());
      tar.on("exit", (c) => c && reply.raw.destroy());
      return reply.type("application/gzip").header("Content-Disposition", `attachment; filename="wiki-${req.params.id}.tar.gz"`).send(tar.stdout);
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Zeitplan: kurz nach dem Start und dann alle 10 Minuten nachsehen, ob eine Sicherung fällig ist.
  // Nach einem Fehler erst in einer Stunde wieder.
  let retryAt = 0;
  const tick = async () => {
    const period = PERIOD[setting<string>("wiki.snapshots")];
    if (!period || snapshots.busy || Date.now() < retryAt || !existsSync(git.path)) return;
    const last = await snapshots.lastCheck();
    if (last !== null && last <= Date.now() && Date.now() - last < period) return;
    try {
      const made = await snapshots.create("auto", keep());
      if (made) app.log.info(`Wiki gesichert: ${made.id}`);
    } catch (err) {
      retryAt = Date.now() + 3600_000;
      app.log.warn(`Wiki-Sicherung: ${(err as Error).message}`);
    }
  };
  const run = () => void tick().catch((err: Error) => app.log.warn(`Wiki-Sicherung: ${err.message}`));
  const first = setTimeout(run, 120_000);
  const timer = setInterval(run, 600_000);
  app.addHook("onClose", async () => {
    clearTimeout(first);
    clearInterval(timer);
  });
}
