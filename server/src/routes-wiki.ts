// API für das Wiki: Übersicht, Vorab-Sicherung, Änderungen je KI-Sitzung (Übernehmen/Zurücksetzen), Verlauf.
import { t } from "../../shared/src/i18n.ts";
import { existsSync } from "node:fs";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { WikiChange, WikiOverview, WikiSessionInfo, WikiStatus } from "../../shared/src/wiki.ts";
import type { TerminalManager } from "./terminals/manager.ts";
import { wikiOverview } from "./wiki/overview.ts";
import { isAutoFile, type VaultGit, WikiGitError } from "./wiki/vault-git.ts";

export function registerWikiRoutes(
  app: FastifyInstance,
  deps: { git: VaultGit; terminals: TerminalManager; setting: <T>(key: string) => T },
): void {
  const { git, terminals, setting } = deps;
  const fail = (reply: FastifyReply, err: unknown) => {
    if (err instanceof WikiGitError) return reply.code(400).send({ error: err.message });
    throw err;
  };
  const requireRepo = async () => {
    if (!(await git.isRepo())) throw new WikiGitError(t("Der Vault {vault} ist kein git-Repository.", { vault: git.path }));
  };
  const pathList = (body: unknown): string[] | null => {
    const p = (body as { paths?: unknown })?.paths;
    if (p === undefined || p === null) return null;
    if (!Array.isArray(p) || p.length > 5000 || !p.every((x) => typeof x === "string" && x.length < 1000)) throw new WikiGitError(t("Ungültige Pfadliste."));
    return p as string[];
  };

  app.get("/api/wiki/overview", async (): Promise<WikiOverview> =>
    wikiOverview(git.path, {
      recent: setting<number>("wiki.recentCount"),
      quickLinks: setting<string[]>("wiki.quickLinks"),
      skip: [setting<string>("editor.trashFolder") || ".deck-papierkorb", "node_modules"],
    }),
  );

  // Ungesicherte Änderungen (für den Dialog vor einer Sitzung mit Wiki-Zugriff)
  app.get("/api/wiki/status", async (): Promise<WikiStatus> => {
    const repo = await git.isRepo();
    return {
      exists: repo || existsSync(git.path),
      git: repo,
      head: repo ? await git.head() : null,
      ...(await (async () => {
        if (!repo) return { dirty: [], autoDirty: [] };
        const all = await git.dirty();
        const auto = setting<string[]>("wiki.autoFiles");
        return { dirty: all.filter((d) => !isAutoFile(d.path, auto)).slice(0, 500), autoDirty: all.filter((d) => isAutoFile(d.path, auto)).map((d) => d.path) };
      })()),
      backupEnabled: setting<boolean>("wiki.backupBeforeSession"),
    };
  });

  app.post("/api/wiki/backup", async (_req, reply) => {
    try {
      await requireRepo();
      return { commit: (await git.backup(new Date(), setting<string[]>("wiki.autoFiles")))?.commit ?? null };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // KI-Sitzungen mit Wiki-Zugriff und Zahl ihrer Änderungen
  app.get("/api/wiki/sessions", async (): Promise<{ sessions: WikiSessionInfo[] }> => {
    const rows = new Map(terminals.allRows().map((r) => [r.id, r]));
    git.dropSnapshots((id) => rows.has(id));
    const out: WikiSessionInfo[] = [];
    const repo = await git.isRepo();
    for (const [id, s] of Object.entries(git.snapshots())) {
      const r = rows.get(id)!;
      let changes = 0;
      if (repo) changes = await git.changes(s).then((c) => c.length, () => 0);
      out.push({ id, title: r.title, running: r.ended_at === null, startedAt: s.startedAt, base: s.base, backup: s.backup, changes });
    }
    return { sessions: out.sort((a, b) => b.startedAt - a.startedAt) };
  });

  const snapshotOf = (id: string) => {
    const s = git.snapshot(id);
    if (!s) throw new WikiGitError(t("Für diese Sitzung gibt es keinen Startzustand (vor der Wiki-Sicherung gestartet oder ohne Wiki-Zugriff)."));
    return s;
  };
  const titleOf = (id: string) => terminals.getRow(id)?.title ?? id;

  app.get<{ Params: { id: string } }>("/api/wiki/sessions/:id/changes", async (req, reply): Promise<{ base: string; files: WikiChange[] } | undefined> => {
    try {
      await requireRepo();
      const s = snapshotOf(req.params.id);
      return { base: s.base, files: await git.changes(s) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post<{ Params: { id: string } }>("/api/wiki/sessions/:id/accept", async (req, reply) => {
    try {
      await requireRepo();
      return await git.accept(req.params.id, titleOf(req.params.id), pathList(req.body));
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post<{ Params: { id: string } }>("/api/wiki/sessions/:id/revert", async (req, reply) => {
    try {
      await requireRepo();
      return await git.revert(req.params.id, titleOf(req.params.id), pathList(req.body));
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Diff einer Datei: Sitzung (Startzustand → jetzt) oder Commit; Pfad muss in der jeweiligen Liste stehen
  app.get<{ Querystring: { session?: string; commit?: string; path?: string } }>("/api/wiki/diff", async (req, reply) => {
    try {
      await requireRepo();
      const path = req.query.path ?? "";
      if (req.query.commit) {
        if (!(await git.isCommit(req.query.commit))) throw new WikiGitError(t("Unbekannter Commit."));
        const files = await git.commitFiles(req.query.commit);
        if (!files.some((f) => f.path === path)) throw new WikiGitError(t("Die Datei gehört nicht zu diesem Commit."));
        return { diff: await git.fileDiff({ commit: req.query.commit, path }) };
      }
      const s = snapshotOf(req.query.session ?? "");
      const files = await git.changes(s);
      if (!files.some((f) => f.path === path)) return { diff: "" };
      return { diff: await git.fileDiff({ base: s.base, path }) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get<{ Querystring: { limit?: string } }>("/api/wiki/history", async (req, reply) => {
    try {
      await requireRepo();
      const limit = Math.min(Math.max(Number(req.query.limit) || setting<number>("wiki.historyCount"), 1), 1000);
      return { commits: await git.history(limit) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get<{ Params: { hash: string } }>("/api/wiki/commits/:hash", async (req, reply) => {
    try {
      await requireRepo();
      if (!(await git.isCommit(req.params.hash))) throw new WikiGitError(t("Unbekannter Commit."));
      return { files: await git.commitFiles(req.params.hash) };
    } catch (err) {
      return fail(reply, err);
    }
  });
}
