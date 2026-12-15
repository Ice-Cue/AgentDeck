// Systempakete (apt) und Neustart der VM aus der Oberfläche.
// AgentDeck hat keine Root-Rechte. Aufträge landen als Dateien in <data>/requests; path-Units starten
// die Root-Helfer (install/templates):
//   apt-update.req / apt-upgrade.req → agentdeck-apt (Protokoll /var/lib/agentdeck-helper/apt.log)
//   reboot.req                       → agentdeck-reboot (startet nur neu, wenn /run/reboot-required existiert)
// Die Liste verfügbarer Updates liest AgentDeck selbst (apt list --upgradable, ohne Root, nur lesend).
import { t } from "../../shared/src/i18n.ts";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import type { AptPackage, SystemPackagesStatus } from "../../shared/src/api.ts";
import { HELPER_DIR } from "./firewall/ports.ts";

const APT_HELPER = "/usr/local/sbin/agentdeck-apt";
const REBOOT_HELPER = "/usr/local/sbin/agentdeck-reboot";
const LOG = join(HELPER_DIR, "apt.log");
const RUN_STALE_MS = 70 * 60_000; // länger ohne neue Zeile = gilt nicht mehr als laufend
const MAX_LOG = 200_000; // Zeichen vom Ende des Protokolls

function mtime(file: string): number | null {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return null;
  }
}

// Zeitpunkt der letzten Paketlisten: Stempel von apt (Ubuntu/Debian), sonst neueste Datei in lists/
function listsUpdatedAt(): number | null {
  const stamps = ["update-success-stamp", "update-stamp"].map((f) => mtime(`/var/lib/apt/periodic/${f}`)).filter((m): m is number => m !== null);
  const stamp = stamps.length ? Math.max(...stamps) : null;
  let newest: number | null = null;
  try {
    for (const f of readdirSync("/var/lib/apt/lists")) {
      if (f === "lock" || f === "partial") continue;
      const m = mtime(join("/var/lib/apt/lists", f));
      if (m !== null && (newest === null || m > newest)) newest = m;
    }
  } catch {
    /* kein apt */
  }
  if (stamp === null) return newest;
  return newest === null ? stamp : Math.max(stamp, newest);
}

// „paket/noble-updates 1.2-3 amd64 [upgradable from: 1.2-2]“
export function parseUpgradable(text: string): AptPackage[] {
  const out: AptPackage[] = [];
  for (const line of text.split("\n")) {
    const m = /^([^\s/]+)\/(\S+)\s+(\S+)\s+\S+\s+\[[^\]]*?:\s*([^\]\s]+)\]/.exec(line.trim());
    if (!m) continue;
    const suites = m[2]!;
    out.push({ name: m[1]!, suite: suites, to: m[3]!, from: m[4]!, security: /security/i.test(suites) });
  }
  return out.sort((a, b) => Number(b.security) - Number(a.security) || a.name.localeCompare(b.name));
}

let cache: { key: string; packages: AptPackage[] } | null = null;

function upgradable(): Promise<AptPackage[]> {
  // neu lesen, sobald sich Paketlisten oder installierte Pakete geändert haben
  const key = `${listsUpdatedAt()}|${mtime("/var/lib/dpkg/status")}`;
  if (cache?.key === key) return Promise.resolve(cache.packages);
  return new Promise((resolve) => {
    execFile(
      "apt",
      ["list", "--upgradable"],
      { timeout: 30_000, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, LC_ALL: "C.UTF-8", LANG: "C.UTF-8" } },
      (err, stdout) => {
        if (err) return resolve(cache?.packages ?? []);
        const packages = parseUpgradable(stdout);
        cache = { key, packages };
        resolve(packages);
      },
    );
  });
}

function readLog(): { log: string | null; logAt: number | null; finished: boolean } {
  try {
    const st = statSync(LOG);
    let text = readFileSync(LOG, "utf8");
    if (text.length > MAX_LOG) text = `…\n${text.slice(-MAX_LOG)}`;
    const last = text.trimEnd().split("\n").pop() ?? "";
    const finished = /^(Fertig|FEHLGESCHLAGEN|Done|FAILED)/.test(last) || Date.now() - st.mtimeMs > RUN_STALE_MS;
    return { log: text, logAt: st.mtimeMs, finished };
  } catch {
    return { log: null, logAt: null, finished: true };
  }
}

function rebootPackages(): string[] {
  try {
    return [...new Set(readFileSync("/run/reboot-required.pkgs", "utf8").split("\n").map((s) => s.trim()).filter(Boolean))];
  } catch {
    return [];
  }
}

export function registerSystemRoutes(app: FastifyInstance, deps: { dataDir: string }): void {
  const dir = join(deps.dataDir, "requests");
  const pending = () => existsSync(join(dir, "apt-update.req")) || existsSync(join(dir, "apt-upgrade.req"));

  async function status(): Promise<SystemPackagesStatus> {
    const supported = existsSync(APT_HELPER);
    const l = readLog();
    return {
      supported,
      rebootSupported: existsSync(REBOOT_HELPER),
      rebootRequired: existsSync("/run/reboot-required"),
      rebootPackages: rebootPackages(),
      running: supported && (pending() || !l.finished),
      listsUpdatedAt: listsUpdatedAt(),
      packages: existsSync("/usr/bin/apt") ? await upgradable() : [],
      log: l.log,
      logAt: l.logAt,
    };
  }

  function request(name: string): void {
    // Inhalt egal; die path-Unit startet den Helfer, der die Datei sofort löscht
    writeFileSync(join(dir, name), `${Date.now()}\n`, { mode: 0o600 });
  }

  app.get("/api/system/packages", async () => status());

  app.post("/api/system/packages/:action", { config: { rateLimit: { max: 6, timeWindow: "10 minutes" } } }, async (req, reply) => {
    const { action } = req.params as { action: string };
    if (action !== "update" && action !== "upgrade") return reply.code(404).send({ error: t("Unbekannter Auftrag.") });
    if (!existsSync(APT_HELPER)) return reply.code(409).send({ error: t("Der Helfer für Systempakete ist nicht installiert (install.sh erneut ausführen).") });
    if (!existsSync(dir)) return reply.code(409).send({ error: t("Der Auftragsordner fehlt (install.sh erneut ausführen).") });
    if (pending() || !readLog().finished) return reply.code(409).send({ error: t("Es läuft bereits eine Paketaktualisierung.") });
    request(action === "upgrade" ? "apt-upgrade.req" : "apt-update.req");
    req.log.info({ action }, "Systempakete: Auftrag aus der Oberfläche");
    return { ok: true };
  });

  app.post("/api/system/reboot", { config: { rateLimit: { max: 3, timeWindow: "10 minutes" } } }, async (req, reply) => {
    if (!existsSync(REBOOT_HELPER)) return reply.code(409).send({ error: t("Der Helfer für den Neustart ist nicht installiert (install.sh erneut ausführen).") });
    if (!existsSync("/run/reboot-required")) return reply.code(409).send({ error: t("Es ist kein Neustart ausstehend.") });
    if (pending() || !readLog().finished) return reply.code(409).send({ error: t("Bitte warten, bis die Paketaktualisierung fertig ist.") });
    request("reboot.req");
    req.log.warn("Neustart der VM aus der Oberfläche angefordert");
    return { ok: true };
  });
}
