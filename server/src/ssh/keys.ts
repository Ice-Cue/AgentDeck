// SSH-Schlüssel des App-Benutzers (~/.ssh) und sein ssh-agent.
// Private Schlüssel verlassen den Server nie: gelesen wird nur ihr Kopf, um zu
// erkennen, ob sie mit Passphrase geschützt sind. Erzeugen und Laden mit Passphrase
// passieren interaktiv in einem Terminal (siehe routes-ssh.ts).
import { t } from "../../../shared/src/i18n.ts";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, open, readdir, readFile, rename, stat } from "node:fs/promises";
import { join } from "node:path";
import { KEY_NAME_RE, type SshAgentInfo, type SshKeyInfo } from "../../../shared/src/ssh.ts";

export class SshError extends Error {}

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
}

// Führt ein Programm ohne Shell aus; Exit-Code statt Ausnahme
export function exec(cmd: string, args: string[], opts: { env?: Record<string, string>; timeoutMs?: number; input?: string } = {}): Promise<ExecResult> {
  return new Promise((resolve) => {
    const child = execFile(
      cmd,
      args,
      { timeout: opts.timeoutMs ?? 15_000, maxBuffer: 2 * 1024 * 1024, env: { ...process.env, ...(opts.env ?? {}) } },
      (err, stdout, stderr) => {
        const code = err ? (typeof (err as NodeJS.ErrnoException & { code?: unknown }).code === "number" ? ((err as unknown as { code: number }).code) : 255) : 0;
        resolve({ code, stdout: String(stdout), stderr: String(stderr) || (err && !stderr ? err.message : "") });
      },
    );
    if (opts.input !== undefined) child.stdin?.end(opts.input);
  });
}

// Socket des ssh-agent: Benutzerdienst von OpenSSH ($XDG_RUNTIME_DIR/openssh_agent)
export function agentSocket(): string {
  const runtime = process.env.XDG_RUNTIME_DIR || `/run/user/${process.getuid?.() ?? 1000}`;
  return join(runtime, "openssh_agent");
}

export const agentEnv = (): Record<string, string> => ({ SSH_AUTH_SOCK: agentSocket() });

// Kopf eines privaten Schlüssels: verschlüsselt (Passphrase) oder nicht?
function privateKeyEncrypted(head: string): boolean | null {
  if (/Proc-Type: 4,ENCRYPTED|BEGIN ENCRYPTED PRIVATE KEY/.test(head)) return true;
  const m = /-----BEGIN OPENSSH PRIVATE KEY-----\s+([\s\S]+?)-----END/.exec(head);
  if (m) {
    try {
      const buf = Buffer.from(m[1]!.replace(/\s+/g, ""), "base64");
      const magic = "openssh-key-v1\0";
      if (buf.toString("latin1", 0, magic.length) !== magic) return null;
      const len = buf.readUInt32BE(magic.length);
      const cipher = buf.toString("latin1", magic.length + 4, magic.length + 4 + len);
      return cipher !== "none";
    } catch {
      return null;
    }
  }
  if (/BEGIN (RSA|EC|DSA) PRIVATE KEY|BEGIN PRIVATE KEY/.test(head)) return false;
  return null;
}

export class SshKeys {
  readonly dir: string;

  constructor(home: string) {
    this.dir = join(home, ".ssh");
  }

  private check(name: string): void {
    if (!KEY_NAME_RE.test(name) || name.endsWith(".pub")) throw new SshError(t("Ungültiger Schlüsselname."));
  }

  privPath(name: string): string {
    this.check(name);
    return join(this.dir, name);
  }

  pubPath(name: string): string {
    return `${this.privPath(name)}.pub`;
  }

  async ensureDir(): Promise<void> {
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    await chmod(this.dir, 0o700);
  }

  async agent(): Promise<SshAgentInfo> {
    const socket = agentSocket();
    if (!existsSync(socket)) return { socket, running: false, keys: [], error: t("Der ssh-agent läuft nicht.") };
    const r = await exec("ssh-add", ["-l", "-E", "sha256"], { env: agentEnv(), timeoutMs: 5000 });
    // 0 = Schlüssel geladen, 1 = keine Schlüssel, 2 = keine Verbindung
    if (r.code === 2) return { socket, running: false, keys: [], error: (r.stderr || r.stdout).trim() || t("Keine Verbindung zum ssh-agent.") };
    const keys = r.code === 0
      ? r.stdout
          .split("\n")
          .filter(Boolean)
          .map((l) => {
            const m = /^(\d+)\s+(\S+)\s+(.*?)\s+\(([^)]+)\)$/.exec(l.trim());
            return m ? { fingerprint: m[2]!, comment: m[3]!, type: m[4]! } : null;
          })
          .filter((k): k is { fingerprint: string; comment: string; type: string } => k !== null)
      : [];
    return { socket, running: true, keys, error: null };
  }

  async list(usedBy: (name: string) => string[]): Promise<{ keys: SshKeyInfo[]; agent: SshAgentInfo }> {
    const agent = await this.agent();
    const inAgent = new Set(agent.keys.map((k) => k.fingerprint));
    let names: string[] = [];
    try {
      names = await readdir(this.dir);
    } catch {
      return { keys: [], agent };
    }
    const keys: SshKeyInfo[] = [];
    for (const file of names.filter((n) => n.endsWith(".pub"))) {
      const name = file.slice(0, -4);
      if (!KEY_NAME_RE.test(name)) continue;
      const pub = join(this.dir, file);
      const r = await exec("ssh-keygen", ["-l", "-E", "sha256", "-f", pub], { timeoutMs: 5000 });
      const m = /^(\d+)\s+(\S+)\s+(.*?)\s+\(([^)]+)\)$/.exec(r.stdout.trim());
      if (r.code !== 0 || !m) continue; // keine gültige öffentliche Schlüsseldatei
      const priv = join(this.dir, name);
      let hasPrivate = false;
      let encrypted: boolean | null = null;
      try {
        const fh = await open(priv, "r");
        try {
          const buf = Buffer.alloc(4096);
          const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
          hasPrivate = true;
          encrypted = privateKeyEncrypted(buf.toString("latin1", 0, bytesRead));
        } finally {
          await fh.close();
        }
      } catch {
        /* kein privater Schlüssel daneben */
      }
      const st = await stat(pub);
      keys.push({
        name,
        type: m[4]!,
        bits: Number(m[1]),
        fingerprint: m[2]!,
        comment: m[3]!,
        publicKey: (await readFile(pub, "utf8")).trim(),
        hasPrivate,
        encrypted,
        inAgent: inAgent.has(m[2]!),
        usedBy: usedBy(name),
        mtime: st.mtimeMs,
      });
    }
    keys.sort((a, b) => a.name.localeCompare(b.name, "de"));
    return { keys, agent };
  }

  async exists(name: string): Promise<boolean> {
    return existsSync(this.privPath(name)) || existsSync(this.pubPath(name));
  }

  // Ohne Passphrase direkt laden; mit Passphrase geht es nur im Terminal
  async addToAgent(name: string, lifetimeMinutes?: number): Promise<void> {
    const args = lifetimeMinutes ? ["-t", String(lifetimeMinutes * 60), this.privPath(name)] : [this.privPath(name)];
    // SSH_ASKPASS_REQUIRE=never: nie nach einer Passphrase fragen (würde hängen)
    const r = await exec("ssh-add", args, { env: { ...agentEnv(), SSH_ASKPASS_REQUIRE: "never", DISPLAY: "" }, timeoutMs: 10_000, input: "" });
    if (r.code !== 0) throw new SshError((r.stderr || r.stdout).trim() || t("ssh-add ist fehlgeschlagen."));
  }

  async removeFromAgent(name: string): Promise<void> {
    const r = await exec("ssh-add", ["-d", this.pubPath(name)], { env: agentEnv(), timeoutMs: 5000 });
    if (r.code !== 0) throw new SshError((r.stderr || r.stdout).trim() || t("ssh-add -d ist fehlgeschlagen."));
  }

  async clearAgent(): Promise<void> {
    const r = await exec("ssh-add", ["-D"], { env: agentEnv(), timeoutMs: 5000 });
    if (r.code !== 0) throw new SshError((r.stderr || r.stdout).trim() || t("ssh-add -D ist fehlgeschlagen."));
  }

  // „Löschen“ verschiebt beide Dateien in ~/.ssh/papierkorb/<Zeitstempel>/ (nur für deck lesbar)
  async trash(name: string): Promise<string> {
    const priv = this.privPath(name);
    const pub = this.pubPath(name);
    if (!existsSync(priv) && !existsSync(pub)) throw new SshError(t("Schlüssel nicht gefunden."));
    // nur echte Schlüsselpaare (gültige .pub) – sonst ließen sich config, known_hosts oder authorized_keys
    // über ihren Namen „löschen“
    const valid = existsSync(pub) && (await exec("ssh-keygen", ["-l", "-f", pub], { timeoutMs: 5000 })).code === 0;
    if (!valid || ["config", "known_hosts", "authorized_keys", "environment"].includes(name)) throw new SshError(t("Das ist kein Schlüssel, den AgentDeck verwaltet."));
    await this.removeFromAgent(name).catch(() => {});
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const dest = join(this.dir, "papierkorb", stamp);
    await mkdir(dest, { recursive: true, mode: 0o700 });
    await chmod(join(this.dir, "papierkorb"), 0o700);
    if (existsSync(priv)) await rename(priv, join(dest, name));
    if (existsSync(pub)) await rename(pub, join(dest, `${name}.pub`));
    return dest;
  }
}
