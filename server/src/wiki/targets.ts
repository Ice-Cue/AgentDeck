// Kopien der Wiki-Sicherungen an anderen Orten: restic verschlüsselt und überträgt nur Neues, rclone stellt die
// Verbindung her (WebDAV, SFTP, S3, Google Drive, Dropbox, OneDrive). Zugangsdaten und Sicherungs-Passwörter liegen nur in <daten>/secrets (600) und
// gehen als Umgebungsvariablen an die Programme, nie als Argument (in der Prozessliste sichtbar). Cloud-Dienste haben
// stattdessen eine eigene rclone-Konfiguration dort: rclone erneuert den Zugang und muss ihn zurückschreiben können.
import { spawn } from "node:child_process";
import { randomBytes, randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { t } from "../../../shared/src/i18n.ts";
import { isWikiCloud, type WikiCloudType, type WikiRemoteSnapshot, type WikiTargetInfo, type WikiTargetInput, type WikiTargetJob, type WikiTargetState } from "../../../shared/src/wiki.ts";
import { exec } from "../ssh/keys.ts";
import { type CloudAccess, CloudLogin } from "./cloud-login.ts";
import { ensureTools, type Tools } from "./backup-tools.ts";
import type { WikiSnapshots } from "./snapshots.ts";

export class TargetsError extends Error {}

interface Stored extends Omit<WikiTargetInput, "repoPassword"> {
  id: string;
  repoPassword: string;
  clientId?: string; // eigene App-Kennung (Cloud-Dienste)
  clientSecret?: string;
  enabled: boolean;
  lastSnapshot: string | null; // lokale Sicherung, die zuletzt hochgeladen wurde
  lastOk: number | null;
  lastBytes: number | null;
  lastError: string | null;
  lastPrune: number | null;
  failures: number;
}

const TAG = "agentdeck-wiki";
const HOST = "agentdeck";
const KEEP = ["--keep-daily", "14", "--keep-weekly", "8", "--keep-monthly", "12"];
const PRUNE_EVERY = 7 * 24 * 3600_000;
const RETRY = 3600_000;
const NOTIFY_AFTER = 3; // so viele Fehlschläge in Folge, dann einmal melden

const plain = (v: string | undefined, max = 500) => typeof v === "string" && v.trim() !== "" && v.length <= max && !/[\0-\x1f\x7f]/.test(v);

// Eingaben prüfen; Rückgabe enthält nur die Felder der gewählten Art
export function checkTarget(i: WikiTargetInput): WikiTargetInput {
  const need = (ok: boolean, what: string) => {
    if (!ok) throw new TargetsError(t("Bitte prüfen: {feld}", { feld: what }));
  };
  need(plain(i.name, 60), t("Name"));
  const path = String(i.path ?? "").trim().replace(/\/+$/, "");
  need(plain(path) && !path.split("/").includes(".."), t("Ordner am Ziel"));
  const base = { name: i.name.trim(), type: i.type, path, ...(i.repoPassword ? { repoPassword: i.repoPassword } : {}) };
  if (i.repoPassword) need(plain(i.repoPassword), t("Sicherungs-Passwort"));
  if (i.type === "webdav") {
    let url: URL | null = null;
    try {
      url = new URL(i.url ?? "");
    } catch {
      /* unten gemeldet */
    }
    need(url !== null && ["http:", "https:"].includes(url.protocol) && !url.username && !url.password, t("Adresse (https://…)"));
    need(plain(i.user) && plain(i.pass, 2000), t("Benutzer und Passwort"));
    return { ...base, url: url!.href, vendor: i.vendor === "nextcloud" || i.vendor === "owncloud" ? i.vendor : "other", user: i.user!, pass: i.pass! };
  }
  if (i.type === "sftp") {
    checkHost(i.host, i.port ?? 22);
    need(plain(i.user, 200), t("Benutzer"));
    need(plain(i.pass, 2000) !== plain(i.keyName, 200), t("Passwort oder Schlüssel"));
    need(!i.keyName || /^[A-Za-z0-9][\w.@+-]*$/.test(i.keyName), t("Schlüssel"));
    need(Array.isArray(i.hostKeys) && i.hostKeys.length > 0 && i.hostKeys.length < 20 && i.hostKeys.every((l) => plain(l, 2000)), t("Fingerabdruck des Servers"));
    return { ...base, host: i.host!, port: i.port ?? 22, user: i.user!, hostKeys: i.hostKeys!, ...(i.keyName ? { keyName: i.keyName } : { pass: i.pass! }) };
  }
  if (i.type === "s3") {
    need(/^https?:\/\/[^\s/]+\/?$/.test(i.endpoint ?? ""), t("Endpunkt (https://…)"));
    need(plain(i.accessKey) && plain(i.secretKey, 2000), t("Zugangsschlüssel"));
    need(!i.region || /^[\w-]{1,60}$/.test(i.region), t("Region"));
    need(!path.startsWith("/"), t("Bucket"));
    return { ...base, endpoint: i.endpoint!, region: i.region ?? "", accessKey: i.accessKey!, secretKey: i.secretKey! };
  }
  if (isWikiCloud(i.type)) {
    need(!path.startsWith("/"), t("Ordner am Ziel"));
    return base;
  }
  throw new TargetsError(t("Unbekannte Art von Ziel."));
}

function checkHost(host: string | undefined, port: number): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9.:-]{0,250}$/.test(host ?? "")) throw new TargetsError(t("Bitte prüfen: {feld}", { feld: t("Server") }));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new TargetsError(t("Bitte prüfen: {feld}", { feld: t("Port") }));
}

const CLOUD_NAME: Record<WikiCloudType, string> = { drive: "Google Drive", dropbox: "Dropbox", onedrive: "OneDrive" };

// gut abzuschreiben: ohne 0/O, 1/l/I; 30 Zeichen aus 31 ≈ 148 Bit
function newPassword(): string {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789".replace("l", "");
  return Array.from({ length: 6 }, () => Array.from({ length: 5 }, () => abc[randomInt(abc.length)]).join("")).join("-");
}

export class WikiTargets {
  private readonly o: { dataDir: string; home: string; snapshots: WikiSnapshots; log: (m: string) => void; notify: (title: string, body: string) => void; tools?: Tools };
  private readonly file: string;
  private job: WikiTargetJob | null = null;
  private last: WikiTargetState["last"] = null;
  private readonly retryAt = new Map<string, number>();
  private child: ReturnType<typeof spawn> | null = null;
  private closed = false;
  private readonly login = new CloudLogin();

  constructor(o: WikiTargets["o"]) {
    this.o = o;
    mkdirSync(join(o.dataDir, "secrets"), { recursive: true, mode: 0o700 });
    this.file = join(o.dataDir, "secrets", "wiki-ziele.json");
  }

  private read(): Stored[] {
    if (!existsSync(this.file)) return [];
    // unlesbar: nicht still mit leerer Liste weiter, sonst überschriebe das nächste Speichern alle Zugänge
    return JSON.parse(readFileSync(this.file, "utf8")) as Stored[];
  }
  private write(list: Stored[]): void {
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(list, null, 2)}\n`, { mode: 0o600 });
    renameSync(tmp, this.file);
  }
  private patch(id: string, p: Partial<Stored>): void {
    this.write(this.read().map((x) => (x.id === id ? { ...x, ...p } : x)));
  }
  private one(id: string): Stored {
    const s = this.read().find((x) => x.id === id);
    if (!s) throw new TargetsError(t("Unbekanntes Ziel."));
    return s;
  }

  private async newest() {
    return (await this.o.snapshots.list()).find((s) => s.reason !== "geholt");
  }

  async state(): Promise<WikiTargetState> {
    const newest = (await this.newest())?.id ?? null;
    const targets = this.read().map((s): WikiTargetInfo => ({
      id: s.id,
      name: s.name,
      type: s.type,
      where: isWikiCloud(s.type) ? `${CLOUD_NAME[s.type]} · ${s.path}` : s.type === "webdav" ? `${s.url} · ${s.path}` : s.type === "sftp" ? `${s.user}@${s.host}${s.port === 22 ? "" : `:${s.port}`} · ${s.path}` : `${s.endpoint} · ${s.path}`,
      enabled: s.enabled,
      lastOk: s.lastOk,
      lastBytes: s.lastBytes,
      lastError: s.lastError,
      upToDate: newest !== null && s.lastSnapshot === newest,
    }));
    return { targets, job: this.job, last: this.last };
  }

  password(id: string): string {
    return this.one(id).repoPassword;
  }
  setEnabled(id: string, enabled: boolean): void {
    this.one(id);
    this.patch(id, { enabled });
    this.retryAt.delete(id);
  }
  // nur die Verbindung; was am Ziel liegt, bleibt
  remove(id: string): void {
    this.one(id);
    if (this.job) throw new TargetsError(t("Es läuft gerade eine Übertragung."));
    this.write(this.read().filter((x) => x.id !== id));
    for (const end of ["known_hosts", "conf"]) rmSync(this.side(id, end), { force: true });
  }

  private side(id: string, end: string): string {
    return join(this.o.dataDir, "secrets", `wiki-ziel-${id}.${end}`);
  }

  // ---------- Anmeldung bei Cloud-Diensten ----------
  // targetId: erneut anmelden, dann gilt die gespeicherte App-Kennung
  async loginStart(type: string, clientId: string, clientSecret: string, targetId?: string): Promise<{ url: string }> {
    if (!isWikiCloud(type)) throw new TargetsError(t("Unbekannte Art von Ziel."));
    if (targetId) {
      const s = this.one(targetId);
      if (s.type !== type) throw new TargetsError(t("Unbekannte Art von Ziel."));
      clientId = s.clientId ?? "";
      clientSecret = s.clientSecret ?? "";
    }
    // rclones gemeinsame Kennung für Google wird laut rclone-Doku im Lauf von 2026 abgeschaltet
    if (type === "drive" && !clientId) throw new TargetsError(t("Google Drive braucht eine eigene Client-ID."));
    if (clientId && (!plain(clientId, 300) || !plain(clientSecret, 300))) throw new TargetsError(t("Bitte prüfen: {feld}", { feld: t("Client-ID und Client-Secret") }));
    const tools = await this.tools(() => {});
    return { url: await this.login.start(tools.rclone, this.baseEnv(), type, clientId.trim(), clientSecret.trim()) };
  }
  async loginFinish(pasted: string): Promise<void> {
    await this.login.finish(pasted);
  }
  // frische Anmeldung für ein vorhandenes Ziel übernehmen
  async relogin(id: string): Promise<void> {
    const s = this.one(id);
    const access = this.login.access;
    if (!access || access.type !== s.type) throw new TargetsError(t("Bitte zuerst anmelden."));
    await this.writeConf(id, access);
    this.login.access = null;
    this.patch(id, { lastError: null, failures: 0 });
    this.retryAt.delete(id);
  }
  private async writeConf(id: string, a: CloudAccess): Promise<void> {
    const all: Record<string, string> = { type: a.type, ...(a.clientId ? { client_id: a.clientId, client_secret: a.clientSecret } : {}), ...a.conf };
    await writeFile(this.side(id, "conf"), `[ziel]\n${Object.entries(all).map(([k, v]) => `${k} = ${v}`).join("\n")}\n`, { mode: 0o600 });
  }

  // Schlüssel des SFTP-Servers für die Bestätigung durch den Menschen
  async scan(host: string, port: number): Promise<{ line: string; fingerprint: string; type: string }[]> {
    checkHost(host, port);
    const r = await exec("ssh-keyscan", ["-T", "8", "-p", String(port), "--", host], { timeoutMs: 20_000 });
    const out: { line: string; fingerprint: string; type: string }[] = [];
    for (const line of r.stdout.split("\n").filter((l) => l && !l.startsWith("#"))) {
      const fp = await exec("ssh-keygen", ["-l", "-E", "sha256", "-f", "-"], { input: `${line}\n`, timeoutMs: 5000 });
      const m = /^\d+\s+(\S+)\s+.*\(([^)]+)\)$/.exec(fp.stdout.trim());
      if (m) out.push({ line, fingerprint: m[1]!, type: m[2]! });
    }
    if (!out.length) throw new TargetsError(t("Keine Verbindung zum Server (Adresse, Port, Firewall?)."));
    return out;
  }

  // ---------- Programme ----------
  private spawnTool(cmd: string, args: string[], env: NodeJS.ProcessEnv, o: { input?: string; onLine?: (l: string) => void; timeoutMs?: number } = {}): Promise<{ code: number; out: string; err: string }> {
    return new Promise((resolve) => {
      const child = spawn(cmd, args, { env, stdio: ["pipe", "pipe", "pipe"] });
      this.child = child;
      let out = "";
      let err = "";
      let rest = "";
      const timer = setTimeout(() => child.kill(), o.timeoutMs ?? 120_000);
      child.stdout.setEncoding("utf8").on("data", (d: string) => {
        if (!o.onLine) return void (out += d);
        const lines = (rest + d).split("\n");
        rest = lines.pop() ?? "";
        for (const l of lines) o.onLine(l);
      });
      child.stderr.setEncoding("utf8").on("data", (d: string) => (err = (err + d).slice(-8000)));
      child.stdin.on("error", () => {});
      child.stdin.end(o.input ?? "");
      const done = (code: number) => {
        clearTimeout(timer);
        if (this.child === child) this.child = null;
        if (rest) o.onLine?.(rest);
        resolve({ code, out, err });
      };
      child.on("error", (e) => {
        err += e.message;
        done(-1);
      });
      child.on("close", (code) => done(code ?? -1));
    });
  }

  // Umgebung für rclone (Zugang „ziel“) und restic
  private async env(tools: Tools, s: WikiTargetInput & { repoPassword: string }, id: string): Promise<NodeJS.ProcessEnv> {
    const env = this.baseEnv();
    if (isWikiCloud(s.type)) env.RCLONE_CONFIG = this.side(id, "conf");
    const conf: Record<string, string> = isWikiCloud(s.type) ? {} : { type: s.type };
    if (s.pass) {
      // rclone erwartet Passwörter „obscured“ (keine Verschlüsselung, nur seine Schreibweise)
      const r = await this.spawnTool(tools.rclone, ["obscure", "-"], this.baseEnv(), { input: s.pass });
      if (r.code !== 0) throw new TargetsError(`rclone: ${r.err.trim()}`);
      conf.pass = r.out.trim();
    }
    if (s.type === "webdav") Object.assign(conf, { url: s.url, vendor: s.vendor, user: s.user });
    if (s.type === "sftp") {
      const known = this.side(id, "known_hosts");
      await writeFile(known, `${s.hostKeys!.join("\n")}\n`, { mode: 0o600 });
      Object.assign(conf, { host: s.host, port: String(s.port), user: s.user, known_hosts_file: known, shell_type: "none", disable_hashcheck: "true" });
      if (s.keyName) conf.key_file = join(this.o.home, ".ssh", s.keyName);
    }
    if (s.type === "s3") Object.assign(conf, { provider: "Other", endpoint: s.endpoint, region: s.region ?? "", access_key_id: s.accessKey, secret_access_key: s.secretKey, no_check_bucket: "true" });
    for (const [k, v] of Object.entries(conf)) env[`RCLONE_CONFIG_ZIEL_${k.toUpperCase()}`] = v;
    env.RESTIC_REPOSITORY = `rclone:ziel:${s.path}`;
    env.RESTIC_PASSWORD = s.repoPassword;
    const cache = join(this.o.home, ".cache", "agentdeck");
    env.RESTIC_CACHE_DIR = join(cache, "restic");
    // /tmp ist im gehärteten Dienst evtl. schreibgeschützt
    env.TMPDIR = join(cache, "restic-tmp");
    mkdirSync(env.TMPDIR, { recursive: true, mode: 0o700 });
    return env;
  }
  private baseEnv(): NodeJS.ProcessEnv {
    // eigene rclone-/restic-Einstellungen des Benutzers sollen nicht hineinspielen
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(RCLONE_|RESTIC_|SSH_AUTH_SOCK$)/.test(k) || (process.env.AGENTDECK_TEST_OAUTH && /_(AUTH|TOKEN)_URL$/.test(k))));
    return { ...env, HOME: this.o.home, RCLONE_CONFIG: "/dev/null", RCLONE_CONTIMEOUT: "15s", RCLONE_LOW_LEVEL_RETRIES: "3", RCLONE_RETRIES: "1" };
  }

  private restic(tools: Tools, env: NodeJS.ProcessEnv, args: string[], o: Parameters<WikiTargets["spawnTool"]>[3] = {}) {
    return this.spawnTool(tools.restic, ["-o", `rclone.program=${tools.rclone}`, "--retry-lock", "2m", ...args], env, o);
  }
  // Exit-Codes von restic: 10 = keine Sicherung vorhanden, 11 = gesperrt, 12 = falsches Passwort
  private fail(r: { code: number; err: string }): TargetsError {
    if (this.closed) return new TargetsError(t("Abgebrochen (AgentDeck wurde beendet)."));
    if (r.code === 12) return new TargetsError(t("Das Sicherungs-Passwort passt nicht zu dieser Sicherung."));
    if (r.code === 11) return new TargetsError(t("Die Sicherung am Ziel ist gerade gesperrt (läuft dort noch eine andere Übertragung?)."));
    const lines = r.err.split("\n").map((l) => {
      try {
        return (JSON.parse(l) as { message?: string; error?: { message?: string } }).error?.message ?? (JSON.parse(l) as { message?: string }).message ?? l;
      } catch {
        return l;
      }
    });
    const useful = lines.map((l) => l.replace(/^(rclone: )?\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d /, "").trim()).filter((l) => l && !/^(NOTICE|INFO)\s*:/.test(l));
    const text = useful.join(" · ");
    if (/invalid_grant|token (has )?expired|couldn't fetch token|empty token|expired_access_token|invalid_access_token|refresh token/i.test(text)) return new TargetsError(t("Die Anmeldung ist abgelaufen oder wurde widerrufen. Bitte über „Neu anmelden“ erneuern."));
    // Nextcloud mit Zwei-Faktor-Anmeldung: normales Passwort für WebDAV gesperrt
    if (/PasswordLoginForbidden/i.test(text)) return new TargetsError(t("Nextcloud lässt dein normales Passwort hier nicht zu (meist wegen Zwei-Faktor-Anmeldung). Erstelle in Nextcloud unter Einstellungen → Sicherheit ein App-Passwort und trage es hier ein."));
    if (/401|403 Forbidden|unable to authenticate|InvalidAccessKeyId|SignatureDoesNotMatch|AccessDenied|Unauthorized/i.test(text)) return new TargetsError(`${t("Anmeldung abgelehnt.")} ${text.slice(0, 200)}`);
    if (/knownhosts: key mismatch|key is unknown/i.test(text)) return new TargetsError(t("Der Schlüssel des Servers hat sich geändert. Das kann ein Angriff sein oder ein neu eingerichteter Server; bitte prüfen und das Ziel neu anlegen."));
    return new TargetsError(text.slice(0, 400) || t("Fehler {code}", { code: r.code }));
  }

  // ---------- Aufgaben (eine zur Zeit, laufen im Hintergrund) ----------
  private async work<T>(what: WikiTargetJob["what"], name: string, fn: (step: (text: string, percent?: number | null) => void) => Promise<T & { targetId: string; newPassword?: boolean }>): Promise<void> {
    if (this.job) throw new TargetsError(t("Es läuft gerade eine Übertragung."));
    this.job = { what, target: name, step: t("Verbinde …"), percent: null };
    try {
      const r = await fn((step, percent = null) => (this.job = { what, target: name, step, percent }));
      this.last = { what, ok: true, targetId: r.targetId, error: null, at: Date.now(), newPassword: r.newPassword === true };
    } catch (err) {
      this.last = { what, ok: false, targetId: null, error: (err as Error).message, at: Date.now(), newPassword: false };
      throw err;
    } finally {
      this.job = null;
    }
  }
  get busy(): boolean {
    return this.job !== null;
  }
  private tools(step: (text: string) => void): Promise<Tools> {
    return this.o.tools ? Promise.resolve(this.o.tools) : ensureTools(this.o.home, step);
  }

  add(raw: WikiTargetInput): Promise<void> {
    const input = checkTarget(raw);
    const access = isWikiCloud(input.type) ? this.login.access : null;
    if (isWikiCloud(input.type) && access?.type !== input.type) throw new TargetsError(t("Bitte zuerst anmelden."));
    return this.work("add", input.name, async (step) => {
      const tools = await this.tools(step);
      step(t("Prüfe die Verbindung …"));
      const id = randomBytes(6).toString("hex");
      const { repoPassword: given, ...rest } = input;
      const s = { ...rest, repoPassword: given || newPassword() };
      try {
        if (access) await this.writeConf(id, access);
        const env = await this.env(tools, s, id);
        // erst rclone allein: verständlichere Fehler bei Adresse, Anmeldung und Ordner
        const probe = await this.spawnTool(tools.rclone, s.type === "s3" ? ["lsf", "--max-depth", "1", `ziel:${s.path.split("/")[0]}`] : ["mkdir", `ziel:${s.path}`], env, { timeoutMs: 90_000 });
        if (probe.code !== 0) throw this.fail(probe);
        const has = await this.restic(tools, env, ["cat", "config"]);
        if (has.code === 12 && !given) throw new TargetsError(t("In diesem Ordner liegt schon eine Sicherung. Gib ihr Sicherungs-Passwort ein oder nimm einen anderen Ordner."));
        if (has.code !== 0 && has.code !== 10) throw this.fail(has);
        if (has.code === 10) {
          // Passwort für eine vorhandene Sicherung eingegeben, aber hier ist keine: vermutlich falscher Ordner
          if (given) throw new TargetsError(t("In diesem Ordner liegt keine Sicherung. Für eine neue das Feld „Sicherungs-Passwort“ leer lassen."));
          step(t("Richte die verschlüsselte Sicherung ein …"));
          const init = await this.restic(tools, env, ["init"]);
          if (init.code !== 0) throw this.fail(init);
        }
        this.write([...this.read(), { ...s, ...(access?.clientId ? { clientId: access.clientId, clientSecret: access.clientSecret } : {}), id, enabled: true, lastSnapshot: null, lastOk: null, lastBytes: null, lastError: null, lastPrune: null, failures: 0 }]);
        if (access) this.login.access = null;
        return { targetId: id, newPassword: !given };
      } catch (err) {
        for (const end of ["known_hosts", "conf"]) await rm(this.side(id, end), { force: true });
        throw err;
      }
    });
  }

  async upload(id: string): Promise<void> {
    const s = this.one(id);
    const snap = await this.newest();
    if (!snap) throw new TargetsError(t("Noch keine Sicherung."));
    await this.work("upload", s.name, async (step) => {
      this.o.snapshots.pinned.add(snap.id);
      try {
        const tools = await this.tools(step);
        const env = await this.env(tools, s, id);
        step(t("Vergleiche …"));
        await this.restic(tools, env, ["unlock"]); // nur verwaiste Sperren (nach einem Absturz)
        const d = new Date(snap.createdAt);
        const p2 = (n: number) => String(n).padStart(2, "0");
        const time = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
        let bytes = 0;
        const r = await this.restic(tools, env, ["backup", "--json", "--host", HOST, "--tag", TAG, "--group-by", "host,tags", "--time", time, "--", this.o.snapshots.tarSource(snap.id)], {
          timeoutMs: 12 * 3600_000,
          onLine: (l) => {
            try {
              const m = JSON.parse(l) as { message_type?: string; percent_done?: number; data_added_packed?: number; data_added?: number };
              if (m.message_type === "status") step(t("Übertrage …"), Math.round((m.percent_done ?? 0) * 100));
              if (m.message_type === "summary") bytes = m.data_added_packed ?? m.data_added ?? 0;
            } catch {
              /* keine JSON-Zeile */
            }
          },
        });
        if (r.code !== 0) throw this.fail(r);
        // ab hier liegt die Sicherung sicher am Ziel
        this.patch(id, { lastSnapshot: snap.id, lastOk: Date.now(), lastBytes: bytes, lastError: null, failures: 0 });
        this.retryAt.delete(id);
        step(t("Räume alte Stände auf …"));
        const prune = s.lastPrune === null || Date.now() - s.lastPrune > PRUNE_EVERY;
        const f = await this.restic(tools, env, ["forget", "--host", HOST, "--tag", TAG, "--group-by", "host,tags", ...KEEP, ...(prune ? ["--prune"] : [])], { timeoutMs: 6 * 3600_000 });
        if (f.code === 0 && prune) {
          step(t("Prüfe die Sicherung am Ziel …"));
          const c = await this.restic(tools, env, ["check"], { timeoutMs: 6 * 3600_000 });
          if (c.code !== 0) throw new TargetsError(t("Die Prüfung am Ziel meldet Fehler: {fehler}", { fehler: this.fail(c).message }));
          this.patch(id, { lastPrune: Date.now() });
        } else if (f.code !== 0) this.o.log(`Wiki-Sicherung ${s.name}: Aufräumen am Ziel fehlgeschlagen: ${this.fail(f).message}`);
        return { targetId: id };
      } catch (err) {
        const failures = (this.read().find((x) => x.id === id)?.failures ?? 0) + 1;
        this.patch(id, { lastError: (err as Error).message, failures });
        this.retryAt.set(id, Date.now() + RETRY);
        if (failures === NOTIFY_AFTER) this.o.notify(t("Wiki-Sicherung: „{ziel}“ schlägt fehl", { ziel: s.name }), (err as Error).message);
        throw err;
      } finally {
        this.o.snapshots.pinned.delete(snap.id);
      }
    });
  }

  private async remoteList(tools: Tools, env: NodeJS.ProcessEnv): Promise<{ id: string; time: string; paths: string[] }[]> {
    const r = await this.restic(tools, env, ["snapshots", "--json", "--no-lock", "--tag", TAG]);
    if (r.code !== 0) throw this.fail(r);
    return (JSON.parse(r.out) as { id: string; time: string; paths: string[] }[] | null) ?? [];
  }

  async remoteSnapshots(id: string): Promise<WikiRemoteSnapshot[]> {
    const s = this.one(id);
    const tools = await this.tools(() => {});
    return (await this.remoteList(tools, await this.env(tools, s, id))).map((x) => ({ id: x.id, time: Date.parse(x.time) })).sort((a, b) => b.time - a.time);
  }

  // Stand vom Ziel in die lokale Liste holen; von dort geht es weiter wie mit jeder anderen Sicherung
  fetch(id: string, remote: string): Promise<void> {
    const s = this.one(id);
    if (!/^[0-9a-f]{64}$/.test(remote)) throw new TargetsError(t("Unbekannte Sicherung."));
    return this.work("fetch", s.name, async (step) => {
      const tools = await this.tools(step);
      const env = await this.env(tools, s, id);
      const snap = (await this.remoteList(tools, env)).find((x) => x.id === remote);
      if (!snap?.paths[0]) throw new TargetsError(t("Unbekannte Sicherung."));
      const st = await this.restic(tools, env, ["stats", "--json", "--no-lock", "--mode", "restore-size", remote], { timeoutMs: 600_000 });
      if (st.code !== 0) throw this.fail(st);
      const size = (JSON.parse(st.out) as { total_size?: number }).total_size ?? 0;
      await this.o.snapshots.adopt(Date.parse(snap.time), size, async (dir) => {
        const r = await this.restic(tools, env, ["restore", "--json", "--no-lock", `${remote}:${snap.paths[0]}`, "--target", dir], {
          timeoutMs: 12 * 3600_000,
          onLine: (l) => {
            try {
              const m = JSON.parse(l) as { message_type?: string; percent_done?: number };
              if (m.message_type === "status") step(t("Hole die Sicherung …"), Math.round((m.percent_done ?? 0) * 100));
            } catch {
              /* keine JSON-Zeile */
            }
          },
        });
        if (r.code !== 0) throw this.fail(r);
      });
      return { targetId: id };
    });
  }

  // Zeitplan: alles hochladen, was die neueste lokale Sicherung noch nicht hat
  async tick(): Promise<void> {
    if (this.job || this.closed) return;
    const newest = await this.newest();
    if (!newest) return;
    for (const s of this.read()) {
      if (!s.enabled || s.lastSnapshot === newest.id || Date.now() < (this.retryAt.get(s.id) ?? 0)) continue;
      try {
        await this.upload(s.id);
        this.o.log(`Wiki-Sicherung nach „${s.name}“ übertragen`);
      } catch (err) {
        this.o.log(`Wiki-Sicherung nach „${s.name}“ fehlgeschlagen: ${(err as Error).message}`);
      }
    }
  }

  close(): void {
    this.closed = true;
    this.login.cancel();
    this.child?.kill();
  }
}
