// Einstellungen → KI-Sitzungen → Freigaben (Auto-Modus): Liste anzeigen und speichern.
// Speichern nur mit Passwort (zählt wie ein Anmeldeversuch). Die Kommandozeile
// (deck) kommt hier nicht heran, sie darf nur die Routen aus CLI_ROUTES.
import type { FastifyInstance, FastifyRequest } from "fastify";
import { type AutoModeResponse, SaveAutoModeRequest, type SaveAutoModeResponse } from "../../shared/src/automode.ts";
import { type AiStore } from "./ai/ai-store.ts";
import { AutoModeStore } from "./ai/automode.ts";

export function registerAutoModeRoutes(
  app: FastifyInstance,
  deps: {
    ai: AiStore;
    store: AutoModeStore;
    // null = in Ordnung, sonst HTTP-Code + Meldung
    confirmPassword: (req: FastifyRequest, password: string) => Promise<{ code: number; error: string; retryAfter?: number } | null>;
  },
): void {
  const { ai, store } = deps;
  const claudeProfiles = () => ai.profiles().filter((p) => p.providerId === "claude");

  app.get("/api/automode", async (): Promise<AutoModeResponse> => {
    const cfg = store.get();
    return {
      configured: cfg !== null,
      shared: cfg?.shared ?? [],
      updatedAt: cfg?.updatedAt ?? null,
      profiles: claudeProfiles().map((p) => {
        const cur = AutoModeStore.current(p.configDir);
        return {
          id: p.id,
          name: p.name,
          configDir: p.configDir,
          settings: cfg?.profiles[p.id] ?? { useShared: true, extra: [] },
          current: cur.lines,
          error: cur.error,
        };
      }),
    };
  });

  app.put("/api/automode", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply): Promise<SaveAutoModeResponse | undefined> => {
    const parsed = SaveAutoModeRequest.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
    }
    const denied = await deps.confirmPassword(req, parsed.data.password);
    if (denied) {
      if (denied.retryAfter) reply.header("Retry-After", String(denied.retryAfter));
      return reply.code(denied.code).send({ error: denied.error });
    }
    const profiles = claudeProfiles();
    const known = new Set(profiles.map((p) => p.id));
    const cfg = { ...parsed.data.config, profiles: Object.fromEntries(Object.entries(parsed.data.config.profiles).filter(([id]) => known.has(id))) };
    const backupDir = store.newBackupDir();
    store.save(cfg, backupDir);
    const written = profiles.map((p) => {
      try {
        return { id: p.id, name: p.name, ...store.apply(p.id, p.configDir, backupDir) };
      } catch (err) {
        return { id: p.id, name: p.name, changed: false, error: (err as Error).message };
      }
    });
    req.log.info({ profiles: written.filter((w) => w.changed).map((w) => w.id), backupDir }, "Auto-Modus-Freigaben gespeichert");
    return { ok: true, written, backupDir };
  });
}
