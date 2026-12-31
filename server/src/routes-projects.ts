// HTTP-Routen für das Projekte-Panel.
import { t } from "../../shared/src/i18n.ts";
import type { FastifyInstance, FastifyReply } from "fastify";
import { ExistingProjectName, NewProjectRequest, PublishRequest, RenameProjectRequest, SaveProjectSettingsRequest } from "../../shared/src/projects.ts";
import { ProjectError, type ProjectStore, TEMPLATES } from "./projects/store.ts";
import { WorktreeError } from "./projects/worktrees.ts";

export function registerProjectRoutes(app: FastifyInstance, deps: { projects: ProjectStore }): void {
  const { projects } = deps;
  const fail = (reply: FastifyReply, err: unknown) => {
    if (err instanceof ProjectError || err instanceof WorktreeError) return reply.code(400).send({ error: err.message });
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "EEXIST") return reply.code(409).send({ error: t("Datei oder Ordner gibt es schon; es wurde nichts überschrieben.") });
    if (code === "EACCES" || code === "EPERM") return reply.code(403).send({ error: t("Keine Berechtigung im Projektordner.") });
    throw err;
  };
  const nameOf = (params: unknown) => {
    const r = ExistingProjectName.safeParse((params as { name?: string }).name);
    if (!r.success) throw new ProjectError(t("Ungültiger Projektname."));
    return r.data;
  };

  app.get("/api/projects", async () => projects.list());

  // Gesamtstatistik über alle Projekte (beim ersten Aufruf langsam, danach aus dem Zwischenspeicher)
  app.get("/api/projects-stats", { config: { rateLimit: { max: 6, timeWindow: "1 minute" } } }, async () => projects.allStats());

  app.get("/api/projects/templates", async () => ({
    // Namen/Beschreibungen der mitgelieferten Vorlagen in der Sprache der Anfrage
    templates: TEMPLATES.templates.map((tpl) => ({ id: tpl.id, name: t(tpl.name), description: t(tpl.description) })),
    options: Object.values(TEMPLATES.options).map((tpl) => ({ id: tpl.id, name: t(tpl.name), description: t(tpl.description) })),
  }));

  app.post("/api/projects", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req, reply) => {
    const body = NewProjectRequest.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? t("Ungültige Angaben.") });
    try {
      return await projects.create(body.data);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/projects/:name/archive", async (req, reply) => {
    try {
      return { path: await projects.archive(nameOf(req.params)) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Zu GitHub hochladen: Stand und Ausführen (commit, push, ggf. neues Repo über gh)
  app.get("/api/projects/:name/git-status", async (req, reply) => {
    try {
      return await projects.gitStatus(nameOf(req.params));
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/projects/:name/publish", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    const body = PublishRequest.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? t("Ungültige Angaben.") });
    try {
      return await projects.publish(nameOf(req.params), body.data);
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Arbeitskopien (git worktree): Liste, übernehmen, Stand holen, entfernen. Angelegt werden sie beim Sitzungsstart.
  const copyOf = (params: unknown) => (params as { copy: string }).copy;
  app.get("/api/projects/:name/worktrees", async (req, reply) => {
    try {
      const name = nameOf(req.params);
      await projects.projectPath(name);
      return await projects.worktrees.list(name);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/projects/:name/worktrees/:copy/merge", async (req, reply) => {
    const message = (req.body as { commitMessage?: unknown } | undefined)?.commitMessage;
    if (message !== undefined && (typeof message !== "string" || !message.trim() || message.length > 2000)) return reply.code(400).send({ error: t("Ungültige Angaben.") });
    try {
      return await projects.worktrees.merge(nameOf(req.params), copyOf(req.params), typeof message === "string" ? message.trim() : null);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/projects/:name/worktrees/:copy/update", async (req, reply) => {
    try {
      return await projects.worktrees.update(nameOf(req.params), copyOf(req.params));
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.delete<{ Params: { name: string; copy: string }; Querystring: { discard?: string } }>("/api/projects/:name/worktrees/:copy", async (req, reply) => {
    try {
      await projects.worktrees.remove(nameOf(req.params), copyOf(req.params), req.query.discard === "1");
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/projects/:name/stats-exclude", async (req, reply) => {
    const exclude = (req.body as { exclude?: unknown } | undefined)?.exclude;
    if (typeof exclude !== "boolean") return reply.code(400).send({ error: t("Ungültige Angaben.") });
    try {
      await projects.setExcludedFromTotals(nameOf(req.params), exclude);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/projects/:name/rename", async (req, reply) => {
    const body = RenameProjectRequest.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: t("Ungültiger Name.") });
    try {
      return await projects.renameProject(nameOf(req.params), body.data.name.trim());
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/projects/:name/restore", async (req, reply) => {
    try {
      return { path: await projects.restore(nameOf(req.params)) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get("/api/projects/:name/settings", async (req, reply) => {
    try {
      const name = nameOf(req.params);
      return { name, ...(await projects.settings(name)) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Kennzahlen inkl. Codezeilen; liest alle Dateien des Projekts, daher begrenzt
  app.get("/api/projects/:name/info", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req, reply) => {
    try {
      return await projects.info(nameOf(req.params));
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Statistik: Entstehung, investierte Zeit, Aktivität (liest git-Verlauf und KI-Verläufe)
  app.get("/api/projects/:name/stats", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req, reply) => {
    try {
      return await projects.stats(nameOf(req.params));
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.put("/api/projects/:name/settings", async (req, reply) => {
    const body = SaveProjectSettingsRequest.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: t("Ungültige Angaben.") });
    try {
      return await projects.saveSettings(nameOf(req.params), body.data.description, body.data.settings);
    } catch (err) {
      return fail(reply, err);
    }
  });
}
