// Verwaltung der Terminal-Sitzungen: anlegen, auflisten, beenden, neu starten,
// und das Anhängen eines Browser-Terminals per node-pty ("tmux attach").
import { randomBytes } from "node:crypto";
import { appendFileSync, closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import type { DatabaseSync } from "node:sqlite";
import * as pty from "node-pty";
import type { AutoSwitchState, SelInfo, SelPoint, TerminalInfo } from "../../../shared/src/api.ts";
import { t } from "../../../shared/src/i18n.ts";
import { cleanTerminalTitle } from "../../../shared/src/terminalTitle.ts";
import { Tmux, TmuxError } from "./tmux.ts";

interface Row {
  id: string;
  tmux_name: string;
  kind: string;
  title: string;
  cwd: string;
  command: string;
  env: string;
  created_at: number;
  ended_at: number | null;
  end_reason: string | null;
  profile_id: string | null;
  provider_id: string | null;
  include_wiki: number;
  host: string | null;
  live_title: string | null;
  custom_title: string | null;
}

export type TerminalRow = Row;

// Zusatzinfos zu Profil und Anbieter für die Anzeige (vom Aufrufer geliefert)
export type Describe = (row: Row) => {
  profileName: string | null;
  providerName: string | null;
  color: string | null;
  isWiki: boolean;
  autoSwitch?: AutoSwitchState | null;
  worktree?: TerminalInfo["worktree"];
  canFork?: TerminalInfo["canFork"];
};

export class TerminalError extends Error {}

// Startzeit des Systems; im Docker-Container setzt das Startskript AGENTDECK_BOOT_TIME (ms)
// auf den Containerstart, weil tmux mit dem Container endet und nicht mit dem Host.
function bootTimeMs(): number {
  const env = Number(process.env.AGENTDECK_BOOT_TIME);
  if (Number.isFinite(env) && env > 0) return env;
  try {
    const m = /^btime (\d+)$/m.exec(readFileSync("/proc/stat", "utf8"));
    return m ? Number(m[1]) * 1000 : 0;
  } catch {
    return 0;
  }
}

export interface Viewer {
  device: string;
  since: number;
}

export class TerminalManager {
  readonly tmux: Tmux;
  private readonly db: DatabaseSync;
  private readonly onChange: () => void;
  private readonly viewers = new Map<string, Set<Viewer>>();
  private readonly home = homedir();
  describe: Describe = () => ({ profileName: null, providerName: null, color: null, isWiki: false });

  // setzt app.ts: Schlüssel, mit dem eine Sitzung ihre ID belegt (HMAC, nie gespeichert)
  sessionKeyFor?: (id: string) => string;

  constructor(db: DatabaseSync, socket: string, onChange: () => void) {
    this.db = db;
    this.tmux = new Tmux(socket);
    this.onChange = onChange;
  }

  get homeDir(): string {
    return this.home;
  }

  getRow(id: string): Row | undefined {
    return this.row(id);
  }

  allRows(): Row[] {
    return this.rows();
  }

  private rows(): Row[] {
    return this.db.prepare("SELECT * FROM terminals ORDER BY created_at").all() as unknown as Row[];
  }

  private row(id: string): Row | undefined {
    return this.db.prepare("SELECT * FROM terminals WHERE id = ?").get(id) as unknown as Row | undefined;
  }

  // Abgleich mit tmux: verschwundene Sitzungen als beendet markieren.
  async sync(): Promise<{ running: Set<string>; serverUp: boolean }> {
    const serverUp = await this.tmux.serverRunning();
    const live = serverUp ? await this.tmux.listSessions() : [];
    const running = new Set(live.filter((s) => !s.paneDead).map((s) => s.name));
    const boot = bootTimeMs();
    let changed = false;
    // Fenstertitel der Programme übernehmen (z. B. Claude-Sitzungsname); bleibt nach dem Ende stehen
    const titles = new Map(live.map((s) => [s.name, cleanTerminalTitle(s.paneTitle)]));
    for (const r of this.rows()) {
      const t = titles.get(r.tmux_name);
      if (r.ended_at === null && t && t !== r.live_title) {
        this.db.prepare("UPDATE terminals SET live_title = ? WHERE id = ?").run(t, r.id);
        changed = true;
      }
    }
    for (const r of this.rows()) {
      if (r.ended_at !== null || running.has(r.tmux_name)) continue;
      if (!serverUp) continue; // ohne Server nichts entscheiden
      const reason = r.created_at < boot ? "vm-neustart" : "beendet";
      this.db.prepare("UPDATE terminals SET ended_at = ?, end_reason = ? WHERE id = ?").run(Date.now(), reason, r.id);
      changed = true;
    }
    if (changed) this.onChange();
    return { running, serverUp };
  }

  async list(): Promise<{ terminals: TerminalInfo[]; serverUp: boolean }> {
    const { serverUp } = await this.sync();
    const terminals = this.rows().map((r) => ({
      id: r.id,
      kind: r.kind as TerminalInfo["kind"],
      title: r.title,
      cwd: r.cwd,
      createdAt: r.created_at,
      endedAt: r.ended_at,
      endReason: r.end_reason,
      viewers: [...(this.viewers.get(r.id) ?? [])].map((v) => v.device),
      profileId: r.profile_id,
      providerId: r.provider_id,
      includeWiki: r.include_wiki === 1,
      host: r.host ?? null,
      liveTitle: r.live_title ?? null,
      customTitle: r.custom_title ?? null,
      ...this.describe(r),
    }));
    return { terminals, serverUp };
  }

  // Erlaubt sind Ordner im Home des App-Benutzers (Projekte, Vault, …).
  resolveCwd(cwd: string): string {
    let real: string;
    try {
      real = realpathSync(cwd);
    } catch {
      throw new TerminalError(t("Ordner {ordner} existiert nicht.", { ordner: cwd }));
    }
    if (!statSync(real).isDirectory()) throw new TerminalError(t("{ordner} ist kein Ordner.", { ordner: cwd }));
    if (real !== this.home && !real.startsWith(`${this.home}/`)) {
      throw new TerminalError(t("Ordner {ordner} liegt außerhalb von {basis}.", { ordner: cwd, basis: this.home }));
    }
    return real;
  }

  // secretEnv wird nur an tmux übergeben und nie gespeichert (z. B. API-Schlüssel).
  async create(opts: {
    kind: "shell" | "ai";
    title: string;
    cwd: string;
    command: string[];
    env?: Record<string, string>;
    secretEnv?: Record<string, string>;
    profileId?: string;
    providerId?: string;
    includeWiki?: boolean;
    host?: string; // läuft per ssh dort; cwd ist dann ein Pfad auf dem Host
    prompt?: string; // erste Nachricht: wird als letztes Argument angehängt, nicht gespeichert
    cols?: number;
    rows?: number;
  }): Promise<string> {
    if (!(await this.tmux.serverRunning())) {
      throw new TerminalError(t("Der tmux-Dienst läuft nicht. Auf dem Server: systemctl --user -M deck@ start agentdeck-tmux"));
    }
    // Auf einem Host prüft ssh selbst den Ordner; tmux startet im Home der VM
    const cwd = opts.host ? opts.cwd || "~" : this.resolveCwd(opts.cwd);
    const tmuxCwd = opts.host ? this.home : cwd;
    const id = randomBytes(6).toString("hex");
    const tmuxName = `ad-${id}`;
    // AGENTDECK_SESSION_KEY belegt die Sitzungs-ID gegenüber der API (deck-blender/deck-comfy);
    // die ID allein ist nicht geheim (steht z. B. in der GPU-Auftragsliste).
    const sessionKey = this.sessionKeyFor?.(id);
    const env: Record<string, string> = { AGENTDECK_SESSION: id, ...(sessionKey ? { AGENTDECK_SESSION_KEY: sessionKey } : {}), ...(opts.env ?? {}) };
    const secret = opts.secretEnv ?? {};
    for (const k of [...Object.keys(env), ...Object.keys(secret)]) {
      if (!/^[A-Z_][A-Z0-9_]*$/.test(k)) throw new TerminalError(t("Ungültiger Variablenname {name}", { name: k }));
    }
    // Geheime Werte (API-Schlüssel) nicht als „-e NAME=wert“ an tmux: Das stünde während des Aufrufs in der
    // Befehlszeile (/proc/<pid>/cmdline, ps) und wäre für andere lokale Benutzer lesbar. Stattdessen in eine
    // Datei (0600, Ordner des tmux-Sockets, nur deck), die der Startbefehl einliest und sofort löscht.
    let command = opts.command;
    let secretFile: string | null = null;
    if (Object.keys(secret).length) {
      secretFile = join(dirname(this.tmux.socket), `.env-${id}`);
      const q = (v: string) => `'${v.replace(/'/g, `'\\''`)}'`;
      writeFileSync(secretFile, Object.entries(secret).map(([k, v]) => `${k}=${q(v)}\n`).join(""), { mode: 0o600, flag: "wx" });
      env.AGENTDECK_SECRET_ENV = secretFile;
      command = ["/bin/sh", "-c", 'set -a; . "$AGENTDECK_SECRET_ENV"; set +a; rm -f "$AGENTDECK_SECRET_ENV"; unset AGENTDECK_SECRET_ENV; exec "$@"', "agentdeck", ...opts.command];
    }
    // Erste Nachricht ebenfalls über eine Datei: tmux lehnt Befehle über etwa 16 KB ab
    let promptFile: string | null = null;
    if (opts.prompt) {
      promptFile = join(dirname(this.tmux.socket), `.prompt-${id}`);
      writeFileSync(promptFile, opts.prompt, { mode: 0o600, flag: "wx" });
      env.AGENTDECK_PROMPT_FILE = promptFile;
      command = ["/bin/sh", "-c", 'p=$(cat "$AGENTDECK_PROMPT_FILE"); rm -f "$AGENTDECK_PROMPT_FILE"; unset AGENTDECK_PROMPT_FILE; exec "$@" "$p"', "agentdeck", ...command];
    }
    try {
      await this.tmux.newSession({ name: tmuxName, cwd: tmuxCwd, env, command, cols: opts.cols ?? 120, rows: opts.rows ?? 32 });
    } catch (err) {
      if (secretFile) rmSync(secretFile, { force: true });
      if (promptFile) rmSync(promptFile, { force: true });
      throw new TerminalError(t("Sitzung konnte nicht gestartet werden: {fehler}", { fehler: (err as Error).message }));
    }
    this.db
      .prepare(
        "INSERT INTO terminals (id, tmux_name, kind, title, cwd, command, env, created_at, profile_id, provider_id, include_wiki, host) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        id,
        tmuxName,
        opts.kind,
        opts.title.slice(0, 120),
        cwd,
        JSON.stringify(opts.command),
        JSON.stringify(opts.env ?? {}),
        Date.now(),
        opts.profileId ?? null,
        opts.providerId ?? null,
        opts.includeWiki ? 1 : 0,
        opts.host ?? null,
      );
    this.onChange();
    return id;
  }

  async end(id: string): Promise<void> {
    const r = this.row(id);
    if (!r) throw new TerminalError(t("Sitzung nicht gefunden."));
    if (r.ended_at === null) {
      try {
        await this.tmux.killSession(r.tmux_name);
      } catch (err) {
        if (!(err instanceof TmuxError)) throw err;
      }
      this.db.prepare("UPDATE terminals SET ended_at = ?, end_reason = ? WHERE id = ?").run(Date.now(), "beendet-ui", id);
      this.onChange();
    }
  }

  // Neue Sitzung mit gleichem Befehl und Ordner (z. B. nach VM-Neustart).
  // KI-Sitzungen startet der Aufrufer neu (Schlüssel werden frisch gelesen).
  async restart(id: string): Promise<string> {
    const r = this.row(id);
    if (!r) throw new TerminalError(t("Sitzung nicht gefunden."));
    if (r.ended_at === null) throw new TerminalError(t("Die Sitzung läuft noch."));
    if (r.kind === "ai") throw new TerminalError(t("KI-Sitzungen über restartAi neu starten."));
    const newId = await this.create({
      kind: r.kind as "shell" | "ai",
      title: r.title,
      cwd: r.cwd,
      command: JSON.parse(r.command) as string[],
      env: JSON.parse(r.env) as Record<string, string>,
      ...(r.host ? { host: r.host } : {}),
    });
    if (r.custom_title) this.db.prepare("UPDATE terminals SET custom_title = ? WHERE id = ?").run(r.custom_title, newId);
    this.db.prepare("DELETE FROM terminals WHERE id = ?").run(id);
    this.onChange();
    return newId;
  }

  // Ersetzt eine beendete Sitzung in der Liste durch ihre neu gestartete Nachfolgerin.
  forget(id: string): void {
    this.db.prepare("DELETE FROM terminals WHERE id = ? AND ended_at IS NOT NULL").run(id);
    this.onChange();
  }

  remove(id: string): void {
    const r = this.row(id);
    if (!r) return;
    if (r.ended_at === null) throw new TerminalError(t("Laufende Sitzungen erst beenden."));
    this.db.prepare("DELETE FROM terminals WHERE id = ?").run(id);
    this.onChange();
  }

  // Claude-Sitzung auch in Claude umbenennen. Ist Claudes Eingabezeile leer (❯ direkt unter der Trennlinie), geht
  // /rename an Claude: Das ändert auch seine laufende Anzeige. Sonst (angefangener Text, offene Rückfrage) wird der
  // Name so in den Sitzungsverlauf geschrieben, wie /rename es tut (Zeile "custom-title"); /resume zeigt ihn dann.
  // Die Sitzung findet sich über Claudes Prozessdatei <config>/sessions/<pid>.json (Feld "tmux").
  async renameInClaude(id: string, name: string, profilesRoot: string): Promise<"live" | "gespeichert" | "kein-claude" | "nicht-gefunden"> {
    const r = this.row(id);
    if (!r || r.ended_at !== null || r.kind !== "ai" || r.host) return "kein-claude";
    const t = `=${r.tmux_name}:`;
    const cmd = (await this.tmux.run(["display", "-p", "-t", t, "#{pane_current_command}\t#{pane_in_mode}"])).trim().split("\t");
    if (cmd[0] !== "claude") return "kein-claude";
    const clean = name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!clean) return "nicht-gefunden";
    const lines = (await this.tmux.run(["capture-pane", "-p", "-t", t])).replace(/\s+$/, "").split("\n");
    let at = -1;
    for (let i = lines.length - 1; i >= 0 && i >= lines.length - 40; i--)
      if (/^❯/.test(lines[i] ?? "")) {
        at = i;
        break;
      }
    const empty = at > 0 && /^─{10,}\s*$/.test(lines[at - 1] ?? "") && /^❯[\s\u00a0]*$/.test(lines[at] ?? "");
    if (empty && cmd[1] !== "1") {
      await this.tmux.run(["send-keys", "-t", t, "-l", `/rename ${clean}`]);
      await this.tmux.run(["send-keys", "-t", t, "Enter"]);
      return "live";
    }
    return this.writeClaudeTitle(r.tmux_name, clean, profilesRoot) ? "gespeichert" : "nicht-gefunden";
  }

  // Name als "custom-title" in den Verlauf der Claude-Sitzung schreiben, die in dieser tmux-Sitzung läuft
  private writeClaudeTitle(tmuxName: string, title: string, profilesRoot: string): boolean {
    const configDirs = [join(this.home, ".claude")];
    try {
      for (const d of readdirSync(join(profilesRoot, "claude"))) configDirs.push(join(profilesRoot, "claude", d));
    } catch {
      /* keine Profile */
    }
    for (const dir of configDirs) {
      let files: string[];
      try {
        files = readdirSync(join(dir, "sessions")).filter((f) => /^\d+\.json$/.test(f));
      } catch {
        continue;
      }
      for (const f of files) {
        let info: { pid?: unknown; sessionId?: unknown; tmux?: unknown };
        try {
          info = JSON.parse(readFileSync(join(dir, "sessions", f), "utf8")) as typeof info;
        } catch {
          continue;
        }
        if (typeof info.tmux !== "string" || !info.tmux.startsWith(`${tmuxName}:`)) continue;
        if (typeof info.pid !== "number" || !existsSync(`/proc/${info.pid}`)) continue; // Prozess beendet
        const sid = typeof info.sessionId === "string" && /^[0-9a-f-]{36}$/.test(info.sessionId) ? info.sessionId : null;
        if (!sid) continue;
        let projects: string[];
        try {
          projects = readdirSync(join(dir, "projects"));
        } catch {
          continue;
        }
        for (const p of projects) {
          const file = join(dir, "projects", p, `${sid}.jsonl`);
          if (!existsSync(file)) continue;
          const st = statSync(file);
          // Zeilenende sicherstellen, dann die Zeile so anhängen, wie Claude sie bei /rename schreibt
          let lead = "";
          if (st.size > 0) {
            const fd = openSync(file, "r");
            const b = Buffer.alloc(1);
            readSync(fd, b, 0, 1, st.size - 1);
            closeSync(fd);
            if (b[0] !== 0x0a) lead = "\n";
          }
          appendFileSync(file, `${lead}${JSON.stringify({ type: "custom-title", customTitle: title, sessionId: sid })}\n`);
          return true;
        }
      }
    }
    return false;
  }

  // Nachricht in eine laufende Sitzung einfügen und absenden (Übergabe). Als ein Einfügevorgang (bracketed paste),
  // damit Zeilenumbrüche nicht einzeln abschicken; über eine Datei, weil tmux Befehle über etwa 16 KB ablehnt.
  async paste(id: string, text: string): Promise<void> {
    const r = this.row(id);
    if (!r || r.ended_at !== null) throw new TerminalError(t("Sitzung läuft nicht."));
    // Steuerzeichen raus: Ein ESC im Text könnte das Einfügen vorzeitig beenden
    const clean = text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u0080-\u009f]/g, "");
    const name = `ad-${randomBytes(4).toString("hex")}`;
    const file = join(dirname(this.tmux.socket), `.paste-${name}`);
    const target = `=${r.tmux_name}:`;
    writeFileSync(file, clean, { mode: 0o600, flag: "wx" });
    try {
      await this.cancelCopyMode(id);
      await this.tmux.run(["load-buffer", "-b", name, file]);
      await this.tmux.run(["paste-buffer", "-d", "-p", "-r", "-b", name, "-t", target]);
    } finally {
      rmSync(file, { force: true });
    }
    // Die Programme verarbeiten einen großen Text erst; ein sofortiges Enter ginge darin unter
    await new Promise((res) => setTimeout(res, 700));
    await this.tmux.run(["send-keys", "-t", target, "Enter"]);
  }

  // Text der Sitzung (zum Markieren am Handy); Zeilenende-Leerzeichen und leere Endzeilen weg
  async text(id: string, lines: number): Promise<string> {
    const r = this.row(id);
    if (!r || r.ended_at !== null) throw new TerminalError(t("Sitzung läuft nicht."));
    const out = await this.tmux.capture(r.tmux_name, lines);
    return out.replace(/[ \t]+$/gm, "").replace(/\n+$/, "\n");
  }

  // Eigener Name der Sitzung; überdeckt den Namen des Programms (z. B. von Claude).
  // Wird wieder der Programm- oder Ursprungsname eingegeben, gilt wieder der automatische Name.
  rename(id: string, title: string): void {
    const r = this.row(id);
    if (!r) throw new TerminalError(t("Sitzung nicht gefunden."));
    const name = title.slice(0, 120);
    const auto = r.live_title || r.title;
    this.db.prepare("UPDATE terminals SET custom_title = ? WHERE id = ?").run(name === auto || name === r.title ? null : name, id);
    this.onChange();
  }

  // Hängt einen tmux-Client an. Das Schließen des Clients beendet die Sitzung nicht.
  // Jeder Client hängt mit ignore-size an: Ein verstecktes Panel (Größe unbekannt, 80×24) oder ein Gerät, das sich
  // im Hintergrund neu verbindet, verändert die Fenstergröße nicht. Die bestimmt nur, wer sie beansprucht (claim).
  attach(id: string, cols: number, rows: number, device: string): { proc: pty.IPty; detach: () => void } {
    const r = this.row(id);
    if (!r || r.ended_at !== null) throw new TerminalError(t("Sitzung läuft nicht."));
    const proc = pty.spawn("tmux", ["-u", "-N", "-S", this.tmux.socket, "attach-session", "-f", "ignore-size", "-t", `=${r.tmux_name}`], {
      name: "xterm-256color",
      cols,
      rows,
      cwd: this.home,
      env: {
        HOME: this.home,
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        // das Terminal im Browser ist UTF-8; LANG=C des Systems (z. B. Debian-CT) gilt hier nicht
        LANG: /utf-?8/i.test(process.env.LANG ?? "") ? process.env.LANG! : "C.UTF-8",
        TERM: "xterm-256color",
        COLORTERM: "truecolor",
      },
    });
    const viewer: Viewer = { device, since: Date.now() };
    const set = this.viewers.get(id) ?? new Set<Viewer>();
    set.add(viewer);
    this.viewers.set(id, set);
    this.onChange();
    let detached = false;
    const detach = () => {
      if (detached) return;
      detached = true;
      set.delete(viewer);
      if (set.size === 0) this.viewers.delete(id);
      try {
        proc.kill();
      } catch {
        /* schon beendet */
      }
      this.onChange();
    };
    return { proc, detach };
  }

  // Markierung im Markiermodus von tmux setzen (req) bzw. nur abfragen (req = null). Gesetzt wird per Befehl an
  // festen Stellen im Verlauf, nicht per Maus: So bleibt die Markierung beim Blättern erhalten und ein Ende darf
  // außerhalb der Ansicht liegen. Die Ansicht (Blätterposition) bleibt dabei stehen.
  async selection(id: string, req: { a: SelPoint; b: SelPoint; scroll?: number } | null): Promise<SelInfo | null> {
    const r = this.row(id);
    if (!r || r.ended_at !== null) return null;
    const t = `=${r.tmux_name}:`;
    const num = (v: string | undefined) => Math.max(0, Number(v) || 0);
    if (req) {
      await this.tmux.run(["copy-mode", "-t", t]);
      if (req.scroll) await this.tmux.run(["send", "-t", t, "-X", req.scroll < 0 ? "scroll-up" : "scroll-down"]);
      const [hs, oy, h, w] = (await this.tmux.run(["display", "-p", "-t", t, "#{history_size}\t#{scroll_position}\t#{pane_height}\t#{pane_width}"]))
        .trim()
        .split("\t")
        .map(num) as [number, number, number, number];
      const toAbs = (p: SelPoint) => {
        let x: number;
        let y: number;
        if ("abs" in p) ({ x, y } = p.abs);
        else {
          x = p.screen.c - 1;
          y = hs - oy + p.screen.r - 1;
        }
        y = Math.min(hs + h - 1, Math.max(0, Math.floor(y)));
        x = Math.min(w, Math.max(0, Math.floor(x)));
        // Grenze hinter dem letzten Zeichen einer vollen Zeile = Anfang der nächsten
        if (x >= w && y < hs + h - 1) return { x: 0, y: y + 1 };
        return { x: Math.min(x, w - 1), y };
      };
      const cmds: string[][] = [["clear-selection"]];
      const goTo = (p: { x: number; y: number }) => {
        if (p.y < hs) cmds.push(["goto-line", String(hs - p.y)], ["top-line"], ["start-of-line"]);
        else {
          cmds.push(["goto-line", "0"], ["top-line"], ["start-of-line"]);
          if (p.y - hs > 0) cmds.push(["-N", String(p.y - hs), "cursor-down"]);
        }
        if (p.x > 0) cmds.push(["-N", String(p.x), "cursor-right"]);
      };
      goTo(toAbs(req.a));
      cmds.push(["begin-selection"]);
      goTo(toAbs(req.b));
      cmds.push(["stop-selection"], ["goto-line", String(oy)]);
      const args: string[] = [];
      for (const c of cmds) args.push(...(args.length ? [";"] : []), "send", "-t", t, "-X", ...c);
      await this.tmux.run(args);
    }
    const f = await this.tmux.run([
      "display",
      "-p",
      "-t",
      t,
      "#{pane_in_mode}\t#{selection_present}\t#{selection_start_x}\t#{selection_start_y}\t#{selection_end_x}\t#{selection_end_y}\t#{scroll_position}\t#{history_size}",
    ]);
    const [mode, present, sx, sy, ex, ey, oy, hs] = f.trim().split("\t");
    let a = { x: num(sx), y: num(sy) };
    let b = { x: num(ex), y: num(ey) };
    if (b.y < a.y || (b.y === a.y && b.x < a.x)) [a, b] = [b, a];
    return { mode: mode === "1", present: present === "1", a, b, oy: num(oy), hs: num(hs) };
  }

  // Stand des Markiermodus. Im Markiermodus zeigt tmux keine neue Ausgabe des Programms: Das Terminal wirkt
  // eingefroren (z. B. Claude scheinbar noch bei der Arbeit), bis der Modus endet.
  async copyModeState(id: string): Promise<{ mode: boolean; copy: boolean; present: boolean; oy: number } | null> {
    const r = this.row(id);
    if (!r || r.ended_at !== null) return null;
    const f = await this.tmux.run(["display", "-p", "-t", `=${r.tmux_name}:`, "#{pane_in_mode}\t#{pane_mode}\t#{selection_present}\t#{scroll_position}"]);
    const [mode, kind, present, oy] = f.trim().split("\t");
    return { mode: mode === "1", copy: kind === "copy-mode", present: present === "1", oy: Math.max(0, Number(oy) || 0) };
  }

  // Markiermodus verlassen (Anzeige läuft wieder live)
  async cancelCopyMode(id: string): Promise<void> {
    const r = this.row(id);
    if (!r || r.ended_at !== null) return;
    const t = `=${r.tmux_name}:`;
    await this.tmux.run(["if", "-F", "-t", t, "#{pane_in_mode}", `send -t ${t} -X cancel`]);
  }

  // Dieser Client (tmux-Client mit der PID des node-pty-Prozesses) bestimmt ab jetzt die Fenstergröße der Sitzung,
  // alle anderen Clients der Sitzung werden dafür ignoriert. false = Client (noch) nicht gefunden.
  async claim(id: string, clientPid: number): Promise<boolean> {
    const r = this.row(id);
    if (!r || r.ended_at !== null) return false;
    const out = await this.tmux.run(["list-clients", "-t", `=${r.tmux_name}`, "-F", "#{client_pid}\t#{client_name}"]);
    const clients = out
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        const [pid, name] = l.split("\t");
        return { pid: Number(pid), name: name ?? "" };
      })
      .filter((c) => c.name);
    const mine = clients.find((c) => c.pid === clientPid);
    if (!mine) return false;
    const args = ["refresh-client", "-t", mine.name, "-f", "!ignore-size"];
    for (const c of clients) if (c !== mine) args.push(";", "refresh-client", "-t", c.name, "-f", "ignore-size");
    await this.tmux.run(args);
    return true;
  }
}
