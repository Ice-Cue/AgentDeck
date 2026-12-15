// API für Einstellungen, Layouts, Themes, Keymaps, Geräte und Export/Import.
import { t } from "../../shared/src/i18n.ts";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { type ConfigStore, DEVICE_DOCS, type DeviceDocKind, ValidationError } from "./config-store.ts";

const DeviceCreate = z.strictObject({ name: z.string().trim().min(1).max(60), kind: z.enum(["desktop", "mobile"]) });
const DevicePatch = z.strictObject({
  name: z.string().trim().min(1).max(60).optional(),
  kind: z.enum(["desktop", "mobile"]).optional(),
});

function handle(reply: FastifyReply, fn: () => unknown) {
  try {
    return fn() ?? { ok: true };
  } catch (err) {
    if (err instanceof ValidationError) return reply.code(400).send({ error: err.message });
    throw err;
  }
}

function deviceDocKind(raw: string): DeviceDocKind | null {
  return raw in DEVICE_DOCS ? (raw as DeviceDocKind) : null;
}


// Einstellungen speichern: { set, unset } = nur diese Schlüssel ändern, mit dem aktuellen Stand zusammengeführt
// (Oberfläche). { values } = ganzer Stand (Import, ältere Oberflächen). Früher schickte die Oberfläche immer den
// ganzen Stand: Ein alter Tab machte dann Änderungen eines anderen Geräts still rückgängig.
function settingsBody(body: unknown, current: () => Record<string, unknown>): unknown {
  const b = (body ?? {}) as { values?: unknown; set?: unknown; unset?: unknown };
  if (b.set === undefined && b.unset === undefined) return b.values;
  const set = b.set && typeof b.set === "object" && !Array.isArray(b.set) ? (b.set as Record<string, unknown>) : {};
  const unset = Array.isArray(b.unset) ? b.unset.filter((k): k is string => typeof k === "string") : [];
  const next: Record<string, unknown> = { ...current(), ...set };
  for (const k of unset) delete next[k];
  return next;
}

export function registerConfigRoutes(app: FastifyInstance, store: ConfigStore, onGlobalSettingsChanged: () => void = () => {}): void {
  app.get<{ Querystring: { device?: string } }>("/api/state", async (req, reply) =>
    handle(reply, () => store.bundle(typeof req.query.device === "string" ? req.query.device : undefined)),
  );

  app.post("/api/devices", async (req, reply) => {
    const body = DeviceCreate.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: t("Name (1–60 Zeichen) und Typ angeben.") });
    return handle(reply, () => store.createDevice(body.data.name, body.data.kind));
  });

  app.patch<{ Params: { id: string } }>("/api/devices/:id", async (req, reply) => {
    const body = DevicePatch.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: t("Ungültige Angaben.") });
    return handle(reply, () => store.updateDevice(req.params.id, body.data));
  });

  app.delete<{ Params: { id: string } }>("/api/devices/:id", async (req, reply) =>
    handle(reply, () => store.deleteDevice(req.params.id)),
  );

  app.put("/api/settings/global", async (req, reply) =>
    handle(reply, () => {
      const values = store.setGlobalSettings(settingsBody(req.body, () => store.getGlobalSettings()));
      onGlobalSettingsChanged();
      return { values };
    }),
  );

  app.put<{ Params: { id: string } }>("/api/devices/:id/settings", async (req, reply) =>
    handle(reply, () => ({ values: store.setDeviceSettings(req.params.id, settingsBody(req.body, () => store.getDeviceSettings(req.params.id))) })),
  );

  app.put<{ Params: { id: string; doc: string } }>("/api/devices/:id/docs/:doc", async (req, reply) => {
    const kind = deviceDocKind(req.params.doc);
    if (!kind) return reply.code(404).send({ error: t("Unbekanntes Dokument.") });
    return handle(reply, () => store.setDeviceDoc(req.params.id, kind, (req.body as { data?: unknown })?.data ?? null));
  });

  app.put("/api/layouts", async (req, reply) =>
    handle(reply, () => store.setLayouts((req.body as { templates?: unknown })?.templates)),
  );

  app.put("/api/layout-defaults", async (req, reply) =>
    handle(reply, () => store.setLayoutDefaults((req.body as { defaults?: unknown })?.defaults)),
  );

  app.put("/api/themes", async (req, reply) =>
    handle(reply, () => store.setThemes((req.body as { themes?: unknown })?.themes)),
  );

  app.get("/api/export", async (_req, reply) => {
    const date = new Date().toISOString().slice(0, 10);
    reply.header("Content-Disposition", `attachment; filename="agentdeck-einstellungen-${date}.json"`);
    return store.exportAll();
  });

  app.post("/api/import", { bodyLimit: 5 * 1024 * 1024 }, async (req, reply) =>
    handle(reply, () => {
      const warnings = store.importAll((req.body as { bundle?: unknown })?.bundle);
      onGlobalSettingsChanged();
      return { ok: true, warnings };
    }),
  );
}
