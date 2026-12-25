// PC des GPU-Workers ein- und ausschalten.
//  Einschalten:    Wake on LAN – AgentDeck schickt das Magic Packet selbst (UDP-Broadcast ins LAN).
//  Herunterfahren: Der Worker bekommt den Wunsch mit dem Herzschlag, startet den Countdown von Windows und bestätigt ihn.
// Wünsche stehen nur im Speicher und verfallen, sobald der Worker offline ist: Ein alter Wunsch darf den PC
// nach dem nächsten Einschalten nicht gleich wieder herunterfahren.
import { randomBytes } from "node:crypto";
import { createSocket } from "node:dgram";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import type { GpuPowerState, WorkerPowerCommand } from "../../../shared/src/gpu.ts";
import { t } from "../../../shared/src/i18n.ts";
import { GpuError } from "./queue.ts";

const WAKE_SHOWN_MS = 5 * 60_000; // so lange zeigt das Panel „Startsignal gesendet“
const COUNTDOWN_GRACE_MS = 60_000; // meldet sich der Worker danach noch, wurde am PC abgebrochen

export function parseMac(mac: string): Buffer | null {
  const hex = mac.trim().replace(/[:-]/g, "");
  if (!/^[0-9a-fA-F]{12}$/.test(hex) || /^(0{12}|f{12})$/i.test(hex)) return null;
  return Buffer.from(hex, "hex");
}

export const formatMac = (b: Buffer): string => [...b].map((x) => x.toString(16).padStart(2, "0")).join(":");

// 6 × FF, danach 16-mal die MAC-Adresse
export function magicPacket(mac: Buffer): Buffer {
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array.from({ length: 16 }, () => mac)]);
}

export function broadcastOf(address: string, netmask: string): string {
  const mask = netmask.split(".").map(Number);
  return address.split(".").map((a, i) => (Number(a) | (~(mask[i] ?? 255) & 255)) & 255).join(".");
}

// Broadcast-Adressen aller eigenen IPv4-Netze und die allgemeine
export function broadcastTargets(): string[] {
  const out = new Set<string>();
  for (const list of Object.values(networkInterfaces())) for (const i of list ?? []) if (i.family === "IPv4" && !i.internal && i.netmask !== "255.255.255.255") out.add(broadcastOf(i.address, i.netmask));
  out.add("255.255.255.255");
  return [...out];
}

// Schickt das Paket dreimal an jedes Ziel; Fehler nur, wenn es über kein Ziel hinausging
export async function sendWake(mac: Buffer, targets: string[], port: number): Promise<void> {
  const packet = magicPacket(mac);
  const socket = createSocket("udp4");
  try {
    await new Promise<void>((resolve, reject) => {
      socket.once("error", reject);
      socket.bind(0, () => resolve());
    });
    socket.on("error", () => {});
    socket.setBroadcast(true);
    let sent = 0;
    let last: Error | null = null;
    for (let n = 0; n < 3; n++) {
      if (n) await new Promise((r) => setTimeout(r, 100));
      for (const host of targets) {
        const err = await new Promise<Error | null>((resolve) => socket.send(packet, port, host, (e) => resolve(e ?? null)));
        if (err) last = err;
        else sent++;
      }
    }
    if (!sent) throw last ?? new Error("0");
  } finally {
    socket.close();
  }
}

interface Shutdown {
  id: string;
  phase: "requested" | "countdown" | "aborting";
  endsAt: number | null;
}

export interface PowerOptions {
  mac: () => string;
  broadcast: () => string;
  port: () => number;
  delaySeconds: () => number;
  send?: typeof sendWake;
}

export class GpuPower {
  private readonly file: string;
  private readonly onChange: () => void;
  private readonly opts: PowerOptions;
  private reported: string | null = null; // zuletzt vom Worker gemeldet, bleibt über Neustarts erhalten
  private wakeSentAt: number | null = null;
  private shutdown: Shutdown | null = null;
  private error: string | null = null;

  constructor(file: string, onChange: () => void, opts: PowerOptions) {
    this.file = file;
    this.onChange = onChange;
    this.opts = opts;
    try {
      const mac = parseMac(String((JSON.parse(readFileSync(file, "utf8")) as { mac?: unknown }).mac ?? ""));
      if (mac) this.reported = formatMac(mac);
    } catch {
      /* noch keine gemeldet */
    }
  }

  private target(): { mac: Buffer | null; source: "setting" | "worker" | null } {
    const own = this.opts.mac().trim();
    if (own) return { mac: parseMac(own), source: "setting" };
    return this.reported ? { mac: parseMac(this.reported), source: "worker" } : { mac: null, source: null };
  }

  state(now = Date.now()): GpuPowerState {
    const { mac, source } = this.target();
    return {
      mac: mac ? formatMac(mac) : null,
      macSource: source,
      wakeSentAt: this.wakeSentAt !== null && now - this.wakeSentAt < WAKE_SHOWN_MS ? this.wakeSentAt : null,
      shutdown: this.shutdown ? { phase: this.shutdown.phase, endsAt: this.shutdown.endsAt } : null,
      delaySeconds: this.opts.delaySeconds(),
      error: this.error,
    };
  }

  async wake(): Promise<void> {
    const { mac } = this.target();
    if (!mac) throw new GpuError(t("Die MAC-Adresse des PCs ist unbekannt. Trage sie unter Einstellungen → GPU-Aufträge ein oder starte den Worker einmal in aktueller Version."));
    const own = this.opts.broadcast().trim();
    try {
      await (this.opts.send ?? sendWake)(mac, own ? [own] : broadcastTargets(), this.opts.port());
    } catch (err) {
      throw new GpuError(t("Das Startsignal ließ sich nicht senden: {fehler}", { fehler: (err as Error).message }));
    }
    this.wakeSentAt = Date.now();
    this.error = null;
    this.onChange();
  }

  requestShutdown(): void {
    if (this.shutdown) throw new GpuError(t("Das Herunterfahren ist schon angefordert."));
    this.shutdown = { id: randomBytes(6).toString("hex"), phase: "requested", endsAt: null };
    this.error = null;
    this.onChange();
  }

  // Auch „requested“ wird am PC aufgehoben: Der Worker kann den Countdown gestartet haben, bevor seine Bestätigung ankam
  cancelShutdown(): void {
    if (!this.shutdown) throw new GpuError(t("Es ist kein Herunterfahren angefordert."));
    if (this.shutdown.phase !== "aborting") this.shutdown = { id: randomBytes(6).toString("hex"), phase: "aborting", endsAt: null };
    this.onChange();
  }

  // Solange heruntergefahren werden soll, bekommt der Worker keine neuen Aufträge
  get blocksJobs(): boolean {
    return this.shutdown !== null;
  }

  // Herzschlag: MAC merken und den offenen Befehl mitgeben (wiederholt, bis der Worker ihn bestätigt)
  heartbeat(mac: string | null, now = Date.now()): WorkerPowerCommand | null {
    const parsed = mac ? parseMac(mac) : null;
    let changed = false;
    if (parsed && formatMac(parsed) !== this.reported) {
      this.reported = formatMac(parsed);
      changed = true;
      try {
        const tmp = `${this.file}.${process.pid}.tmp`;
        writeFileSync(tmp, JSON.stringify({ mac: this.reported }), { mode: 0o600 });
        renameSync(tmp, this.file);
      } catch {
        /* nicht gemerkt: der nächste Start des Workers meldet sie wieder */
      }
    }
    if (this.wakeSentAt !== null) {
      this.wakeSentAt = null;
      changed = true;
    }
    if (this.shutdown?.phase === "countdown" && now > (this.shutdown.endsAt ?? 0) + COUNTDOWN_GRACE_MS) {
      this.shutdown = null;
      this.error = t("Der PC läuft noch: Das Herunterfahren wurde am PC abgebrochen oder von einem Programm verhindert.");
      changed = true;
    }
    if (changed) this.onChange();
    const s = this.shutdown;
    if (!s || s.phase === "countdown") return null;
    return s.phase === "requested" ? { id: s.id, action: "shutdown", delaySeconds: this.opts.delaySeconds() } : { id: s.id, action: "abort", delaySeconds: 0 };
  }

  // Rückmeldung des Workers; eine verspätete zu einem ersetzten Befehl zählt nicht
  ack(id: string, error: string | null, now = Date.now()): void {
    const s = this.shutdown;
    if (!s || s.id !== id) return;
    if (error) {
      this.shutdown = null;
      this.error = error;
    } else if (s.phase === "requested") this.shutdown = { ...s, phase: "countdown", endsAt: now + this.opts.delaySeconds() * 1000 };
    else if (s.phase === "aborting") this.shutdown = null;
    this.onChange();
  }

  // Worker offline: offene Wünsche verfallen
  workerOffline(): void {
    if (!this.shutdown) return;
    this.shutdown = null;
    this.onChange();
  }
}
