// Ziel „SSH“ (Phase 14): Dateien auf einem Host über SFTP (ssh2), gleiche Schnittstelle
// wie das lokale Ziel. Verbindungsdaten kommen aus OpenSSH („ssh -G <host>“), damit
// ~/.ssh/config und die Include-Datei von AgentDeck gelten. Der Host-Schlüssel muss
// in ~/.ssh/known_hosts stehen (bestätigt im Panel „SSH-Hosts“); unbekannte oder
// geänderte Schlüssel werden abgelehnt. Anmeldung: ssh-agent, dann Schlüsseldateien
// ohne Passphrase. ProxyJump läuft über „ssh -W“.
import { lang, t } from "../../../shared/src/i18n.ts";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { posix } from "node:path";
import { Duplex, PassThrough, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { randomBytes } from "node:crypto";
// ssh2 ist CommonJS: als Ganzes importieren (benannte Exporte erkennt Node nicht)
import ssh2 from "ssh2";
import type { AnyAuthMethod, ConnectConfig, SFTPWrapper, Stats } from "ssh2";

const { Client, utils } = ssh2;
type Client = InstanceType<typeof Client>;
import type { SshEffective } from "../../../shared/src/ssh.ts";
import { agentEnv, agentSocket, exec } from "../ssh/keys.ts";
import { type EntryType, type FileTarget, TargetError, type TargetEntry, type TargetStat } from "./target.ts";

const IDLE_MS = 5 * 60_000;
const S_IFMT = 0o170000;

function typeOfMode(mode: number): EntryType {
  switch (mode & S_IFMT) {
    case 0o040000:
      return "dir";
    case 0o100000:
      return "file";
    case 0o120000:
      return "symlink";
    default:
      return "other";
  }
}

const toStat = (a: Stats): TargetStat => ({ type: typeOfMode(a.mode), size: a.size, mtime: a.mtime * 1000, mode: a.mode });

// SFTP-Statuscodes → Node-artige Fehlercodes (die Routen werten ENOENT/EEXIST/EACCES aus)
function mapError(err: unknown, path?: string): Error {
  const e = err as { code?: unknown; message?: string };
  const code = e.code === 2 ? "ENOENT" : e.code === 3 ? "EACCES" : e.code === 8 ? "ENOTSUP" : typeof e.code === "string" ? e.code : "EIO";
  const out = new Error(`${e.message ?? "SFTP-Fehler"}${path ? ` (${path})` : ""}`) as NodeJS.ErrnoException;
  out.code = code;
  return out;
}

function call<T>(fn: (cb: (err: Error | null | undefined, res?: T) => void) => void, path?: string): Promise<T> {
  return new Promise((resolve, reject) => fn((err, res) => (err ? reject(mapError(err, path)) : resolve(res as T))));
}

// Prüft den Host-Schlüssel gegen known_hosts (auch gehashte Einträge, über ssh-keygen -F)
async function knownHostMatches(eff: SshEffective, key: Buffer): Promise<"ok" | "unknown" | "changed"> {
  const field = eff.port === 22 ? eff.hostName : `[${eff.hostName}]:${eff.port}`;
  const known = posix.join(homedir(), ".ssh", "known_hosts");
  if (!existsSync(known)) return "unknown";
  const r = await exec("ssh-keygen", ["-F", field, "-f", known], { timeoutMs: 5000 });
  const keys = r.stdout
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.trim().split(/\s+/))
    .filter((p) => p.length >= 3);
  if (!keys.length) return "unknown";
  const b64 = key.toString("base64");
  if (keys.some((p) => p[2] === b64)) return "ok";
  // Gleicher Schlüsseltyp mit anderem Inhalt = geändert; sonst kennen wir nur andere Typen
  const parsed = utils.parseKey(key);
  const type = parsed instanceof Error ? "" : (Array.isArray(parsed) ? parsed[0]?.type : parsed.type) ?? "";
  return keys.some((p) => p[1] === type) ? "changed" : "unknown";
}

function expandHome(p: string): string {
  return p === "~" ? homedir() : p.startsWith("~/") ? posix.join(homedir(), p.slice(2)) : p;
}

interface Conn {
  client: Client;
  sftp: SFTPWrapper;
  home: string;
  timer: NodeJS.Timeout | undefined;
}

// Eine SFTP-Verbindung je Host, nach 5 Minuten ohne Nutzung geschlossen
export class SshPool {
  private readonly conns = new Map<string, Promise<Conn>>();
  private readonly effective: (host: string) => Promise<SshEffective>;

  constructor(effective: (host: string) => Promise<SshEffective>) {
    this.effective = effective;
  }

  async get(host: string): Promise<Conn> {
    let p = this.conns.get(host);
    if (!p) {
      p = this.connect(host);
      this.conns.set(host, p);
      p.catch(() => this.conns.delete(host));
    }
    const c = await p;
    clearTimeout(c.timer);
    c.timer = setTimeout(() => this.close(host), IDLE_MS);
    return c;
  }

  close(host: string): void {
    const p = this.conns.get(host);
    this.conns.delete(host);
    void p?.then((c) => {
      clearTimeout(c.timer);
      c.client.end();
    }, () => {});
  }

  closeAll(): void {
    for (const h of [...this.conns.keys()]) this.close(h);
  }

  private async connect(host: string): Promise<Conn> {
    const eff = await this.effective(host);
    const username = eff.user || "root";
    const methods: AnyAuthMethod[] = [];
    if (existsSync(agentSocket())) methods.push({ type: "agent", username, agent: agentSocket() });
    for (const f of eff.identityFiles) {
      const path = expandHome(f);
      if (!existsSync(path)) continue;
      try {
        const buf = readFileSync(path);
        const parsed = utils.parseKey(buf);
        if (parsed instanceof Error) continue; // mit Passphrase: nur über den Agent
        methods.push({ type: "publickey", username, key: buf });
      } catch {
        /* nicht lesbar */
      }
    }
    if (!methods.length) throw new TargetError("EAUTH", t("Kein Schlüssel für {host}: ssh-agent leer und keine Schlüsseldatei ohne Passphrase.", { host }));

    // Sprache festhalten: die Rückrufe von ssh2 laufen außerhalb der Anfrage
    const l = lang();
    let hostProblem: string | null = null;
    const cfg: ConnectConfig = {
      host: eff.hostName,
      port: eff.port,
      username,
      readyTimeout: 12_000,
      keepaliveInterval: 15_000,
      authHandler: methods as ConnectConfig["authHandler"],
      hostVerifier: (key: Buffer, verify: (ok: boolean) => void) => {
        knownHostMatches(eff, key).then(
          (r) => {
            if (r === "unknown") hostProblem = t("Der Host {host} ist noch unbekannt. Bitte im Panel „SSH-Hosts“ testen und den Fingerabdruck bestätigen.", { host }, l);
            if (r === "changed") hostProblem = t("Der Schlüssel von {host} hat sich geändert. Verbindung abgelehnt (siehe Panel „SSH-Hosts“).", { host }, l);
            verify(r === "ok");
          },
          () => verify(false),
        );
      },
    } as ConnectConfig;
    if (eff.proxyJump) {
      // Über den Sprung-Host: OpenSSH baut den Tunnel, ssh2 spricht hindurch
      const child = spawn("ssh", ["-o", "BatchMode=yes", "-W", `${eff.hostName}:${eff.port}`, "--", eff.proxyJump], {
        env: { ...process.env, ...agentEnv() },
        stdio: ["pipe", "pipe", "ignore"],
      });
      cfg.sock = Duplex.from({ readable: child.stdout, writable: child.stdin } as unknown as Parameters<typeof Duplex.from>[0]) as unknown as ConnectConfig["sock"];
    }

    const client = new Client();
    await new Promise<void>((resolve, reject) => {
      client.once("ready", () => resolve());
      client.once("error", (err: Error) => {
        const msg = hostProblem ?? (/authentication methods failed/i.test(err.message) ? t("Anmeldung an {host} abgelehnt (Schlüssel im ssh-agent? auf dem Host eingetragen?).", { host }, l) : t("Verbindung zu {host}: {fehler}", { host, fehler: err.message }, l));
        reject(new TargetError("ECONNECT", msg));
      });
      client.connect(cfg);
    });
    client.on("error", () => this.conns.delete(host));
    client.on("close", () => this.conns.delete(host));
    const sftp = await call<SFTPWrapper>((cb) => client.sftp(cb));
    const home = await call<string>((cb) => sftp.realpath(".", cb));
    return { client, sftp, home, timer: undefined };
  }
}

export class SftpTarget implements FileTarget {
  readonly id: string;
  readonly kind = "ssh" as const;
  readonly label: string;
  readonly host: string;
  private readonly pool: SshPool;
  homeDir: string | null = null;

  constructor(host: string, label: string, pool: SshPool) {
    this.host = host;
    this.id = `ssh:${host}`;
    this.label = label;
    this.pool = pool;
  }

  private async sftp(): Promise<SFTPWrapper> {
    const c = await this.pool.get(this.host);
    this.homeDir = c.home;
    return c.sftp;
  }

  // „~“ steht für das Home auf dem Host
  private async abs(path: string): Promise<string> {
    if (path !== "~" && !path.startsWith("~/")) return path;
    await this.sftp();
    return path === "~" ? this.homeDir! : posix.join(this.homeDir!, path.slice(2));
  }

  async realpath(path: string): Promise<string> {
    const s = await this.sftp();
    const p = await this.abs(path);
    const real = await call<string>((cb) => s.realpath(p, cb), p);
    // OpenSSH löst auch nicht vorhandene Pfade auf; Existenz prüfen
    await call<Stats>((cb) => s.stat(real, cb), real);
    return real;
  }

  async stat(path: string): Promise<TargetStat> {
    const s = await this.sftp();
    return toStat(await call<Stats>((cb) => s.stat(path, cb), path));
  }

  async lstat(path: string): Promise<TargetStat> {
    const s = await this.sftp();
    return toStat(await call<Stats>((cb) => s.lstat(path, cb), path));
  }

  async readdir(path: string): Promise<TargetEntry[]> {
    const s = await this.sftp();
    const list = await call<{ filename: string; attrs: Stats }[]>((cb) => s.readdir(path, cb), path);
    return list
      .filter((e) => e.filename !== "." && e.filename !== "..")
      .map((e) => ({ name: e.filename, type: typeOfMode(e.attrs.mode), size: e.attrs.size, mtime: e.attrs.mtime * 1000 }));
  }

  async readHead(path: string, bytes: number): Promise<Buffer> {
    const s = await this.sftp();
    const handle = await call<Buffer>((cb) => s.open(path, "r", cb), path);
    try {
      const buf = Buffer.alloc(bytes);
      let total = 0;
      while (total < bytes) {
        const n = await new Promise<number>((resolve, reject) =>
          s.read(handle, buf, total, Math.min(bytes - total, 32 * 1024), total, (err, read) => (err ? reject(mapError(err, path)) : resolve(read))),
        );
        if (!n) break;
        total += n;
      }
      return buf.subarray(0, total);
    } finally {
      await call<void>((cb) => s.close(handle, cb)).catch(() => {});
    }
  }

  readStream(path: string, maxBytes?: number, start = 0): Readable {
    const out = new PassThrough();
    this.sftp().then(
      (s) => {
        if (out.destroyed) return;
        const src = s.createReadStream(path, maxBytes !== undefined ? { start, end: Math.max(start, start + maxBytes - 1) } : { start });
        // Browser brechen beim Spulen laufend ab: dann auch die Datei auf dem Host schließen
        out.on("close", () => src.destroy());
        src.on("error", (err: Error) => out.destroy(mapError(err, path)));
        src.pipe(out);
      },
      (err: Error) => out.destroy(err),
    );
    return out;
  }

  async writeAtomic(path: string, data: Readable, opts: { overwrite: boolean; maxBytes: number }): Promise<number> {
    const s = await this.sftp();
    const tmp = posix.join(posix.dirname(path), `.${posix.basename(path)}.upload-${randomBytes(4).toString("hex")}`);
    let previousMode: number | null = null;
    try {
      previousMode = (await call<Stats>((cb) => s.stat(path, cb), path)).mode & 0o777;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    if (previousMode !== null && !opts.overwrite) throw new TargetError("EEXIST", t("Die Datei existiert bereits."));
    let size = 0;
    try {
      await pipeline(
        data,
        async function* (source: AsyncIterable<Buffer>) {
          for await (const chunk of source) {
            size += chunk.length;
            if (size > opts.maxBytes) throw new TargetError("ETOOBIG", t("Die Datei ist zu groß."));
            yield chunk;
          }
        },
        s.createWriteStream(tmp, { flags: "wx", mode: 0o644 }),
      );
      if (opts.overwrite && previousMode !== null) {
        await call<void>((cb) => s.chmod(tmp, previousMode!, cb), tmp);
        // posix-rename@openssh.com ersetzt atomar. Nur wenn der Server die Erweiterung nicht kennt, anders:
        // Original beiseite, neue Fassung an seinen Platz, bei Fehler zurück. Jeder andere Fehler bricht ab,
        // das Original bleibt unberührt (früher: Original gelöscht, dann scheiterte rename → beides weg).
        try {
          await call<void>((cb) => s.ext_openssh_rename(tmp, path, cb), path);
        } catch (err) {
          const unsupported = (err as NodeJS.ErrnoException).code === "ENOTSUP" || /does not support/i.test((err as Error).message);
          if (!unsupported) throw err;
          const aside = posix.join(posix.dirname(path), `.${posix.basename(path)}.alt-${randomBytes(4).toString("hex")}`);
          await call<void>((cb) => s.rename(path, aside, cb), path);
          try {
            await call<void>((cb) => s.rename(tmp, path, cb), path);
          } catch (err2) {
            await call<void>((cb) => s.rename(aside, path, cb), path).catch(() => {});
            throw err2;
          }
          await call<void>((cb) => s.unlink(aside, cb)).catch(() => {});
        }
      } else {
        // einfaches SFTP-rename überschreibt nie
        try {
          await call<void>((cb) => s.rename(tmp, path, cb), path);
        } catch (err) {
          const exists = await call<Stats>((cb) => s.lstat(path, cb)).then(
            () => true,
            () => false,
          );
          if (exists) throw new TargetError("EEXIST", t("Die Datei existiert bereits."));
          throw err;
        }
      }
      return size;
    } catch (err) {
      await call<void>((cb) => s.unlink(tmp, cb)).catch(() => {});
      throw err;
    }
  }

  async mkdir(path: string, opts: { recursive?: boolean } = {}): Promise<void> {
    const s = await this.sftp();
    const one = async (p: string) => {
      try {
        await call<void>((cb) => s.mkdir(p, { mode: 0o755 }, cb), p);
      } catch (err) {
        const st = await call<Stats>((cb) => s.stat(p, cb)).catch(() => null);
        if (st) {
          if (opts.recursive && typeOfMode(st.mode) === "dir") return;
          throw new TargetError("EEXIST", t("Der Name ist schon vergeben."));
        }
        throw err;
      }
    };
    if (!opts.recursive) return one(path);
    const parts = path.split("/").filter(Boolean);
    for (let i = 1; i <= parts.length; i++) {
      const p = `/${parts.slice(0, i).join("/")}`;
      const st = await call<Stats>((cb) => s.stat(p, cb)).catch(() => null);
      if (!st) await one(p);
    }
  }

  async rename(from: string, to: string): Promise<void> {
    const s = await this.sftp();
    const exists = await call<Stats>((cb) => s.lstat(to, cb)).then(
      () => true,
      () => false,
    );
    if (exists) throw new TargetError("EEXIST", t("Der Name ist schon vergeben."));
    await call<void>((cb) => s.rename(from, to, cb), to);
  }

  async rmdirEmpty(path: string): Promise<void> {
    const s = await this.sftp();
    await call<void>((cb) => s.rmdir(path, cb), path);
  }

  async removeFile(path: string): Promise<void> {
    const s = await this.sftp();
    await call<void>((cb) => s.unlink(path, cb), path);
  }
}
