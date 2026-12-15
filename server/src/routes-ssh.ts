// HTTP-Routen für die Panels „SSH-Schlüssel“ und „SSH-Hosts“.
// Alles, was eine Passphrase oder ein Passwort braucht, läuft in einem Terminal
// (der Mensch tippt dort selbst); Argumente gehen getrennt an bash ("$1", "$2"),
// nie in den Befehlstext eingesetzt.
import { t } from "../../shared/src/i18n.ts";
import { existsSync } from "node:fs";
import type { FastifyInstance, FastifyReply } from "fastify";
import { AgentAddRequest, CopyIdRequest, HOST_ID_RE, KEY_NAME_RE, NewKeyRequest, SshHostList, TrustHostRequest } from "../../shared/src/ssh.ts";
import { agentEnv, agentSocket, exec, SshError, type SshKeys } from "./ssh/keys.ts";
import type { SshHosts } from "./ssh/hosts.ts";
import { remoteShellCommand } from "./ssh/remote.ts";
import { TerminalError, type TerminalManager } from "./terminals/manager.ts";

// (Funktion, weil der Text in der Sprache der Anfrage erscheint; Übersetzungen enthalten kein " $ `)
const pause = () => `echo; read -r -p "${t("Fertig. Enter schließt dieses Terminal.")} " _`;

export function registerSshRoutes(
  app: FastifyInstance,
  deps: { keys: SshKeys; hosts: SshHosts; terminals: TerminalManager; shell: () => string; onChange: () => void },
): void {
  const { keys, hosts, terminals } = deps;
  const limit = { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } };

  const fail = (reply: FastifyReply, err: unknown) => {
    if (err instanceof SshError || err instanceof TerminalError) return reply.code(400).send({ error: err.message });
    if ((err as { issues?: unknown }).issues) return reply.code(400).send({ error: t("Ungültige Angaben.") });
    throw err;
  };
  const keyName = (v: unknown) => {
    if (typeof v !== "string" || !KEY_NAME_RE.test(v)) throw new SshError(t("Ungültiger Schlüsselname."));
    return v;
  };
  const hostId = (v: unknown) => {
    if (typeof v !== "string" || !HOST_ID_RE.test(v) || !hosts.get(v)) throw new SshError(t("Host nicht gefunden."));
    return v;
  };

  // Interaktives Terminal: bash -lc '<skript>' agentdeck <arg1> <arg2> …
  const interactive = (title: string, script: string, args: string[]) =>
    terminals.create({ kind: "shell", title, cwd: terminals.homeDir, command: [deps.shell(), "-lc", `${script}; ${pause()}`, "agentdeck", ...args], env: agentEnv() });

  // ---------- Schlüssel ----------
  app.get("/api/ssh/keys", async () => {
    const { keys: list, agent } = await keys.list((n) => hosts.usedBy(n));
    return { dir: keys.dir, keys: list, agent };
  });

  app.post("/api/ssh/keys", limit, async (req, reply) => {
    try {
      const body = NewKeyRequest.parse(req.body ?? {});
      if (await keys.exists(body.name)) throw new SshError(t("Einen Schlüssel „{name}“ gibt es schon.", { name: body.name }));
      await keys.ensureDir();
      const bits = body.type === "rsa" ? ["-b", "4096"] : body.type === "ecdsa" ? ["-b", "521"] : [];
      const id = await interactive(
        t("SSH-Schlüssel erzeugen · {name}", { name: body.name }),
        `echo "${t("Neuer SSH-Schlüssel {name} ({typ}). Passphrase eingeben (empfohlen) oder leer lassen.", { name: "$1", typ: "$2" })}"; echo; ssh-keygen -t "$2" ${bits.join(" ")} -f "$3" -C "$4"`,
        [body.name, body.type, keys.privPath(body.name), body.comment || `deck@agentdeck-${body.name}`],
      );
      return { terminalId: id };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.delete<{ Params: { name: string } }>("/api/ssh/keys/:name", limit, async (req, reply) => {
    try {
      const name = keyName(req.params.name);
      const users = hosts.usedBy(name);
      if (users.length) throw new SshError(t("Der Schlüssel wird noch von {hosts} benutzt. Bitte dort zuerst einen anderen wählen.", { hosts: users.join(", ") }));
      const dest = await keys.trash(name);
      deps.onChange();
      return { ok: true, movedTo: dest };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // In den Agent laden: ohne Passphrase direkt, sonst im Terminal (Passphrase tippt der Mensch)
  app.post<{ Params: { name: string } }>("/api/ssh/keys/:name/agent", limit, async (req, reply) => {
    try {
      const name = keyName(req.params.name);
      const body = AgentAddRequest.parse(req.body ?? {});
      const info = (await keys.list(() => [])).keys.find((k) => k.name === name);
      if (!info?.hasPrivate) throw new SshError(t("Zu diesem Schlüssel gibt es keinen privaten Teil."));
      if (info.encrypted === false) {
        await keys.addToAgent(name, body.lifetimeMinutes);
        deps.onChange();
        return { ok: true, terminalId: null };
      }
      const secs = body.lifetimeMinutes ? String(body.lifetimeMinutes * 60) : "";
      const id = await interactive(t("SSH-Schlüssel laden · {name}", { name }), `ssh-add \${2:+-t "$2"} "$1"`, [keys.privPath(name), secs]);
      return { ok: true, terminalId: id };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.delete<{ Params: { name: string } }>("/api/ssh/keys/:name/agent", limit, async (req, reply) => {
    try {
      await keys.removeFromAgent(keyName(req.params.name));
      deps.onChange();
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.delete("/api/ssh/agent", limit, async (_req, reply) => {
    try {
      await keys.clearAgent();
      deps.onChange();
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ssh-agent als Benutzerdienst starten (Socket-Aktivierung von OpenSSH)
  app.post("/api/ssh/agent/start", limit, async (_req, reply) => {
    try {
      // Läuft schon (z. B. im Docker-Container vom Startskript gestartet): nichts zu tun
      if (existsSync(agentSocket())) {
        deps.onChange();
        return { ok: true };
      }
      const uid = process.getuid?.() ?? 1000;
      const env = { XDG_RUNTIME_DIR: `/run/user/${uid}`, DBUS_SESSION_BUS_ADDRESS: `unix:path=/run/user/${uid}/bus` };
      const r = await exec("systemctl", ["--user", "enable", "--now", "ssh-agent.socket"], { env, timeoutMs: 10_000 });
      if (r.code !== 0) throw new SshError(t("ssh-agent konnte nicht gestartet werden: {fehler}", { fehler: (r.stderr || r.stdout).trim() }));
      deps.onChange();
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Hosts ----------
  app.get("/api/ssh/hosts", async () => hosts.list());

  app.put("/api/ssh/hosts", limit, async (req, reply) => {
    try {
      const list = SshHostList.parse((req.body as { hosts?: unknown } | undefined)?.hosts);
      await hosts.save(list);
      deps.onChange();
      return hosts.list();
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post<{ Params: { id: string } }>("/api/ssh/hosts/:id/test", limit, async (req, reply) => {
    try {
      return await hosts.test(hostId(req.params.id));
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post<{ Params: { id: string } }>("/api/ssh/hosts/:id/trust", limit, async (req, reply) => {
    try {
      const body = TrustHostRequest.parse(req.body ?? {});
      const n = await hosts.trust(hostId(req.params.id), body.fingerprints);
      return { ok: true, added: n };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Öffentlichen Schlüssel auf den Host bringen (Passwort tippt der Mensch im Terminal)
  app.post<{ Params: { id: string } }>("/api/ssh/hosts/:id/copy-id", limit, async (req, reply) => {
    try {
      const id = hostId(req.params.id);
      const body = CopyIdRequest.parse(req.body ?? {});
      const tid = await interactive(`ssh-copy-id · ${id}`, 'ssh-copy-id -i "$1" -- "$2"', [keys.pubPath(body.key), id]);
      return { terminalId: tid };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Shell auf dem Host (läuft in tmux auf der VM, ssh -t)
  app.post<{ Params: { id: string } }>("/api/ssh/hosts/:id/shell", limit, async (req, reply) => {
    try {
      const id = hostId(req.params.id);
      const h = hosts.get(id)!;
      const cwd = h.defaultCwd || "~";
      const tid = await terminals.create({ kind: "shell", title: `SSH · ${h.label || id}`, cwd, host: id, ...remoteShellCommand(id, cwd) });
      return { terminalId: tid };
    } catch (err) {
      return fail(reply, err);
    }
  });
}
