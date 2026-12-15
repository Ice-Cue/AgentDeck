// Gemeinsamer Sitzungsverlauf aller Profile eines Anbieters (Einstellung ai.sharedSessions).
// Claude Code legt Gesprächsverläufe in <CLAUDE_CONFIG_DIR>/projects ab, Codex in <CODEX_HOME>/sessions;
// Fortsetzen (--resume bzw. codex resume) sucht nur dort. Damit jedes Profil (Konto) die Sitzungen der
// anderen fortsetzen kann, wird dieser Ordner (sessionsDir des Anbieters) in jedem Profil eine Verknüpfung
// auf einen gemeinsamen Ordner. Beim ersten Mal werden die vorhandenen Verläufe hineinkopiert (bei Doppelten
// gewinnt die neuere Datei, nichts wird gelöscht) und der alte Ordner bleibt als <Ordner>.vor-teilung-<Datum> liegen.
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, renameSync, symlinkSync } from "node:fs";
import { copyFile, lstat, mkdir, readdir, utimes } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { t } from "../../../shared/src/i18n.ts";

export type ShareResult = { changed: boolean; warning: string | null };

// Läuft ein Prozess mit genau diesem Config-Ordner (CLAUDE_CONFIG_DIR, CODEX_HOME …)? Nur Prozesse des eigenen
// Benutzers sind lesbar; KI-Sitzungen laufen alle als App-Benutzer.
// Läuft irgendein Programm mit einem dieser Namen (Dateiname des Programms, z. B. antigravity, agy)?
export function commandInUse(names: string[]): boolean {
  if (process.platform !== "linux") return true;
  let pids: string[];
  try {
    pids = readdirSync("/proc").filter((n) => /^\d+$/.test(n));
  } catch {
    return true;
  }
  for (const pid of pids) {
    if (pid === String(process.pid)) continue;
    try {
      const argv0 = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0")[0] ?? "";
      if (names.includes(argv0.split("/").pop() ?? "")) return true;
    } catch {
      /* fremder oder beendeter Prozess */
    }
  }
  return false;
}

// Prozesse des eigenen Benutzers mit genau diesem Config-Ordner (Umgebungsvariable), samt Programmname
export function processesWithConfigDir(configDir: string, envName: string): { pid: number; argv0: string }[] {
  if (process.platform !== "linux") return [];
  const want = `${envName}=${resolve(configDir)}`;
  const out: { pid: number; argv0: string }[] = [];
  let pids: string[];
  try {
    pids = readdirSync("/proc").filter((n) => /^\d+$/.test(n));
  } catch {
    return [];
  }
  for (const pid of pids) {
    if (pid === String(process.pid)) continue;
    try {
      const env = readFileSync(`/proc/${pid}/environ`, "utf8").split("\0");
      if (!env.some((e) => e === want || e === `${want}/`)) continue;
      out.push({ pid: Number(pid), argv0: readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0")[0] ?? "" });
    } catch {
      /* fremder oder beendeter Prozess */
    }
  }
  return out;
}

// Codex: Hintergrunddienste (app-server-daemon) bleiben nach dem Ende einer Sitzung stehen. In Benutzung ist ein
// Profil nur, wenn eine Codex-Sitzung selbst läuft; übrige Dienste werden vor dem Teilen beendet (die nächste
// Sitzung braucht keinen, AgentDeck startet Codex mit --no-daemon).
export function codexInUse(configDir: string): boolean {
  if (process.platform !== "linux") return true;
  const procs = processesWithConfigDir(configDir, "CODEX_HOME");
  const daemons = procs.filter((p) => p.argv0.includes("app-server-daemon"));
  if (procs.length > daemons.length) return true;
  for (const d of daemons) {
    try {
      process.kill(d.pid, "SIGTERM");
    } catch {
      /* schon beendet */
    }
  }
  return false;
}

export function configDirInUse(configDir: string, envName = "CLAUDE_CONFIG_DIR"): boolean {
  if (process.platform !== "linux") return true; // ohne /proc nicht prüfbar: lieber nichts umstellen
  const want = `${envName}=${resolve(configDir)}`;
  let pids: string[];
  try {
    pids = readdirSync("/proc").filter((n) => /^\d+$/.test(n));
  } catch {
    return true;
  }
  for (const pid of pids) {
    if (pid === String(process.pid)) continue;
    try {
      const env = readFileSync(`/proc/${pid}/environ`, "utf8").split("\0");
      if (env.some((e) => e === want || e === `${want}/`)) return true;
    } catch {
      // fremder oder beendeter Prozess
    }
  }
  return false;
}

// Rekursiv kopieren; vorhandene Dateien nur ersetzen, wenn die Quelle neuer ist. Zeitstempel bleiben erhalten.
async function mergeInto(src: string, dest: string): Promise<number> {
  let copied = 0;
  await mkdir(dest, { recursive: true, mode: 0o700 });
  for (const entry of await readdir(src, { withFileTypes: true })) {
    const s = join(src, entry.name);
    const d = join(dest, entry.name);
    if (entry.isDirectory()) {
      copied += await mergeInto(s, d);
    } else if (entry.isFile()) {
      const ss = await lstat(s);
      const ds = await lstat(d).catch(() => null);
      if (ds && (!ds.isFile() || ds.mtimeMs >= ss.mtimeMs)) continue;
      await copyFile(s, d);
      await utimes(d, ss.atime, ss.mtime);
      copied++;
    }
    // Verknüpfungen und Sonderdateien bleiben außen vor
  }
  return copied;
}

const stamp = () => {
  const n = new Date();
  const p = (x: number) => String(x).padStart(2, "0");
  return `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}_${p(n.getHours())}${p(n.getMinutes())}`;
};

// Nacheinander statt gleichzeitig: zwei Profile, die zugleich starten, kopieren nicht durcheinander
let queue: Promise<unknown> = Promise.resolve();

// link: Ordner im Profil (projects bei Claude, sessions bei Codex, auch tiefer wie .gemini/antigravity-cli/conversations);
// envName: Config-Variable des Anbieters; inUse: eigene Prüfung, ob das Werkzeug gerade läuft (statt envName)
export function shareSessions(
  configDir: string,
  sharedDir: string,
  opts: { link?: string; envName?: string; inUse?: () => boolean } = {},
): Promise<ShareResult> {
  const inUse = opts.inUse ?? ((dir: string) => configDirInUse(dir, opts.envName ?? "CLAUDE_CONFIG_DIR"));
  const run = queue.then(() => doShare(resolve(configDir), resolve(sharedDir), opts.link ?? "projects", inUse));
  queue = run.catch(() => undefined);
  return run;
}

async function doShare(configDir: string, sharedDir: string, linkName: string, inUse: (configDir: string) => boolean): Promise<ShareResult> {
  const link = join(configDir, linkName);
  let st;
  try {
    st = lstatSync(link);
  } catch {
    st = null;
  }
  if (st?.isSymbolicLink()) {
    const target = resolve(configDir, readlinkSync(link));
    if (target === sharedDir) return { changed: false, warning: null };
    return { changed: false, warning: t("Der Sitzungsordner dieses Profils verweist auf {ziel}; der gemeinsame Sitzungsverlauf wurde nicht eingerichtet.", { ziel: target }) };
  }
  if (st && !st.isDirectory()) {
    return { changed: false, warning: t("Im Profil liegt eine Datei „{name}“; der gemeinsame Sitzungsverlauf wurde nicht eingerichtet.", { name: linkName }) };
  }
  if (st && inUse(configDir)) {
    return {
      changed: false,
      warning: t("Der Sitzungsverlauf dieses Profils wird noch nicht mit den anderen Profilen geteilt, weil darin noch eine Sitzung läuft. Das wird beim nächsten Start nachgeholt, wenn alle Sitzungen dieses Profils beendet sind."),
    };
  }
  await mkdir(sharedDir, { recursive: true, mode: 0o700 });
  await mkdir(configDir, { recursive: true, mode: 0o700 });
  if (st) {
    await mergeInto(link, sharedDir);
    let backup = join(configDir, `${linkName}.vor-teilung-${stamp()}`);
    for (let i = 2; existsSync(backup); i++) backup = join(configDir, `${linkName}.vor-teilung-${stamp()}-${i}`);
    renameSync(link, backup);
  }
  await mkdir(dirname(link), { recursive: true, mode: 0o700 });
  symlinkSync(sharedDir, link);
  return { changed: true, warning: null };
}
