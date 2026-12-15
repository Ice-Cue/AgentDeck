// agentdeck-admin: Verwaltung auf dem Server (läuft als Benutzer deck).
//   set-password [--stdin | --password-file <datei>]
//   logout-all
//   check-config
//   status
import { validName } from "../files/roots.ts";
import { existsSync, lstatSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { resolveSetting } from "../../../shared/src/settings.ts";
import { cleanupAttachments, validFolderName } from "../ai/attachments.ts";
import { INSTALLABLE, installCli } from "../ai/cli-installer.ts";
import { ConfigStore } from "../config-store.ts";
import { Credentials } from "../auth/credentials.ts";
import { checkPasswordStrength, hashPassword } from "../auth/password.ts";
import { SessionStore } from "../auth/sessions.ts";
import { configPathFromEnv, loadConfig } from "../config.ts";
import { openDatabase } from "../db.ts";
import { t, tn } from "../../../shared/src/i18n.ts";
import { installCliLang } from "./cli-lang.ts";

process.umask(0o077);
// Sprache der Ausgaben: AGENTDECK_LANG, LANG, globale Einstellung ui.language, sonst Deutsch
installCliLang(() => loadConfig(configPathFromEnv()).config.paths.data);

function usage(): string {
  return t(
    "Aufruf: agentdeck-admin <befehl>\n\nBefehle:\n  set-password                 Passwort interaktiv setzen (meldet alle Sitzungen ab)\n  set-password --stdin         Passwort aus der Standardeingabe lesen (eine Zeile)\n  set-password --password-file <datei>\n                               Passwort aus Datei lesen (Rechte 600 empfohlen, danach löschen)\n  logout-all                   Alle angemeldeten Geräte abmelden\n  check-config                 Konfiguration prüfen und Warnungen anzeigen\n  status                       Kurzer Zustand (Passwort gesetzt, aktive Sitzungen)\n  cleanup                      Täglicher Aufräumlauf: alte Bild-Anhänge und alte Papierkorb-Einträge löschen\n  cleanup-attachments          Nur alte Bild-Anhänge löschen (Einstellung \"Anhänge aufbewahren\")\n  cleanup-trash                Nur alte Papierkorb-Einträge löschen (Einstellung \"Papierkorb aufbewahren\")\n  install-cli <name> [--force] KI-CLI für den Benutzer deck installieren/aktualisieren (derzeit: claude, codex, pi, antigravity);\n                               gleiche Version wird übersprungen, --force lädt trotzdem neu\n",
  );
}

function fail(msg: string): never {
  console.error(t("Fehler: {fehler}", { fehler: msg }));
  process.exit(1);
}

// Liest eine Zeile vom Terminal, ohne die Eingabe anzuzeigen.
function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) return reject(new Error(t("kein Terminal; --stdin oder --password-file verwenden")));
    process.stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          return resolve(value);
        }
        if (ch === "\u0003") {
          stdin.setRawMode(false);
          process.stdout.write("\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else if (ch >= " ") value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function readStdinLine(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8").split(/\r?\n/)[0] ?? "";
}

async function setPassword(args: string[]): Promise<void> {
  const { config } = loadConfig(configPathFromEnv());
  let password: string;

  if (args[0] === "--stdin") {
    password = await readStdinLine();
  } else if (args[0] === "--password-file") {
    const file = args[1] ?? fail(t("--password-file braucht einen Dateinamen"));
    const mode = statSync(file).mode & 0o777;
    if (mode & 0o077) console.warn(t("Warnung: {datei} ist für andere lesbar (Rechte {rechte}), besser 600.", { datei: file, rechte: mode.toString(8) }));
    password = readFileSync(file, "utf8").split(/\r?\n/)[0] ?? "";
  } else if (args.length === 0) {
    password = await readHidden(t("Neues Passwort: "));
    const repeat = await readHidden(t("Passwort wiederholen: "));
    if (password !== repeat) fail(t("Die Eingaben stimmen nicht überein."));
  } else {
    fail(`${t("Unbekannte Option {option}", { option: args[0] ?? "" })}\n\n${usage()}`);
  }

  const problem = checkPasswordStrength(password);
  if (problem) fail(problem);

  new Credentials(config.paths.data).setHash(await hashPassword(password));
  const db = openDatabase(config.paths.data);
  const n = new SessionStore(db, config.auth.sessionHours).deleteAll();
  db.close();
  console.log(tn(n, "Passwort gespeichert (argon2id). 1 bestehende Sitzung abgemeldet.", "Passwort gespeichert (argon2id). {n} bestehende Sitzungen abgemeldet."));
}

function logoutAll(): void {
  const { config } = loadConfig(configPathFromEnv());
  const db = openDatabase(config.paths.data);
  const n = new SessionStore(db, config.auth.sessionHours).deleteAll();
  db.close();
  console.log(tn(n, "1 Sitzung abgemeldet. Offene Verbindungen werden spätestens nach 30 Sekunden getrennt.", "{n} Sitzungen abgemeldet. Offene Verbindungen werden spätestens nach 30 Sekunden getrennt."));
}

function checkConfig(): void {
  const loaded = loadConfig(configPathFromEnv());
  console.log(t("Konfiguration: {pfad}", { pfad: loaded.path }));
  if (loaded.warnings.length === 0) console.log(t("Keine Warnungen."));
  for (const w of loaded.warnings) console.log(t("WARNUNG: {text}", { text: w }));
  console.log(JSON.stringify(loaded.config, null, 2));
  if (loaded.warnings.length > 0) process.exitCode = 2;
}

function status(): void {
  const { config } = loadConfig(configPathFromEnv());
  const db = openDatabase(config.paths.data);
  const active = new SessionStore(db, config.auth.sessionHours).count();
  db.close();
  console.log(t("Passwort gesetzt: {wert}", { wert: new Credentials(config.paths.data).isSet() ? t("ja") : t("nein") }));
  console.log(t("Aktive Sitzungen: {n}", { n: active }));
}

// Wird täglich vom Timer agentdeck-cleanup aufgerufen.
function cleanupAttachmentsCmd(): void {
  const { config } = loadConfig(configPathFromEnv());
  const store = new ConfigStore(config.paths.data);
  const global = store.getGlobalSettings();
  const days = resolveSetting("attachments.retentionDays", { global }).value as number;
  const folderSetting = resolveSetting("attachments.folderName", { global }).value as string;
  const folder = validFolderName(folderSetting) ? folderSetting : ".deck-anhaenge";
  if (days <= 0) {
    console.log(t("Aufbewahrung „nie löschen“ eingestellt, nichts zu tun."));
    return;
  }
  const db = openDatabase(config.paths.data);
  const dirs = new Set<string>([config.paths.vault, config.paths.projects]);
  for (const r of db.prepare("SELECT DISTINCT cwd FROM terminals").all() as { cwd: string }[]) dirs.add(r.cwd);
  db.close();
  if (existsSync(config.paths.projects)) {
    for (const e of readdirSync(config.paths.projects, { withFileTypes: true })) {
      if (e.isDirectory()) dirs.add(join(config.paths.projects, e.name));
    }
  }
  let total = 0;
  for (const d of dirs) {
    if (!existsSync(join(d, folder))) continue;
    try {
      total += cleanupAttachments(d, folder, days);
    } catch (err) {
      console.error(`${d}: ${(err as Error).message}`);
    }
  }
  console.log(tn(total, "1 Anhang älter als {tage} Tage gelöscht.", "{n} Anhänge älter als {tage} Tage gelöscht.", { tage: days }));
}

// Papierkorb je Stammordner: <stamm>/<ordner>/<JJJJ-MM-TT_hhmmss>/…
// Das Alter ergibt sich aus dem Namen des Datums-Ordners (sonst Änderungszeit).
function cleanupTrashCmd(): void {
  const { config } = loadConfig(configPathFromEnv());
  const global = new ConfigStore(config.paths.data).getGlobalSettings();
  const days = resolveSetting("editor.trashRetentionDays", { global }).value as number;
  const nameSetting = resolveSetting("editor.trashFolder", { global }).value as string;
  // gleiche Prüfung wie die Oberfläche (routes-files.ts trashName), sonst würde ein Papierkorb mit Umlaut
  // oder Leerzeichen im Namen nie aufgeräumt
  const name = validName(nameSetting) ? nameSetting : ".deck-papierkorb";
  if (days <= 0) {
    console.log(t("Papierkorb: „nie löschen“ eingestellt, nichts zu tun."));
    return;
  }
  const home = homedir();
  const roots = new Set<string>([config.paths.vault, config.paths.projects]);
  for (const p of resolveSetting("files.extraRoots", { global }).value as string[]) {
    if (p.startsWith(`${home}/`)) roots.add(p.replace(/\/+$/, ""));
  }
  const limit = Date.now() - days * 86_400_000;
  let n = 0;
  for (const root of roots) {
    const trash = join(root, name);
    try {
      if (!lstatSync(trash).isDirectory()) continue;
    } catch {
      continue;
    }
    for (const e of readdirSync(trash, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const m = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})(?:-\d+)?$/.exec(e.name); // -2, -3 …: mehrere Löschungen in einer Sekunde
      const p = join(trash, e.name);
      const when = m ? new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!).getTime() : statSync(p).mtimeMs;
      if (when >= limit) continue;
      try {
        rmSync(p, { recursive: true, force: true });
        n++;
      } catch (err) {
        console.error(`${p}: ${(err as Error).message}`);
      }
    }
  }
  console.log(tn(n, "Papierkorb: 1 Eintrag älter als {tage} Tage endgültig gelöscht.", "Papierkorb: {n} Einträge älter als {tage} Tage endgültig gelöscht.", { tage: days }));
}

const [cmd, ...rest] = process.argv.slice(2);
switch (cmd) {
  case "set-password":
    await setPassword(rest);
    break;
  case "logout-all":
    logoutAll();
    break;
  case "check-config":
    checkConfig();
    break;
  case "status":
    status();
    break;
  case "cleanup-attachments":
    cleanupAttachmentsCmd();
    break;
  case "cleanup-trash":
    cleanupTrashCmd();
    break;
  case "cleanup":
    cleanupAttachmentsCmd();
    cleanupTrashCmd();
    break;
  case "install-cli": {
    const name = rest[0] ?? fail(t("install-cli braucht einen Namen, z. B. claude"));
    if (!INSTALLABLE.has(name)) fail(t("Für {anbieter} ist noch kein geprüfter Installationsweg hinterlegt.", { anbieter: name }));
    const { config } = loadConfig(configPathFromEnv());
    const channel = resolveSetting("ai.claudeChannel", { global: new ConfigStore(config.paths.data).getGlobalSettings() }).value as "stable" | "latest";
    try {
      await installCli(name, channel, (l) => console.log(`    ${l}`), { force: rest.includes("--force") });
    } catch (err) {
      fail((err as Error).message);
    }
    break;
  }
  default:
    console.log(usage());
    process.exitCode = cmd && cmd !== "help" && cmd !== "--help" ? 1 : 0;
}
