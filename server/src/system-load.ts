// Auslastung des Rechners, auf dem AgentDeck läuft (Kopfzeile): CPU, Arbeitsspeicher, Datenträger.
// Gemessen wird nur auf Anfrage; mehrere offene Browser teilen sich eine Messung.
// Im Docker-Container liefern CPU und Arbeitsspeicher die Werte des Hosts, die Datenträger die der Volumes.
import { stat, statfs } from "node:fs/promises";
import { cpus, freemem, totalmem } from "node:os";
import type { DiskPlace, SystemLoad, SystemLoadDisk } from "../../shared/src/api.ts";

export interface CpuTimes {
  idle: number;
  total: number;
}

export interface DiskSample {
  place: DiskPlace;
  dev: number;
  total: number;
  used: number;
  avail: number;
}

const CACHE_MS = 2000; // so lange gilt eine Messung für alle Anfragen
const BASE_MAX_MS = 20_000; // ältere Vergleichswerte ergäben einen zu langen Durchschnitt
const FIRST_WAIT_MS = 400; // Messdauer ohne brauchbaren Vergleichswert
const DISK_CACHE_MS = 30_000;
const DISK_WAIT_MS = 1500; // hängende Netzlaufwerke halten die Antwort nicht auf
const SAME_DISK_BYTES = 64 * 1024 * 1024;

function readCpu(): CpuTimes {
  let idle = 0;
  let total = 0;
  for (const c of cpus()) {
    idle += c.times.idle;
    total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
  }
  return { idle, total };
}

export function cpuPercent(a: CpuTimes, b: CpuTimes): number {
  const total = b.total - a.total;
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, (1 - (b.idle - a.idle) / total) * 100));
}

// Ordner auf demselben Datenträger zusammenfassen. Overlay und Volume eines Containers haben verschiedene
// Gerätenummern, aber dieselben Zahlen, daher zusätzlich der Vergleich von Größe und freiem Platz.
export function mergeDisks(samples: DiskSample[]): SystemLoadDisk[] {
  const out: (DiskSample & { places: DiskPlace[] })[] = [];
  for (const s of samples) {
    if (s.total <= 0) continue;
    const same = out.find((o) => o.dev === s.dev || (o.total === s.total && Math.abs(o.avail - s.avail) < SAME_DISK_BYTES));
    if (same) same.places.push(s.place);
    else out.push({ ...s, places: [s.place] });
  }
  // Prozent wie bei df: ohne den für root reservierten Platz
  return out.map(({ places, total, used, avail }) => ({ places, total, used, percent: used + avail > 0 ? (used / (used + avail)) * 100 : 0 }));
}

async function readDisk(place: DiskPlace, path: string): Promise<DiskSample | null> {
  try {
    const [st, fs] = await Promise.all([stat(path), statfs(path)]);
    return { place, dev: st.dev, total: fs.blocks * fs.bsize, used: (fs.blocks - fs.bfree) * fs.bsize, avail: fs.bavail * fs.bsize };
  } catch {
    return null; // Ordner fehlt (z. B. kein Wiki)
  }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class SystemLoadMeter {
  private readonly places: [DiskPlace, string][];
  private base: { at: number; cpu: CpuTimes } | null = null;
  private last: { at: number; value: SystemLoad } | null = null;
  private running: Promise<SystemLoad> | null = null;
  private disks: { at: number; list: SystemLoadDisk[] } = { at: 0, list: [] };
  private diskRun: Promise<void> | null = null;

  constructor(paths: { data: string; projects: string; vault: string }) {
    this.places = [["system", "/"], ["daten", paths.data], ["projekte", paths.projects], ["wiki", paths.vault]];
  }

  read(): Promise<SystemLoad> {
    if (this.last && Date.now() - this.last.at < CACHE_MS) return Promise.resolve(this.last.value);
    this.running ??= this.measure().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async measure(): Promise<SystemLoad> {
    if (!this.base || Date.now() - this.base.at > BASE_MAX_MS) {
      this.base = { at: Date.now(), cpu: readCpu() };
      await sleep(FIRST_WAIT_MS);
    }
    await this.refreshDisks();
    const now = { at: Date.now(), cpu: readCpu() };
    const total = totalmem();
    const used = total - freemem(); // unter Linux MemAvailable: Dateicache zählt nicht als belegt
    const value: SystemLoad = {
      cpu: { percent: cpuPercent(this.base.cpu, now.cpu), cores: cpus().length },
      memory: { total, used, percent: total > 0 ? (used / total) * 100 : 0 },
      disks: this.disks.list,
    };
    this.base = now;
    this.last = { at: now.at, value };
    return value;
  }

  private async refreshDisks(): Promise<void> {
    if (Date.now() - this.disks.at < DISK_CACHE_MS) return;
    this.diskRun ??= Promise.all(this.places.map(([place, path]) => readDisk(place, path)))
      .then((list) => {
        this.disks = { at: Date.now(), list: mergeDisks(list.filter((d): d is DiskSample => d !== null)) };
      })
      .finally(() => {
        this.diskRun = null;
      });
    await Promise.race([this.diskRun, sleep(DISK_WAIT_MS)]);
  }
}
