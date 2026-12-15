// KI-CLIs pro Benutzer installieren (als "deck", ohne Root), auf Knopfdruck in der
// Oberfläche oder per "agentdeck-admin install-cli <name>" aus install.sh.
//
// Claude Code: offizieller Download wie im Installer von Anthropic, aber nachprüfbar:
//   1. Version vom Kanal (stable/latest)
//   2. manifest.json + manifest.json.sig, Signatur mit dem Anthropic-Schlüssel
//      (Fingerabdruck fest hinterlegt, siehe code.claude.com/docs/en/setup)
//   3. SHA-256 der Binärdatei gegen das Manifest
//   4. "claude install <kanal>" richtet ~/.local/bin/claude ein
// OpenAI Codex: GitHub-Release, SHA-256 gegen die Angabe von GitHub (siehe installCodex).
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { chmodSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { finished } from "node:stream/promises";
import { t } from "../../../shared/src/i18n.ts";

const CLAUDE_BASE = "https://downloads.claude.ai/claude-code-releases";
const CLAUDE_KEY_URL = "https://downloads.claude.ai/keys/claude-code.asc";
export const CLAUDE_KEY_FPR = "31DDDE24DDFAB679F42D7BD2BAA929FF1A7ECACE";

export class InstallError extends Error {}

export type Log = (line: string) => void;

function run(cmd: string, args: string[], opts: { env?: NodeJS.ProcessEnv; timeout?: number } = {}): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { env: opts.env ?? process.env, timeout: opts.timeout ?? 300_000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      const code = err ? ((err as { code?: number }).code ?? 1) : 0;
      resolve({ code: typeof code === "number" ? code : 1, out: `${stdout}${stderr}`.trim() });
    });
  });
}

async function fetchBuffer(url: string): Promise<Buffer> {
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new InstallError(t("Download fehlgeschlagen: {url} ({status})", { url, status: res.status }));
  return Buffer.from(await res.arrayBuffer());
}

function platform(): string {
  const arch = process.arch === "x64" ? "x64" : process.arch === "arm64" ? "arm64" : null;
  if (process.platform !== "linux" || !arch) throw new InstallError(t("Plattform {plattform} wird nicht unterstützt.", { plattform: `${process.platform}/${process.arch}` }));
  return `linux-${arch}`;
}

// Prüft die GPG-Signatur des Manifests und gibt den Fingerabdruck des Signierschlüssels zurück.
async function verifySignature(dir: string, manifest: string, sig: string, log: Log): Promise<void> {
  const gnupg = join(dir, "gnupg");
  const key = join(dir, "key.asc");
  writeFileSync(key, await fetchBuffer(CLAUDE_KEY_URL));
  const env = { ...process.env, GNUPGHOME: gnupg };
  await run("mkdir", ["-m", "700", gnupg]);
  const imp = await run("gpg", ["--batch", "--quiet", "--import", key], { env });
  if (imp.code !== 0) throw new InstallError(t("Schlüssel nicht importierbar: {ausgabe}", { ausgabe: imp.out }));
  const v = await run("gpg", ["--batch", "--status-fd", "1", "--verify", sig, manifest], { env });
  // VALIDSIG <fpr des Unterschlüssels> … <fpr des Hauptschlüssels> (letztes Feld)
  const line = v.out.split("\n").find((l) => l.startsWith("[GNUPG:] VALIDSIG "));
  const primary = line?.trim().split(/\s+/).pop();
  if (v.code !== 0 || !line || primary !== CLAUDE_KEY_FPR) {
    throw new InstallError(t("Die Signatur des Manifests ist ungültig oder stammt nicht vom Anthropic-Schlüssel. Abbruch."));
  }
  log(t("Signatur des Manifests gültig (Schlüssel {fingerabdruck})", { fingerabdruck: CLAUDE_KEY_FPR }));
}

export async function installClaude(channel: "stable" | "latest", log: Log, opts: { force?: boolean } = {}): Promise<string> {
  const plat = platform();
  const version = (await fetchBuffer(`${CLAUDE_BASE}/${channel}`)).toString("utf8").trim();
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new InstallError(t("Unerwartete Antwort beim Abfragen der Version."));
  log(t("Kanal {kanal}: Version {version} ({plattform})", { kanal: channel, version, plattform: plat }));

  // Gleiche Version schon installiert: nichts herunterladen (spart bei jedem AgentDeck-Update Minuten)
  if (!opts.force && claudeInstalledPerUser()) {
    const cur = await run(join(homedir(), ".local", "bin", "claude"), ["--version"], { timeout: 30_000 });
    if (cur.code === 0 && cur.out.trim().split(/\s+/)[0] === version) {
      log(t("Bereits aktuell ({version}), nichts zu tun.", { version }));
      return version;
    }
  }

  // /tmp ist im gehärteten Dienst schreibgeschützt; Arbeitsordner im Home
  const cache = join(homedir(), ".cache", "agentdeck");
  mkdirSync(cache, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(cache, "claude-"));
  try {
    const manifestPath = join(dir, "manifest.json");
    const sigPath = join(dir, "manifest.json.sig");
    writeFileSync(manifestPath, await fetchBuffer(`${CLAUDE_BASE}/${version}/manifest.json`));
    writeFileSync(sigPath, await fetchBuffer(`${CLAUDE_BASE}/${version}/manifest.json.sig`));
    await verifySignature(dir, manifestPath, sigPath, log);

    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { platforms?: Record<string, { checksum?: string }> };
    const expected = manifest.platforms?.[plat]?.checksum;
    if (!expected || !/^[a-f0-9]{64}$/.test(expected)) throw new InstallError(t("Plattform {plattform} fehlt im Manifest.", { plattform: plat }));

    log(t("Lade Programm …"));
    const bin = await fetchBuffer(`${CLAUDE_BASE}/${version}/${plat}/claude`);
    const actual = createHash("sha256").update(bin).digest("hex");
    if (actual !== expected) throw new InstallError(t("SHA-256 der Binärdatei stimmt nicht mit dem Manifest überein. Abbruch."));
    log(t("SHA-256 stimmt ({pruefsumme}…)", { pruefsumme: actual.slice(0, 16) }));

    const binPath = join(dir, "claude");
    writeFileSync(binPath, bin);
    chmodSync(binPath, 0o700);
    log(t("Richte Claude Code in {pfad} ein …", { pfad: `${homedir()}/.local` }));
    const r = await run(binPath, ["install", channel], { env: { ...process.env, HOME: homedir() }, timeout: 600_000 });
    for (const l of r.out.split("\n").filter(Boolean)) log(l);
    if (r.code !== 0) throw new InstallError(t("„{befehl}“ ist fehlgeschlagen (Code {code}).", { befehl: "claude install", code: r.code }));
    const ver = await run(join(homedir(), ".local", "bin", "claude"), ["--version"]);
    log(t("Fertig: {version}", { version: ver.out }));
    return version;
  } finally {
    await run("gpgconf", ["--homedir", join(dir, "gnupg"), "--kill", "all"]);
    rmSync(dir, { recursive: true, force: true });
  }
}

export function uninstallClaude(log: Log): void {
  rmSync(join(homedir(), ".local", "bin", "claude"), { force: true });
  rmSync(join(homedir(), ".local", "share", "claude"), { recursive: true, force: true });
  log(t("Claude Code entfernt (~/.local/bin/claude, ~/.local/share/claude). Die Config-Ordner der Profile bleiben."));
}

export function claudeInstalledPerUser(): boolean {
  return existsSync(join(homedir(), ".local", "bin", "claude"));
}

// ---------- OpenAI Codex CLI ----------
// Offizielles Release-Paket von GitHub (openai/codex), statisch gelinkt (musl).
// Geprüft wird die SHA-256, die GitHub zu jedem Release-Asset ausweist ("digest");
// ohne diese Angabe wird nicht installiert. Die Sandbox von Codex braucht bubblewrap
// aus den Paketquellen (install.sh installiert es mit).
const CODEX_RELEASE_API = "https://api.github.com/repos/openai/codex/releases/latest";

function codexTarget(): string {
  const arch = process.arch === "x64" ? "x86_64" : process.arch === "arm64" ? "aarch64" : null;
  if (process.platform !== "linux" || !arch) throw new InstallError(t("Plattform {plattform} wird nicht unterstützt.", { plattform: `${process.platform}/${process.arch}` }));
  return `${arch}-unknown-linux-musl`;
}

interface GithubRelease {
  tag_name?: string;
  assets?: { name?: string; browser_download_url?: string; digest?: string | null }[];
}

// Codex braucht das vollständige Paket (codex-package-<ziel>.tar.gz: bin/codex, codex-package.json,
// Hilfsprogramme), nicht nur die einzelne Programmdatei: Der Hintergrund-Server bricht sonst mit
// "this CLI has no complete local package" ab. Aufbau wie beim Installer von OpenAI
// (scripts/install/install.sh), aber außerhalb der Profil-Ordner (CODEX_HOME je Profil):
//   ~/.local/share/codex/releases/<version>-<ziel>/   entpacktes Paket
//   ~/.local/share/codex/current -> releases/…        gewählte Version
//   ~/.local/bin/codex -> ~/.local/share/codex/current/bin/codex
// Codex erkennt sein Paket am echten Pfad der Programmdatei (bin/ neben codex-package.json).
const codexRoot = () => join(homedir(), ".local", "share", "codex");
const codexBin = () => join(homedir(), ".local", "bin", "codex");

// Lädt in eine Datei (Pakete sind 100–200 MB) und liefert die Prüfsumme (Standard SHA-256)
async function downloadToFile(url: string, dest: string, algorithm: "sha256" | "sha512" = "sha256"): Promise<string> {
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(1_800_000) });
  if (!res.ok || !res.body) throw new InstallError(t("Download fehlgeschlagen: {url} ({status})", { url, status: res.status }));
  const hash = createHash(algorithm);
  const out = createWriteStream(dest, { mode: 0o600 });
  try {
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      hash.update(chunk);
      if (!out.write(chunk)) await once(out, "drain");
    }
  } finally {
    out.end();
    await finished(out);
  }
  return hash.digest("hex");
}

// Symlink atomar ersetzen (auch eine frühere einzelne Programmdatei)
function replaceSymlink(link: string, target: string): void {
  const tmp = `${link}.${process.pid}.tmp`;
  rmSync(tmp, { force: true });
  symlinkSync(target, tmp);
  renameSync(tmp, link);
}

export async function installCodex(log: Log, opts: { force?: boolean } = {}): Promise<string> {
  const target = codexTarget();
  const res = await fetch(CODEX_RELEASE_API, { headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new InstallError(t("Release-Angaben von GitHub nicht abrufbar ({status}).", { status: res.status }));
  const rel = (await res.json()) as GithubRelease;
  const tag = rel.tag_name ?? "";
  const version = /^rust-v(\d+\.\d+\.\d+)$/.exec(tag)?.[1];
  if (!version) throw new InstallError(t("Unerwartete Release-Bezeichnung: {wert}", { wert: tag || t("(leer)") }));
  const assetName = `codex-package-${target}.tar.gz`;
  const asset = rel.assets?.find((a) => a.name === assetName);
  const url = asset?.browser_download_url ?? "";
  if (!asset || !url.startsWith("https://github.com/openai/codex/releases/download/")) throw new InstallError(t("{datei} fehlt im Release {tag}.", { datei: assetName, tag }));
  const expected = /^sha256:([a-f0-9]{64})$/.exec(asset.digest ?? "")?.[1];
  if (!expected) throw new InstallError(t("GitHub liefert keine SHA-256 zu dieser Datei. Abbruch."));
  log(t("Release {tag} ({ziel})", { tag, ziel: target }));

  const root = codexRoot();
  const releases = join(root, "releases");
  mkdirSync(releases, { recursive: true, mode: 0o755 });
  const releaseName = `${version}-${target}`;
  const releaseDir = join(releases, releaseName);

  // Gleiche Version schon eingerichtet (current zeigt darauf, Programm vorhanden): nichts herunterladen
  if (!opts.force && existsSync(join(releaseDir, "bin", "codex")) && existsSync(codexBin())) {
    let cur = "";
    try {
      cur = readlinkSync(join(root, "current"));
    } catch {
      // kein Verweis
    }
    if (cur === join("releases", releaseName)) {
      log(t("Bereits aktuell ({version}), nichts zu tun.", { version }));
      return version;
    }
  }
  const stage = join(releases, `.staging.${releaseName}.${process.pid}`);
  const cache = join(homedir(), ".cache", "agentdeck");
  mkdirSync(cache, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(cache, "codex-"));
  try {
    log(t("Lade Paket (ca. {groesse}) …", { groesse: "200 MB" }));
    const tgz = join(dir, assetName);
    const actual = await downloadToFile(url, tgz);
    if (actual !== expected) throw new InstallError(t("SHA-256 des Pakets stimmt nicht mit der Angabe von GitHub überein. Abbruch."));
    log(t("SHA-256 stimmt ({pruefsumme}…)", { pruefsumme: actual.slice(0, 16) }));

    log(t("Entpacke …"));
    rmSync(stage, { recursive: true, force: true });
    mkdirSync(stage, { recursive: true, mode: 0o755 });
    const x = await run("tar", ["-xzf", tgz, "-C", stage, "--no-same-owner"], { timeout: 600_000 });
    if (x.code !== 0) throw new InstallError(t("Entpacken fehlgeschlagen: {ausgabe}", { ausgabe: x.out }));
    const manifestPath = join(stage, "codex-package.json");
    if (!existsSync(manifestPath) || !existsSync(join(stage, "bin", "codex"))) throw new InstallError(t("Das Paket ist unvollständig (codex-package.json oder bin/codex fehlt)."));
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { target?: string };
    if (manifest.target !== target) throw new InstallError(t("Das Paket ist für {ist}, erwartet {soll}.", { ist: manifest.target ?? "?", soll: target }));
    for (const f of ["bin/codex", "bin/codex-code-mode-host", "bin/codex-exec-server", "codex-path/rg", "codex-resources/bwrap"]) {
      if (existsSync(join(stage, f))) chmodSync(join(stage, f), 0o755);
    }
    rmSync(join(stage, "codex"), { force: true });
    symlinkSync("bin/codex", join(stage, "codex"));
    // Gleiche Version erneut: alten Ordner ersetzen (läuft gerade eine Sitzung daraus, behält sie ihre Dateien)
    rmSync(releaseDir, { recursive: true, force: true });
    renameSync(stage, releaseDir);

    replaceSymlink(join(root, "current"), join("releases", releaseName));
    mkdirSync(dirname(codexBin()), { recursive: true, mode: 0o755 });
    replaceSymlink(codexBin(), join(root, "current", "bin", "codex"));

    const ver = await run(codexBin(), ["--version"], { timeout: 60_000 });
    if (ver.code !== 0) throw new InstallError(t("„{befehl}“ ist fehlgeschlagen: {ausgabe}", { befehl: "codex --version", ausgabe: ver.out }));
    log(t("Fertig: {version} ({pfad} → {ziel})", { version: ver.out, pfad: codexBin(), ziel: releaseDir }));

    // Ältere Versionen aufräumen (die zuletzt installierte bleibt als Rückweg)
    const old = readdirSync(releases)
      .filter((n) => !n.startsWith(".") && n !== releaseName)
      .map((n) => ({ n, t: statSync(join(releases, n)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
      .slice(1);
    for (const o of old) rmSync(join(releases, o.n), { recursive: true, force: true });
    if (old.length) log(t("Ältere Versionen entfernt: {liste}", { liste: old.map((o) => o.n).join(", ") }));
    if (!existsSync("/usr/bin/bwrap")) log(t("Hinweis: bubblewrap fehlt. Ohne bubblewrap kann Codex keine Befehle in seiner Sandbox ausführen. Bitte install.sh erneut ausführen (installiert das Paket bubblewrap)."));
    return tag;
  } finally {
    rmSync(stage, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
}

export function uninstallCodex(log: Log): void {
  rmSync(codexBin(), { force: true });
  rmSync(codexRoot(), { recursive: true, force: true });
  log(t("Codex entfernt (~/.local/bin/codex, ~/.local/share/codex). Die Config-Ordner der Profile (Anmeldungen) bleiben."));
}

export function codexInstalledPerUser(): boolean {
  return existsSync(join(homedir(), ".local", "bin", "codex"));
}

// ---------- pi (Coding-Agent für eigene Modelle per API) ----------
// npm-Paket @earendil-works/pi-coding-agent, installiert mit dem npm von AgentDeck (Node unter
// /opt/agentdeck/node, in VM und Docker gleich). Geprüft wird:
//   1. npm vergleicht jedes Paket mit der Prüfsumme (sha512) aus der Registry
//   2. "npm audit signatures" prüft die Registry-Signaturen aller installierten Pakete
//   3. die Prüfsumme des Hauptpakets im Lockfile muss zur Angabe der Registry passen
// Installationsskripte der Pakete laufen nicht (--ignore-scripts). Aufbau:
//   ~/.local/share/pi/releases/<version>/   npm-Ordner (node_modules, package-lock.json)
//   ~/.local/share/pi/current -> releases/…  gewählte Version
//   ~/.local/bin/pi                          kleines Startskript mit festem Node-Pfad
const PI_PACKAGE = "@earendil-works/pi-coding-agent";
const NPM_REGISTRY = "https://registry.npmjs.org";
const piRoot = () => join(homedir(), ".local", "share", "pi");
const piBin = () => join(homedir(), ".local", "bin", "pi");

// Wert in einfachen Anführungszeichen für sh
const shQuote = (v: string) => `'${v.replace(/'/g, `'\\''`)}'`;

// Node von AgentDeck über den festen Verweis /opt/agentdeck/node (process.execPath ist der echte,
// versionierte Ordner, der nach einem Node-Update verschwindet; das Startskript bräche dann)
const STABLE_NODE = "/opt/agentdeck/node/bin/node";
export function nodeBin(): string {
  try {
    if (realpathSync(STABLE_NODE) === realpathSync(process.execPath)) return STABLE_NODE;
  } catch {
    // kein fester Verweis (z. B. Entwicklung): laufendes Node nehmen
  }
  return process.execPath;
}
// Node-Ordner (…/node/bin/node → …/node)
function nodeDir(): string {
  return dirname(dirname(nodeBin()));
}

// ">=22.19.0" gegen die laufende Node-Version (andere Angaben werden nicht geprüft)
function nodeSatisfies(range: string | undefined): boolean {
  const m = /^>=\s*(\d+)\.(\d+)\.(\d+)$/.exec(range?.trim() ?? "");
  if (!m) return true;
  const want = m.slice(1, 4).map(Number);
  const have = process.versions.node.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((have[i] ?? 0) !== want[i]) return (have[i] ?? 0) > (want[i] ?? 0);
  }
  return true;
}

function piInstalledVersion(): string | null {
  try {
    const cur = readlinkSync(join(piRoot(), "current"));
    const pkg = JSON.parse(readFileSync(join(piRoot(), cur, "node_modules", ...PI_PACKAGE.split("/"), "package.json"), "utf8")) as { version?: string };
    return pkg.version ?? null;
  } catch {
    return null;
  }
}

export async function installPi(log: Log, opts: { force?: boolean } = {}): Promise<string> {
  const res = await fetch(`${NPM_REGISTRY}/${PI_PACKAGE}/latest`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new InstallError(t("Paketangaben von npm nicht abrufbar ({status}).", { status: res.status }));
  const meta = (await res.json()) as { name?: string; version?: string; engines?: { node?: string }; deprecated?: string; dist?: { integrity?: string } };
  const version = meta.version ?? "";
  if (meta.name !== PI_PACKAGE || !/^\d+\.\d+\.\d+$/.test(version)) throw new InstallError(t("Unerwartete Paketangaben von npm ({paket}).", { paket: `${meta.name ?? "?"} ${version || "?"}` }));
  const integrity = meta.dist?.integrity ?? "";
  if (!/^sha512-[A-Za-z0-9+/]+=*$/.test(integrity)) throw new InstallError(t("npm liefert keine sha512-Prüfsumme zu diesem Paket. Abbruch."));
  if (meta.deprecated) throw new InstallError(t("Das Paket ist abgekündigt: {hinweis}", { hinweis: meta.deprecated }));
  if (!nodeSatisfies(meta.engines?.node)) throw new InstallError(t("pi {version} braucht Node {soll}, AgentDeck hat {ist}.", { version, soll: meta.engines?.node ?? "?", ist: process.versions.node }));
  log(`${PI_PACKAGE} ${version} (Node ${process.versions.node})`);

  if (!opts.force && existsSync(piBin()) && piInstalledVersion() === version) {
    log(t("Bereits aktuell ({version}), nichts zu tun.", { version }));
    return version;
  }

  const npmCli = join(nodeDir(), "lib", "node_modules", "npm", "bin", "npm-cli.js");
  if (!existsSync(npmCli)) throw new InstallError(t("npm fehlt bei Node von AgentDeck ({pfad}).", { pfad: npmCli }));
  const root = piRoot();
  const releases = join(root, "releases");
  mkdirSync(releases, { recursive: true, mode: 0o755 });
  const releaseDir = join(releases, version);
  const stage = join(releases, `.staging.${version}.${process.pid}`);
  const cache = join(homedir(), ".cache", "agentdeck", "npm");
  mkdirSync(cache, { recursive: true, mode: 0o700 });
  // eigener Temp-Ordner: unabhängig davon, ob /tmp im Dienst beschreibbar ist (npm audit signatures braucht einen)
  const tmp = join(homedir(), ".cache", "agentdeck", "tmp");
  mkdirSync(tmp, { recursive: true, mode: 0o700 });
  // npm ohne Benutzer- und globale Konfiguration (~/.npmrc usw.) und fest gegen die offizielle Registry;
  // zwei getrennte leere Dateien (dieselbe Datei für beide lehnt npm ab)
  const emptyRc = (name: string) => {
    const f = join(cache, name);
    writeFileSync(f, "", { mode: 0o600 });
    return f;
  };
  const env: NodeJS.ProcessEnv = {
    HOME: homedir(),
    PATH: `${join(nodeDir(), "bin")}:/usr/local/bin:/usr/bin:/bin`,
    LANG: "C.UTF-8",
    TMPDIR: tmp,
    npm_config_userconfig: emptyRc("npmrc-benutzer"),
    npm_config_globalconfig: emptyRc("npmrc-global"),
    npm_config_registry: `${NPM_REGISTRY}/`,
    npm_config_cache: cache,
    npm_config_update_notifier: "false",
    npm_config_fund: "false",
    npm_config_audit: "false",
  };
  const npm = (args: string[], timeout = 600_000) => run(nodeBin(), [npmCli, "--prefix", stage, ...args], { env, timeout });
  try {
    rmSync(stage, { recursive: true, force: true });
    mkdirSync(stage, { recursive: true, mode: 0o755 });
    writeFileSync(join(stage, "package.json"), JSON.stringify({ name: "agentdeck-pi", private: true }, null, 2) + "\n");
    log(t("Lade Paket und Abhängigkeiten (npm, Prüfsummen werden geprüft) …"));
    const inst = await npm(["install", `${PI_PACKAGE}@${version}`, "--save-exact", "--ignore-scripts", "--omit=dev"]);
    if (inst.code !== 0) throw new InstallError(t("„{befehl}“ ist fehlgeschlagen: {ausgabe}", { befehl: "npm install", ausgabe: inst.out.split("\n").slice(-8).join(" ") }));

    // Prüfsumme des Hauptpakets im Lockfile gegen die Angabe der Registry
    const lock = JSON.parse(readFileSync(join(stage, "package-lock.json"), "utf8")) as { packages?: Record<string, { version?: string; integrity?: string }> };
    const main = lock.packages?.[`node_modules/${PI_PACKAGE}`];
    if (main?.version !== version || main.integrity !== integrity) throw new InstallError(t("Prüfsumme oder Version des installierten Pakets passt nicht zur Registry. Abbruch."));
    log(t("Prüfsumme stimmt ({pruefsumme}…)", { pruefsumme: integrity.slice(0, 23) }));

    log(t("Prüfe die Registry-Signaturen aller Pakete (npm audit signatures) …"));
    const sig = await npm(["audit", "signatures"], 300_000);
    for (const l of sig.out.split("\n").filter((x) => /verified|missing|invalid|signature/i.test(x))) log(l.trim());
    if (sig.code !== 0 || /invalid|missing/i.test(sig.out))
      // die echte Meldung von npm mitgeben (vorher nur gefilterte Zeilen, ein EROFS o. Ä. blieb unsichtbar)
      throw new InstallError(t("„{befehl}“ ist fehlgeschlagen: {ausgabe}", { befehl: "npm audit signatures", ausgabe: sig.out.trim().split("\n").slice(-8).join(" ") }));

    const pkgFile = join(stage, "node_modules", ...PI_PACKAGE.split("/"), "package.json");
    const pkg = JSON.parse(readFileSync(pkgFile, "utf8")) as { bin?: Record<string, string> };
    const binRel = pkg.bin?.pi ?? "";
    if (!/^[A-Za-z0-9._/-]+\.js$/.test(binRel) || binRel.includes("..")) throw new InstallError(t("Das Paket nennt kein gültiges Startprogramm (bin.pi)."));

    rmSync(releaseDir, { recursive: true, force: true });
    renameSync(stage, releaseDir);
    replaceSymlink(join(root, "current"), join("releases", version));

    // Startskript: fester Node-Pfad (kein node im PATH nötig); Updates nur über AgentDeck
    const cli = join(root, "current", "node_modules", ...PI_PACKAGE.split("/"), binRel);
    const script = [
      "#!/bin/sh",
      "# Von AgentDeck angelegt (Profile → Anbieter → pi). Aktualisieren dort, nicht mit „pi update“.",
      "export PI_SKIP_VERSION_CHECK=1",
      `export PI_SELF_UPDATE_COMMAND="echo pi wird in AgentDeck unter Profile → Anbieter aktualisiert."`,
      `exec ${shQuote(nodeBin())} ${shQuote(cli)} "$@"`,
      "",
    ].join("\n");
    mkdirSync(dirname(piBin()), { recursive: true, mode: 0o755 });
    const tmp = `${piBin()}.${process.pid}.tmp`;
    writeFileSync(tmp, script, { mode: 0o755 });
    renameSync(tmp, piBin());

    // Probelauf ohne Netz und mit leerem Config-Ordner (legt sonst ~/.pi an)
    const probeDir = mkdtempSync(join(homedir(), ".cache", "agentdeck", "pi-probe-"));
    try {
      const ver = await run(piBin(), ["--version"], { env: { ...process.env, PI_OFFLINE: "1", PI_CODING_AGENT_DIR: probeDir }, timeout: 60_000 });
      if (ver.code !== 0) throw new InstallError(t("„{befehl}“ ist fehlgeschlagen: {ausgabe}", { befehl: "pi --version", ausgabe: ver.out }));
      log(t("Fertig: {version} ({pfad} → {ziel})", { version: `pi ${ver.out}`, pfad: piBin(), ziel: releaseDir }));
    } finally {
      rmSync(probeDir, { recursive: true, force: true });
    }

    // Ältere Versionen aufräumen (die zuletzt installierte bleibt als Rückweg)
    const old = readdirSync(releases)
      .filter((n) => !n.startsWith(".") && n !== version)
      .map((n) => ({ n, t: statSync(join(releases, n)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
      .slice(1);
    for (const o of old) rmSync(join(releases, o.n), { recursive: true, force: true });
    if (old.length) log(t("Ältere Versionen entfernt: {liste}", { liste: old.map((o) => o.n).join(", ") }));
    return version;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

export function uninstallPi(log: Log): void {
  rmSync(piBin(), { force: true });
  rmSync(piRoot(), { recursive: true, force: true });
  log(t("pi entfernt (~/.local/bin/pi, ~/.local/share/pi). Die Config-Ordner der Profile (Modelle, Anmeldungen, Verlauf) bleiben."));
}

// ---------- Google Antigravity CLI (agy) ----------
// Offizieller Weg wie im Installer von Google (antigravity.google/cli/install.sh): Manifest je Plattform
// vom Update-Server (Version, URL, SHA-512), Paket aus storage.googleapis.com/antigravity-public,
// SHA-512 gegen das Manifest. Eine Signatur gibt es nicht. Aufbau:
//   ~/.local/share/agy/releases/<version>/antigravity   Programm (eine Datei, ~350 MB)
//   ~/.local/share/agy/current -> releases/…
//   ~/.local/bin/agy                                    Startskript: Selbst-Update aus (AGY_CLI_DISABLE_AUTO_UPDATE),
//                                                       Updates nur über AgentDeck
// Den Befehl "agy install" (trägt PATH/Aliase in Shell-Profile ein) ruft AgentDeck bewusst nicht auf.
const AGY_UPDATER = "https://antigravity-cli-auto-updater-974169037036.us-central1.run.app";
const AGY_DOWNLOAD_PREFIX = "https://storage.googleapis.com/antigravity-public/antigravity-cli/";
const agyRoot = () => join(homedir(), ".local", "share", "agy");
const agyBin = () => join(homedir(), ".local", "bin", "agy");

async function agyPlatform(): Promise<string> {
  const arch = process.arch === "x64" ? "amd64" : process.arch === "arm64" ? "arm64" : null;
  if (process.platform !== "linux" || !arch) throw new InstallError(t("Plattform {plattform} wird nicht unterstützt.", { plattform: `${process.platform}/${process.arch}` }));
  // musl (z. B. Alpine) braucht ein eigenes Paket, wie im Installer von Google
  const musl = existsSync("/lib/libc.musl-x86_64.so.1") || existsSync("/lib/libc.musl-aarch64.so.1");
  return `linux_${arch}${musl ? "_musl" : ""}`;
}

function agyInstalledVersion(): string | null {
  try {
    return readlinkSync(join(agyRoot(), "current")).split("/").pop() ?? null;
  } catch {
    return null;
  }
}

export async function installAntigravity(log: Log, opts: { force?: boolean } = {}): Promise<string> {
  const platform = await agyPlatform();
  const res = await fetch(`${AGY_UPDATER}/manifests/${platform}.json`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new InstallError(t("Release-Angaben von Google nicht abrufbar ({status}).", { status: res.status }));
  const manifest = (await res.json()) as { version?: string; url?: string; sha512?: string };
  const version = manifest.version ?? "";
  const url = manifest.url ?? "";
  const expected = (manifest.sha512 ?? "").toLowerCase();
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new InstallError(t("Unerwartete Versionsangabe: {wert}", { wert: version || t("(leer)") }));
  if (!url.startsWith(AGY_DOWNLOAD_PREFIX) || !url.endsWith(".tar.gz")) throw new InstallError(t("Unerwartete Download-Adresse: {wert}", { wert: url || t("(leer)") }));
  if (!/^[a-f0-9]{128}$/.test(expected)) throw new InstallError(t("Das Manifest enthält keine SHA-512. Abbruch."));
  log(`Antigravity CLI ${version} (${platform})`);

  if (!opts.force && existsSync(agyBin()) && agyInstalledVersion() === version && existsSync(join(agyRoot(), "current", "antigravity"))) {
    log(t("Bereits aktuell ({version}), nichts zu tun.", { version }));
    return version;
  }

  const releases = join(agyRoot(), "releases");
  mkdirSync(releases, { recursive: true, mode: 0o755 });
  const releaseDir = join(releases, version);
  const stage = join(releases, `.staging.${version}.${process.pid}`);
  const cache = join(homedir(), ".cache", "agentdeck");
  mkdirSync(cache, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(cache, "agy-"));
  try {
    log(t("Lade Paket (ca. {groesse}) …", { groesse: "120 MB" }));
    const tgz = join(dir, "agy.tar.gz");
    const actual = await downloadToFile(url, tgz, "sha512");
    if (actual !== expected) throw new InstallError(t("SHA-512 des Pakets stimmt nicht mit dem Manifest von Google überein. Abbruch."));
    log(t("SHA-512 stimmt ({pruefsumme}…)", { pruefsumme: actual.slice(0, 16) }));

    log(t("Entpacke …"));
    rmSync(stage, { recursive: true, force: true });
    mkdirSync(stage, { recursive: true, mode: 0o755 });
    const x = await run("tar", ["-xzf", tgz, "-C", stage, "--no-same-owner", "antigravity"], { timeout: 600_000 });
    if (x.code !== 0) throw new InstallError(t("Entpacken fehlgeschlagen: {ausgabe}", { ausgabe: x.out }));
    const bin = join(stage, "antigravity");
    if (!existsSync(bin)) throw new InstallError(t("Das Paket enthält kein Programm „antigravity“."));
    chmodSync(bin, 0o755);
    rmSync(releaseDir, { recursive: true, force: true });
    renameSync(stage, releaseDir);
    replaceSymlink(join(agyRoot(), "current"), join("releases", version));

    const script = [
      "#!/bin/sh",
      "# Von AgentDeck angelegt (Profile → Anbieter → Antigravity). Aktualisieren dort; das Selbst-Update ist aus.",
      "export AGY_CLI_DISABLE_AUTO_UPDATE=true",
      `exec ${shQuote(join(agyRoot(), "current", "antigravity"))} "$@"`,
      "",
    ].join("\n");
    mkdirSync(dirname(agyBin()), { recursive: true, mode: 0o755 });
    const tmp = `${agyBin()}.${process.pid}.tmp`;
    writeFileSync(tmp, script, { mode: 0o755 });
    renameSync(tmp, agyBin());

    const ver = await run(agyBin(), ["--version"], { timeout: 60_000 });
    if (ver.code !== 0) throw new InstallError(t("„{befehl}“ ist fehlgeschlagen: {ausgabe}", { befehl: "agy --version", ausgabe: ver.out }));
    log(t("Fertig: {version} ({pfad} → {ziel})", { version: `agy ${ver.out}`, pfad: agyBin(), ziel: releaseDir }));

    // Ältere Versionen aufräumen (die zuletzt installierte bleibt als Rückweg)
    const old = readdirSync(releases)
      .filter((n) => !n.startsWith(".") && n !== version)
      .map((n) => ({ n, t: statSync(join(releases, n)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
      .slice(1);
    for (const o of old) rmSync(join(releases, o.n), { recursive: true, force: true });
    if (old.length) log(t("Ältere Versionen entfernt: {liste}", { liste: old.map((o) => o.n).join(", ") }));
    return version;
  } finally {
    rmSync(stage, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
}

export function uninstallAntigravity(log: Log): void {
  rmSync(agyBin(), { force: true });
  rmSync(agyRoot(), { recursive: true, force: true });
  log(t("Antigravity CLI entfernt (~/.local/bin/agy, ~/.local/share/agy). Anmeldung und Verlauf in ~/.gemini bleiben."));
}

// ---------- Aufträge (eine Installation zur Zeit) ----------
export interface InstallJob {
  provider: string;
  action: "install" | "uninstall";
  running: boolean;
  ok: boolean | null;
  log: string[];
  started: number;
}

let job: InstallJob | null = null;

export function currentJob(): InstallJob | null {
  return job;
}

// Bekannte, geprüfte Installationswege. Andere Anbieter: noch nicht geprüft.
export const INSTALLABLE = new Set(["claude", "codex", "pi", "antigravity"]);

// Installiert oder aktualisiert eine CLI (für Oberfläche und agentdeck-admin)
export function installCli(provider: string, channel: "stable" | "latest", log: Log, opts: { force?: boolean } = {}): Promise<string> {
  if (provider === "claude") return installClaude(channel, log, opts);
  if (provider === "codex") return installCodex(log, opts);
  if (provider === "pi") return installPi(log, opts);
  if (provider === "antigravity") return installAntigravity(log, opts);
  return Promise.reject(new InstallError(t("Für {anbieter} ist noch kein geprüfter Installationsweg hinterlegt.", { anbieter: provider })));
}

function uninstallCli(provider: string, log: Log): void {
  if (provider === "claude") return uninstallClaude(log);
  if (provider === "codex") return uninstallCodex(log);
  if (provider === "pi") return uninstallPi(log);
  if (provider === "antigravity") return uninstallAntigravity(log);
  throw new InstallError(t("Für {anbieter} ist kein Entfernen hinterlegt.", { anbieter: provider }));
}

export function startJob(provider: string, action: "install" | "uninstall", channel: "stable" | "latest", onChange: () => void): InstallJob {
  if (job?.running) throw new InstallError(t("Es läuft bereits eine Installation."));
  if (!INSTALLABLE.has(provider)) throw new InstallError(t("Für {anbieter} ist noch kein geprüfter Installationsweg hinterlegt.", { anbieter: provider }));
  const j: InstallJob = { provider, action, running: true, ok: null, log: [], started: Date.now() };
  job = j;
  const log: Log = (line) => {
    j.log.push(line);
    if (j.log.length > 500) j.log.shift();
    onChange();
  };
  const work = action === "install" ? installCli(provider, channel, log).then(() => undefined) : Promise.resolve().then(() => uninstallCli(provider, log));
  work.then(
    () => {
      j.ok = true;
    },
    (err: Error) => {
      j.ok = false;
      log(t("Fehler: {fehler}", { fehler: err.message }));
    },
  ).finally(() => {
    j.running = false;
    onChange();
  });
  onChange();
  return j;
}
