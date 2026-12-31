// API für Anbieter, Profile, KI-Sitzungen und Bild-Anhänge.
import { lang, t, tn } from "../../shared/src/i18n.ts";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import type { SshHosts } from "./ssh/hosts.ts";
import { dirname, join, relative, resolve, sep } from "node:path";
import type { FastifyInstance, FastifyReply } from "fastify";
import { fileURLToPath } from "node:url";
import { type AttachmentUploadResponse, type HandoffInfo, MAX_PROMPT, NewAiSessionRequest, type NewAiSessionResponse, type ServerEvent, WorktreeOption } from "../../shared/src/api.ts";
import type { FolderInfo } from "../../shared/src/projects.ts";
import { resolveSetting } from "../../shared/src/settings.ts";
import { AiStore, AiStoreError } from "./ai/ai-store.ts";
import type { ProjectStore } from "./projects/store.ts";
import { copiesDir, locate, WorktreeError } from "./projects/worktrees.ts";
import { findSessionId, lastAnswer } from "./ai/transcripts.ts";
import {
  AttachmentError,
  appendGitignore,
  deleteAttachment,
  gitDirtyCount,
  gitignoreStatus,
  listAttachments,
  detectPdf,
  readAttachment,
  detectImage,
  saveAttachment,
  validFolderName,
} from "./ai/attachments.ts";
import { stripImageMetadata } from "./ai/image-meta.ts";
import { sharedMemoryPath } from "./ai/memory.ts";
import { CODEX_READS_ALSO, ensureInstructionFile, migrateSharedRules } from "./ai/instruction-files.ts";
import { codexInUse, commandInUse, shareSessions } from "./ai/shared-sessions.ts";
import { ensureProfileHome } from "./ai/profile-home.ts";
import { AGY_STATUSLINE_MARK, applyAgySettings } from "./ai/agy.ts";
import { agyUsage, claudeUsage, codexUsage, collectUsage, rememberCodexUsage, seedCodexUsage } from "./ai/usage.ts";
import { AutoSwitch, type SwitchCandidate, SwitchError, type SwitchMode } from "./ai/auto-switch.ts";
import type { AttentionHub } from "./notify/attention.ts";
import { applyPiSettings, baseUrlsIn, ModelsFileError, normBaseUrl, probeModels, readModelsFile, writeModelsFile } from "./ai/pi.ts";
import type { AutoModeStore } from "./ai/automode.ts";
import { archiveExt } from "../../shared/src/attachments.ts";
import { currentJob, INSTALLABLE, InstallError, nodeBin, startJob } from "./ai/cli-installer.ts";
import type { Config } from "./config.ts";
import type { ConfigStore } from "./config-store.ts";
import { TerminalError, type TerminalManager, type TerminalRow } from "./terminals/manager.ts";
import { type VaultGit, WikiGitError, type WikiSnapshot } from "./wiki/vault-git.ts";

// Vorgabe für die gemeinsame Regeldatei aller Profile (Platzhalter {{vault}}, {{projects}}, {{memory}}), je Sprache
const DEFAULT_RULES = {
  de: readFileSync(new URL("../../shared/defaults/shared-rules.md", import.meta.url), "utf8"),
  en: readFileSync(new URL("../../shared/defaults/shared-rules.en.md", import.meta.url), "utf8"),
};
// Startinhalt von MEMORY.md im gemeinsamen Gedächtnis, je Sprache
const MEMORY_INDEX = {
  de: readFileSync(new URL("../../shared/defaults/memory-index.md", import.meta.url), "utf8"),
  en: readFileSync(new URL("../../shared/defaults/memory-index.en.md", import.meta.url), "utf8"),
};

// Anmeldung: Befehl ausführen, Ergebnis anzeigen und auf Enter warten (Argumente bleiben getrennt)
// (Funktion, weil die Texte in der Sprache der Anfrage erscheinen; Übersetzungen enthalten kein " $ `)
const loginWrapper = () =>
  `"$@"; rc=$?; echo; if [ "$rc" -eq 0 ]; then echo "${t("Anmeldung beendet (ohne Fehler).")}"; else echo "${t("Anmeldung fehlgeschlagen (Rückgabewert {rc}).", { rc: "$rc" })}"; fi; echo "${t("Enter schließt dieses Fenster.")}"; read -r _`;

const PATH_DIRS = (home: string) => ["/usr/local/bin", "/usr/bin", "/bin", `${home}/.local/bin`, `${home}/.npm-global/bin`];

// Pfad im Terminal: bei Bedarf in einfache Anführungszeichen (Shell-Syntax)
function quotePath(p: string): string {
  return /^[A-Za-z0-9._\/@+-]+$/.test(p) ? p : `'${p.replace(/'/g, `'\\''`)}'`;
}

// Obergrenze für Anhänge (Einstellung attachments.archiveMaxMB höchstens 500 MB)
const ATTACHMENT_BODY_LIMIT = 500 * 1024 * 1024;

export function registerAiRoutes(
  app: FastifyInstance,
  deps: {
    ai: AiStore;
    autoMode: AutoModeStore;
    terminals: TerminalManager;
    store: ConfigStore;
    config: Config;
    projects: ProjectStore;
    vaultGit: VaultGit;
    hosts: SshHosts;
    onInstallChange: () => void;
    // Profilwechsel bei knappem Kontingent: Rundenstand aus den Hooks, Ereignisse an die Oberflächen
    attention: AttentionHub;
    sendAll: (ev: ServerEvent) => void;
    terminalsChanged: () => void;
  },
): void {
  const { ai, terminals, store, config } = deps;
  const home = terminals.homeDir;
  const setting = <T,>(key: string) => resolveSetting(key, { global: store.getGlobalSettings() }).value as T;
  const fail = (reply: FastifyReply, err: unknown) => {
    if (err instanceof SwitchError || err instanceof AiStoreError || err instanceof TerminalError || err instanceof AttachmentError || err instanceof InstallError || err instanceof WikiGitError || err instanceof WorktreeError || err instanceof ModelsFileError) {
      return reply.code(400).send({ error: err.message });
    }
    throw err;
  };

  // Echter Pfad des Projektordners (cwd der Sitzungen ist aufgelöst); für die Liste zwischengespeichert
  let projectsReal: string | null = null;
  const projectsRoot = (): string => {
    try {
      projectsReal ??= realpathSync(config.paths.projects);
    } catch {
      return resolve(config.paths.projects);
    }
    return projectsReal;
  };
  // Arbeitskopie, in der ein Ordner liegt
  const copyAt = (cwd: string) => {
    const l = locate(projectsRoot(), cwd);
    return l?.copy ? { project: l.project, name: l.copy } : null;
  };

  // Anzeige-Infos für die Terminal-Liste
  terminals.describe = (r: TerminalRow) => {
    const profile = r.profile_id ? ai.profile(r.profile_id) : undefined;
    const provider = r.provider_id ? ai.provider(r.provider_id) : undefined;
    return {
      profileName: profile?.name ?? null,
      providerName: provider?.name ?? null,
      color: profile?.color ?? provider?.color ?? null,
      isWiki: resolve(r.cwd) === resolve(config.paths.vault),
      autoSwitch: r.kind === "ai" && r.ended_at === null && !r.host ? switcher.stateFor(r.id, r.provider_id) : null,
      worktree: r.host ? null : copyAt(r.cwd),
      canFork: r.kind === "ai" && r.ended_at === null && !r.host && provider?.enabled && provider.forkArgs ? (provider.forkSameFolder ? "folder" : "copy") : null,
    };
  };

  const findCommand = (cmd: string): string | null => {
    for (const dir of PATH_DIRS(home)) {
      const p = join(dir, cmd);
      try {
        if (statSync(p).isFile()) return p;
      } catch {
        /* weiter suchen */
      }
    }
    return null;
  };

  const profilesRoot = () => setting<string>("ai.profilesRoot") || join(home, ".ai-profiles");
  const rulesPath = () => join(profilesRoot(), "gemeinsame-regeln.md");
  // Eigenes Home je Profil (Anbieterfeld profileHome, z. B. Antigravity): eigenes Konto, Rest des Home verknüpft
  const profileHome = (p: { id: string; providerId: string; configDir: string }, warnings: string[] = []): string => {
    const r = ensureProfileHome({ realHome: home, configDir: p.configDir, profileId: p.id, providerId: p.providerId, profilesRoot: profilesRoot(), profileExists: (id) => !!ai.profile(id) });
    warnings.push(...r.warnings.slice(0, 3));
    return r.home;
  };

  // Gemeinsames Gedächtnis aller KI-Werkzeuge: ai.claudeMemoryDir, leer = <Vault>/.claude-gedaechtnis;
  // null, wenn ai.sharedMemory aus ist.
  const sharedMemoryDir = (): string | null => sharedMemoryPath(setting, config.paths.vault);
  // Ordner und MEMORY.md anlegen, falls sie fehlen (eine vorhandene MEMORY.md bleibt unberührt)
  const ensureMemory = (dir: string) => {
    // nur im vorhandenen übergeordneten Ordner anlegen: Fehlt z. B. die Daten-Disk mit dem Vault, entstünde
    // sonst ein leerer Vault-Ordner auf der Systemplatte, der danach als „vorhanden“ gälte
    if (!existsSync(dirname(dir))) return false;
    mkdirSync(dir, { mode: 0o700, recursive: true });
    const index = join(dir, "MEMORY.md");
    if (!existsSync(index)) writeFileSync(index, MEMORY_INDEX[lang()], { mode: 0o600, flag: "wx" });
    return true;
  };

  const ensureRulesFile = () => {
    const file = rulesPath();
    if (!existsSync(file)) {
      mkdirSync(profilesRoot(), { recursive: true, mode: 0o700 });
      // Pfade einsetzen; ohne gemeinsames Gedächtnis entfällt dessen Abschnitt
      const memory = sharedMemoryDir();
      const rules = DEFAULT_RULES[lang()];
      let text = memory
        ? rules.replace(/<!-- gedaechtnis:(anfang|ende) -->\n/g, "")
        : rules.replace(/<!-- gedaechtnis:anfang -->[\s\S]*?<!-- gedaechtnis:ende -->\n\n?/, "");
      text = text
        .replaceAll("{{vault}}", config.paths.vault)
        .replaceAll("{{projects}}", config.paths.projects)
        .replaceAll("{{memory}}", memory ?? "");
      writeFileSync(file, text, { mode: 0o600 });
    } else {
      // veraltete Anweisung „ln -s CLAUDE.md AGENTS.md“ aus älteren Fassungen ersetzen (nur genau diese Zeilen)
      try {
        const cur = readFileSync(file, "utf8");
        const next = migrateSharedRules(cur);
        if (next !== cur) {
          const tmp = `${file}.${process.pid}.tmp`;
          writeFileSync(tmp, next, { mode: 0o600 });
          renameSync(tmp, file);
        }
      } catch {
        // nicht lesbar: unverändert lassen
      }
    }
    return file;
  };

  // Automatisch angelegte Verknüpfung nur lokal von git ausnehmen (.git/info/exclude, nicht .gitignore):
  // So landet sie in keinem Commit und keiner Änderungsliste, und am Projekt selbst ändert sich nichts.
  const excludeFromGit = (cwd: string, name: string): void => {
    try {
      const gitOpts = { cwd, timeout: 5000, encoding: "utf8" as const, stdio: ["ignore", "pipe", "ignore"] as ["ignore", "pipe", "ignore"] };
      const top = execFileSync("git", ["rev-parse", "--show-toplevel"], gitOpts).trim();
      const file = resolve(cwd, execFileSync("git", ["rev-parse", "--git-path", "info/exclude"], gitOpts).trim());
      const rel = "/" + relative(top, join(cwd, name)).split(sep).join("/");
      const cur = existsSync(file) ? readFileSync(file, "utf8") : "";
      if (cur.split("\n").some((l) => l.trim() === rel)) return;
      mkdirSync(dirname(file), { recursive: true });
      const lead = cur && !cur.endsWith("\n") ? "\n" : "";
      appendFileSync(file, `${lead}# von AgentDeck angelegte Regeldatei (nur lokal)\n${rel}\n`);
    } catch {
      // kein git-Repo oder git fehlt: nichts zu tun
    }
  };

  // Projektregeln im Startordner (nur Wiki und Projekte): Fehlt die Anweisungsdatei des Werkzeugs, aber eine
  // der anderen ist da, liest das Werkzeug sie selbst (pi, Codex per config.toml, Antigravity GEMINI.md) oder
  // bekommt eine kleine Verweisdatei. Keine Verknüpfung: Windows kann sie über Samba nicht kopieren (Issue #3).
  const linkInstructionFile = (cwd: string, wanted: string | undefined, providerId: string): string | null => {
    if (!wanted || !setting<boolean>("ai.linkInstructionFiles")) return null;
    const under = (dir: string) => cwd === resolve(dir) || cwd.startsWith(resolve(dir) + "/");
    if (!under(config.paths.vault) && !under(config.paths.projects)) return null;
    try {
      const r = ensureInstructionFile(cwd, wanted, providerId, lang());
      if (r.action !== "pointer") return null;
      excludeFromGit(cwd, wanted);
      return t("{datei} mit Verweis auf {quelle} angelegt.", { datei: wanted, quelle: r.source });
    } catch (err) {
      return t("{datei} konnte nicht angelegt werden: {fehler}", { datei: wanted, fehler: (err as Error).message });
    }
  };

  // Stop-Hook „Wiki-Erinnerung“ (Skript liegt im Vault, läuft mit dem Node von AgentDeck).
  // Erkennungsmerkmal des eigenen Eintrags ist der Skriptname im Befehl.
  const REMINDER_MARK = "wiki-reminder.mjs";
  const reminderScript = () => join(config.paths.vault, ".claude", "scripts", REMINDER_MARK);
  type HookGroup = { matcher?: string; hooks?: { type?: string; command?: string; timeout?: number }[] };
  const withReminder = (hooksIn: unknown): Record<string, unknown> | null => {
    const hooks = typeof hooksIn === "object" && hooksIn !== null && !Array.isArray(hooksIn) ? { ...(hooksIn as Record<string, unknown>) } : {};
    const stop = Array.isArray(hooks.Stop) ? (hooks.Stop as HookGroup[]) : [];
    const ours = (g: HookGroup) => Array.isArray(g?.hooks) && g.hooks.some((h) => typeof h?.command === "string" && h.command.includes(REMINDER_MARK));
    const others = stop.filter((g) => !ours(g));
    const want = setting<boolean>("ai.wikiReminder") && existsSync(reminderScript());
    const next: HookGroup[] = want ? [...others, { hooks: [{ type: "command", command: `${quotePath(process.execPath)} ${quotePath(reminderScript())}`, timeout: 20 }] }] : others;
    if (JSON.stringify(next) === JSON.stringify(stop)) return null;
    if (next.length) hooks.Stop = next;
    else delete hooks.Stop;
    return hooks;
  };

  // Benachrichtigungen (Einstellung notify.enabled): Hooks melden „wartet“ (Notification) und „fertig“ (Stop)
  // über server/src/cli/notify.ts. Erkennungsmerkmal der eigenen Einträge ist der Skriptpfad im Befehl.
  const NOTIFY_MARK = "cli/notify.ts";
  const notifyScript = fileURLToPath(new URL("./cli/notify.ts", import.meta.url));
  const notifyCommand = (source: string) => `${quotePath(nodeBin())} ${quotePath(notifyScript)} ${source}`;
  const withNotify = (hooksIn: Record<string, unknown>): Record<string, unknown> | null => {
    const hooks = { ...hooksIn };
    // „fertig“ samt Sitzungs-ID braucht auch der automatische Profilwechsel
    const want = setting<boolean>("notify.enabled") || setting<string>("ai.autoSwitch") !== "off";
    let changed = false;
    for (const event of ["Notification", "Stop"]) {
      const list = Array.isArray(hooks[event]) ? (hooks[event] as HookGroup[]) : [];
      const ours = (g: HookGroup) => Array.isArray(g?.hooks) && g.hooks.some((h) => typeof h?.command === "string" && h.command.includes(NOTIFY_MARK));
      const others = list.filter((g) => !ours(g));
      const next: HookGroup[] = want ? [...others, { hooks: [{ type: "command", command: notifyCommand("claude"), timeout: 10 }] }] : others;
      if (JSON.stringify(next) === JSON.stringify(list)) continue;
      changed = true;
      if (next.length) hooks[event] = next;
      else delete hooks[event];
    }
    return changed ? hooks : null;
  };

  // Codex: notify-Programm in config.toml (nur oberste Ebene, nur wenn kein eigenes notify eingetragen ist)
  const applyCodexNotify = (configDir: string) => {
    const file = join(configDir, "config.toml");
    let text = "";
    try {
      text = readFileSync(file, "utf8");
    } catch {
      text = "";
    }
    const lines = text.split("\n");
    const firstTable = lines.findIndex((l) => /^\s*\[/.test(l));
    const top = firstTable < 0 ? lines.length : firstTable;
    const idx = lines.slice(0, top).findIndex((l) => /^\s*notify\s*=/.test(l));
    const ours = idx >= 0 && lines[idx]!.includes(NOTIFY_MARK);
    const want = setting<boolean>("notify.enabled") || setting<string>("ai.autoSwitch") !== "off";
    const line = `notify = ${JSON.stringify([nodeBin(), notifyScript, "codex"])}`;
    let next = lines;
    if (want && idx < 0) next = [`# Von AgentDeck: Benachrichtigung, wenn Codex fertig ist`, line, ...lines];
    else if (want && ours && lines[idx] !== line) next = lines.map((l, i) => (i === idx ? line : l));
    else if (!want && ours) next = lines.filter((_, i) => i !== idx && !(i === idx - 1 && lines[i]!.startsWith("# Von AgentDeck")));
    else return;
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, next.join("\n"), { mode: 0o600 });
    renameSync(tmp, file);
  };

  // Codex: Projektregeln auch aus CLAUDE.md/GEMINI.md lesen, wenn ein Ordner kein AGENTS.md hat
  // (project_doc_fallback_filenames, oberste Ebene der config.toml; ein eigener Eintrag bleibt unberührt).
  // Ersetzt die frühere Verknüpfung AGENTS.md → CLAUDE.md im Projekt (Issue #3).
  const CODEX_FALLBACK_LINE = `project_doc_fallback_filenames = ${JSON.stringify(CODEX_READS_ALSO)}`;
  const CODEX_FALLBACK_NOTE = "# Von AgentDeck: Projektregeln aus CLAUDE.md, wenn kein AGENTS.md da ist";
  const applyCodexRulesFallback = (configDir: string) => {
    const file = join(configDir, "config.toml");
    let text = "";
    try {
      text = readFileSync(file, "utf8");
    } catch {
      text = "";
    }
    const lines = text.split("\n");
    const firstTable = lines.findIndex((l) => /^\s*\[/.test(l));
    const top = firstTable < 0 ? lines.length : firstTable;
    const idx = lines.slice(0, top).findIndex((l) => /^\s*project_doc_fallback_filenames\s*=/.test(l));
    const ours = idx >= 0 && lines[idx]!.trim() === CODEX_FALLBACK_LINE;
    const want = setting<boolean>("ai.linkInstructionFiles");
    let next: string[];
    if (want && idx < 0) next = [CODEX_FALLBACK_NOTE, CODEX_FALLBACK_LINE, ...lines];
    else if (!want && ours) next = lines.filter((_, i) => i !== idx && !(i === idx - 1 && lines[i] === CODEX_FALLBACK_NOTE));
    else return;
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, next.join("\n"), { mode: 0o600 });
    renameSync(tmp, file);
  };

  // Statuszeile „Kontingente“: Claude Code übergibt der Statuszeile rate_limits (5h/7d). AgentDeck trägt sein
  // Skript ein, das die Werte in <Profil>/agentdeck-usage.json merkt und die bisherige Statuszeile des Profils
  // unverändert anzeigt (gesichert in <Profil>/agentdeck-statusline.json). Abschalten stellt sie wieder her.
  const STATUSLINE_MARK = "agentdeck-statusline.mjs";
  const statuslineScript = fileURLToPath(new URL("../../shared/defaults/statusline/agentdeck-statusline.mjs", import.meta.url));
  const agyStatuslineScript = fileURLToPath(new URL(`../../shared/defaults/statusline/${AGY_STATUSLINE_MARK}`, import.meta.url));
  type StatusLine = { type?: string; command?: string; padding?: number };
  const wantedStatusLine = (configDir: string, current: unknown): { change: boolean; value: StatusLine | undefined } => {
    const sl = typeof current === "object" && current !== null && !Array.isArray(current) ? (current as StatusLine) : undefined;
    const ours = typeof sl?.command === "string" && sl.command.includes(STATUSLINE_MARK);
    const sidecar = join(configDir, "agentdeck-statusline.json");
    if (setting<boolean>("usage.claudeStatusline")) {
      if (!ours) {
        const tmp = `${sidecar}.${process.pid}.tmp`;
        writeFileSync(tmp, JSON.stringify({ original: sl ?? null }, null, 2) + "\n", { mode: 0o600 });
        renameSync(tmp, sidecar);
      }
      const value: StatusLine = { ...(ours ? sl : {}), type: "command", command: `${quotePath(nodeBin())} ${quotePath(statuslineScript)} ${quotePath(configDir)}` };
      if (!ours && sl?.padding !== undefined) value.padding = sl.padding;
      return { change: JSON.stringify(value) !== JSON.stringify(sl), value };
    }
    if (!ours) return { change: false, value: sl };
    let original: StatusLine | undefined;
    try {
      original = (JSON.parse(readFileSync(sidecar, "utf8")) as { original?: StatusLine | null }).original ?? undefined;
    } catch {
      original = undefined;
    }
    return { change: true, value: original };
  };

  // Von AgentDeck verwaltete Werte in settings.json des Profils eintragen:
  // Update-Kanal (ai.claudeChannel), gemeinsames Gedächtnis (ai.sharedMemory / ai.claudeMemoryDir)
  // und Stop-Hook „Wiki-Erinnerung“ (ai.wikiReminder).
  // Andere Einträge der Datei bleiben unverändert; eine unlesbare Datei wird nicht angefasst.
  const applyClaudeSettings = (configDir: string) => {
    const file = join(configDir, "settings.json");
    let data: Record<string, unknown> = {};
    if (existsSync(file)) {
      try {
        const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return;
        data = parsed as Record<string, unknown>;
      } catch {
        return;
      }
    }
    const wanted: Record<string, unknown> = { autoUpdatesChannel: setting<string>("ai.claudeChannel") };
    const memoryDir = sharedMemoryDir();
    if (memoryDir && ensureMemory(memoryDir)) wanted.autoMemoryDirectory = memoryDir;
    const base = withReminder(data.hooks);
    const current = (base ?? (typeof data.hooks === "object" && data.hooks !== null && !Array.isArray(data.hooks) ? (data.hooks as Record<string, unknown>) : {})) as Record<string, unknown>;
    const hooks = withNotify(current) ?? base;
    if (hooks) wanted.hooks = Object.keys(hooks).length ? hooks : undefined;
    const sl = wantedStatusLine(configDir, data.statusLine);
    if (sl.change) wanted.statusLine = sl.value;
    if (Object.entries(wanted).every(([k, v]) => data[k] === v)) return;
    Object.assign(data, wanted);
    if (data.hooks === undefined) delete data.hooks;
    if (data.statusLine === undefined) delete data.statusLine;
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
    renameSync(tmp, file);
  };

  // Verknüpft die gemeinsame Regeldatei als Anweisungsdatei des Anbieters im Profil-Ordner.
  // Eine eigene Datei des Profils wird nie überschrieben.
  const linkRules = (configDir: string, instructionsFile: string | undefined): string | null => {
    if (!instructionsFile) return null;
    const target = ensureRulesFile();
    const link = join(configDir, instructionsFile);
    try {
      const st = lstatSync(link);
      if (st.isSymbolicLink() && readlinkSync(link) === target) return null;
      return t("Im Profil liegt eine eigene {datei}; die gemeinsamen Regeln sind dort nicht verknüpft.", { datei: instructionsFile });
    } catch {
      mkdirSync(configDir, { recursive: true, mode: 0o700 });
      symlinkSync(target, link);
      return null;
    }
  };

  // ---------- Anbieter ----------
  app.get("/api/ai/providers", async () => {
    const warnings: string[] = [];
    const providers = ai.providers(warnings).map((p) => ({
      ...ai.localizeProvider(p),
      installed: findCommand(p.command) !== null,
      installable: INSTALLABLE.has(p.id),
    }));
    return { providers, warnings, job: currentJob() };
  });

  app.put("/api/ai/providers", async (req, reply) => {
    try {
      ai.setProviders((req.body as { providers?: unknown })?.providers);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Nachinstallieren als Benutzer deck (ohne Root), nur geprüfte Wege
  app.post<{ Params: { id: string } }>("/api/ai/providers/:id/install", async (req, reply) => {
    const action = (req.body as { action?: unknown })?.action === "uninstall" ? "uninstall" : "install";
    try {
      const running = terminals.allRows().some((r) => r.provider_id === req.params.id && r.ended_at === null);
      if (action === "uninstall" && running) throw new AiStoreError(t("Es laufen noch Sitzungen mit diesem Anbieter."));
      startJob(req.params.id, action, setting<"stable" | "latest">("ai.claudeChannel"), deps.onInstallChange);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get("/api/ai/install-job", async () => ({ job: currentJob() }));

  // ---------- Profile ----------
  app.get("/api/ai/profiles", async () => {
    const warnings: string[] = [];
    return { profiles: ai.profiles(warnings), warnings, profilesRoot: profilesRoot() };
  });

  app.put("/api/ai/profiles", async (req, reply) => {
    try {
      // Config-Ordner muss im Home des App-Benutzers liegen – vor dem Speichern prüfen. Früher wurde erst
      // gespeichert und bei Fehler das Profil gelöscht: Ein bestehendes Profil war danach ganz weg.
      const p = ai.saveProfile((req.body as { profile?: unknown })?.profile, (x) => {
        if (!resolve(x.configDir).startsWith(`${home}/`)) throw new AiStoreError(t("Der Config-Ordner muss unter {home} liegen.", { home }));
      });
      const dir = resolve(p.configDir);
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const warning = linkRules(dir, ai.provider(p.providerId)?.instructionsFile);
      return { ok: true, warnings: warning ? [warning] : [] };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.delete<{ Params: { id: string }; Querystring: { configDir?: string; key?: string } }>("/api/ai/profiles/:id", async (req, reply) => {
    try {
      const running = terminals.allRows().filter((r) => r.profile_id === req.params.id && r.ended_at === null);
      if (running.length) throw new AiStoreError(t("Das Profil hat noch laufende Sitzungen."));
      const p = ai.deleteProfile(req.params.id);
      if (p && req.query.key === "1") ai.deleteApiKey(p.id);
      if (p && req.query.configDir === "1") {
        const dir = resolve(p.configDir);
        // nur innerhalb des Profil-Stammordners löschen
        if (dir.startsWith(`${resolve(profilesRoot())}/`)) rmSync(dir, { recursive: true, force: true });
        else throw new AiStoreError(t("Config-Ordner {ordner} liegt außerhalb von {stamm} und wurde nicht gelöscht.", { ordner: dir, stamm: profilesRoot() }));
      }
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.put<{ Params: { id: string } }>("/api/ai/profiles/:id/key", async (req, reply) => {
    try {
      if (!ai.profile(req.params.id)) throw new AiStoreError(t("Profil nicht gefunden."));
      const key = (req.body as { key?: unknown })?.key;
      if (typeof key !== "string") throw new AiStoreError(t("Schlüssel fehlt."));
      ai.setApiKey(req.params.id, key);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.delete<{ Params: { id: string } }>("/api/ai/profiles/:id/key", async (req, reply) => {
    try {
      ai.deleteApiKey(req.params.id);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Modell-Datei eines Profils (z. B. models.json bei pi) ----------
  // Die Profil-Ordner sind im Explorer gesperrt (Anmeldedaten); bearbeitet wird nur diese eine Datei.
  const modelsTarget = (id: string) => {
    const profile = ai.profile(id);
    if (!profile) throw new AiStoreError(t("Profil nicht gefunden."));
    const provider = ai.provider(profile.providerId);
    if (!provider?.modelsFile) throw new AiStoreError(provider ? t("{anbieter} hat keine Modell-Datei.", { anbieter: provider.name }) : t("Dieser Anbieter hat keine Modell-Datei."));
    return { configDir: resolve(profile.configDir), file: provider.modelsFile, providerId: provider.id };
  };

  app.get<{ Params: { id: string } }>("/api/ai/profiles/:id/models", async (req, reply) => {
    try {
      const mt = modelsTarget(req.params.id);
      return readModelsFile(mt.configDir, mt.file, mt.providerId);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.put<{ Params: { id: string } }>("/api/ai/profiles/:id/models", async (req, reply) => {
    try {
      const mt = modelsTarget(req.params.id);
      const content = (req.body as { content?: unknown })?.content;
      if (typeof content !== "string") throw new AiStoreError(t("Inhalt fehlt."));
      mkdirSync(mt.configDir, { recursive: true, mode: 0o700 });
      return { ok: true, path: writeModelsFile(mt.configDir, mt.file, content) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Assistent "Modelle": Modellliste eines Servers von der VM aus abfragen (dort läuft auch die KI).
  // Schlüssel wahlweise aus dem Profil (bleibt auf dem Server) oder direkt eingegeben.
  app.post("/api/ai/probe-models", async (req, reply) => {
    try {
      const b = (req.body ?? {}) as { profileId?: unknown; baseUrl?: unknown; apiKey?: unknown; useProfileKey?: unknown };
      if (typeof b.baseUrl !== "string") throw new AiStoreError(t("Adresse fehlt."));
      let key: string | null = null;
      if (b.useProfileKey === true) {
        if (typeof b.profileId !== "string" || !ai.profile(b.profileId)) throw new AiStoreError(t("Profil nicht gefunden."));
        key = ai.apiKey(b.profileId);
        if (!key) throw new AiStoreError(t("Für dieses Profil ist kein API-Schlüssel gespeichert (Profil bearbeiten → Anmeldeart „API-Schlüssel“)."));
        // Der gespeicherte Schlüssel verlässt den Server nur an Adressen aus der gespeicherten Modell-Datei,
        // nicht an eine beliebige Adresse aus der Anfrage
        const mt = modelsTarget(b.profileId);
        if (!baseUrlsIn(readModelsFile(mt.configDir, mt.file, mt.providerId).content).has(normBaseUrl(b.baseUrl))) {
          throw new AiStoreError(t("Den gespeicherten API-Schlüssel schickt AgentDeck nur an Adressen aus der gespeicherten Modell-Datei. Bitte zuerst speichern, dann Modelle abfragen."));
        }
      } else if (typeof b.apiKey === "string" && b.apiKey.trim() && b.apiKey.length <= 500) {
        key = b.apiKey.trim();
      }
      return await probeModels(b.baseUrl.trim(), key);
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Kontingente aller Profile (Panel „Kontingente“) ----------
  app.get<{ Querystring: { refresh?: string } }>("/api/ai/usage", async (req) => {
    const providers = ai.providers();
    const profiles = ai.profiles().map((p) => ({
      id: p.id,
      name: p.name,
      providerId: p.providerId,
      configDir: resolve(p.configDir),
      modelsFile: providers.find((x) => x.id === p.providerId)?.modelsFile,
      ...(providers.find((x) => x.id === p.providerId)?.profileHome ? { home: profileHome(p) } : {}),
    }));
    const entries = await collectUsage({ profiles, providers, agyBin: findCommand("agy"), refresh: req.query.refresh === "1" });
    return { entries, generatedAt: Date.now() };
  });

  // ---------- Gemeinsame Regeln aller Profile ----------
  app.get("/api/ai/shared-rules", async () => {
    const file = ensureRulesFile();
    return { path: file, content: readFileSync(file, "utf8") };
  });

  app.put("/api/ai/shared-rules", async (req, reply) => {
    const content = (req.body as { content?: unknown })?.content;
    if (typeof content !== "string" || content.length > 200_000) return reply.code(400).send({ error: t("Ungültiger Inhalt.") });
    const file = ensureRulesFile();
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, content, { mode: 0o600 });
    renameSync(tmp, file);
    // in allen Profilen verknüpfen (vorhandene eigene Dateien bleiben)
    const warnings: string[] = [];
    for (const p of ai.profiles()) {
      const w = linkRules(resolve(p.configDir), ai.provider(p.providerId)?.instructionsFile);
      if (w) warnings.push(`${p.name}: ${w}`);
    }
    return { ok: true, warnings };
  });

  // Ordnervorschläge: Projektordner und seine Unterordner, dazu der Vault
  app.get("/api/ai/folders", async () => {
    const out: string[] = [];
    const projects = config.paths.projects;
    if (existsSync(config.paths.vault)) out.push(config.paths.vault);
    if (existsSync(projects)) {
      out.push(projects);
      for (const e of readdirSync(projects, { withFileTypes: true })) {
        if (e.isDirectory() && !e.name.startsWith(".")) out.push(join(projects, e.name));
      }
    }
    const preferred = setting<string>("ai.defaultCwd") === "projects" || !existsSync(config.paths.vault) ? projects : config.paths.vault;
    return { folders: out, vault: config.paths.vault, vaultExists: existsSync(config.paths.vault), defaultCwd: preferred };
  });

  // ---------- KI-Sitzung starten ----------
  // resume: Gespräch (Sitzungs-ID des Werkzeugs) fortsetzen, z. B. nach einem Profilwechsel
  const startAi = async (opts: { profileId: string; cwd?: string; includeWiki?: boolean; wiki?: boolean; backup?: boolean; cols?: number; rows?: number; resume?: string; fork?: string; prompt?: string; freshCopy?: boolean }) => {
    const profile = ai.profile(opts.profileId);
    if (!profile) throw new AiStoreError(t("Profil nicht gefunden."));
    const provider = ai.provider(profile.providerId);
    if (!provider) throw new AiStoreError(t("Anbieter des Profils nicht gefunden."));
    if (!provider.enabled) throw new AiStoreError(t("Anbieter {anbieter} ist deaktiviert.", { anbieter: provider.name }));
    if (!findCommand(provider.command)) {
      throw new AiStoreError(`${t("Befehl „{befehl}“ nicht gefunden.", { befehl: provider.command })} ${provider.installHint ?? ""}`.trim());
    }
    const warnings: string[] = [];
    const vault = config.paths.vault;
    const fallback = setting<string>("ai.defaultCwd") === "projects" ? config.paths.projects : vault;
    let cwd = opts.wiki ? vault : opts.cwd || profile.defaultCwd || fallback;
    if ((opts.wiki || opts.includeWiki) && !existsSync(vault)) throw new AiStoreError(t("Der Vault {vault} existiert noch nicht.", { vault }));
    cwd = terminals.resolveCwd(cwd);

    const args = [...(provider.args ?? [])];
    if (opts.fork) {
      if (!provider.forkArgs) throw new AiStoreError(t("{anbieter} kann ein Gespräch nicht abzweigen.", { anbieter: provider.name }));
      if (!/^[0-9a-fA-F-]{8,64}$/.test(opts.fork)) throw new AiStoreError(t("Ungültige Sitzungs-ID."));
      args.unshift(...provider.forkArgs.map((a) => a.replaceAll("{id}", opts.fork!)));
    } else if (opts.resume) {
      if (!provider.resumeArgs) throw new AiStoreError(t("{anbieter} kann ein Gespräch nicht fortsetzen.", { anbieter: provider.name }));
      if (!/^[0-9a-fA-F-]{8,64}$/.test(opts.resume)) throw new AiStoreError(t("Ungültige Sitzungs-ID."));
      // vor allen anderen Argumenten (bei Codex ein Unterbefehl)
      args.unshift(...provider.resumeArgs.map((a) => a.replaceAll("{id}", opts.resume!)));
    }
    // Im Docker-Container ist der Container die Sandbox (bubblewrap bräuchte gelockerte Sicherheitsoptionen)
    if (process.env.AGENTDECK_CONTAINER === "1" && provider.containerArgs) args.push(...provider.containerArgs);
    const noDirs = !!provider.resumeWithoutDirs && !!(opts.resume || opts.fork);
    let includeWiki = false;
    // Startordner liegt schon im Wiki: nicht noch einmal einbinden (pi läse die Wiki-Regeln sonst doppelt)
    const inVault = cwd === resolve(vault) || cwd.startsWith(`${resolve(vault)}/`);
    if (!opts.wiki && opts.includeWiki && !inVault) {
      if (provider.addDirArg) {
        if (!noDirs) args.push(provider.addDirArg, vault);
        includeWiki = true;
      } else if (provider.contextArg) {
        // Kein Zusatzordner (z. B. pi, das ohnehin überall lesen und schreiben darf): Hinweis auf das
        // Wiki und dessen Regeldatei als zusätzliche Anweisungen (Datei wird als Inhalt übernommen)
        const rules = [provider.instructionsFile, "CLAUDE.md"]
          .filter((f): f is string => !!f)
          .map((f) => join(vault, f))
          .find((f) => existsSync(f));
        args.push(
          provider.contextArg,
          `Zusätzlich eingebunden: das Wiki im Ordner ${vault}. Du darfst dort lesen und schreiben. Für Arbeiten im Wiki gelten dessen Regeln${rules ? " (folgen unten, aus " + rules + ")" : ""}.`,
        );
        if (rules) args.push(provider.contextArg, rules);
        includeWiki = true;
      } else {
        warnings.push(t("{anbieter} kennt keinen Zusatzordner (addDirArg). Das Wiki wurde nicht eingebunden.", { anbieter: provider.name }));
      }
    }

    // Gemeinsames Gedächtnis: Claude bekommt es per autoMemoryDirectory (applyClaudeSettings), andere
    // Werkzeuge lesen es laut gemeinsamen Regeln selbst und dürfen dort schreiben (Zusatzordner).
    const memoryDir = sharedMemoryDir();
    if (memoryDir && !ensureMemory(memoryDir)) warnings.push(t("Ordner für das gemeinsame Gedächtnis fehlt: {pfad}", { pfad: dirname(memoryDir) }));
    else if (memoryDir) {
      const covered = [cwd, ...(includeWiki ? [vault] : [])].some((d) => memoryDir === resolve(d) || memoryDir.startsWith(resolve(d) + "/"));
      if (provider.id !== "claude" && provider.addDirArg && !covered && !noDirs) args.push(provider.addDirArg, memoryDir);
    }
    const linkNote = linkInstructionFile(resolve(cwd), provider.instructionsFile, provider.id);
    if (linkNote) warnings.push(linkNote);

    // Erste Nachricht (Übergabe) ganz am Ende, hinter allen Optionen; den Text hängt der Terminal-Manager an
    if (opts.prompt) {
      if (!provider.promptArgs) throw new AiStoreError(t("{anbieter} nimmt beim Start keine Nachricht an.", { anbieter: provider.name }));
      args.push(...provider.promptArgs);
    }

    const env: Record<string, string> = {};
    const configDir = resolve(profile.configDir);
    mkdirSync(configDir, { recursive: true, mode: 0o700 });
    const rulesWarning = linkRules(configDir, provider.instructionsFile);
    if (rulesWarning) warnings.push(rulesWarning);
    if (provider.id === "claude") {
      // Klassische Darstellung statt Vollbild: Der Verlauf landet in tmux, Markieren und Kopieren
      // reichen über den sichtbaren Bereich hinaus. Im Vollbild fängt Claude Code die Maus ab und
      // kopiert nur, was gerade auf dem Bildschirm steht (wie bei Codex, siehe --no-alt-screen).
      env.CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN = "1";
      // Gespräch eines anderen Kontos (Profilwechsel, gemeinsamer Verlauf): ohne die Frage „This session belongs
      // to another account“ mit dem Konto dieses Profils fortsetzen (geprüft mit Claude Code 2.1.352, interaktiv)
      if (setting<boolean>("ai.claudeSkipAccountDialog")) env.CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG = "1";
      applyClaudeSettings(configDir);
      // Freigaben (Auto-Modus) aus Einstellungen → KI-Sitzungen → Freigaben; ohne Einrichtung bleibt die Datei unberührt
      const am = deps.autoMode.apply(profile.id, configDir);
      if (am.error) warnings.push(t("Freigaben (Auto-Modus) nicht übernommen: {fehler}", { fehler: am.error }));
    }
    // Eigenes Home des Profils (Antigravity): vor allem anderen, was dort liest oder schreibt
    const ownHome = provider.profileHome ? profileHome(profile, warnings) : null;
    // Antigravity ohne Anmeldung: Die Anmeldung im Begrüßungsbildschirm einer Sitzung schickt Google zurück an
    // localhost auf diesem Server, das erreicht der Browser am PC nie. Darum über „Anmelden“ (Link + Code).
    if (ownHome && provider.id === "antigravity" && profile.auth === "login" && !existsSync(join(ownHome, ".gemini", "antigravity-cli", "antigravity-oauth-token-unified"))) {
      throw new AiStoreError(
        t("Das Profil „{profil}“ ist bei Google noch nicht angemeldet. Bitte zuerst unter Profile beim Profil auf „Anmelden“ klicken: Link im Browser öffnen, mit dem gewünschten Google-Konto anmelden und den angezeigten Code ins Terminal einfügen.", { profil: profile.name }),
      );
    }
    // Gemeinsamer Sitzungsverlauf aller Profile des Anbieters (Claude: projects, Codex: sessions, Antigravity:
    // .gemini/antigravity-cli/conversations im Profil-Home), vor dem Start, solange das Werkzeug dort nicht läuft.
    // Voraussetzung für Fortsetzen mit einem anderen Konto.
    if (provider.sessionsDir && (provider.configDirEnv || ownHome) && setting<boolean>("ai.sharedSessions")) {
      try {
        if (provider.id === "codex") seedCodexUsage(configDir);
        const shared = ownHome
          ? await shareSessions(ownHome, join(profilesRoot(), `${provider.id}-sitzungen`), {
              link: provider.sessionsDir,
              // agy läuft als Programm „antigravity“; ältere Sitzungen liefen noch mit dem echten Home
              inUse: () => commandInUse([provider.command, ...(provider.id === "antigravity" ? ["antigravity"] : [])]),
            })
          : await shareSessions(configDir, join(profilesRoot(), `${provider.id}-sitzungen`), {
              link: provider.sessionsDir,
              envName: provider.configDirEnv,
              ...(provider.id === "codex" ? { inUse: () => codexInUse(configDir) } : {}),
            });
        if (shared.warning) warnings.push(shared.warning);
      } catch (err) {
        warnings.push(t("Gemeinsamer Sitzungsverlauf nicht eingerichtet: {fehler}", { fehler: (err as Error).message }));
      }
    }
    if (provider.id === "codex") {
      try {
        applyCodexNotify(configDir);
      } catch (err) {
        warnings.push(t("Codex: Benachrichtigung nicht eingerichtet ({fehler}).", { fehler: (err as Error).message }));
      }
      try {
        applyCodexRulesFallback(configDir);
      } catch (err) {
        warnings.push(t("Codex: Projektregeln aus CLAUDE.md nicht eingerichtet ({fehler}).", { fehler: (err as Error).message }));
      }
    }
    if (provider.id === "pi") {
      // normaler Terminalmodus statt Vollbild (Markieren/Kopieren/Verlauf in tmux)
      const w = applyPiSettings(configDir);
      if (w) warnings.push(w);
      // Freigabe vor Befehlen und Dateiänderungen (Erweiterung agentdeck-freigabe) und deren Sprache
      env.AGENTDECK_PI_APPROVAL = setting<string>("ai.piApproval");
      env.AGENTDECK_LANG = lang();
    }
    if (provider.id === "antigravity") {
      // normaler Terminalmodus, Statuszeile, gemeinsame Regeln als ~/.gemini/GEMINI.md, kein Selbst-Update
      warnings.push(...applyAgySettings(ensureRulesFile(), ownHome ?? home, `${quotePath(nodeBin())} ${quotePath(agyStatuslineScript)}`));
      env.AGENTDECK_LANG = lang(); // Wochentage der Statuszeile
      env.AGY_CLI_DISABLE_AUTO_UPDATE = "true";
    }
    if (provider.configDirEnv) env[provider.configDirEnv] = configDir;
    else if (ownHome) env.HOME = ownHome;
    else if (provider.homeFallback) env.HOME = configDir;
    else warnings.push(t("{anbieter} hat keine Config-Variable; alle Profile teilen sich dessen Standardordner.", { anbieter: provider.name }));

    const secretEnv: Record<string, string> = {};
    if (profile.auth === "apikey") {
      if (!provider.apiKeyEnv) throw new AiStoreError(t("{anbieter} unterstützt keine API-Schlüssel per Variable.", { anbieter: provider.name }));
      const key = ai.apiKey(profile.id);
      if (!key) throw new AiStoreError(t("Für dieses Profil ist kein API-Schlüssel hinterlegt."));
      secretEnv[provider.apiKeyEnv] = key;
    }

    // Projekt-Ebene (.agentdeck.json) vor global
    const projectLayer = await deps.projects.layerFor(cwd);
    // im Vault übernimmt die Vorab-Sicherung offene Änderungen, dort keine Warnung
    const vaultBackup = cwd === resolve(vault) && (opts.backup ?? setting<boolean>("wiki.backupBeforeSession"));
    if (!vaultBackup && !opts.freshCopy && resolveSetting("ai.warnGitDirty", { global: store.getGlobalSettings(), project: projectLayer }).value) {
      const dirty = await gitDirtyCount(cwd);
      if (dirty) warnings.push(tn(dirty, "Im Projekt gibt es eine nicht eingecheckte Änderung. Es wurde nichts committet.", "Im Projekt gibt es {n} nicht eingecheckte Änderungen. Es wurde nichts committet."));
    }

    // Sitzung mit Wiki-Zugriff: Vorab-Sicherung des Vaults und Startzustand merken
    const wikiAccess = includeWiki || cwd === resolve(vault) || cwd.startsWith(`${resolve(vault)}/`);
    let snapshot: WikiSnapshot | null = null;
    if (wikiAccess && (await deps.vaultGit.isRepo())) {
      let backup: string | null = null;
      if (opts.backup ?? setting<boolean>("wiki.backupBeforeSession")) {
        const b = await deps.vaultGit.backup(new Date(), setting<string[]>("wiki.autoFiles"));
        backup = b?.commit ?? null;
        // still, wenn nur automatisch gepflegte Dateien (z. B. sessions.md) geändert waren
        if (b?.manual) warnings.push(t("Ungesicherte Änderungen im Wiki wurden als Commit „Manuelle Änderung“ gesichert ({commit}).", { commit: b.commit.slice(0, 7) }));
      }
      const head = await deps.vaultGit.head();
      if (head) snapshot = { base: head, startedAt: Date.now(), backup, accepted: {} };
    }

    // Über eine Login-Shell starten (PATH, ~/.profile); Argumente bleiben getrennt ($@)
    const shell = setting<string>("terminal.shell") || "/bin/bash";
    const copy = copyAt(cwd);
    const folderName = cwd === vault ? "Wiki" : copy ? `${copy.project} ⑂ ${copy.name}` : cwd.split("/").filter(Boolean).pop() ?? "/";
    const id = await terminals.create({
      kind: "ai",
      title: `${provider.name} · ${profile.name} · ${folderName}`,
      cwd,
      command: [shell, "-lc", 'exec "$@"', "agentdeck", provider.command, ...args],
      env,
      secretEnv,
      profileId: profile.id,
      providerId: provider.id,
      includeWiki,
      ...(opts.prompt ? { prompt: opts.prompt } : {}),
      ...(opts.cols ? { cols: opts.cols } : {}),
      ...(opts.rows ? { rows: opts.rows } : {}),
    });
    if (snapshot) deps.vaultGit.saveSnapshot(id, snapshot);
    return { id, warnings };
  };

  app.post("/api/ai/sessions", async (req, reply): Promise<NewAiSessionResponse | undefined> => {
    const body = NewAiSessionRequest.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: t("Ungültige Angaben.") });
    try {
      const { worktree, ...opts } = body.data;
      if (!worktree || opts.wiki) return await startAi(opts);
      const cwd = opts.cwd || ai.profile(opts.profileId)?.defaultCwd;
      if (!cwd) throw new WorktreeError(t("Eine Arbeitskopie gibt es nur für Projekte im Projektordner."));
      return await inNewCopy(cwd, worktree, (dir) => startAi({ ...opts, cwd: dir, freshCopy: true }));
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Neue Arbeitskopie anlegen und dort starten; startet die Sitzung nicht, verschwindet die Kopie wieder.
  // Liegt cwd in einem Unterordner des Projekts, startet die Sitzung im selben Unterordner der Kopie.
  const inNewCopy = async (cwd: string, opts: WorktreeOption, start: (dir: string) => Promise<NewAiSessionResponse>): Promise<NewAiSessionResponse> => {
    const real = terminals.resolveCwd(cwd);
    const at = locate(projectsRoot(), real);
    if (!at) throw new WorktreeError(t("Eine Arbeitskopie gibt es nur für Projekte im Projektordner."));
    const top = at.copy ? join(copiesDir(projectsRoot(), at.project), at.copy) : join(projectsRoot(), at.project);
    const copy = await deps.projects.worktrees.create(at.project, { from: top, name: opts.name, carry: opts.carry });
    try {
      const sub = join(copy.path, relative(top, real));
      const res = await start(existsSync(sub) ? sub : copy.path);
      return { id: res.id, warnings: [...copy.warnings, ...res.warnings] };
    } catch (err) {
      await deps.projects.worktrees.remove(at.project, copy.name, true).catch((e: Error) => app.log.warn({ error: e.message }, "Arbeitskopie nach Fehlstart nicht entfernt"));
      throw err;
    }
  };

  // Ordner im Startdialog: Ist dort eine Arbeitskopie möglich, und wie ist sie voreingestellt?
  app.get<{ Querystring: { cwd?: string } }>("/api/ai/folder-info", async (req): Promise<FolderInfo> => {
    const none: FolderInfo = { project: null, copy: null, canCopy: false, changes: 0, copyByDefault: false };
    let real: string;
    try {
      real = terminals.resolveCwd(String(req.query.cwd ?? ""));
    } catch {
      return none; // halb getippter Pfad
    }
    const at = locate(projectsRoot(), real);
    if (!at) return none;
    const canCopy = (await deps.projects.worktrees.repoDir(at.project)) !== null;
    const project = await deps.projects.layerFor(real);
    return {
      project: at.project,
      copy: at.copy,
      canCopy,
      changes: canCopy ? ((await gitDirtyCount(real)) ?? 0) : 0,
      copyByDefault: resolveSetting("ai.worktreeDefault", { global: store.getGlobalSettings(), project }).value === true,
    };
  });

  // Anmeldung eines Profils in eigenem Terminal (z. B. codex login --device-auth):
  // gleiche Config-Variable wie die Sitzungen, ohne Wiki, Projekt und Schlüssel.
  app.post<{ Params: { id: string } }>("/api/ai/profiles/:id/login", async (req, reply): Promise<NewAiSessionResponse | undefined> => {
    try {
      const profile = ai.profile(req.params.id);
      if (!profile) throw new AiStoreError(t("Profil nicht gefunden."));
      const provider = ai.provider(profile.providerId);
      if (!provider) throw new AiStoreError(t("Anbieter des Profils nicht gefunden."));
      if (!provider.enabled) throw new AiStoreError(t("Anbieter {anbieter} ist deaktiviert.", { anbieter: provider.name }));
      if (profile.auth !== "login") throw new AiStoreError(t("Dieses Profil nutzt einen API-Schlüssel, eine Anmeldung ist nicht nötig."));
      if (!provider.loginArgs) throw new AiStoreError(`${t("{anbieter} hat keinen eigenen Anmeldebefehl.", { anbieter: provider.name })} ${provider.loginHint ?? ""}`.trim());
      if (!findCommand(provider.command)) {
        throw new AiStoreError(`${t("Befehl „{befehl}“ nicht gefunden.", { befehl: provider.command })} ${provider.installHint ?? ""}`.trim());
      }
      const configDir = resolve(profile.configDir);
      mkdirSync(configDir, { recursive: true, mode: 0o700 });
      const env: Record<string, string> = {};
      const warnings: string[] = [];
      if (provider.configDirEnv) env[provider.configDirEnv] = configDir;
      else if (provider.profileHome) env.HOME = profileHome(profile, warnings);
      else if (provider.homeFallback) env.HOME = configDir;
      else warnings.push(t("{anbieter} hat keine Config-Variable; die Anmeldung gilt für alle Profile dieses Anbieters.", { anbieter: provider.name }));
      if (provider.id === "antigravity") env.AGY_CLI_DISABLE_AUTO_UPDATE = "true";
      const shell = setting<string>("terminal.shell") || "/bin/bash";
      const id = await terminals.create({
        kind: "ai",
        title: t("{anbieter} · {profil} · Anmeldung", { anbieter: provider.name, profil: profile.name }),
        cwd: configDir,
        // Fenster bleibt nach dem Ende offen: Ergebnis bzw. Fehlermeldung des Werkzeugs bleibt lesbar
        command: [shell, "-lc", loginWrapper(), "agentdeck", provider.command, ...provider.loginArgs],
        env,
        secretEnv: {},
        profileId: profile.id,
        providerId: provider.id,
        includeWiki: false,
      });
      return { id, warnings };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Beendete KI-Sitzung mit gleichem Profil und Ordner neu starten
  app.post<{ Params: { id: string } }>("/api/ai/sessions/:id/restart", async (req, reply) => {
    try {
      const r = terminals.getRow(req.params.id);
      if (!r || r.kind !== "ai" || !r.profile_id) throw new TerminalError(t("Keine KI-Sitzung."));
      if (r.ended_at === null) throw new TerminalError(t("Die Sitzung läuft noch."));
      // KI-Sitzungen auf SSH-Hosts gibt es nicht mehr (Entscheidung 2026-11-20)
      if (r.host) throw new TerminalError(t("KI-Sitzungen laufen nur auf der VM. Auf SSH-Hosts gibt es nur Shells."));
      const wiki = resolve(r.cwd) === resolve(config.paths.vault);
      const res = await startAi({ profileId: r.profile_id, cwd: r.cwd, includeWiki: r.include_wiki === 1, wiki });
      terminals.forget(r.id);
      return res;
    } catch (err) {
      return fail(reply, err);
    }
  });

  // ---------- Profilwechsel bei knappem Kontingent ----------
  const usageOf = (providerId: string, configDir: string) => (providerId === "claude" ? claudeUsage(configDir).windows : providerId === "codex" ? codexUsage(configDir).windows : []);
  // Claude ohne gemeldete Sitzungs-ID (Sitzung lief schon vor dem Hook): Prozessdatei <Profil>/sessions/<pid>.json
  const claudeSessionFromProcess = (configDir: string, tmuxName: string): string | null => {
    try {
      for (const f of readdirSync(join(configDir, "sessions"))) {
        if (!/^\d+\.json$/.test(f)) continue;
        const info = JSON.parse(readFileSync(join(configDir, "sessions", f), "utf8")) as { pid?: unknown; sessionId?: unknown; tmux?: unknown };
        if (typeof info.tmux !== "string" || !info.tmux.startsWith(`${tmuxName}:`)) continue;
        if (typeof info.pid !== "number" || !existsSync(`/proc/${info.pid}`)) continue;
        if (typeof info.sessionId === "string" && /^[0-9a-f-]{36}$/.test(info.sessionId)) return info.sessionId;
      }
    } catch {
      /* keine Prozessdateien */
    }
    return null;
  };
  // Antigravity: letztes Gespräch dieser Sitzung aus history.jsonl im Home des Profils (Ordner + seit dem Start)
  const agyConversation = (profileHomeDir: string, cwd: string, since: number): string | null => {
    try {
      const lines = readFileSync(join(profileHomeDir, ".gemini", "antigravity-cli", "history.jsonl"), "utf8").trim().split("\n").reverse();
      for (const l of lines.slice(0, 500)) {
        try {
          const o = JSON.parse(l) as { workspace?: unknown; timestamp?: unknown; conversationId?: unknown };
          if (typeof o.timestamp === "number" && o.timestamp < since - 5000) break;
          if (o.workspace === cwd && typeof o.conversationId === "string" && /^[0-9a-f-]{36}$/.test(o.conversationId)) return o.conversationId;
        } catch {
          /* nächste Zeile */
        }
      }
    } catch {
      /* noch kein Verlauf */
    }
    return null;
  };
  // Sitzungs-ID des Werkzeugs: vom Hook gemeldet, sonst aus Prozess- bzw. Verlaufsdateien
  const conversationId = (r: TerminalRow): string | null => {
    const known = deps.attention.turnState(r.id).sessionId;
    if (known) return known;
    const p = r.profile_id ? ai.profile(r.profile_id) : undefined;
    if (!p || !r.provider_id) return null;
    if (r.provider_id === "claude") return claudeSessionFromProcess(resolve(p.configDir), r.tmux_name);
    if (r.provider_id === "antigravity") return agyConversation(profileHome(p), r.cwd, r.created_at);
    const alone = !terminals.allRows().some((x) => x.id !== r.id && x.ended_at === null && x.provider_id === r.provider_id && x.cwd === r.cwd);
    return findSessionId(r.provider_id, resolve(p.configDir), r.cwd, r.created_at, alone);
  };
  const runningAi = (id: string): TerminalRow => {
    const r = terminals.getRow(id);
    if (!r || r.kind !== "ai" || !r.profile_id || !r.provider_id || r.host) throw new TerminalError(t("Keine KI-Sitzung."));
    if (r.ended_at !== null) throw new TerminalError(t("Die Sitzung läuft nicht (mehr)."));
    return r;
  };
  const screenTail = async (r: TerminalRow, lines: number) => (await terminals.tmux.capture(r.tmux_name, 0)).split("\n").filter((l) => l.trim()).slice(-lines).join("\n");

  // Offene Rückfrage im Terminal (Freigabe, Auswahlliste, Ordner-Vertrauen): dann nicht automatisch wechseln
  const WAITING_SCREEN = /Navigate · enter|enter (Confirm|Select|Toggle)|Do you want to|Do you trust|\(y\/n\)|Allow (once|always)|Approve|esc to (cancel|interrupt)/i;
  const switcher = new AutoSwitch({
    mode: () => setting<SwitchMode>("ai.autoSwitch"),
    thresholds: () => ({ short: setting<number>("ai.autoSwitchThreshold"), long: setting<number>("ai.autoSwitchThresholdLong") }),
    sharedSessions: () => setting<boolean>("ai.sharedSessions"),
    sessions: () =>
      terminals
        .allRows()
        .filter((r) => r.kind === "ai" && r.ended_at === null && !r.host && r.profile_id && r.provider_id)
        .map((r) => ({
          id: r.id,
          tmuxName: r.tmux_name,
          cwd: r.cwd,
          profileId: r.profile_id!,
          providerId: r.provider_id!,
          includeWiki: r.include_wiki === 1,
          customTitle: r.custom_title,
          createdAt: r.created_at,
        })),
    canResume: (providerId) => {
      const p = ai.provider(providerId);
      return !!(p?.enabled && p.resumeArgs && p.sessionsDir && (p.configDirEnv || p.profileHome));
    },
    profileName: (id) => ai.profile(id)?.name ?? id,
    candidates: async (providerId): Promise<SwitchCandidate[]> => {
      const list = ai.profiles().filter((p) => p.providerId === providerId && p.auth === "login");
      return Promise.all(
        list.map(async (p) => ({
          profileId: p.id,
          name: p.name,
          // Antigravity: agy usage im Home des Profils (5 Minuten zwischengespeichert)
          windows: ai.provider(providerId)?.profileHome ? (await agyUsage(findCommand("agy"), false, profileHome(p))).windows : usageOf(providerId, resolve(p.configDir)),
        })),
      );
    },
    turnState: (id) => deps.attention.turnState(id),
    fallbackSessionId: (s) => {
      const p = ai.profile(s.profileId);
      if (!p) return null;
      if (s.providerId === "claude") return claudeSessionFromProcess(resolve(p.configDir), s.tmuxName);
      if (s.providerId === "antigravity") return agyConversation(profileHome(p), s.cwd, s.createdAt);
      return null;
    },
    screenWaiting: async (s) => {
      const r = terminals.getRow(s.id);
      if (!r || r.ended_at !== null) return true;
      return WAITING_SCREEN.test(await screenTail(r, 14));
    },
    forgetTurn: (id) => deps.attention.forgetTurn(id),
    start: (o) => startAi({ profileId: o.profileId, cwd: o.cwd, includeWiki: o.includeWiki, wiki: resolve(o.cwd) === resolve(config.paths.vault), resume: o.resume }),
    end: (id) => terminals.end(id),
    forget: (id) => terminals.forget(id),
    isRunning: async (id) => {
      await terminals.sync();
      return terminals.getRow(id)?.ended_at === null;
    },
    endedByUser: (id) => {
      const r = terminals.getRow(id);
      return !r || r.end_reason === "beendet-ui";
    },
    rename: (id, title) => terminals.rename(id, title),
    switched: (ev) => deps.sendAll({ type: "ai-switched", ...ev }),
    changed: () => deps.terminalsChanged(),
    log: (msg, extra) => app.log.warn(extra ?? {}, msg),
  });
  switcher.start();
  // Antigravity hat keine Hooks: „fertig“ kommt aus der Stille-Erkennung, die dafür auch ohne Benachrichtigungen läuft
  deps.attention.wantTurns = () => setting<string>("ai.autoSwitch") !== "off";
  app.addHook("onClose", async () => switcher.stop());

  // Nach jeder Codex-Runde: Kontingent dem Profil zuordnen, das sie ausgeführt hat (geteilter Verlauf)
  deps.attention.onTurnDone = (terminalId, sessionId) => {
    const r = terminals.getRow(terminalId);
    if (!r || r.provider_id !== "codex" || !r.profile_id || !sessionId) return;
    const p = ai.profile(r.profile_id);
    if (p) rememberCodexUsage(resolve(p.configDir), sessionId);
  };

  // Gespräch jetzt mit einem anderen Profil fortsetzen (Knopf in der Sitzung oder Angebot im Modus „nachfragen“)
  app.post<{ Params: { id: string } }>("/api/ai/sessions/:id/switch", async (req, reply): Promise<NewAiSessionResponse | undefined> => {
    try {
      const b = (req.body ?? {}) as { profileId?: unknown };
      const target = typeof b.profileId === "string" && /^[a-z0-9][a-z0-9-]{0,63}$/.test(b.profileId) ? b.profileId : null;
      return await switcher.switchSession(req.params.id, target, null, true);
    } catch (err) {
      if (err instanceof SwitchError) req.log.info({ terminal: req.params.id, reason: err.message }, "Profilwechsel abgelehnt");
      return fail(reply, err);
    }
  });

  // ---------- Abzweigen und Übergeben ----------
  // Neue Sitzung mit dem bisherigen Verlauf; das Original läuft unverändert weiter
  app.post<{ Params: { id: string } }>("/api/ai/sessions/:id/fork", async (req, reply): Promise<NewAiSessionResponse | undefined> => {
    const wt = WorktreeOption.optional().safeParse((req.body as { worktree?: unknown } | undefined)?.worktree);
    if (!wt.success) return reply.code(400).send({ error: t("Ungültige Angaben.") });
    try {
      const r = runningAi(req.params.id);
      if (wt.data && ai.provider(r.provider_id!)?.forkSameFolder) throw new AiStoreError(t("{anbieter} kann ein Gespräch nur im selben Ordner abzweigen.", { anbieter: ai.provider(r.provider_id!)!.name }));
      const fork = conversationId(r);
      if (!fork) throw new AiStoreError(t("Das Gespräch ist noch nicht bekannt. Bitte warten, bis die KI in dieser Sitzung einmal geantwortet hat."));
      const start = (cwd: string) => startAi({ profileId: r.profile_id!, cwd, includeWiki: r.include_wiki === 1, wiki: resolve(cwd) === resolve(config.paths.vault), backup: false, fork, freshCopy: !!wt.data });
      const res = wt.data ? await inNewCopy(r.cwd, wt.data, start) : await start(r.cwd);
      const title = r.custom_title || r.live_title;
      if (title) terminals.rename(res.id, t("Abzweig: {titel}", { titel: title.replace(/^(Abzweig|Fork): /, "") }));
      return res;
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Was übergeben wird: letzte Antwort (bei Claude auch der Plan), sonst der sichtbare Bildschirm
  app.get<{ Params: { id: string } }>("/api/ai/sessions/:id/handoff", async (req, reply): Promise<HandoffInfo | undefined> => {
    try {
      const r = runningAi(req.params.id);
      const p = ai.profile(r.profile_id!);
      const sid = conversationId(r);
      const answer = p && sid ? lastAnswer(r.provider_id!, resolve(p.configDir), sid) : null;
      // Platz für Aufgabe und Kopf der Nachricht lassen
      const cut = (s: string) => (s.length > MAX_PROMPT - 5000 ? s.slice(0, MAX_PROMPT - 5000) + "\n…" : s);
      return answer ? { text: cut(answer), source: "answer" } : { text: cut(await screenTail(r, 200)), source: "screen" };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Nachricht an eine laufende Sitzung. Nicht, wenn dort gerade gearbeitet oder etwas gefragt wird: Das
  // abschließende Enter könnte sonst eine Freigabe bestätigen.
  app.post<{ Params: { id: string } }>("/api/ai/sessions/:id/send", async (req, reply) => {
    const text = (req.body as { text?: unknown } | undefined)?.text;
    if (typeof text !== "string" || !text.trim() || text.length > MAX_PROMPT) return reply.code(400).send({ error: t("Ungültige Angaben.") });
    try {
      const r = runningAi(req.params.id);
      if (WAITING_SCREEN.test(await screenTail(r, 14))) throw new TerminalError(t("Diese Sitzung arbeitet gerade oder wartet auf eine Antwort von dir. Bitte dort erst abschließen."));
      deps.attention.input(r.id);
      await terminals.paste(r.id, text.trim());
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Angebot bzw. Hinweis ausblenden (für 10 Minuten)
  app.post<{ Params: { id: string } }>("/api/ai/sessions/:id/switch/dismiss", async (req) => {
    switcher.dismiss(req.params.id);
    return { ok: true };
  });

  // ---------- Bild-Anhänge ----------
  const folderName = () => {
    const f = setting<string>("attachments.folderName");
    return validFolderName(f) ? f : ".deck-anhaenge";
  };
  const sessionCwd = (id: string) => {
    const r = terminals.getRow(id);
    if (!r) throw new TerminalError(t("Sitzung nicht gefunden."));
    if (r.host) throw new TerminalError(t("Anhänge einfügen geht bei Sitzungen auf SSH-Hosts noch nicht. Bitte die Datei über den Explorer (Ordner des Hosts) hochladen."));
    return r;
  };

  // Der Parser gilt für alle Routen des Servers. Deshalb ohne eigene Grenze: sonst dürften auch
  // Routen ohne Anmeldung (z. B. /api/login) 500 MB in den Speicher lesen. Die große Grenze
  // steht nur an der Anhang-Route (deren Anmeldung läuft in onRequest, vor dem Lesen des Bodys).
  app.addContentTypeParser(["application/octet-stream", "application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"], { parseAs: "buffer" }, (_req, body, done) =>
    done(null, body),
  );

  app.post<{ Params: { id: string }; Querystring: { kind?: string; name?: string } }>("/api/terminals/:id/attachments", { bodyLimit: ATTACHMENT_BODY_LIMIT }, async (req, reply): Promise<AttachmentUploadResponse | undefined> => {
    try {
      const r = sessionCwd(req.params.id);
      if (r.ended_at !== null) throw new TerminalError(t("Die Sitzung ist beendet."));
      const data = req.body;
      if (!Buffer.isBuffer(data) || data.length === 0) throw new AttachmentError(t("Keine Daten empfangen."));
      const originalName = typeof req.query.name === "string" ? req.query.name.slice(0, 255) : "";
      const isImage = !!detectImage(data);
      const isArchive = !isImage && !!archiveExt(originalName);
      const isPdf = !isImage && !isArchive && detectPdf(data);
      // Archive, PDFs und sonstige Dateien dürfen so groß sein wie Archive (Einstellung attachments.archiveMaxMB)
      const maxKey = isImage ? "attachments.maxMB" : "attachments.archiveMaxMB";
      if (data.length > setting<number>(maxKey) * 1024 * 1024) {
        const mb = setting<number>(maxKey);
        throw new AttachmentError(
          isArchive ? t("Archiv größer als {mb} MB.", { mb }) : isPdf ? t("PDF größer als {mb} MB.", { mb }) : isImage ? t("Bild größer als {mb} MB.", { mb }) : t("Datei größer als {mb} MB.", { mb }),
        );
      }
      // Bildinfos (Aufnahmeort, Gerät …) vor dem Speichern entfernen
      let image = data;
      let metaNote: string | null = null;
      let metaWarn = false;
      if (setting<boolean>("attachments.stripMetadata")) {
        const type = detectImage(data);
        if (type) {
          const s = stripImageMetadata(data, type.ext);
          image = s.data;
          if (s.error) {
            metaWarn = true;
            metaNote = t("Bildinfos konnten nicht geprüft werden ({fehler}); das Bild wurde unverändert gespeichert.", { fehler: s.error });
          } else if (s.removed.length)
            metaNote = s.gps
              ? t("Bildinfos entfernt: {liste} (mit Aufnahmeort).", { liste: s.removed.join(", ") })
              : t("Bildinfos entfernt: {liste}.", { liste: s.removed.join(", ") });
        }
      }
      const saved = saveAttachment(r.cwd, folderName(), image, req.query.kind === "screenshot" ? "screenshot" : "bild", originalName);
      const provider = r.provider_id ? ai.provider(r.provider_id) : undefined;
      let insert: string | null = quotePath(saved.relPath);
      let hint: string | null = null;
      // Archive und PDFs: immer der reine Pfad (das Bild-Format der Anbieter, z. B. @pfad, gilt nur für Bilder)
      if (provider && !saved.name.startsWith("archiv-") && !saved.name.startsWith("dokument-") && !saved.name.startsWith("datei-")) {
        if (provider.imageRefFormat) insert = provider.imageRefFormat.replace("{pfad}", quotePath(saved.relPath));
        else {
          insert = null;
          hint = t("{anbieter} nimmt (noch) keine Bilder per Pfad an. Gespeichert unter {pfad}.", { anbieter: provider.name, pfad: saved.relPath });
        }
      }
      return {
        name: saved.name,
        relPath: saved.relPath,
        size: saved.size,
        insert: insert === null ? null : `${insert} `,
        hint,
        metadata: metaNote,
        metadataWarn: metaWarn,
        gitignore: await gitignoreStatus(r.cwd, folderName()),
      };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get<{ Params: { id: string } }>("/api/terminals/:id/attachments", async (req, reply) => {
    try {
      const r = sessionCwd(req.params.id);
      const provider = r.provider_id ? ai.provider(r.provider_id) : undefined;
      return {
        folder: folderName(),
        imageRefFormat: provider ? provider.imageRefFormat ?? "" : "{pfad}",
        attachments: listAttachments(r.cwd, folderName()).map((a) => ({ ...a, relPath: `${folderName()}/${a.name}` })),
      };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get<{ Params: { id: string; name: string } }>("/api/terminals/:id/attachments/:name", async (req, reply) => {
    try {
      const r = sessionCwd(req.params.id);
      const { data, mime } = readAttachment(r.cwd, folderName(), req.params.name);
      reply.type(mime).header("Cache-Control", "private, max-age=3600");
      // PDFs nicht im Browser ausführen lassen, sondern herunterladen
      if (mime === "application/pdf") reply.header("Content-Disposition", `attachment; filename="${req.params.name}"`).header("X-Content-Type-Options", "nosniff");
      return reply.send(data);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return reply.code(404).send({ error: t("Nicht gefunden.") });
      return fail(reply, err);
    }
  });

  app.delete<{ Params: { id: string; name: string } }>("/api/terminals/:id/attachments/:name", async (req, reply) => {
    try {
      const r = sessionCwd(req.params.id);
      deleteAttachment(r.cwd, folderName(), req.params.name);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // .gitignore nur nach Bestätigung im Browser ergänzen
  app.post<{ Params: { id: string } }>("/api/terminals/:id/attachments-gitignore", async (req, reply) => {
    try {
      const r = sessionCwd(req.params.id);
      const status = await gitignoreStatus(r.cwd, folderName());
      if (!status) return { ok: true, changed: false };
      if (relative(home, status.repoRoot).startsWith("..")) throw new AttachmentError(t("Projekt liegt außerhalb des Home-Ordners."));
      appendGitignore(status.repoRoot, status.line);
      return { ok: true, changed: true };
    } catch (err) {
      return fail(reply, err);
    }
  });
}

