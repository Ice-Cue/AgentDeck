// API und WebSocket für Terminals.
//   Binärrahmen  = Terminaldaten (beide Richtungen, UTF-8)
//   Textrahmen   = Steuerung als JSON (resize vom Browser; exit/error vom Server)
import { lang, t } from "../../shared/src/i18n.ts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { join } from "node:path";
import type { WebSocket } from "ws";
import { NewTerminalRequest, type SelPoint, type TermClientMsg, type TermServerMsg } from "../../shared/src/api.ts";
import { resolveSetting } from "../../shared/src/settings.ts";
import type { Config } from "./config.ts";
import type { ConfigStore } from "./config-store.ts";
import { TerminalError, type TerminalManager } from "./terminals/manager.ts";
import type { SshHosts } from "./ssh/hosts.ts";
import { remoteShellCommand } from "./ssh/remote.ts";

const MAX_BUFFERED = 2 * 1024 * 1024;
// So oft wird je offenem Terminal geprüft, ob tmux im Markiermodus steht (Anzeige angehalten)
const MODE_POLL_MS = 1000;

function clampSize(v: unknown, min: number, max: number, def: number): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : def;
}

// Punkte für das Markieren per Finger prüfen (Zahlen in sinnvollen Grenzen); sonst null
function parsePoint(p: unknown): SelPoint | null {
  if (!p || typeof p !== "object") return null;
  const ok = (v: unknown, max: number) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
  const o = p as { abs?: { x?: unknown; y?: unknown }; screen?: { c?: unknown; r?: unknown } };
  if (o.abs && ok(o.abs.x, 10_000) && ok(o.abs.y, 10_000_000)) return { abs: { x: o.abs.x as number, y: o.abs.y as number } };
  if (o.screen && ok(o.screen.c, 10_000) && ok(o.screen.r, 10_000)) return { screen: { c: o.screen.c as number, r: o.screen.r as number } };
  return null;
}
function parseSel(msg: { a?: unknown; b?: unknown; scroll?: unknown }): { a: SelPoint; b: SelPoint; scroll?: number } | null {
  const a = parsePoint(msg.a);
  const b = parsePoint(msg.b);
  if (!a || !b) return null;
  const scroll = msg.scroll === -1 || msg.scroll === 1 ? msg.scroll : undefined;
  return scroll ? { a, b, scroll } : { a, b };
}

// Nur automatische Terminal-Antworten: Fokus (CSI I / CSI O), Geräteattribute (CSI ? … c, CSI > … c),
// Cursor-/Statusberichte (CSI … R, CSI … n), Farbabfragen (OSC 10/11 …) und Maus-Meldungen (tmux „mouse on“:
// Scrollen, Klicken, Markieren; SGR CSI < … M/m und alt CSI M + 3 Bytes). Lesen und Scrollen ist kein Tippen.
export const AUTO_REPLY = /^(?:\x1b\[[IO]|\x1b\[[?>]?[\d;]*[cRn]|\x1b\][\d;]*[^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[<[\d;]*[Mm]|\x1b\[M[\s\S]{3})+$/;

export function registerTerminalRoutes(
  app: FastifyInstance,
  deps: {
    terminals: TerminalManager;
    store: ConfigStore;
    config: Config;
    originAllowed: (req: FastifyRequest) => boolean;
    hosts: SshHosts;
    // trennt die Verbindung beim Abmelden, Passwortwechsel und Ablauf der Login-Sitzung (app.ts)
    trackSocket: (socket: WebSocket, req: FastifyRequest) => void;
    // Zeiterfassung: Eingabe in dieser Sitzung (höchstens alle 20 s gemeldet)
    activity?: (terminalId: string) => void;
    // Benachrichtigungen: letzte Eingabe je Sitzung (wer tippt, bekommt keine Meldung)
    onInput?: (terminalId: string) => void;
  },
): void {
  const { terminals, store, config } = deps;
  const fail = (reply: FastifyReply, err: unknown) => {
    if (err instanceof TerminalError) return reply.code(400).send({ error: err.message });
    throw err;
  };
  const setting = (key: string) => resolveSetting(key, { global: store.getGlobalSettings() }).value;

  app.get("/api/terminals", async () => terminals.list());

  app.post("/api/terminals", async (req, reply) => {
    const body = NewTerminalRequest.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: t("Ungültige Angaben.") });
    const shell = (setting("terminal.shell") as string) || "/bin/bash";
    // Shell auf einem SSH-Host
    if (body.data.host) {
      const h = deps.hosts.get(body.data.host);
      if (!h) return reply.code(400).send({ error: t("Host nicht gefunden.") });
      const cwd = body.data.cwd || h.defaultCwd || "~";
      try {
        const id = await terminals.create({
          kind: "shell",
          title: body.data.title ?? `SSH · ${h.label || h.id} · ${cwd.split("/").filter(Boolean).pop() ?? cwd}`,
          cwd,
          host: h.id,
          ...remoteShellCommand(h.id, cwd),
          ...(body.data.cols ? { cols: body.data.cols } : {}),
          ...(body.data.rows ? { rows: body.data.rows } : {}),
        });
        return { id };
      } catch (err) {
        return fail(reply, err);
      }
    }
    const cwd = body.data.cwd || (setting("terminal.defaultCwd") as string) || config.paths.projects;
    try {
      const id = await terminals.create({
        kind: "shell",
        title: body.data.title ?? `Shell · ${cwd.split("/").filter(Boolean).pop() ?? "/"}`,
        cwd,
        command: [shell, "-l"],
        ...(body.data.cols ? { cols: body.data.cols } : {}),
        ...(body.data.rows ? { rows: body.data.rows } : {}),
      });
      return { id };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Inhalt als Text (Markieren/Kopieren am Handy, wo xterm keine Touch-Auswahl kann)
  app.get<{ Params: { id: string }; Querystring: { lines?: string } }>("/api/terminals/:id/text", async (req, reply) => {
    try {
      const lines = clampSize(req.query.lines, 50, 50_000, 3000);
      return { text: await terminals.text(req.params.id, lines) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post<{ Params: { id: string } }>("/api/terminals/:id/end", async (req, reply) => {
    try {
      await terminals.end(req.params.id);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post<{ Params: { id: string } }>("/api/terminals/:id/restart", async (req, reply) => {
    try {
      return { id: await terminals.restart(req.params.id) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.patch<{ Params: { id: string } }>("/api/terminals/:id", async (req, reply) => {
    const title = (req.body as { title?: unknown })?.title;
    if (typeof title !== "string" || !title.trim()) return reply.code(400).send({ error: t("Titel fehlt.") });
    let program: "live" | "gespeichert" | "kein-claude" | "nicht-gefunden" | "aus" = "aus";
    try {
      const before = terminals.getRow(req.params.id);
      terminals.rename(req.params.id, title.trim());
      // Auch in Claude umbenennen – nicht, wenn damit nur wieder der automatische Name gelten soll
      const after = terminals.getRow(req.params.id);
      if (setting("terminal.renameInClaude") && after?.custom_title && after.custom_title !== before?.live_title) {
        const root = String(setting("ai.profilesRoot") || "") || join(terminals.homeDir, ".ai-profiles");
        program = await terminals.renameInClaude(req.params.id, after.custom_title, root).catch(() => "nicht-gefunden" as const);
      }
    } catch (err) {
      return fail(reply, err);
    }
    return { ok: true, program };
  });

  app.delete<{ Params: { id: string } }>("/api/terminals/:id", async (req, reply) => {
    try {
      terminals.remove(req.params.id);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get<{ Params: { id: string }; Querystring: { cols?: string; rows?: string; device?: string } }>(
    "/ws/term/:id",
    {
      websocket: true,
      preValidation: async (req, reply) => {
        if (!deps.originAllowed(req)) return reply.code(403).send({ error: t("Ursprung nicht erlaubt.") });
        if (!req.session) return reply.code(401).send({ error: t("Nicht angemeldet.") });
      },
    },
    (socket, req) => {
      // Sprache der Verbindung festhalten (Rückrufe des Terminals laufen nicht im Kontext der Anfrage)
      const l = lang();
      deps.trackSocket(socket, req);
      const send = (msg: TermServerMsg) => {
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
      };
      const cols = clampSize(req.query.cols, 10, 1000, 100);
      const rows = clampSize(req.query.rows, 5, 500, 30);
      const device = typeof req.query.device === "string" ? store.getDevice(req.query.device)?.name ?? "Unbekannt" : "Unbekannt";

      let attached: ReturnType<TerminalManager["attach"]>;
      try {
        attached = terminals.attach(req.params.id, cols, rows, device);
      } catch (err) {
        send({ type: "error", message: (err as Error).message });
        socket.close(4004, t("nicht verfügbar", undefined, l));
        return;
      }
      const { proc, detach } = attached;

      // Ausgabe → Browser, mit Gegendruck, falls der Browser nicht nachkommt
      proc.onData((data) => {
        if (socket.readyState !== socket.OPEN) return;
        socket.send(Buffer.from(data, "utf8"), { binary: true });
        if (socket.bufferedAmount > MAX_BUFFERED) {
          proc.pause();
          const resume = setInterval(() => {
            if (socket.readyState !== socket.OPEN || socket.bufferedAmount < MAX_BUFFERED / 4) {
              clearInterval(resume);
              proc.resume();
            }
          }, 50);
        }
      });
      proc.onExit(() => {
        // tmux-Client beendet: die Sitzung ist zu Ende (Shell verlassen oder beendet)
        void terminals.sync().finally(() => {
          send({ type: "exit", reason: t("Sitzung beendet", undefined, l) });
          socket.close(4000, t("beendet", undefined, l));
        });
      });

      // Markiermodus beobachten: Im Markiermodus zeigt tmux keine neue Ausgabe, das Terminal wirkt eingefroren.
      // Ohne Markierung und ganz unten (z. B. nach einem Klick, der die Markierung aufhebt) wird er beim zweiten
      // Blick in Folge beendet; sonst erfährt der Browser davon und zeigt einen Hinweis mit „Weiter“.
      let pausedKey = "";
      let idleSeen = false;
      let pollBusy = false;
      const pollMode = async () => {
        if (pollBusy || socket.readyState !== socket.OPEN) return;
        pollBusy = true;
        try {
          const st = await terminals.copyModeState(req.params.id);
          if (!st) return;
          const idle = st.mode && st.copy && !st.present && st.oy === 0;
          if (idle && idleSeen) {
            idleSeen = false;
            await terminals.cancelCopyMode(req.params.id);
            st.mode = false;
          } else idleSeen = idle;
          const key = st.mode ? `1:${st.present ? 1 : 0}:${st.oy}` : "0";
          if (key !== pausedKey) {
            pausedKey = key;
            send({ type: "paused", mode: st.mode, present: st.present, oy: st.oy });
          }
        } catch {
          /* Sitzung weg o. Ä. */
        } finally {
          pollBusy = false;
        }
      };
      const modeTimer = setInterval(() => void pollMode(), MODE_POLL_MS);
      socket.on("close", () => clearInterval(modeTimer));

      let lastMark = 0;
      let lastClaim = 0;
      let selBusy = false;
      let selNext: { req: { a: SelPoint; b: SelPoint; scroll?: number } | null } | null = null;
      const runSel = async () => {
        selBusy = true;
        while (selNext) {
          const job = selNext.req;
          selNext = null;
          try {
            const info = await terminals.selection(req.params.id, job);
            if (info && socket.readyState === socket.OPEN) socket.send(JSON.stringify({ type: "sel", ...info } satisfies TermServerMsg));
          } catch {
            /* Sitzung weg o. Ä. */
          }
        }
        selBusy = false;
      };
      socket.on("message", (data, isBinary) => {
        if (isBinary) {
          const text = Buffer.isBuffer(data) ? data.toString("utf8") : Buffer.concat(data as Buffer[]).toString("utf8");
          // Automatische Antworten des Browser-Terminals (Fokus an/aus, Geräte- und Cursorberichte) sind keine Eingabe
          if (!AUTO_REPLY.test(text)) deps.onInput?.(req.params.id);
          if (deps.activity && Date.now() - lastMark > 20_000) {
            lastMark = Date.now();
            deps.activity(req.params.id);
          }
          proc.write(text);
          return;
        }
        let msg: TermClientMsg;
        try {
          msg = JSON.parse(String(data)) as TermClientMsg;
        } catch {
          return;
        }
        if (msg.type === "resize") {
          proc.resize(clampSize(msg.cols, 10, 1000, cols), clampSize(msg.rows, 5, 500, rows));
        } else if (msg.type === "claim" && Date.now() - lastClaim > 250) {
          // Dieser Browser wird gerade benutzt: Seine Größe gilt für das tmux-Fenster, die anderen Clients
          // (andere Geräte, versteckte Panels) werden ignoriert. Direkt nach dem Anhängen kennt tmux den
          // Client evtl. noch nicht, darum einmal nachfassen.
          lastClaim = Date.now();
          const claim = (retry: boolean) =>
            terminals.claim(req.params.id, proc.pid).then(
              (ok) => {
                if (!ok && retry) setTimeout(() => void claim(false), 300);
              },
              () => {},
            );
          void claim(true);
        } else if (msg.type === "sel-set" || msg.type === "sel-info") {
          // Markieren per Finger: immer nur ein Auftrag gleichzeitig, beim Ziehen zählt der neueste
          const job = msg.type === "sel-set" ? parseSel(msg) : null;
          if (msg.type === "sel-set" && !job) return;
          selNext = { req: job };
          if (!selBusy) void runSel();
        }
      });
      socket.on("close", detach);
      socket.on("error", detach);
    },
  );
}
