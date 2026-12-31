// API und Zeitplan der Wiki-Sicherungen (wiki/snapshots.ts): Liste, jetzt sichern, vergleichen, zurückholen, laden, löschen.
import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { basename, isAbsolute, join } from "node:path";
import type { FastifyInstance, FastifyReply } from "fastify";
import { fmtDateTime, t } from "../../shared/src/i18n.ts";
import type { WikiRemoteSnapshot, WikiSnapshotChange, WikiSnapshotState, WikiTargetInput, WikiTargetState } from "../../shared/src/wiki.ts";
import type { TerminalManager } from "./terminals/manager.ts";
import { SnapshotError, WikiSnapshots } from "./wiki/snapshots.ts";
import { ToolError } from "./wiki/backup-tools.ts";
import { LoginError } from "./wiki/cloud-login.ts";
import { checkTarget, TargetsError, WikiTargets } from "./wiki/targets.ts";
import { type VaultGit, WikiGitError } from "./wiki/vault-git.ts";

const PERIOD: Record<string, number> = { daily: 24 * 3600_000, weekly: 7 * 24 * 3600_000 };

export function registerWikiSnapshotRoutes(
  app: FastifyInstance,
  deps: { git: VaultGit; terminals: TerminalManager; setting: <T>(key: string) => T; dataDir: string; home: string; notify: (title: string, body: string) => void },
): void {
  const { git, terminals, setting } = deps;
  const snapshots = new WikiSnapshots(git.path, () => {
    const own = setting<string>("wiki.snapshotDir").trim();
    if (own && !isAbsolute(own)) throw new SnapshotError(t("Der Ordner für Wiki-Sicherungen muss ein vollständiger Pfad sein."));
    return own || join(deps.dataDir, "wiki-sicherungen");
  });
  const targets = new WikiTargets({ dataDir: deps.dataDir, home: deps.home, snapshots, log: (m) => app.log.info(m), notify: deps.notify });
  const keep = () => setting<number>("wiki.snapshotKeep");
  const fail = (reply: FastifyReply, err: unknown) => {
    if (err instanceof SnapshotError || err instanceof WikiGitError || err instanceof TargetsError || err instanceof ToolError || err instanceof LoginError) return reply.code(400).send({ error: err.message });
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
      background(snapshots.create("manuell", keep()).then(() => targets.tick()));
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

  // ---------- Kopien an anderen Orten ----------
  const idle = () => {
    if (targets.busy) throw new TargetsError(t("Es läuft gerade eine Übertragung."));
  };
  app.get("/api/wiki/targets", async (): Promise<WikiTargetState> => targets.state());

  app.post<{ Body: { host?: unknown; port?: unknown } }>("/api/wiki/targets/scan", async (req, reply) => {
    try {
      return { keys: await targets.scan(String(req.body?.host ?? ""), Number(req.body?.port ?? 22)) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Cloud-Dienste: Link holen, danach die Adresszeile des Browsers einreichen (wiki/cloud-login.ts)
  app.post<{ Body: { type?: unknown; clientId?: unknown; clientSecret?: unknown; target?: unknown } }>("/api/wiki/targets/login", async (req, reply) => {
    try {
      const b = req.body ?? {};
      return await targets.loginStart(String(b.type ?? ""), String(b.clientId ?? ""), String(b.clientSecret ?? ""), typeof b.target === "string" ? b.target : undefined);
    } catch (err) {
      return fail(reply, err);
    }
  });
  app.post<{ Body: { address?: unknown; target?: unknown } }>("/api/wiki/targets/login/finish", async (req, reply) => {
    try {
      await targets.loginFinish(String(req.body?.address ?? "").slice(0, 5000));
      if (typeof req.body?.target === "string") {
        await targets.relogin(req.body.target);
        background(targets.tick());
      }
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Anlegen, Hochladen und Holen laufen im Hintergrund; Stand und Ergebnis über GET /api/wiki/targets
  app.post<{ Body: WikiTargetInput }>("/api/wiki/targets", async (req, reply) => {
    try {
      idle();
      const input = checkTarget(req.body ?? ({} as WikiTargetInput));
      background(targets.add(input).then(() => targets.tick()));
      return { started: true };
    } catch (err) {
      return fail(reply, err);
    }
  });
  app.post<{ Params: { id: string } }>("/api/wiki/targets/:id/upload", async (req, reply) => {
    try {
      idle();
      targets.password(req.params.id); // gibt es das Ziel?
      background(targets.upload(req.params.id));
      return { started: true };
    } catch (err) {
      return fail(reply, err);
    }
  });
  app.post<{ Params: { id: string }; Body: { snapshot?: unknown } }>("/api/wiki/targets/:id/fetch", async (req, reply) => {
    try {
      idle();
      guard();
      targets.password(req.params.id);
      background(targets.fetch(req.params.id, String(req.body?.snapshot ?? "")));
      return { started: true };
    } catch (err) {
      return fail(reply, err);
    }
  });
  app.get<{ Params: { id: string } }>("/api/wiki/targets/:id/snapshots", async (req, reply): Promise<{ snapshots: WikiRemoteSnapshot[] } | undefined> => {
    try {
      return { snapshots: await targets.remoteSnapshots(req.params.id) };
    } catch (err) {
      return fail(reply, err);
    }
  });
  app.post<{ Params: { id: string } }>("/api/wiki/targets/:id/password", async (req, reply) => {
    try {
      return { password: targets.password(req.params.id) };
    } catch (err) {
      return fail(reply, err);
    }
  });
  app.post<{ Params: { id: string }; Body: { enabled?: unknown } }>("/api/wiki/targets/:id/enabled", async (req, reply) => {
    try {
      targets.setEnabled(req.params.id, req.body?.enabled === true);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });
  app.delete<{ Params: { id: string } }>("/api/wiki/targets/:id", async (req, reply) => {
    try {
      targets.remove(req.params.id);
      return { ok: true };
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
  const run = () => void tick().then(() => targets.tick()).catch((err: Error) => app.log.warn(`Wiki-Sicherung: ${err.message}`));
  const first = setTimeout(run, 120_000);
  const timer = setInterval(run, 600_000);
  app.addHook("onClose", async () => {
    clearTimeout(first);
    clearInterval(timer);
    targets.close();
  });
}
