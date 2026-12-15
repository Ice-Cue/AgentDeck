// SSH-Hosts: Liste in <data>/ssh-hosts.json. Von AgentDeck verwaltete Hosts werden
// nach ~/.ssh/agentdeck_hosts geschrieben und per „Include“ aus ~/.ssh/config
// eingebunden, damit „ssh <name>“ überall funktioniert (Terminals, KI-Sitzungen).
// Hosts aus ~/.ssh/config bleiben dort und werden nur übernommen (Name, Ordner, Notiz).
import { t } from "../../../shared/src/i18n.ts";
import { existsSync } from "node:fs";
import { chmod, copyFile, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type SshDiscoveredHost,
  type SshEffective,
  type SshHost,
  SshHostList,
  type SshHostInfo,
  type SshHostsResponse,
  type SshTestResult,
} from "../../../shared/src/ssh.ts";
import { agentEnv, exec, SshError } from "./keys.ts";

const INCLUDE_NAME = "agentdeck_hosts";
const INCLUDE_LINE = `Include ~/.ssh/${INCLUDE_NAME}`;

async function atomicWrite(path: string, content: string, mode: number): Promise<void> {
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, content, { mode });
  await chmod(tmp, mode);
  await rename(tmp, path);
}

// Host-Zeilen aus ~/.ssh/config (ohne Muster mit * oder ?, ohne Match-Blöcke)
export function parseSshConfig(text: string): SshDiscoveredHost[] {
  const out: SshDiscoveredHost[] = [];
  let cur: SshDiscoveredHost | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(\S+)\s*=?\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const val = m[2]!.trim();
    if (key === "host") {
      const names = val.split(/\s+/).filter((n) => n && !/[*?!]/.test(n));
      cur = names.length ? { id: names[0]!, aliases: names.slice(1), hostName: "", user: "" } : null;
      if (cur) out.push(cur);
    } else if (key === "match") {
      cur = null;
    } else if (cur && key === "hostname") cur.hostName = val;
    else if (cur && key === "user") cur.user = val;
  }
  return out;
}

export class SshHosts {
  private readonly file: string;
  private readonly sshDir: string;
  private hosts: SshHost[] = [];

  constructor(dataDir: string, home: string) {
    this.file = join(dataDir, "ssh-hosts.json");
    this.sshDir = join(home, ".ssh");
  }

  get includeFile(): string {
    return join(this.sshDir, INCLUDE_NAME);
  }

  private get configFile(): string {
    return join(this.sshDir, "config");
  }

  async load(): Promise<void> {
    try {
      const parsed = SshHostList.safeParse(JSON.parse(await readFile(this.file, "utf8")));
      this.hosts = parsed.success ? parsed.data : [];
    } catch {
      this.hosts = [];
    }
  }

  all(): SshHost[] {
    return this.hosts;
  }

  get(id: string): SshHost | undefined {
    return this.hosts.find((h) => h.id === id);
  }

  usedBy(keyName: string): string[] {
    return this.hosts.filter((h) => h.managed && h.identityFile === keyName).map((h) => h.id);
  }

  private async discoveredRaw(): Promise<SshDiscoveredHost[]> {
    try {
      return parseSshConfig(await readFile(this.configFile, "utf8"));
    } catch {
      return [];
    }
  }

  // Wirksame Verbindungsdaten laut OpenSSH (berücksichtigt ~/.ssh/config und die Include-Datei)
  async effective(id: string): Promise<SshEffective> {
    const r = await exec("ssh", ["-G", "--", id], { timeoutMs: 5000 });
    if (r.code !== 0) throw new SshError((r.stderr || r.stdout).trim() || t("ssh -G ist fehlgeschlagen."));
    const vals = new Map<string, string[]>();
    for (const line of r.stdout.split("\n")) {
      const i = line.indexOf(" ");
      if (i < 0) continue;
      const k = line.slice(0, i).toLowerCase();
      vals.set(k, [...(vals.get(k) ?? []), line.slice(i + 1)]);
    }
    const one = (k: string) => vals.get(k)?.[0] ?? "";
    const jump = one("proxyjump");
    return {
      hostName: one("hostname"),
      user: one("user"),
      port: Number(one("port")) || 22,
      identityFiles: vals.get("identityfile") ?? [],
      proxyJump: jump && jump !== "none" ? jump : null,
    };
  }

  async list(): Promise<SshHostsResponse> {
    const discovered = await this.discoveredRaw();
    const known = new Set(this.hosts.map((h) => h.id));
    const hosts: SshHostInfo[] = [];
    for (const h of this.hosts) {
      let effective: SshEffective | null = null;
      let configError: string | null = null;
      try {
        effective = await this.effective(h.id);
        if (!h.managed && !discovered.some((d) => d.id === h.id || d.aliases.includes(h.id))) configError = t("Steht nicht mehr in ~/.ssh/config.");
      } catch (err) {
        configError = (err as Error).message;
      }
      hosts.push({ ...h, effective, configError });
    }
    let includeActive = false;
    try {
      includeActive = (await readFile(this.configFile, "utf8")).split(/\r?\n/).some((l) => l.trim() === INCLUDE_LINE);
    } catch {
      /* keine config */
    }
    return {
      hosts,
      discovered: discovered.filter((d) => !known.has(d.id) && !d.aliases.some((a) => known.has(a))),
      includeFile: this.includeFile,
      includeActive,
    };
  }

  async save(next: SshHost[]): Promise<void> {
    const list = SshHostList.parse(next);
    const ids = new Set<string>();
    for (const h of list) {
      if (ids.has(h.id)) throw new SshError(t("Den Host „{host}“ gibt es doppelt.", { host: h.id }));
      ids.add(h.id);
      if (h.managed && !h.hostName) throw new SshError(t("Für „{host}“ fehlt die Adresse (HostName).", { host: h.id }));
    }
    // Verwaltete Namen dürfen nicht schon in ~/.ssh/config stehen (dort gälte der erste Treffer)
    const inConfig = await this.discoveredRaw();
    for (const h of list.filter((x) => x.managed)) {
      if (inConfig.some((d) => d.id === h.id || d.aliases.includes(h.id))) {
        throw new SshError(t("„{host}“ steht schon in ~/.ssh/config. Bitte dort ändern oder den Eintrag übernehmen statt neu anlegen.", { host: h.id }));
      }
    }
    this.hosts = list;
    await atomicWrite(this.file, `${JSON.stringify(list, null, 2)}\n`, 0o600);
    await this.writeInclude();
  }

  // ~/.ssh/agentdeck_hosts schreiben und (einmalig) die Include-Zeile oben in ~/.ssh/config setzen
  private async writeInclude(): Promise<void> {
    const managed = this.hosts.filter((h) => h.managed);
    const lines = ["# Von AgentDeck verwaltet (Panel „SSH-Hosts“). Änderungen hier werden überschrieben.", ""];
    for (const h of managed) {
      lines.push(`Host ${h.id}`, `  HostName ${h.hostName}`);
      if (h.user) lines.push(`  User ${h.user}`);
      if (h.port) lines.push(`  Port ${h.port}`);
      if (h.identityFile) lines.push(`  IdentityFile ~/.ssh/${h.identityFile}`, "  IdentitiesOnly yes");
      if (h.proxyJump) lines.push(`  ProxyJump ${h.proxyJump}`);
      lines.push("");
    }
    await atomicWrite(this.includeFile, lines.join("\n"), 0o600);
    if (!managed.length) return;
    let config = "";
    try {
      config = await readFile(this.configFile, "utf8");
    } catch {
      /* neu anlegen */
    }
    if (config.split(/\r?\n/).some((l) => l.trim() === INCLUDE_LINE)) return;
    if (config) {
      const stamp = new Date().toISOString().slice(0, 10);
      const backup = `${this.configFile}.vor-agentdeck-${stamp}`;
      if (!existsSync(backup)) await copyFile(this.configFile, backup);
    }
    // Include muss vor dem ersten Host-Block stehen, sonst gälte es nur für diesen Block
    await atomicWrite(this.configFile, `# Von AgentDeck eingefügt: Hosts aus dem Panel „SSH-Hosts“\n${INCLUDE_LINE}\n\n${config}`, 0o600);
  }

  // Verbindungstest ohne Rückfragen; unbekannte Hosts werden nicht automatisch vertraut
  async test(id: string): Promise<SshTestResult> {
    const started = Date.now();
    const r = await exec(
      "ssh",
      ["-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "-o", "StrictHostKeyChecking=yes", "-T", "--", id, "echo agentdeck-ok; uname -sr; hostname"],
      { env: agentEnv(), timeoutMs: 20_000 },
    );
    const output = `${r.stdout}${r.stderr}`.trim();
    if (r.code === 0 && r.stdout.includes("agentdeck-ok")) return { ok: true, ms: Date.now() - started, output: r.stdout.replace("agentdeck-ok\n", "").trim() };
    if (/REMOTE HOST IDENTIFICATION HAS CHANGED|Host key for .* has changed/i.test(output)) {
      return { ok: false, reason: "changed-host", message: t("Der Schlüssel des Hosts hat sich geändert. Das kann ein Angriff sein oder ein neu installierter Server. AgentDeck ändert known_hosts in diesem Fall nicht; bitte prüfen und den alten Eintrag selbst entfernen (ssh-keygen -R)."), output };
    }
    if (/No .*host key is known|Host key verification failed/i.test(output)) {
      return { ok: false, reason: "unknown-host", message: t("Der Host ist noch unbekannt. Bitte den Fingerabdruck prüfen (z. B. mit der Anzeige beim Anbieter oder auf dem Server: ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub) und dann bestätigen."), scan: await this.scan(id) };
    }
    if (/Permission denied|Too many authentication failures/i.test(output)) {
      return { ok: false, reason: "auth", message: t("Anmeldung abgelehnt. Ist der Schlüssel im ssh-agent geladen (Panel „SSH-Schlüssel“) und auf dem Host eingetragen (ssh-copy-id)?"), output };
    }
    if (/timed out|Connection refused|Could not resolve|No route to host|Network is unreachable/i.test(output)) {
      return { ok: false, reason: "network", message: t("Keine Verbindung zum Host (Adresse, Port, Firewall?)."), output };
    }
    return { ok: false, reason: "other", message: t("Der Test ist fehlgeschlagen."), output };
  }

  // Schlüssel des Hosts holen (für die Bestätigung durch den Menschen)
  async scan(id: string): Promise<{ line: string; fingerprint: string; type: string }[]> {
    const eff = await this.effective(id);
    if (eff.proxyJump) return []; // hinter einem Sprung-Host nicht direkt erreichbar
    const r = await exec("ssh-keyscan", ["-T", "6", "-p", String(eff.port), "--", eff.hostName], { timeoutMs: 15_000 });
    const out: { line: string; fingerprint: string; type: string }[] = [];
    for (const line of r.stdout.split("\n").filter((l) => l && !l.startsWith("#"))) {
      const fp = await exec("ssh-keygen", ["-l", "-E", "sha256", "-f", "-"], { input: `${line}\n`, timeoutMs: 5000 });
      const m = /^\d+\s+(\S+)\s+.*\(([^)]+)\)$/.exec(fp.stdout.trim());
      if (m) out.push({ line, fingerprint: m[1]!, type: m[2]! });
    }
    return out;
  }

  // Bestätigte Schlüssel in known_hosts eintragen (gehasht, wie OpenSSH es auf Ubuntu tut)
  async trust(id: string, fingerprints: string[]): Promise<number> {
    const eff = await this.effective(id);
    const scan = await this.scan(id);
    const chosen = scan.filter((s) => fingerprints.includes(s.fingerprint));
    if (!chosen.length) throw new SshError(t("Die bestätigten Fingerabdrücke passen nicht (mehr) zum Host. Bitte erneut testen."));
    const known = join(this.sshDir, "known_hosts");
    const hostField = eff.port === 22 ? eff.hostName : `[${eff.hostName}]:${eff.port}`;
    const lines = chosen.map((s) => {
      const parts = s.line.split(" ");
      return `${hostField} ${parts.slice(1).join(" ")}`;
    });
    let existing = "";
    try {
      existing = await readFile(known, "utf8");
    } catch {
      /* neu */
    }
    const tmp = join(this.sshDir, `.known_hosts.${process.pid}.neu`);
    await writeFile(tmp, `${lines.join("\n")}\n`, { mode: 0o600 });
    // Mit ssh-keygen -H hashen, damit die Datei einheitlich bleibt
    await exec("ssh-keygen", ["-H", "-f", tmp], { timeoutMs: 5000 });
    const hashed = (await readFile(tmp, "utf8")).trim();
    await unlink(tmp).catch(() => {});
    await unlink(`${tmp}.old`).catch(() => {});
    await atomicWrite(known, `${existing}${existing && !existing.endsWith("\n") ? "\n" : ""}${hashed}\n`, 0o600);
    return chosen.length;
  }
}
