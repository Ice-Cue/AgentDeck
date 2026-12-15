// Zeiterfassung je Projekt: merkt sich die Minuten, in denen im Projekt gearbeitet wurde
// (Eingabe in einem Terminal mit Ordner im Projekt, gespeicherte Datei im Editor).
// Gespeichert wird nur Projektname + Minute, keine Inhalte.
import type { DatabaseSync } from "node:sqlite";

export class ActivityTracker {
  private readonly db: DatabaseSync;
  private readonly root: () => string;
  private readonly lastMinute = new Map<string, number>();

  constructor(db: DatabaseSync, root: () => string) {
    this.db = db;
    this.root = root;
  }

  // Projektname zu einem absoluten Pfad (oder null, wenn außerhalb des Projektordners)
  projectOf(absPath: string): string | null {
    const root = this.root().replace(/\/+$/, "");
    if (!absPath.startsWith(root + "/")) return null;
    const name = absPath.slice(root.length + 1).split("/")[0] ?? "";
    return name && !name.startsWith(".") ? name : null;
  }

  markPath(absPath: string, at = Date.now()): void {
    const name = this.projectOf(absPath);
    if (name) this.mark(name, at);
  }

  mark(project: string, at = Date.now()): void {
    const minute = Math.floor(at / 60_000);
    if (this.lastMinute.get(project) === minute) return; // höchstens ein Schreibzugriff je Minute
    this.lastMinute.set(project, minute);
    try {
      this.db.prepare("INSERT OR IGNORE INTO project_activity (project, minute) VALUES (?, ?)").run(project, minute);
    } catch {
      // Zeiterfassung darf nie die eigentliche Arbeit stören
    }
  }

  // Beginn der Zeiterfassung überhaupt (erste erfasste Minute in irgendeinem Projekt)
  since(): number | null {
    const r = this.db.prepare("SELECT MIN(minute) AS m FROM project_activity").get() as { m: number | null } | undefined;
    return r?.m ? r.m * 60_000 : null;
  }

  // alle erfassten Minuten eines Projekts (aufsteigend, als ms)
  minutes(project: string): number[] {
    const rows = this.db.prepare("SELECT minute FROM project_activity WHERE project = ? ORDER BY minute").all(project) as { minute: number }[];
    return rows.map((r) => r.minute * 60_000);
  }
}
