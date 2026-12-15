// agentdeck-smbnotify: meldet Änderungen, die direkt auf dem Server passieren
// (KI-Sitzungen, AgentDeck), an Windows-Programme (Explorer, Obsidian), die die
// Freigaben „wiki“ (W:) und „projekte“ (P:) über Samba überwachen. Samba meldet
// lokale Änderungen nämlich nur für den obersten Ordner einer Freigabe. Dazu wird
// das Archiv-Attribut der Datei über SMB kurz umgeschaltet (smbclient, eigenes
// Konto deck-notify); Samba schickt dann die Meldung.
// Läuft als Benutzer deck (systemd-Dienst agentdeck-smbnotify).
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, sep } from "node:path";
import { watch, type FSWatcher } from "chokidar";
import { configPathFromEnv, loadConfig } from "../config.ts";
import { buildSmbCommands, gitPart, NOTIFY_DIR } from "./smbnotify-cmds.ts";

const CRED = process.env.AGENTDECK_SMBNOTIFY_CRED ?? "/etc/agentdeck/smbnotify.cred";
const DEBOUNCE_MS = 400;
const ECHO_MS = 3000; // eigene Attribut-Änderungen in dieser Zeit nicht erneut melden
const MAX_PER_CALL = 150;
// Nicht melden: Obsidian-Interna, Papierkorb, Anhänge, Abhängigkeiten und Caches
const IGNORE_ANY = /(^|\/)(\.obsidian|node_modules|\.deck-papierkorb|\.deck-anhaenge|\.trash|\.venv|venv|__pycache__)(\/|$)/;
// Aus .git nur, was git auf dem PC lesen muss: neue Objekte, Packs, Refs, HEAD, Index.
// Sonst zeigt Windows (zwischengespeicherte Ordnerliste) neue Commits der VM verspätet
// („bad object HEAD“ nach einer Vorab-Sicherung durch AgentDeck).
const GIT_DIRS = /^\.git(\/objects|\/refs(\/.*)?)?$/; // Ordner, durch die die Überwachung hindurch muss
const GIT_WANTED = /^\.git\/(HEAD|ORIG_HEAD|packed-refs|index|objects\/[0-9a-f]{2}(\/[0-9a-f]+)?|objects\/pack(\/pack-[0-9a-f]+\.(pack|idx|rev))?|refs\/.+)$/;

const isIgnored = (rel: string): boolean => {
  if (IGNORE_ANY.test(rel) || rel.endsWith(NOTIFY_DIR)) return true;
  const git = gitPart(rel);
  if (git !== undefined) return !(GIT_DIRS.test(git) || GIT_WANTED.test(git)) || git.endsWith(".lock");
  return false;
};

if (!existsSync(CRED)) {
  console.error(`Zugangsdatei ${CRED} fehlt – install.sh --with-samba ausführen.`);
  process.exit(1);
}
if (!/username\s*=/.test(readFileSync(CRED, "utf8"))) {
  console.error(`Zugangsdatei ${CRED} ist unvollständig.`);
  process.exit(1);
}

// Überwacht einen Ordner und meldet Änderungen über die zugehörige Freigabe.
function watchShare(root: string, share: string): FSWatcher {
  const pending = new Set<string>(); // relative Pfade (POSIX)
  const recent = new Map<string, number>(); // zuletzt selbst gemeldet
  let timer: NodeJS.Timeout | undefined;
  let running = false;

  function flush(): void {
    timer = undefined;
    if (running) {
      timer = setTimeout(flush, DEBOUNCE_MS);
      return;
    }
    const batch = [...pending].slice(0, MAX_PER_CALL);
    for (const p of batch) pending.delete(p);
    if (pending.size) timer = setTimeout(flush, DEBOUNCE_MS);
    // Namen mit „;“, „"“ oder Steuerzeichen werden übersprungen (siehe smbnotify-cmds.ts)
    const { cmds, reported } = buildSmbCommands(batch);
    const now = Date.now();
    for (const rel of reported) recent.set(rel, now);
    if (!cmds.length) return;
    running = true;
    execFile(
      "smbclient",
      [`//127.0.0.1/${share}`, "-A", CRED, "-m", "SMB3", "-c", cmds.join("; ")],
      { timeout: 20_000 },
      (err, _out, errOut) => {
        running = false;
        if (err) console.error(`smbclient (${share}): ${String(errOut || err.message).trim().split("\n").slice(-2).join(" ")}`);
      },
    );
  }

  function queue(rel: string): void {
    // rel "" = Stammordner (z. B. Datei im obersten Ordner gelöscht); dort meldet Samba selbst
    if (!rel || rel === "." || rel.startsWith("..") || isIgnored(rel)) return;
    const last = recent.get(rel);
    if (last && Date.now() - last < ECHO_MS) return;
    pending.add(rel);
    timer ??= setTimeout(flush, DEBOUNCE_MS);
  }

  const toRel = (abs: string) => relative(root, abs).split(sep).join("/");

  const watcher = watch(root, {
    ignoreInitial: true,
    followSymlinks: false,
    persistent: true,
    ignored: (p: string) => isIgnored(toRel(p)),
    awaitWriteFinish: false,
  });

  watcher.on("add", (p) => queue(toRel(p)));
  watcher.on("addDir", (p) => queue(toRel(p)));
  watcher.on("change", (p) => queue(toRel(p)));
  // Gelöscht: den Ordner melden (die Datei gibt es nicht mehr)
  watcher.on("unlink", (p) => queue(toRel(dirname(p))));
  watcher.on("unlinkDir", (p) => queue(toRel(dirname(p))));
  watcher.on("error", (err) => console.error(`Überwachung ${root}: ${(err as Error).message}`));
  watcher.on("ready", () => console.log(`Melde Änderungen in ${root} über //127.0.0.1/${share}`));

  // alte Einträge der Echo-Sperre regelmäßig entfernen
  setInterval(() => {
    const limit = Date.now() - ECHO_MS;
    for (const [k, t] of recent) if (t < limit) recent.delete(k);
  }, 30_000).unref();

  return watcher;
}

const { config } = loadConfig(configPathFromEnv());
// Freigaben wie in install/lib/samba.sh: wiki = Vault, projekte = Projektordner
const shares: [string, string][] = [
  [config.paths.vault, process.env.AGENTDECK_SMBNOTIFY_SHARE ?? "wiki"],
  [config.paths.projects, process.env.AGENTDECK_SMBNOTIFY_PROJECTS_SHARE ?? "projekte"],
];
const watchers: FSWatcher[] = [];
for (const [root, share] of shares) {
  if (!existsSync(root)) {
    console.error(`Ordner ${root} fehlt – ${share} wird nicht überwacht.`);
    continue;
  }
  watchers.push(watchShare(root, share));
}
if (!watchers.length) process.exit(1);

const stop = () => void Promise.all(watchers.map((w) => w.close())).then(() => process.exit(0));
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
