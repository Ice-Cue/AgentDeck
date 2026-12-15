// Firewall der VM: Ports von Test-Servern automatisch öffnen.
//
// AgentDeck hat keine Root-Rechte. Es liest alle paar Sekunden aus /proc/net/tcp(6),
// welche Programme des App-Benutzers (deck) einen TCP-Port belegen, berechnet daraus
// die gewünschte Port-Liste und legt sie als Auftrag in <data>/requests/firewall-ports.req ab.
// Die path-Unit agentdeck-firewall-ports startet dann einen Root-Helfer, der nur das
// nftables-Set „devports“ der Tabelle inet agentdeck füllt (Zugriff aus LAN + WireGuard)
// und das Ergebnis nach /var/lib/agentdeck-helper/firewall-ports.status schreibt.
import { t } from "../../../shared/src/i18n.ts";
import { existsSync, readdirSync, readFileSync, readlinkSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { FirewallHelperStatus, FirewallInfo, FirewallListener } from "../../../shared/src/firewall.ts";
import { parsePortList } from "../../../shared/src/firewall.ts";

const HELPER_UNIT = "/etc/systemd/system/agentdeck-firewall-ports.path";
// Im Docker-Container gibt es keine path-Unit; dort legt das Startskript diese Markierung an,
// wenn ein Root-Helfer die Auftragsdateien überwacht.
const HELPER_MARKER = "/etc/agentdeck/helpers.container";
// Rückmeldungen der Root-Helfer: Ordner von root (root:deck 0750). Liegt bewusst nicht in <data>/requests,
// weil root dort sonst in einem Ordner von deck schreiben müsste (Symlink-Gefahr).
export const HELPER_DIR = "/var/lib/agentdeck-helper";
const POLL_MS = 3000;
// Liefert der Helfer nach dieser Zeit nicht den gewünschten Stand, wird der Auftrag erneut abgelegt
const RESEND_MS = 15_000;
// Diese Ports öffnet AgentDeck nie (SSH, SMB); der eigene Port kommt dazu
const RESERVED = new Set([22, 139, 445]);

interface RawListener {
  port: number;
  address: string;
  loopback: boolean;
  inode: string;
}

export interface FirewallSettings {
  autoOpen: boolean;
  portMin: number;
  portMax: number;
  exclude: string[];
  alwaysOpen: string[];
  closeDelay: number;
}

// "0100007F:1F90" (IPv4, Bytes umgedreht) bzw. 32 Hex-Zeichen (IPv6, vier 32-Bit-Wörter je umgedreht)
function decodeAddress(hex: string): { address: string; loopback: boolean } {
  if (hex.length === 8) {
    const b = [6, 4, 2, 0].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
    return { address: b.join("."), loopback: b[0] === 127 };
  }
  const bytes: number[] = [];
  for (let w = 0; w < 4; w++) {
    const word = hex.slice(w * 8, w * 8 + 8);
    for (const i of [6, 4, 2, 0]) bytes.push(Number.parseInt(word.slice(i, i + 2), 16));
  }
  const groups: string[] = [];
  for (let i = 0; i < 16; i += 2) groups.push(((bytes[i]! << 8) | bytes[i + 1]!).toString(16));
  const address = groups.join(":").replace(/(^|:)0(:0)+(:|$)/, "::");
  const isMapped = bytes.slice(0, 10).every((x) => x === 0) && bytes[10] === 0xff && bytes[11] === 0xff;
  const loopback = (bytes.slice(0, 15).every((x) => x === 0) && bytes[15] === 1) || (isMapped && bytes[12] === 127);
  return { address: isMapped ? bytes.slice(12).join(".") : address, loopback };
}

// Lauschende TCP-Sockets eines Benutzers
export function readListeners(uid: number): RawListener[] {
  const out: RawListener[] = [];
  for (const file of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const line of text.split("\n").slice(1)) {
      const f = line.trim().split(/\s+/);
      if (f.length < 10 || f[3] !== "0A" || Number(f[7]) !== uid) continue;
      const [hexAddr, hexPort] = f[1]!.split(":");
      if (!hexAddr || !hexPort) continue;
      const { address, loopback } = decodeAddress(hexAddr);
      out.push({ port: Number.parseInt(hexPort, 16), address, loopback, inode: f[9]! });
    }
  }
  return out;
}

// Socket-Inode → Prozess (nur eigene Prozesse lesbar)
function processesFor(inodes: Set<string>): Map<string, { pid: number; command: string; cwd: string }> {
  const found = new Map<string, { pid: number; command: string; cwd: string }>();
  if (inodes.size === 0) return found;
  let pids: string[];
  try {
    pids = readdirSync("/proc").filter((d) => /^\d+$/.test(d));
  } catch {
    return found;
  }
  for (const pid of pids) {
    let fds: string[];
    try {
      fds = readdirSync(`/proc/${pid}/fd`);
    } catch {
      continue;
    }
    for (const fd of fds) {
      let target: string;
      try {
        target = readlinkSync(`/proc/${pid}/fd/${fd}`);
      } catch {
        continue;
      }
      const m = /^socket:\[(\d+)\]$/.exec(target);
      if (!m || !inodes.has(m[1]!) || found.has(m[1]!)) continue;
      let command = "";
      let cwd = "";
      try {
        const args = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").filter(Boolean);
        command = args.slice(0, 3).map((a, i) => (i === 0 ? basename(a) : a)).join(" ").slice(0, 120);
      } catch {
        /* Prozess beendet */
      }
      try {
        cwd = readlinkSync(`/proc/${pid}/cwd`);
      } catch {
        /* Prozess beendet */
      }
      found.set(m[1]!, { pid: Number(pid), command, cwd });
    }
    if (found.size === inodes.size) break;
  }
  return found;
}

interface FirewallDeps {
  dataDir: string;
  ownPort: number;
  settings: () => FirewallSettings;
  onChange: (opened: string[], closed: string[]) => void;
  // Liste der laufenden Server (im Portbereich) hat sich geändert – für das Popup
  onServersChanged: () => void;
  log: (msg: string) => void;
}

// Alle Prozesse, die einen der Sockets offen halten (bei Servern mit Kindprozessen mehrere)
function holders(inodes: Set<string>): number[] {
  const out = new Set<number>();
  if (inodes.size === 0) return [];
  let pids: string[];
  try {
    pids = readdirSync("/proc").filter((d) => /^\d+$/.test(d));
  } catch {
    return [];
  }
  for (const pid of pids) {
    let fds: string[];
    try {
      fds = readdirSync(`/proc/${pid}/fd`);
    } catch {
      continue;
    }
    for (const fd of fds) {
      try {
        const m = /^socket:\[(\d+)\]$/.exec(readlinkSync(`/proc/${pid}/fd/${fd}`));
        if (m && inodes.has(m[1]!)) {
          out.add(Number(pid));
          break;
        }
      } catch {
        /* fd geschlossen */
      }
    }
  }
  return [...out];
}

// Startzeit eines Prozesses (Feld 22 in /proc/<pid>/stat), null = beendet. Unterscheidet einen neuen Prozess
// mit wiederverwendeter PID vom ursprünglichen.
function startTime(pid: number): string | null {
  try {
    const s = readFileSync(`/proc/${pid}/stat`, "utf8");
    return s.slice(s.lastIndexOf(")") + 2).split(" ")[19] ?? null;
  } catch {
    return null;
  }
}

function alive(pid: number): boolean {
  try {
    // Zombies zählen als beendet
    return !/^\d+ \(.*\) Z /.test(readFileSync(`/proc/${pid}/stat`, "utf8"));
  } catch {
    return false;
  }
}

export class FirewallError extends Error {}

export class FirewallPorts {
  private readonly reqFile: string;
  private readonly statusFile: string;
  private readonly uid = process.getuid?.() ?? -1;
  private timer: NodeJS.Timeout | undefined;
  // Port → Zeitpunkt, zu dem der Server zuletzt gesehen wurde
  private readonly lastSeen = new Map<number, number>();
  private wanted: number[] = [];
  private lastWrite = 0;
  private lastWritten = "";
  private serversSig = "";

  private readonly deps: FirewallDeps;

  constructor(deps: FirewallDeps) {
    this.deps = deps;
    this.reqFile = join(deps.dataDir, "requests", "firewall-ports.req");
    this.statusFile = join(HELPER_DIR, "firewall-ports.status");
  }

  get installed(): boolean {
    return (existsSync(HELPER_UNIT) || existsSync(HELPER_MARKER)) && existsSync(join(this.deps.dataDir, "requests"));
  }

  start(): void {
    if (this.timer) return;
    this.tick();
    this.timer = setInterval(() => this.tick(), POLL_MS);
    this.timer.unref();
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  // Nach geänderten Einstellungen sofort neu rechnen
  refresh(): void {
    this.tick();
  }

  private blocked(port: number, excluded: Set<number>): boolean {
    return RESERVED.has(port) || port === this.deps.ownPort || excluded.has(port);
  }

  private tick(): void {
    if (this.uid < 0) return;
    const s = this.deps.settings();
    const now = Date.now();
    const excluded = new Set(parsePortList(s.exclude, 4096));
    const listeners = readListeners(this.uid);

    // Laufende Server im Bereich (auch nur lokal) – Änderungen melden, damit das Popup erscheint
    const sig = [...new Set(listeners.filter((l) => l.port >= s.portMin && l.port <= s.portMax && l.port !== this.deps.ownPort).map((l) => `${l.port}${l.loopback ? "l" : ""}`))]
      .sort()
      .join(",");
    if (sig !== this.serversSig) {
      this.serversSig = sig;
      this.deps.onServersChanged();
    }
    if (!this.installed) return;
    const want = new Set<number>();
    for (const p of parsePortList(s.alwaysOpen)) if (p >= 1024 && !this.blocked(p, excluded)) want.add(p);

    if (s.autoOpen) {
      const seen = new Set<number>();
      for (const l of listeners) {
        if (l.loopback || l.port < s.portMin || l.port > s.portMax || this.blocked(l.port, excluded)) continue;
        seen.add(l.port);
        this.lastSeen.set(l.port, now);
      }
      for (const [port, t] of this.lastSeen) {
        if (seen.has(port) || now - t < s.closeDelay * 1000) want.add(port);
        else this.lastSeen.delete(port);
      }
    } else {
      this.lastSeen.clear();
    }

    const next = [...want].sort((a, b) => a - b).slice(0, 64);
    const opened = next.filter((p) => !this.wanted.includes(p));
    const closed = this.wanted.filter((p) => !next.includes(p));
    this.wanted = next;

    const text = next.map((p) => `${p}\n`).join("");
    // Neu ablegen bei Änderung, beim Start und wenn der Helfer (bei aktiver Firewall) nach einer
    // Weile nicht den gewünschten Stand meldet – z. B. weil die Regeln neu geladen wurden.
    const helper = this.readStatus();
    const behind = helper === null || (helper.active && helper.ports.join(",") !== next.join(","));
    if (text !== this.lastWritten || this.lastWrite === 0 || (behind && now - this.lastWrite > RESEND_MS)) this.writeRequest(text);

    if (opened.length || closed.length) {
      const label = this.labels([...opened, ...closed]);
      this.deps.log(`Firewall: geöffnet ${opened.join(", ") || "–"}, geschlossen ${closed.join(", ") || "–"}`);
      this.deps.onChange(
        opened.map((p) => label.get(p) ?? String(p)),
        closed.map((p) => label.get(p) ?? String(p)),
      );
    }
  }

  private writeRequest(text: string): void {
    try {
      const tmp = `${this.reqFile}.${process.pid}.tmp`;
      writeFileSync(tmp, text, { mode: 0o600 });
      renameSync(tmp, this.reqFile);
      this.lastWritten = text;
      this.lastWrite = Date.now();
    } catch (err) {
      this.deps.log(`Firewall-Auftrag nicht geschrieben: ${(err as Error).message}`);
    }
  }

  private readStatus(): FirewallHelperStatus | null {
    try {
      if (!statSync(this.statusFile).isFile()) return null;
      const r = JSON.parse(readFileSync(this.statusFile, "utf8")) as Partial<FirewallHelperStatus>;
      return {
        ok: r.ok === true,
        active: r.active === true,
        ports: Array.isArray(r.ports) ? r.ports.filter((p): p is number => typeof p === "number") : [],
        message: typeof r.message === "string" ? r.message : "",
        time: typeof r.time === "number" ? r.time : 0,
      };
    } catch {
      return null;
    }
  }

  // „8080 (node server.js, demo)“
  private labels(ports: number[]): Map<number, string> {
    const raw = readListeners(this.uid).filter((l) => ports.includes(l.port));
    const procs = processesFor(new Set(raw.map((l) => l.inode)));
    const out = new Map<number, string>();
    for (const l of raw) {
      const p = procs.get(l.inode);
      if (p && !out.has(l.port)) out.set(l.port, `${l.port} (${p.command.split(" ")[0]}${p.cwd ? `, ${basename(p.cwd)}` : ""})`);
    }
    return out;
  }

  // Server auf einem Port beenden: nur Prozesse des App-Benutzers, die genau diesen Port
  // belegen; nie AgentDeck selbst. Erst SIGTERM, nach 5 s SIGKILL.
  async kill(port: number): Promise<{ pids: number[]; forced: boolean }> {
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new FirewallError(t("Ungültiger Port."));
    if (port === this.deps.ownPort) throw new FirewallError(t("AgentDeck selbst lässt sich hier nicht beenden."));
    if (this.uid < 0) throw new FirewallError(t("Nicht unterstützt."));
    const inodes = new Set(readListeners(this.uid).filter((l) => l.port === port).map((l) => l.inode));
    if (inodes.size === 0) throw new FirewallError(t("Auf Port {port} läuft kein Server (mehr).", { port }));
    const pids = holders(inodes).filter((pid) => pid !== process.pid && pid !== process.ppid);
    if (pids.length === 0) throw new FirewallError(t("Kein Prozess zu diesem Port gefunden."));
    const started = new Map(pids.map((pid) => [pid, startTime(pid)]));
    for (const pid of pids) {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        /* schon beendet */
      }
    }
    let forced = false;
    for (let i = 0; i < 25 && pids.some(alive); i++) await new Promise((r) => setTimeout(r, 200));
    for (const pid of pids.filter(alive)) {
      // in der Wartezeit beendet und PID neu vergeben: den neuen Prozess nicht treffen
      if (startTime(pid) !== started.get(pid)) continue;
      forced = true;
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        /* schon beendet */
      }
    }
    this.deps.log(`Server auf Port ${port} beendet (PID ${pids.join(", ")}${forced ? ", erzwungen" : ""})`);
    this.tick();
    return { pids, forced };
  }

  info(): FirewallInfo {
    const s = this.deps.settings();
    const excluded = new Set(parsePortList(s.exclude, 4096));
    const raw = this.uid < 0 ? [] : readListeners(this.uid);
    const procs = processesFor(new Set(raw.map((l) => l.inode)));
    const helper = this.readStatus();
    const open = new Set(helper?.active ? helper.ports : []);

    // je Port zusammenfassen (IPv4 + IPv6)
    const byPort = new Map<number, FirewallListener>();
    for (const l of raw) {
      const p = procs.get(l.inode);
      let entry = byPort.get(l.port);
      if (!entry) {
        entry = { port: l.port, reachable: false, addresses: [], pid: p?.pid ?? null, command: p?.command ?? "", cwd: p?.cwd ?? "", state: "aus" };
        byPort.set(l.port, entry);
      }
      if (!l.loopback) entry.reachable = true;
      if (!entry.addresses.includes(l.address)) entry.addresses.push(l.address);
      if (entry.pid === null && p) Object.assign(entry, { pid: p.pid, command: p.command, cwd: p.cwd });
    }
    const listeners = [...byPort.values()]
      .map((e) => {
        let state: FirewallListener["state"];
        if (e.port === this.deps.ownPort) state = "eigener-dienst";
        else if (this.blocked(e.port, excluded)) state = "ausgenommen";
        else if (open.has(e.port)) state = "offen";
        else if (!e.reachable) state = "nur-lokal";
        else if (e.port < s.portMin || e.port > s.portMax) state = "ausserhalb";
        else if (!s.autoOpen) state = "aus";
        else state = "wird-geoeffnet";
        return { ...e, state };
      })
      // interne Ports der KI-Programme (nur lokal, außerhalb des Bereichs) sind Rauschen
      .filter((e) => !(e.state === "ausserhalb" && !e.reachable) && !(e.state === "nur-lokal" && (e.port < s.portMin || e.port > s.portMax)))
      .sort((a, b) => a.port - b.port);

    return {
      installed: this.installed,
      autoOpen: s.autoOpen,
      range: [s.portMin, s.portMax],
      wanted: this.wanted,
      helper,
      listeners,
      alwaysOpen: parsePortList(s.alwaysOpen).filter((p) => p >= 1024),
      ownPort: this.deps.ownPort,
    };
  }
}
