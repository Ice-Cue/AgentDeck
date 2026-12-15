// Live-Aktualisierung des Explorers: chokidar überwacht nur aufgeklappte Ordner
// (ohne Unterordner). Mehrere Browser teilen sich einen Watcher pro Ordner.
// Änderungen werden kurz gebündelt und nur an die Verbindungen geschickt,
// die diesen Ordner aufgeklappt haben.
import { type FSWatcher, watch } from "chokidar";

export type Notify = (root: string, path: string) => void;

interface Sub {
  owner: object;
  key: string;
  root: string;
  rel: string;
  notify: Notify;
}

interface Entry {
  watcher: FSWatcher;
  subs: Set<Sub>;
  timer: NodeJS.Timeout | undefined;
}

const MAX_PER_OWNER = 300;
const MAX_TOTAL = 2000;

export class WatchHub {
  private readonly dirs = new Map<string, Entry>(); // abs → Watcher
  private readonly byOwner = new Map<object, Map<string, { abs: string; sub: Sub }>>();
  private readonly log: (msg: string) => void;

  constructor(log: (msg: string) => void) {
    this.log = log;
  }

  watch(owner: object, root: string, rel: string, abs: string, notify: Notify): boolean {
    const key = `${root}\0${rel}`;
    let mine = this.byOwner.get(owner);
    if (!mine) {
      mine = new Map();
      this.byOwner.set(owner, mine);
    }
    if (mine.has(key)) return true;
    if (mine.size >= MAX_PER_OWNER) return false;
    let entry = this.dirs.get(abs);
    if (!entry) {
      if (this.dirs.size >= MAX_TOTAL) return false;
      const watcher = watch(abs, { depth: 0, ignoreInitial: true, followSymlinks: false, persistent: true });
      const e: Entry = { watcher, subs: new Set(), timer: undefined };
      const fire = () => {
        e.timer ??= setTimeout(() => {
          e.timer = undefined;
          for (const s of e.subs) s.notify(s.root, s.rel);
        }, 200);
      };
      watcher.on("all", fire);
      watcher.on("error", (err) => this.log(`Überwachung ${abs}: ${(err as Error).message}`));
      this.dirs.set(abs, e);
      entry = e;
    }
    const sub: Sub = { owner, key, root, rel, notify };
    entry.subs.add(sub);
    mine.set(key, { abs, sub });
    return true;
  }

  unwatch(owner: object, root: string, rel: string): void {
    const mine = this.byOwner.get(owner);
    const key = `${root}\0${rel}`;
    const item = mine?.get(key);
    if (!mine || !item) return;
    mine.delete(key);
    this.release(item.abs, item.sub);
  }

  dropOwner(owner: object): void {
    const mine = this.byOwner.get(owner);
    if (!mine) return;
    for (const item of mine.values()) this.release(item.abs, item.sub);
    this.byOwner.delete(owner);
  }

  private release(abs: string, sub: Sub): void {
    const entry = this.dirs.get(abs);
    if (!entry) return;
    entry.subs.delete(sub);
    if (entry.subs.size === 0) {
      clearTimeout(entry.timer);
      void entry.watcher.close();
      this.dirs.delete(abs);
    }
  }

  async closeAll(): Promise<void> {
    for (const e of this.dirs.values()) {
      clearTimeout(e.timer);
      await e.watcher.close();
    }
    this.dirs.clear();
    this.byOwner.clear();
  }

  get size(): number {
    return this.dirs.size;
  }
}
