// API fürs Panel „Speicherplatz“: suchen, Ergebnis, Gewähltes löschen (storage/storage.ts)
import type { FastifyInstance, FastifyReply } from "fastify";
import { t } from "../../shared/src/i18n.ts";
import type { CleanResult, StorageState } from "../../shared/src/storage.ts";
import { type Storage, StorageError } from "./storage/storage.ts";

export function registerStorageRoutes(app: FastifyInstance, storage: Storage): void {
  const fail = (reply: FastifyReply, err: unknown) => {
    if (err instanceof StorageError) return reply.code(400).send({ error: err.message });
    throw err;
  };
  app.get("/api/storage", async (): Promise<StorageState> => storage.state());

  // läuft im Hintergrund, Stand über GET
  app.post("/api/storage/scan", async (_req, reply) => {
    if (storage.state().busy) return fail(reply, new StorageError(t("Es läuft schon eine Suche oder ein Aufräumen.")));
    void storage.scan().catch((err: Error) => app.log.warn(`Speicherplatz: ${err.message}`));
    return { started: true };
  });

  app.post<{ Body: { ids?: unknown } }>("/api/storage/clean", async (req, reply): Promise<CleanResult | undefined> => {
    try {
      const ids = req.body?.ids;
      if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every((x) => typeof x === "string" && /^[0-9a-f]{20}$/.test(x))) throw new StorageError(t("Nichts ausgewählt."));
      const r = await storage.clean(ids as string[]);
      app.log.info(`Speicherplatz: ${r.freed} Bytes gelöscht, ${r.failed.length} übersprungen`);
      return r;
    } catch (err) {
      return fail(reply, err);
    }
  });
}
