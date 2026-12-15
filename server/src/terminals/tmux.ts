// Aufrufe des tmux-Clients. Der tmux-Server läuft als eigener systemd-Benutzerdienst
// (agentdeck-tmux) und überlebt so Neustarts von AgentDeck. Alle Aufrufe nutzen -N:
// AgentDeck startet nie selbst einen Server, sonst hinge er am Dienst von AgentDeck.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";

export interface TmuxSessionInfo {
  name: string;
  created: number; // ms
  attached: number;
  panePid: number;
  paneDead: boolean;
  paneTitle: string; // vom Programm per OSC gesetzter Titel
}

export class TmuxError extends Error {}

export class Tmux {
  readonly socket: string;

  constructor(socket: string) {
    this.socket = socket;
  }

  run(args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      // -u: Client immer als UTF-8. Unter einer Nicht-UTF-8-Locale (z. B. LANG=C der Debian-Vorlage für Proxmox-CTs)
      // gibt tmux Steuerzeichen in -F-Formaten als „_“ aus, der Tab als Trenner ginge verloren (Issue #2)
      execFile("tmux", ["-u", "-N", "-S", this.socket, ...args], { timeout: 10_000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (err) reject(new TmuxError((stderr || err.message).trim()));
        else resolve(stdout);
      });
    });
  }

  // Prüfwert des sichtbaren Bildschirms je Sitzung (Stille-Erkennung der Benachrichtigungen). Die Zeit der
  // letzten Ausgabe taugt nicht: manche Programme (z. B. Antigravity) zeichnen im Leerlauf ständig neu.
  async screenHashes(names: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    await Promise.all(
      names.map(async (name) => {
        const out = await this.run(["capture-pane", "-p", "-t", `=${name}:`]).catch(() => null);
        if (out !== null) map.set(name, createHash("sha1").update(out).digest("hex"));
      }),
    );
    return map;
  }

  async serverRunning(): Promise<boolean> {
    try {
      await this.run(["list-sessions", "-F", "#{session_name}"]);
      return true;
    } catch (err) {
      // "no sessions" bedeutet: Server läuft, aber leer
      return /no sessions/i.test((err as Error).message);
    }
  }

  async listSessions(): Promise<TmuxSessionInfo[]> {
    let out: string;
    try {
      out = await this.run([
        "list-sessions",
        "-F",
        "#{session_name}\t#{session_created}\t#{session_attached}\t#{pane_pid}\t#{pane_dead}\t#{pane_title}",
      ]);
    } catch (err) {
      if (/no sessions|no server running|error connecting/i.test((err as Error).message)) return [];
      throw err;
    }
    return out
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [name, created, attached, pid, dead, ...title] = line.split("\t");
        return {
          name: name ?? "",
          created: Number(created) * 1000,
          attached: Number(attached),
          panePid: Number(pid),
          paneDead: dead === "1",
          paneTitle: title.join("\t"),
        };
      });
  }

  async newSession(opts: { name: string; cwd: string; env: Record<string, string>; command: string[]; cols: number; rows: number }): Promise<void> {
    const args = ["new-session", "-d", "-s", opts.name, "-c", opts.cwd, "-x", String(opts.cols), "-y", String(opts.rows)];
    for (const [k, v] of Object.entries(opts.env)) args.push("-e", `${k}=${v}`);
    // Läuft der tmux-Server ohne UTF-8-Locale (LANG=C), bekommen die Programme in der Sitzung C.UTF-8,
    // sonst zeigen KI-CLIs Umlaute und Rahmen falsch an. Eine eingestellte UTF-8-Locale bleibt unangetastet.
    if (!("LANG" in opts.env) && !("LC_ALL" in opts.env) && !(await this.globalUtf8())) args.push("-e", "LANG=C.UTF-8");
    args.push("--", ...opts.command);
    await this.run(args);
  }

  // Hat die globale Umgebung des tmux-Servers eine UTF-8-Locale? (LC_ALL vor LC_CTYPE vor LANG, wie in libc)
  private async globalUtf8(): Promise<boolean> {
    const out = await this.run(["show-environment", "-g"]).catch(() => "");
    const env = new Map(out.split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
    const loc = env.get("LC_ALL") || env.get("LC_CTYPE") || env.get("LANG") || "";
    return /utf-?8/i.test(loc);
  }

  // Bildschirm samt Verlauf als reiner Text (-J: umbrochene Zeilen zusammenfügen)
  async capture(name: string, lines: number): Promise<string> {
    return this.run(["capture-pane", "-p", "-J", "-S", String(-Math.abs(lines)), "-t", `=${name}:`]);
  }

  async killSession(name: string): Promise<void> {
    await this.run(["kill-session", "-t", `=${name}`]);
  }

  async setGlobal(option: string, value: string): Promise<void> {
    await this.run(["set-option", "-g", option, value]);
  }
}
