// Aufbau des HTTP-Servers: Sicherheit, Login, API, WebSocket, Weboberfläche.
import { lang, t, tn } from "../../shared/src/i18n.ts";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import type { WebSocket } from "ws";
import { ChangePasswordRequest, LoginRequest, type ServerEvent, type SessionInfo, type SystemInfo } from "../../shared/src/api.ts";
import { Credentials } from "./auth/credentials.ts";
import { LoginGuard } from "./auth/login-guard.ts";
import { checkPasswordStrength, hashPassword, verifyPassword } from "./auth/password.ts";
import { type Session, SessionStore } from "./auth/sessions.ts";
import type { LoadedConfig } from "./config.ts";
import { ConfigStore } from "./config-store.ts";
import { registerConfigRoutes } from "./routes-config.ts";
import { registerTerminalRoutes } from "./routes-terminals.ts";
import { registerAiRoutes } from "./routes-ai.ts";
import { registerAutoModeRoutes } from "./routes-automode.ts";
import { AutoModeStore } from "./ai/automode.ts";
import { AiStore } from "./ai/ai-store.ts";
import { TerminalManager } from "./terminals/manager.ts";
import { FIXED, resolveSetting } from "../../shared/src/settings.ts";
import { openDatabase } from "./db.ts";
import { ActivityTracker } from "./projects/activity.ts";
import { UpdateChecker } from "./update.ts";
import { registerFileRoutes } from "./routes-files.ts";
import { registerSambaRoutes } from "./routes-samba.ts";
import { registerSystemRoutes } from "./routes-system.ts";
import { SystemLoadMeter } from "./system-load.ts";
import { registerDesktopRoutes } from "./desktop.ts";
import { registerFirewallRoutes } from "./routes-firewall.ts";
import { FirewallPorts } from "./firewall/ports.ts";
import { registerProjectRoutes } from "./routes-projects.ts";
import { registerGpuRoutes } from "./routes-gpu.ts";
import { registerSshRoutes } from "./routes-ssh.ts";
import { SshHosts } from "./ssh/hosts.ts";
import { SshKeys } from "./ssh/keys.ts";
import { SftpTarget, SshPool } from "./files/sftp.ts";
import { GpuQueue } from "./gpu/queue.ts";
import { ProjectStore } from "./projects/store.ts";
import { FileRoots, validName } from "./files/roots.ts";
import { LocalTarget } from "./files/target.ts";
import { WatchHub } from "./files/watch.ts";
import { registerWikiRoutes } from "./routes-wiki.ts";
import { registerStorageRoutes } from "./routes-storage.ts";
import { Storage } from "./storage/storage.ts";
import { registerWikiSnapshotRoutes } from "./routes-wiki-snapshots.ts";
import { VaultGit } from "./wiki/vault-git.ts";
import { ensureWikiScaffold, freshInstallLang } from "./wiki/scaffold.ts";
import { sharedMemoryPath } from "./ai/memory.ts";
import { AttentionHub } from "./notify/attention.ts";
import { registerNotifyRoutes } from "./routes-notify.ts";
import { installLangSource, runWithRequestLang } from "./i18n-context.ts";

declare module "fastify" {
  interface FastifyRequest {
    session: Session | null;
    sessionToken: string | undefined;
    // gesetzt bei Aufrufen von deck-blender/deck-comfy (Kommandozeile auf der VM): ID der Terminal-Sitzung oder ""
    cliSession: string | undefined;
  }
  interface FastifyReply {
    cspNonce: string;
  }
}

export const VERSION: string = (() => {
  try {
    const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version?: string };
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
})();

// git-Stand der eingespielten Fassung: install.sh bzw. der Docker-Build schreiben REVISION ins App-Verzeichnis
const REVISION: { revision: string | null; deployedAt: number | null } = (() => {
  try {
    const file = new URL("../../REVISION", import.meta.url);
    const rev = readFileSync(file, "utf8").trim();
    return { revision: /^[0-9a-f]{4,40}$/.test(rev) ? rev : null, deployedAt: Math.round(statSync(file).mtimeMs) };
  } catch {
    return { revision: null, deployedAt: null };
  }
})();

// Ohne Anmeldung erreichbare API-Pfade
const PUBLIC_API = new Set(["/api/health", "/api/session", "/api/login"]);
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// Aufrufe der Kommandozeile (deck-blender, deck-comfy): nur diese Pfade, nie Freigeben/Ablehnen/Token.
// Freigaben bleiben beim Menschen im GPU-Panel.
const CLI_ROUTES: [string, RegExp][] = [
  ["GET", /^\/api\/gpu$/],
  ["GET", /^\/api\/gpu\/jobs\/[0-9a-f]{6,40}$/],
  ["GET", /^\/api\/gpu\/jobs\/[0-9a-f]{6,40}\/inputs$/],
  ["POST", /^\/api\/gpu\/jobs$/],
  ["POST", /^\/api\/gpu\/jobs\/[0-9a-f]{6,40}\/cancel$/],
  ["GET", /^\/api\/gpu\/models$/],
  ["POST", /^\/api\/gpu\/models\/refresh$/],
  // Hooks der KI-Werkzeuge: „fertig“ / „wartet“ (cli/notify.ts)
  ["POST", /^\/api\/ai\/attention$/],
  // deck-project: Projekt anlegen wie über „Projekt erstellen“ (Vorlagen lesen, anlegen; nichts überschreiben)
  ["GET", /^\/api\/projects\/templates$/],
  ["POST", /^\/api\/projects$/],
];

// Schlüssel der Kommandozeile: Datei im Datenordner (nur für den Benutzer deck lesbar)
function cliToken(dataDir: string): string {
  const dir = join(dataDir, "secrets");
  const file = join(dir, "cli-token");
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(file, randomBytes(32).toString("base64url"), { mode: 0o600, flag: "wx" });
  }
  chmodSync(file, 0o600);
  return readFileSync(file, "utf8").trim();
}

// Sperre nach Fehlversuchen beim Anmelden (Minuten aufgerundet)
function tooManyAttempts(retryAfterSec: number): string {
  return tn(Math.ceil(retryAfterSec / 60), "Zu viele Fehlversuche. Bitte in einer Minute erneut versuchen.", "Zu viele Fehlversuche. Bitte in {n} Minuten erneut versuchen.");
}

export function isLoopback(host: string): boolean {
  return host === "127.0.0.1" || host === "::1" || host === "localhost";
}

// style-src erlaubt zusätzlich <style>-Elemente mit der Nonce dieser Seite
// (CodeMirror und Dockview fügen ihre Styles so ein).
// style-src-attr: xterm.js setzt Truecolor-Farben (#rrggbb, z. B. die tmux-Markierfarbe oder Farben von
// Claude Code) per style-Attribut am Zeichen; ohne diese Freigabe verwirft der Browser sie. Erlaubt nur
// Inline-Styles an Elementen, keine <style>-Blöcke und kein Skript.
const cspFor = (nonce: string) => [
  "default-src 'self'",
  "script-src 'self'",
  `style-src 'self' 'nonce-${nonce}'`,
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export async function buildApp(loaded: LoadedConfig): Promise<FastifyInstance> {
  const { config } = loaded;
  const app = Fastify({
    logger: {
      level: process.env.AGENTDECK_LOG_LEVEL ?? "info",
      // Vorschau-Links enthalten ein Zugangs-Token: nicht ins Journal schreiben
      serializers: {
        req: (req: { method: string; url: string; ip?: string }) => ({ method: req.method, url: req.url.replace(/^\/view\/[^/?]+/, "/view/…"), remoteAddress: req.ip }),
      },
    },
    trustProxy: config.server.trustProxy.length > 0 ? config.server.trustProxy : false,
    bodyLimit: 1024 * 1024,
  });

  const db = openDatabase(config.paths.data);
  const credentials = new Credentials(config.paths.data);
  const sessions = new SessionStore(db, config.auth.sessionHours);
  const guard = new LoginGuard(config.auth);
  // Adressen bestehender Sitzungen gelten als bekannt (Gesamtsperre greift für sie nicht)
  for (const row of db.prepare("SELECT DISTINCT ip FROM sessions WHERE ip IS NOT NULL").all() as { ip: string }[]) guard.markKnown(row.ip);
  const configStore = new ConfigStore(config.paths.data);
  configStore.migrateUiMode();

  // Ereignisse an alle offenen Live-Verbindungen (kurz gebündelt)
  type BroadcastType = "terminals-changed" | "cli-install" | "gpu-changed" | "ssh-changed" | "devservers-changed";
  const sendAll = (ev: ServerEvent) => {
    const msg = JSON.stringify(ev);
    for (const ws of sockets.keys()) if (ws.readyState === ws.OPEN) ws.send(msg);
  };
  const pending = new Set<BroadcastType>();
  let flushTimer: NodeJS.Timeout | undefined;
  const broadcast = (type: BroadcastType) => {
    pending.add(type);
    flushTimer ??= setTimeout(() => {
      flushTimer = undefined;
      for (const t of pending) {
        const msg = JSON.stringify({ type: t } satisfies ServerEvent);
        for (const ws of sockets.keys()) if (ws.readyState === ws.OPEN) ws.send(msg);
      }
      pending.clear();
    }, 150);
  };

  const terminals = new TerminalManager(db, join(config.paths.data, "tmux", "tmux.sock"), () => broadcast("terminals-changed"));
  // tmux-Einstellungen aus dem Schema an den laufenden Server übergeben
  const applyTmuxSettings = async () => {
    const global = configStore.getGlobalSettings();
    const get = (k: string) => resolveSetting(k, { global }).value;
    try {
      if (!(await terminals.tmux.serverRunning())) return app.log.warn("tmux-Dienst läuft nicht (agentdeck-tmux)");
      await terminals.tmux.setGlobal("history-limit", String(get("tmux.historyLimit")));
      await terminals.tmux.setGlobal("mouse", get("tmux.mouse") ? "on" : "off");
      // Markierfarbe im Markiermodus; nur #rrggbb durchlassen, der Wert landet in einer tmux-Stilangabe
      const hex = (k: string, fallback: string) => {
        const v = String(get(k));
        return /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback;
      };
      await terminals.tmux.setGlobal("mode-style", `fg=${hex("tmux.selectionFg", "#1d2129")},bg=${hex("tmux.selectionBg", "#b9d4f7")}`);
    } catch (err) {
      app.log.warn(`tmux-Einstellungen nicht gesetzt: ${(err as Error).message}`);
    }
  };
  // Das Präfix __Host- erzwingt im Browser Secure, Pfad / und keine Domain.
  const cookieName = config.auth.cookieSecure ? "__Host-agentdeck" : "agentdeck";
  const setSessionCookie = (reply: FastifyReply, token: string, expiresAt: number) =>
    reply.setCookie(cookieName, token, {
      path: "/",
      httpOnly: true,
      secure: config.auth.cookieSecure,
      sameSite: "strict",
      expires: new Date(expiresAt),
    });

  const allowedOrigins = new Set(config.server.publicOrigins.map((o) => new URL(o).origin));
  if (isLoopback(config.server.bind)) {
    allowedOrigins.add(`http://127.0.0.1:${config.server.port}`);
    allowedOrigins.add(`http://localhost:${config.server.port}`);
  }
  const originAllowed = (req: FastifyRequest) =>
    typeof req.headers.origin === "string" && allowedOrigins.has(req.headers.origin);

  // Offene WebSockets je Sitzung, damit Abmelden sie sofort trennt.
  // sockets: Live-Kanal /ws (bekommt Ereignisse); termSockets: Terminal-Verbindungen /ws/term/:id
  const sockets = new Map<WebSocket, string>();
  const termSockets = new Map<WebSocket, string>();
  const closeSockets = (sessionId?: string) => {
    for (const map of [sockets, termSockets]) {
      for (const [ws, id] of map) if (!sessionId || id === sessionId) ws.close(4001, t("abgemeldet"));
    }
  };
  // Verbindungen aller anderen Sitzungen trennen.
  const closeOtherSockets = (keepId: string) => {
    for (const map of [sockets, termSockets]) {
      for (const [ws, id] of map) if (id !== keepId) ws.close(4001, t("abgemeldet"));
    }
  };
  // Terminal-Verbindung an die Login-Sitzung binden: beim Abmelden trennen, Ablauf alle 30 s prüfen
  const trackTermSocket = (socket: WebSocket, req: FastifyRequest) => {
    const l = lang();
    if (!req.session) return socket.close(4001, t("Nicht angemeldet", undefined, l));
    const token = req.sessionToken;
    termSockets.set(socket, req.session.id);
    const timer = setInterval(() => {
      if (!sessions.validate(token)) socket.close(4001, t("Sitzung abgelaufen", undefined, l));
    }, 30_000);
    socket.on("close", () => {
      clearInterval(timer);
      termSockets.delete(socket);
    });
  };

  await app.register(cookie);
  await app.register(rateLimit, { global: true, max: 600, timeWindow: "1 minute" });
  await app.register(websocket, { options: { maxPayload: 1024 * 1024 } });

  app.decorateRequest("session", null);
  app.decorateReply("cspNonce", "");
  app.decorateRequest("sessionToken", undefined);
  app.decorateRequest("cliSession", undefined);
  const cliKey = Buffer.from(cliToken(config.paths.data));
  // Sitzungs-ID der Kommandozeile nur mit passendem Schlüssel aus der Umgebung der Sitzung gültig, sonst
  // könnte jeder Aufrufer eine fremde ID angeben (z. B. eine Sitzung mit „alle freigeben“). Grenze: Jeder Prozess
  // des Benutzers deck kann <data>/secrets/cli-token lesen und den Schlüssel selbst berechnen; das schützt also
  // nur gegen Angaben ohne Zugriff auf diese Datei (bewusst, siehe verworfene KI-Abschottung).
  const sessionKeyFor = (id: string) => createHmac("sha256", cliKey).update(`session:${id}`).digest("base64url");
  terminals.sessionKeyFor = sessionKeyFor;

  // Sprache der Antworten: Cookie der Oberfläche, sonst globale Einstellung (zuerst, damit auch frühe Fehler passen)
  installLangSource(() => configStore.getGlobalLanguage());
  app.addHook("onRequest", (req, _reply, done) => runWithRequestLang(req.cookies, done));

  app.addHook("onRequest", async (req, reply) => {
    reply.cspNonce = randomBytes(16).toString("base64");
    const token = req.cookies[cookieName];
    req.sessionToken = token;
    req.session = sessions.validate(token);
    // Anmeldung „unbegrenzt“ wurde gerade verlängert: Cookie mit dem neuen Ablauf nachziehen
    if (req.session?.renewed && token) setSessionCookie(reply, token, req.session.expiresAt);
  });

  // Zustandsändernde API-Anfragen nur vom eigenen Ursprung (zusätzlich zu SameSite=Strict),
  // alle API-Pfade außer den öffentlichen nur mit gültiger Sitzung.
  // Geprüft wird das Muster der gefundenen Route, nicht die rohe Adresse: Fastify entschlüsselt
  // den Pfad vor der Routensuche, "/%61pi/…" landet also bei "/api/…". Der Hook läuft in onRequest,
  // damit fremde Anfragen abgewiesen werden, bevor ein Body eingelesen wird.
  app.addHook("onRequest", async (req, reply) => {
    const route = req.routeOptions.url;
    const path = req.url.split("?")[0] ?? "";
    // Rohe Adresse auf /api/, aber keine Route gefunden: als API-Fehler behandeln (nicht die Oberfläche ausliefern)
    if (route === undefined || !route.startsWith("/api/")) {
      if (path.startsWith("/api/") || /^\/[^/]*%/.test(path)) {
        if (!req.session) return reply.code(401).send({ error: t("Nicht angemeldet.") });
      }
      return;
    }
    // GPU-Worker: eigenes Token statt Login-Cookie, eigene Netzprüfung (routes-gpu.ts)
    if (route.startsWith("/api/worker/")) return;
    // Kommandozeile auf der VM: Schlüssel aus dem Datenordner, nur direkt über Loopback (nicht über den Proxy)
    const cli = req.headers["x-agentdeck-cli"];
    if (typeof cli === "string") {
      const remote = (req.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
      const given = Buffer.from(cli);
      const ok = isLoopback(remote) && !req.headers["x-forwarded-for"] && given.length === cliKey.length && timingSafeEqual(given, cliKey);
      if (!ok) return reply.code(401).send({ error: t("Ungültiger Schlüssel der Kommandozeile.") });
      if (!CLI_ROUTES.some(([m, rx]) => m === req.method && rx.test(path))) {
        return reply.code(403).send({ error: t("Das ist über die Kommandozeile nicht erlaubt (Freigaben nur in der Oberfläche).") });
      }
      const sid = req.headers["x-agentdeck-session"];
      const sidKey = req.headers["x-agentdeck-session-key"];
      const sidOk =
        typeof sid === "string" &&
        /^[0-9a-f]{6,40}$/.test(sid) &&
        typeof sidKey === "string" &&
        sidKey.length === sessionKeyFor(sid).length &&
        timingSafeEqual(Buffer.from(sidKey), Buffer.from(sessionKeyFor(sid)));
      req.cliSession = sidOk ? sid : "";
      return;
    }
    if (!SAFE_METHODS.has(req.method) && !originAllowed(req)) {
      req.log.warn({ origin: req.headers.origin }, "Anfrage mit fremdem oder fehlendem Origin abgelehnt");
      return reply.code(403).send({ error: t("Anfrage von unbekanntem Ursprung abgelehnt.") });
    }
    if (!PUBLIC_API.has(route) && !req.session) {
      return reply.code(401).send({ error: t("Nicht angemeldet.") });
    }
  });

  app.addHook("onSend", async (req, reply) => {
    // Dateiauslieferung setzt eine eigene, strengere CSP
    if (!reply.getHeader("Content-Security-Policy")) reply.header("Content-Security-Policy", cspFor(reply.cspNonce));
    reply.header("X-Content-Type-Options", "nosniff");
    // HTML-Ansicht (/view/…) läuft im eigenen iframe, sonst nie einbettbar
    if (!req.url.startsWith("/view/")) reply.header("X-Frame-Options", "DENY");
    reply.header("Referrer-Policy", "no-referrer");
    reply.header("Cross-Origin-Opener-Policy", "same-origin");
    reply.header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
    if (req.url.startsWith("/api/")) reply.header("Cache-Control", "no-store");
  });

  app.get("/api/health", async () => ({ ok: true, version: VERSION }));

  app.get("/api/session", async (req): Promise<SessionInfo> => ({
    authenticated: req.session !== null,
    passwordSet: credentials.isSet(),
    ...(req.session ? {} : { sessionUnlimited: resolveSetting("auth.sessionHours", { global: configStore.getGlobalSettings() }).value === 0 }),
    ...(req.session ? { expiresAt: req.session.expiresAt } : {}),
  }));

  app.post("/api/login", { bodyLimit: 16 * 1024, config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req, reply) => {
    const parsed = LoginRequest.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: t("Ungültige Anfrage.") });

    const ip = req.ip;
    // begin zählt laufende Prüfungen mit (sonst kämen gleichzeitige Anfragen alle an der Sperre vorbei)
    const attempt = guard.begin(ip);
    if (!attempt.allowed) {
      reply.header("Retry-After", String(attempt.retryAfterSec));
      return reply.code(429).send({
        error: tooManyAttempts(attempt.retryAfterSec),
        retryAfter: attempt.retryAfterSec,
      });
    }
    try {
      const hash = credentials.getHash();
      if (!hash) {
        return reply.code(503).send({
          error: t("Es ist noch kein Passwort eingerichtet. Auf dem Server ausführen: agentdeck-admin set-password"),
        });
      }

      if (!(await verifyPassword(parsed.data.password, hash))) {
        attempt.finish(false);
        req.log.warn({ ip }, "Login fehlgeschlagen");
        return reply.code(401).send({ error: t("Falsches Passwort.") });
      }

      attempt.finish(true);
      const global = configStore.getGlobalSettings();
      // 0 = unbegrenzt (Haken neben der Stundenzahl) oder Haken „Angemeldet bleiben“ beim Anmelden:
      // Ablauf verschiebt sich bei Nutzung
      const hours = resolveSetting("auth.sessionHours", { global }).value as number;
      const unlimited = hours === 0 || parsed.data.remember === true;
      const { token, expiresAt } = sessions.create(ip, req.headers["user-agent"], hours, unlimited);
      setSessionCookie(reply, token, expiresAt);
      req.log.info({ ip }, "Login erfolgreich");
      return { ok: true, expiresAt };
    } finally {
      attempt.finish(null);
    }
  });

  // Vorschau-Links (/view/…) beim Abmelden ungültig machen; gesetzt, sobald die Datei-Routen stehen
  let dropViews: (match: (session: string) => boolean) => void = () => {};
  app.post("/api/logout", async (req, reply) => {
    if (req.session) closeSockets(req.session.id);
    const own = req.session?.id;
    if (own) dropViews((s) => s === own);
    sessions.delete(req.sessionToken);
    reply.clearCookie(cookieName, { path: "/", secure: config.auth.cookieSecure, sameSite: "strict", httpOnly: true });
    return { ok: true };
  });

  app.post("/api/logout-all", async (req, reply) => {
    const n = sessions.deleteAll();
    closeSockets();
    dropViews(() => true);
    reply.clearCookie(cookieName, { path: "/", secure: config.auth.cookieSecure, sameSite: "strict", httpOnly: true });
    req.log.info({ sessions: n }, "Alle Sitzungen abgemeldet");
    return { ok: true, sessions: n };
  });

  // Passwort ändern: altes Passwort prüfen (zählt wie ein Anmeldeversuch),
  // neues speichern, alle anderen Geräte abmelden. Dieses Gerät bleibt angemeldet.
  app.post("/api/password", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    const parsed = ChangePasswordRequest.safeParse(req.body);
    if (!parsed.success || !req.session) return reply.code(400).send({ error: t("Ungültige Anfrage.") });

    const ip = req.ip;
    const attempt = guard.begin(ip);
    if (!attempt.allowed) {
      reply.header("Retry-After", String(attempt.retryAfterSec));
      return reply.code(429).send({
        error: tooManyAttempts(attempt.retryAfterSec),
        retryAfter: attempt.retryAfterSec,
      });
    }
    try {
      const hash = credentials.getHash();
      if (!hash || !(await verifyPassword(parsed.data.current, hash))) {
        attempt.finish(false);
        req.log.warn({ ip }, "Passwortänderung: aktuelles Passwort falsch");
        return reply.code(403).send({ error: t("Das aktuelle Passwort stimmt nicht.") });
      }
      attempt.finish(true);
    } finally {
      attempt.finish(null);
    }

    const problem = checkPasswordStrength(parsed.data.password);
    if (problem) return reply.code(400).send({ error: problem });
    if (parsed.data.password === parsed.data.current) {
      return reply.code(400).send({ error: t("Das neue Passwort ist gleich dem alten.") });
    }

    credentials.setHash(await hashPassword(parsed.data.password));
    const n = sessions.deleteOthers(req.session.id);
    closeOtherSockets(req.session.id);
    const keep = req.session.id;
    dropViews((s) => s !== keep);
    req.log.info({ ip, sessions: n }, "Passwort geändert, andere Sitzungen abgemeldet");
    return { ok: true, sessions: n };
  });

  // Alle anderen Geräte abmelden (dieses bleibt angemeldet).
  app.post("/api/logout-others", async (req, reply) => {
    if (!req.session) return reply.code(400).send({ error: t("Ungültige Anfrage.") });
    const n = sessions.deleteOthers(req.session.id);
    closeOtherSockets(req.session.id);
    const keep = req.session.id;
    dropViews((s) => s !== keep);
    req.log.info({ sessions: n }, "Andere Sitzungen abgemeldet");
    return { ok: true, sessions: n };
  });

  app.get("/api/system", async (): Promise<SystemInfo> => ({
    version: VERSION,
    ...REVISION,
    hostname: hostname(),
    warnings: loaded.warnings,
    rebootRequired: existsSync("/run/reboot-required"),
  }));

  const loadMeter = new SystemLoadMeter(config.paths);
  app.get("/api/system/load", async () => loadMeter.read());

  // Hinweis auf neue Versionen (Timer + root-Helfer, siehe server/src/update.ts)
  const updates = new UpdateChecker({ dataDir: config.paths.data, version: VERSION, revision: REVISION.revision });
  app.get("/api/update", async () => updates.status());
  app.post("/api/update/check", { config: { rateLimit: { max: 6, timeWindow: "1 minute" } } }, async (req, reply) => {
    try {
      const body = (req.body ?? {}) as { branch?: unknown };
      if (body.branch !== undefined && typeof body.branch !== "string") return reply.code(400).send({ error: t("Ungültiger Zweig.") });
      updates.requestCheck(body.branch);
      return { ok: true };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
  app.post("/api/update/install", { config: { rateLimit: { max: 3, timeWindow: "10 minutes" } } }, async (req, reply) => {
    try {
      const body = (req.body ?? {}) as { version?: unknown };
      if (body.version !== undefined && typeof body.version !== "string") return reply.code(400).send({ error: t("Ungültige Version.") });
      updates.requestInstall(body.version);
      req.log.info(`Update aus der Oberfläche angestoßen${body.version ? ` (Version ${body.version})` : ""}`);
      return { ok: true };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  registerConfigRoutes(app, configStore, () => {
    void applyTmuxSettings();
    firewall.refresh();
  });
  // SSH-Hosts (Phase 13); Sitzungen und Explorer auf Hosts (Phase 14)
  const sshHosts = new SshHosts(config.paths.data, terminals.homeDir);
  await sshHosts.load();
  // Zeiterfassung je Projekt (Eingaben im Terminal, gespeicherte Dateien)
  const activity = new ActivityTracker(db, () => config.paths.projects);
  const markTerminal = (id: string) => {
    const r = terminals.getRow(id);
    if (r && !r.host) activity.markPath(r.cwd);
  };
  const globalSetting = <T,>(key: string) => resolveSetting(key, { global: configStore.getGlobalSettings() }).value as T;
  // Benachrichtigungen „fertig“ / „wartet“ (Popup in der Oberfläche, Web Push aufs Handy)
  const attention = new AttentionHub({
    dataDir: config.paths.data,
    pushSubject: config.server.publicOrigins.find((o) => o.startsWith("https://")) ?? "mailto:agentdeck@localhost",
    setting: globalSetting,
    describe: (id) => {
      const r = terminals.getRow(id);
      if (!r || r.kind !== "ai") return null;
      return { title: r.custom_title || r.live_title || r.title, providerId: r.provider_id };
    },
    sendAll,
    log: (msg, extra) => app.log.warn(extra ?? {}, msg),
    aiSessions: () => terminals.allRows().filter((r) => r.kind === "ai" && r.ended_at === null).map((r) => ({ id: r.id, tmuxName: r.tmux_name, providerId: r.provider_id })),
    screenHashes: (names) => terminals.tmux.screenHashes(names),
  });
  attention.start();
  registerNotifyRoutes(app, { attention });
  registerTerminalRoutes(app, { terminals, store: configStore, config, originAllowed, hosts: sshHosts, trackSocket: trackTermSocket, activity: markTerminal, onInput: (id) => attention.input(id) });
  // Projekte: Liste, neues Projekt, Archiv, .agentdeck.json
  const projects = new ProjectStore({
    dataDir: config.paths.data,
    root: () => config.paths.projects,
    setting: globalSetting,
    runningCwds: async () => (await terminals.list()).terminals.filter((t) => t.endedAt === null).map((t) => t.cwd),
    // aiStore wird weiter unten angelegt; abgefragt wird erst bei einer Anfrage
    aiProfiles: () => aiStore.profiles().map((p) => ({ name: p.name, configDir: p.configDir, providerId: p.providerId })),
    activity,
    // Umbenennen: Zeiterfassung und GPU-Aufträge auf den neuen Namen umschreiben
    onRenamed: (oldName, newName) => {
      db.prepare("UPDATE OR IGNORE project_activity SET project = ? WHERE project = ?").run(newName, oldName);
      db.prepare("DELETE FROM project_activity WHERE project = ?").run(oldName);
      db.prepare("UPDATE gpu_jobs SET project = ? WHERE project = ?").run(newName, oldName);
      broadcast("terminals-changed");
    },
  });
  registerProjectRoutes(app, { projects });
  // Wiki: Vorab-Sicherung, Änderungen je Sitzung, Verlauf, Übersicht
  const vaultGit = new VaultGit(config.paths.vault, config.paths.data);
  registerWikiRoutes(app, { git: vaultGit, terminals, setting: globalSetting });
  registerStorageRoutes(
    app,
    new Storage({
      home: terminals.homeDir,
      projects: config.paths.projects,
      vault: config.paths.vault,
      dataDir: config.paths.data,
      trashName: () => {
        const n = globalSetting<string>("editor.trashFolder");
        return validName(n) ? n : ".deck-papierkorb";
      },
    }),
  );
  registerWikiSnapshotRoutes(app, { git: vaultGit, terminals, setting: globalSetting, dataDir: config.paths.data, home: terminals.homeDir, notify: (title, body) => void attention.system(title, body, "agentdeck-wiki-sicherung").catch(() => {}) });
  // GPU-Aufträge und Worker-API
  const gpu = new GpuQueue(db, () => broadcast("gpu-changed"));
  registerGpuRoutes(app, { gpu, projects, config, setting: globalSetting });
  const aiStore = new AiStore(config.paths.data);
  const autoMode = new AutoModeStore(config.paths.data);
  registerAiRoutes(app, {
    ai: aiStore,
    autoMode,
    terminals,
    store: configStore,
    config,
    projects,
    vaultGit,
    hosts: sshHosts,
    onInstallChange: () => broadcast("cli-install"),
    attention,
    sendAll,
    terminalsChanged: () => broadcast("terminals-changed"),
  });
  // Freigaben (Auto-Modus): Speichern nur mit Passwort, zählt wie ein Anmeldeversuch
  registerAutoModeRoutes(app, {
    ai: aiStore,
    store: autoMode,
    confirmPassword: async (req, password) => {
      if (!req.session) return { code: 401, error: t("Nicht angemeldet.") };
      const attempt = guard.begin(req.ip);
      if (!attempt.allowed) return { code: 429, error: tooManyAttempts(attempt.retryAfterSec), retryAfter: attempt.retryAfterSec };
      try {
        const hash = credentials.getHash();
        if (!hash || !(await verifyPassword(password, hash))) {
          attempt.finish(false);
          req.log.warn({ ip: req.ip }, "Freigaben speichern: Passwort falsch");
          return { code: 403, error: t("Das Passwort stimmt nicht.") };
        }
        attempt.finish(true);
        return null;
      } finally {
        attempt.finish(null);
      }
    },
  });
  // Dateien: Stammordner Wiki + Projekte (+ Einstellung), gesperrte Bereiche
  const home = terminals.homeDir;
  // Ordner der SSH-Hosts als Stammordner über SFTP (Phase 14)
  const sshPool = new SshPool((h) => sshHosts.effective(h));
  const sftpTargets = new Map<string, SftpTarget>();
  let blockedCache: { at: number; list: string[] } | undefined;
  const fileRoots = new FileRoots({
    target: new LocalTarget(hostname()),
    vault: config.paths.vault,
    projects: config.paths.projects,
    home,
    extraRoots: () => globalSetting<string[]>("files.extraRoots"),
    // Gesperrt bleibt alles mit Zugangsdaten – auch wenn eine Einstellung (ai.profilesRoot, Profil-Ordner,
    // files.extraRoots) woanders hinzeigt. Jeder Eintrag zusätzlich als echter Pfad (realpath), damit ein
    // Symlink im Pfad die Sperre nicht umgeht.
    blockedDirs: () => {
      // wird je Datei einer Ordnerliste abgefragt: 5 s zwischenspeichern (realpath, Profile)
      if (blockedCache && Date.now() - blockedCache.at < 5000) return blockedCache.list;
      const list = [
        join(home, ".ssh"),
        join(home, ".ai-profiles"),
        globalSetting<string>("ai.profilesRoot") || join(home, ".ai-profiles"),
        ...aiStore.profiles().map((p) => p.configDir),
        join(home, ".config", "gh"),
        join(home, ".git-credentials"),
        join(home, ".netrc"),
        join(home, ".gnupg"),
        join(home, ".claude", ".credentials.json"),
        join(home, ".codex", "auth.json"),
        join(home, ".pi"),
        join(home, ".gemini"),
        config.paths.data,
        "/etc/agentdeck",
      ];
      const real = (p: string) => {
        try {
          return realpathSync(p);
        } catch {
          return p;
        }
      };
      blockedCache = { at: Date.now(), list: [...new Set(list.flatMap((p) => [p, real(p)]))] };
      return blockedCache.list;
    },
    remote: () => sshHosts.all().map((h) => ({ host: h.id, label: h.label || h.id, folders: h.folders })),
    targetFor: (host, label) => {
      let t = sftpTargets.get(host);
      if (!t) {
        t = new SftpTarget(host, `SSH ${label}`, sshPool);
        sftpTargets.set(host, t);
      }
      return t;
    },
  });
  dropViews = registerFileRoutes(app, { roots: fileRoots, store: configStore, onSaved: (abs) => activity.markPath(abs) }).dropViews;
  registerSambaRoutes(app, { dataDir: config.paths.data });
  registerSystemRoutes(app, { dataDir: config.paths.data });
  registerDesktopRoutes(app);
  // Firewall: Ports von Test-Servern automatisch öffnen (Root-Helfer agentdeck-firewall-ports)
  const firewall = new FirewallPorts({
    dataDir: config.paths.data,
    ownPort: config.server.port,
    settings: () => ({
      autoOpen: globalSetting<boolean>("firewall.autoOpen"),
      portMin: globalSetting<number>("firewall.portMin"),
      portMax: globalSetting<number>("firewall.portMax"),
      exclude: globalSetting<string[]>("firewall.excludePorts"),
      alwaysOpen: globalSetting<string[]>("firewall.alwaysOpen"),
      closeDelay: globalSetting<number>("firewall.closeDelay"),
    }),
    onChange: (opened, closed) => sendAll({ type: "firewall-changed", opened, closed }),
    onServersChanged: () => broadcast("devservers-changed"),
    log: (msg) => app.log.info(msg),
  });
  registerFirewallRoutes(app, { firewall });
  app.addHook("onReady", async () => firewall.start());
  app.addHook("onClose", async () => firewall.stop());
  // SSH: Schlüssel in ~/.ssh, ssh-agent, Hosts (Include-Datei für OpenSSH)
  registerSshRoutes(app, {
    keys: new SshKeys(home),
    hosts: sshHosts,
    terminals,
    shell: () => globalSetting<string>("terminal.shell") || "/bin/bash",
    onChange: () => {
      // geänderte Hosts: Verbindungen neu aufbauen, Beschriftungen neu
      sshPool.closeAll();
      sftpTargets.clear();
      broadcast("ssh-changed");
    },
  });
  const watchHub = new WatchHub((msg) => app.log.warn(msg));
  let syncTimer: NodeJS.Timeout | undefined;
  app.addHook("onReady", async () => {
    // Neuinstallation: die bei der Installation gewählte Sprache wird Startsprache (globale Einstellung),
    // solange noch keine gesetzt ist. Vor der Wiki-Vorlage, denn die löscht die Merkdatei.
    const freshLang = freshInstallLang(join(config.paths.data, "wiki-vorlage.neu"));
    // nur, solange noch gar keine globalen Einstellungen gespeichert sind (sonst bei liegengebliebener Merkdatei
    // nach jedem Neustart erneut)
    if (freshLang && Object.keys(configStore.getGlobalSettings()).length === 0) {
      try {
        configStore.setGlobalSettings({ ...configStore.getGlobalSettings(), "ui.language": freshLang });
        app.log.info(`Startsprache aus der Installation: ${freshLang}`);
      } catch (err) {
        app.log.warn(`Startsprache nicht gesetzt: ${(err as Error).message}`);
      }
    }
    // Leerer Vault: einmalig die Wiki-Vorlage anlegen (ein vorhandenes Wiki wird nie angefasst)
    if (globalSetting<boolean>("wiki.createTemplate")) {
      try {
        await ensureWikiScaffold({
          vault: config.paths.vault,
          markerFile: join(config.paths.data, "wiki-vorlage.done"),
          freshFile: join(config.paths.data, "wiki-vorlage.neu"),
          memoryDir: sharedMemoryPath(globalSetting, config.paths.vault),
          log: (msg) => app.log.info(msg),
        });
      } catch (err) {
        app.log.warn(`Wiki-Vorlage nicht angelegt: ${(err as Error).message}`);
      }
    }
    await applyTmuxSettings();
    await terminals.sync().catch((err: Error) => app.log.warn(`tmux-Abgleich: ${err.message}`));
    // regelmäßig abgleichen: Fenstertitel der Programme (Sitzungsnamen) und beendete Sitzungen
    syncTimer = setInterval(() => void terminals.sync().catch(() => {}), 5_000);
    syncTimer.unref();
  });
  app.addHook("onClose", async () => clearInterval(syncTimer));

  // Live-Kanal; nur mit gültiger Sitzung UND passendem Origin.
  app.get(
    "/ws",
    {
      websocket: true,
      preValidation: async (req, reply) => {
        if (!originAllowed(req)) {
          req.log.warn({ origin: req.headers.origin }, "WebSocket mit fremdem Origin abgelehnt");
          return reply.code(403).send({ error: t("Ursprung nicht erlaubt.") });
        }
        if (!req.session) return reply.code(401).send({ error: t("Nicht angemeldet.") });
      },
    },
    (socket, req) => {
      const session = req.session!;
      const token = req.sessionToken;
      const l = lang();
      sockets.set(socket, session.id);
      const send = (ev: ServerEvent) => socket.send(JSON.stringify(ev));
      send({ type: "hello", serverTime: Date.now(), version: VERSION });

      // Abgelaufene oder anderswo beendete Sitzungen trennen.
      const timer = setInterval(() => {
        if (!sessions.validate(token)) socket.close(4001, t("Sitzung abgelaufen", undefined, l));
      }, 30_000);

      socket.on("message", (data) => {
        let msg: unknown;
        try {
          msg = JSON.parse(String(data));
        } catch {
          return;
        }
        if (typeof msg !== "object" || msg === null) return;
        const m = msg as { type?: unknown; t?: unknown; root?: unknown; path?: unknown; device?: unknown; visible?: unknown; terminal?: unknown };
        if (m.type === "ping") send({ type: "pong", t: Number(m.t) || 0 });
        else if (m.type === "presence") {
          const device = typeof m.device === "string" ? m.device.slice(0, 80) : "";
          const terminal = typeof m.terminal === "string" && /^[0-9a-f]{6,40}$/.test(m.terminal) ? m.terminal : null;
          attention.setPresence(socket, { device, visible: m.visible === true, terminal });
        }
        else if (m.type === "watch" || m.type === "unwatch") {
          const root = String(m.root ?? "");
          const path = String(m.path ?? "");
          if (m.type === "unwatch") return watchHub.unwatch(socket, root, path);
          // nur erlaubte, nicht zu große Ordner überwachen
          void fileRoots
            .resolve(root, path)
            .then(async (r) => {
              if (r.root.target.kind !== "local") return; // SFTP: kein Überwachen
              const entries = await r.root.target.readdir(r.abs);
              if (entries.length > FIXED.watchMaxEntries) return;
              watchHub.watch(socket, root, r.rel, r.abs, (ro, pa) => {
                if (socket.readyState === socket.OPEN) send({ type: "files-changed", root: ro, path: pa });
              });
            })
            .catch(() => {});
        }
      });
      socket.on("close", () => {
        attention.dropPresence(socket);
        watchHub.dropOwner(socket);
        clearInterval(timer);
        sockets.delete(socket);
      });
    },
  );

  // Weboberfläche (Vite-Build). Dateien mit Hash im Namen dürfen lange gecacht werden.
  // index.html wird bei jedem Aufruf mit der CSP-Nonce der Antwort ausgeliefert.
  const webRoot = fileURLToPath(new URL("../../web/dist/", import.meta.url));
  if (existsSync(webRoot)) {
    const indexHtml = readFileSync(`${webRoot}index.html`, "utf8");
    const popoutHtml = readFileSync(`${webRoot}popout.html`, "utf8");
    const sendHtml = (reply: FastifyReply, html: string) =>
      reply
        .header("Cache-Control", "no-store")
        .type("text/html; charset=utf-8")
        .send(html.replaceAll("__CSP_NONCE__", reply.cspNonce));
    const sendIndex = (reply: FastifyReply) => sendHtml(reply, indexHtml);
    await app.register(fastifyStatic, {
      root: webRoot,
      wildcard: false,
      index: false,
      // werden oben mit Nonce ausgeliefert
      globIgnore: ["**/index.html", "**/popout.html", "**/*.br", "**/*.gz"],
      // beim Bauen vorab komprimiert (web/vite.config.ts): .br bzw. .gz, wenn der Browser es annimmt
      preCompressed: true,
      setHeaders: (reply, path) => {
        reply.header("Cache-Control", path.includes("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
    app.get("/", async (_req, reply) => sendIndex(reply));
    app.get("/index.html", async (_req, reply) => sendIndex(reply));
    app.get("/popout.html", async (_req, reply) => sendHtml(reply, popoutHtml));
    app.setNotFoundHandler((req, reply) => {
      // fehlende /assets/-Datei (Seite noch vom alten Stand): 404 statt index.html, sonst meldet der Browser einen falschen Dateityp
      if (req.url.startsWith("/api/") || req.url.startsWith("/assets/") || req.url === "/ws" || req.method !== "GET") {
        return reply.code(404).send({ error: t("Nicht gefunden.") });
      }
      return sendIndex(reply);
    });
  } else {
    app.log.warn(`Weboberfläche nicht gefunden (${webRoot}), bitte "npm run build" ausführen`);
  }

  app.addHook("onClose", async () => {
    closeSockets();
    await watchHub.closeAll();
    sshPool.closeAll();
    db.close();
  });

  return app;
}
