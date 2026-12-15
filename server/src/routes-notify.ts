// API der Benachrichtigungen: Meldung aus einem Hook (nur Kommandozeile mit Sitzungsnachweis) und Web-Push-Abos.
import { t } from "../../shared/src/i18n.ts";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { AttentionHub } from "./notify/attention.ts";
import { PushError } from "./notify/webpush.ts";

export function registerNotifyRoutes(app: FastifyInstance, deps: { attention: AttentionHub }): void {
  const { attention } = deps;
  const fail = (reply: FastifyReply, err: unknown) => {
    if (err instanceof PushError) return reply.code(400).send({ error: err.message });
    throw err;
  };

  // Hook eines KI-Werkzeugs (cli/notify.ts): Sitzung kommt aus X-AgentDeck-Session(-Key), nie aus dem Body
  app.post("/api/ai/attention", async (req, reply) => {
    const session = req.cliSession;
    if (!session) return reply.code(403).send({ error: t("Nur aus einer AgentDeck-Sitzung.") });
    const b = (req.body ?? {}) as { kind?: unknown; text?: unknown; sessionId?: unknown };
    const kind = b.kind === "waiting" ? "waiting" : b.kind === "done" ? "done" : null;
    if (!kind) return reply.code(400).send({ error: t("kind fehlt.") });
    // Stand der Runde merken (automatischer Profilwechsel), unabhängig davon, ob benachrichtigt wird
    attention.turn(session, kind, typeof b.sessionId === "string" && /^[0-9a-fA-F-]{8,64}$/.test(b.sessionId) ? b.sessionId : null);
    // ohne catch beendete ein Fehler darin (z. B. Platte voll beim Abo-Aufräumen) den ganzen Server
    attention.notify(session, kind, typeof b.text === "string" ? b.text.slice(0, 2000) : "").catch((err: Error) => req.log.warn({ err: err.message }, "Benachrichtigung fehlgeschlagen"));
    return { ok: true };
  });

  app.get("/api/push/key", async () => ({ publicKey: attention.vapid.publicKey, devices: attention.devicesWithPush() }));

  app.post("/api/push/subscribe", async (req, reply) => {
    try {
      const b = (req.body ?? {}) as { device?: unknown; subscription?: unknown };
      if (typeof b.device !== "string" || !b.device) throw new PushError(t("Gerät fehlt."));
      const sub = b.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined;
      if (typeof sub?.endpoint !== "string" || typeof sub.keys?.p256dh !== "string" || typeof sub.keys?.auth !== "string") throw new PushError(t("Ungültiges Abo."));
      attention.subscribe(b.device.slice(0, 80), { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, String(req.headers["user-agent"] ?? ""));
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/push/unsubscribe", async (req) => {
    const endpoint = (req.body as { endpoint?: unknown } | undefined)?.endpoint;
    if (typeof endpoint === "string") attention.unsubscribe(endpoint);
    return { ok: true };
  });

  app.post("/api/push/test", async (req, reply) => {
    const device = (req.body as { device?: unknown } | undefined)?.device;
    if (typeof device !== "string" || !device) return reply.code(400).send({ error: t("Gerät fehlt.") });
    const r = await attention.test(device);
    if (!r.sent) return reply.code(400).send({ error: r.errors[0] ?? t("Für dieses Gerät ist kein Push eingerichtet.") });
    return { ok: true, sent: r.sent };
  });
}
