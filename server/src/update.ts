// Hinweis auf neue Versionen und Update aus der Oberfläche.
// VM: Der root-Helfer agentdeck-update-check holt alle 6 h den Stand von GitHub (nur git fetch) und
//     schreibt nach /var/lib/agentdeck-helper; „Jetzt einspielen“ startet agentdeck-update-install
//     (→ agentdeck-deploy, nur signiert).
// Docker: Dasselbe übernimmt ein Helfer auf dem Host (Ordner docker/: host/install-host-helper.sh); er
//     schreibt nach <data>/update-helper und baut den Container mit update.sh neu.
// Aufträge legt AgentDeck als Dateien in <data>/requests ab; path-Units starten den jeweiligen Helfer.
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { UpdateStatus } from "../../shared/src/api.ts";
import { t } from "../../shared/src/i18n.ts";
import { compareVersions, MIN_INSTALLABLE, VERSION_RE } from "../../shared/src/version.ts";

interface ChangelogEntry {
  version: string;
  date: string;
  items: string[];
  items_en?: string[];
}

export { compareVersions } from "../../shared/src/version.ts";

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

// Zweignamen wie im Helfer agentdeck-update-check (der prüft selbst noch einmal)
export const BRANCH_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/;
export const validBranch = (b: string) => BRANCH_RE.test(b) && !b.includes("..") && !b.endsWith("/") && !b.endsWith(".lock");

// Funktion statt Konstante: t() nur zur Laufzeit (Sprache je Anfrage)
const dockerHelperOld = () =>
  t("Der Update-Helfer auf dem Docker-Host ist zu alt für Zweig und Version: im Ordner docker/ einmal ./update.sh und danach sudo ./host/install-host-helper.sh ausführen.");

const INSTALL_STALE_MS = 45 * 60_000; // länger ohne neue Zeile = gilt nicht mehr als laufend

export class UpdateChecker {
  private readonly requestsDir: string;
  private readonly dataDir: string;
  private readonly helperDir: string;
  private readonly version: string;
  private readonly revision: string | null;
  readonly mode: "vm" | "docker";

  constructor(opts: { dataDir: string; version: string; revision: string | null }) {
    this.dataDir = opts.dataDir;
    this.requestsDir = join(opts.dataDir, "requests");
    this.mode = process.env.AGENTDECK_CONTAINER === "1" ? "docker" : "vm";
    this.helperDir = this.mode === "docker" ? join(opts.dataDir, "update-helper") : "/var/lib/agentdeck-helper";
    this.version = opts.version;
    this.revision = opts.revision;
  }

  // VM: Helfer installiert; Docker: Host-Helfer hat seine Markierung abgelegt
  get supported(): boolean {
    return this.mode === "docker" ? existsSync(join(this.helperDir, "host-helper")) : existsSync("/usr/local/sbin/agentdeck-update-check");
  }

  private installState(): { running: boolean; log: string | null } {
    try {
      const f = join(this.helperDir, "update-install.log");
      const st = statSync(f);
      if (Date.now() - st.mtimeMs > 24 * 3600_000) return { running: false, log: null };
      // runuser (install.sh führt Schritte als deck aus) schreibt je Aufruf zwei PAM-Zeilen ins Journal der Unit; ohne Aussage
      const text = readFileSync(f, "utf8").replace(/^pam_unix\(runuser(?:-l)?:session\): session (?:opened|closed) for user .*\n/gm, "");
      const last = text.trimEnd().split("\n").pop() ?? "";
      const done = /^(Fertig|FEHLGESCHLAGEN|Done|FAILED)/.test(last);
      return { running: !done && Date.now() - st.mtimeMs < INSTALL_STALE_MS, log: text.slice(-30_000) };
    } catch {
      return { running: false, log: null };
    }
  }

  // Schrittzeiten des letzten erfolgreichen Einspielens (vom Helfer geschrieben: "total\t<s>", dann "<s>\t<Schritt>")
  private installProfile(): UpdateStatus["installProfile"] {
    try {
      const lines = readFileSync(join(this.helperDir, "update-timing.tsv"), "utf8").split("\n").slice(0, 200);
      let total = 0;
      const steps: { at: number; title: string }[] = [];
      for (const line of lines) {
        const tab = line.indexOf("\t");
        if (tab < 0) continue;
        const head = line.slice(0, tab);
        const rest = line.slice(tab + 1).slice(0, 200);
        if (head === "total") total = Number(rest) || 0;
        else if (/^\d+$/.test(head)) steps.push({ at: Number(head), title: rest });
      }
      return total > 0 && steps.length ? { total, steps } : null;
    } catch {
      return null;
    }
  }

  status(): UpdateStatus {
    const install = this.installState();
    const base: UpdateStatus = {
      supported: this.supported,
      mode: this.mode,
      current: this.version,
      checkedAt: null,
      error: null,
      available: false,
      version: null,
      signed: false,
      commitDate: null,
      changelog: [],
      checking: existsSync(join(this.requestsDir, "update-check.req")),
      installing: existsSync(join(this.requestsDir, "update-install.req")) || install.running,
      installLog: install.log,
      installProfile: this.installProfile(),
      branch: null,
      deployedBranch: null,
      branches: [],
      note: null,
      versions: [],
      choice: false,
      // Nur Anzeige: Der Host legt die Datei ab, wenn er seine Units ohne root nicht erneuern kann
      helperRefresh: this.mode === "docker" && existsSync(join(this.dataDir, "host-helper-erneuern")),
    };
    if (!base.supported) return base;
    base.choice = this.choiceSupported();
    const raw = readJson(join(this.helperDir, "update-status.json")) as Record<string, unknown> | undefined;
    if (raw && typeof raw === "object") {
      base.checkedAt = typeof raw.checkedAt === "number" ? raw.checkedAt : null;
      if (raw.ok === false) base.error = typeof raw.error === "string" ? raw.error.slice(0, 300) : t("Prüfung fehlgeschlagen.");
      else {
        const commit = typeof raw.commit === "string" ? raw.commit : "";
        const version = typeof raw.version === "string" && VERSION_RE.test(raw.version) ? raw.version : null;
        base.version = version;
        base.signed = raw.signed === true;
        base.commitDate = typeof raw.commitDate === "number" && raw.commitDate > 0 ? raw.commitDate : null;
        const str = (v: unknown) => (typeof v === "string" && validBranch(v) ? v : null);
        base.branch = str(raw.branch);
        base.deployedBranch = str(raw.deployedBranch);
        base.branches = Array.isArray(raw.branches) ? raw.branches.map(str).filter((b): b is string => !!b).slice(0, 50) : [];
        base.note = typeof raw.note === "string" && raw.note ? raw.note.slice(0, 300) : null;
        base.versions = (Array.isArray(raw.versions) ? (raw.versions as { v?: unknown; c?: unknown }[]) : [])
          .filter((e) => e && typeof e.v === "string" && VERSION_RE.test(e.v) && typeof e.c === "string" && /^[0-9a-f]{40}$/.test(e.c))
          .filter((e) => compareVersions(e.v as string, MIN_INSTALLABLE) >= 0) // ältere haben keine Versionsauswahl
          .map((e) => ({ version: e.v as string, commit: e.c as string, test: (e.v as string).includes("-") }))
          .sort((x, y) => compareVersions(y.version, x.version))
          .slice(0, 200);
        // Zweigwechsel (z. B. vom Test-Zweig zurück auf main) darf auch eine ältere Version einspielen
        const branchSwitch = !!base.branch && !!base.deployedBranch && base.branch !== base.deployedBranch;
        // neu = anderer Commit als eingespielt (laut Helfer und laut eigener Revision) und keine ältere Version;
        // ohne bekannte Revision (z. B. Container-Bau ohne AGENTDECK_REV) nur bei höherer Version
        const deployed = typeof raw.deployed === "string" ? raw.deployed : "";
        const otherCommit = !!commit && commit !== deployed && (!this.revision || !commit.startsWith(this.revision));
        const versionOk = !version ? !!this.revision : this.revision ? compareVersions(version, this.version) >= 0 : compareVersions(version, this.version) > 0;
        base.available = otherCommit && (versionOk || branchSwitch) && base.signed;
        if (base.available) {
          const log = readJson(join(this.helperDir, "update-changelog.json"));
          if (Array.isArray(log)) {
            base.changelog = (log as ChangelogEntry[])
              .filter((e) => e && typeof e.version === "string" && Array.isArray(e.items) && compareVersions(e.version, this.version) > 0)
              .slice(0, 30)
              .map((e) => ({
                version: e.version,
                date: String(e.date ?? ""),
                items: e.items.filter((t) => typeof t === "string").slice(0, 20),
                ...(Array.isArray(e.items_en) ? { items_en: e.items_en.filter((t) => typeof t === "string").slice(0, 20) } : {}),
              }));
          }
        }
      }
    }
    return base;
  }

  private request(name: string, extra = ""): void {
    if (!this.supported)
      throw new Error(
        this.mode === "docker"
          ? t("Der Update-Helfer auf dem Docker-Host ist nicht eingerichtet (im Ordner docker/: sudo ./host/install-host-helper.sh).")
          : t("Der Update-Helfer ist nicht installiert (install.sh erneut ausführen)."),
      );
    // Die path-Unit startet den Helfer, der die Datei sofort löscht; Inhalt nur für die Zweigwahl
    writeFileSync(join(this.requestsDir, name), `${Date.now()}\n${extra}`, { mode: 0o600 });
  }

  // Zweig/Version wählbar: VM immer; Docker, sobald der Host-Helfer Zweige meldet (neue Fassung von agentdeck-host-update)
  choiceSupported(): boolean {
    if (this.mode === "vm") return true;
    const raw = readJson(join(this.helperDir, "update-status.json")) as { branches?: unknown } | undefined;
    return !!raw && Array.isArray(raw.branches);
  }

  // branch: anderen Zweig wählen (bleibt gemerkt, auch für den Timer und das Einspielen)
  requestCheck(branch?: string): void {
    if (branch !== undefined && (!this.choiceSupported() || !validBranch(branch)))
      throw new Error(this.mode === "docker" && !this.choiceSupported() ? dockerHelperOld() : t("Ungültiger Zweig."));
    this.request("update-check.req", branch ? `branch=${branch}\n` : "");
  }

  // version: genau diese Version (Git-Tag) einspielen, auch eine ältere; sonst den neuesten Stand des gewählten Zweigs
  requestInstall(version?: string): void {
    const s = this.status();
    if (s.installing) throw new Error(t("Ein Update läuft bereits."));
    if (version !== undefined) {
      if (!this.choiceSupported()) throw new Error(dockerHelperOld());
      if (!VERSION_RE.test(version) || !s.versions.some((v) => v.version === version))
        throw new Error(t("Version {version} lässt sich hier nicht einspielen (nicht auf GitHub oder älter als {mindest}).", { version, mindest: MIN_INSTALLABLE }));
      this.request("update-install.req", `version=${version}\n`);
      return;
    }
    if (!s.available) throw new Error(t("Es liegt keine neue, signierte Version vor."));
    this.request("update-install.req");
  }
}
