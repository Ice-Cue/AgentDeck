// Hinweis auf neue Versionen: fragt /api/update beim Laden und alle 30 min ab. Liegt ein neuer,
// signierter Stand vor, erscheint unten ein Hinweis (pro Version wegklickbar) mit „Was ist neu?“ und
// „Jetzt einspielen“. Der Dialog (openUpdates) zeigt die Neuerungen, „Jetzt prüfen“ und das Protokoll.
import { Download, RefreshCw, ScrollText, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { UpdateStatus } from "../../../shared/src/api.ts";
import { compareVersions } from "../../../shared/src/version.ts";
import { changelogItems, fmtDate, fmtDateTime, t } from "../../../shared/src/i18n.ts";
import { api } from "../api.ts";
import { toast } from "../state/store.ts";
import { confirmDialog } from "./dialogs.tsx";

const DISMISS_KEY = "agentdeck.updateDismissed";
export const HELPER_REFRESH_CMD = "sudo ./host/install-host-helper.sh";
const POLL_MS = 30 * 60_000;

// ---------- gemeinsamer Zustand ----------
let status: UpdateStatus | null = null;
let dialogOpen = false;
// Protokollfenster: Version beim Start des Updates (zum Erkennen des Neustarts)
let progress: { startVersion: string } | null = null;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export async function refreshUpdateStatus(): Promise<UpdateStatus | null> {
  try {
    status = await api.updateStatus();
    emit();
  } catch {
    // nicht angemeldet o. Ä.: still
  }
  return status;
}

export function useUpdateStatus(): UpdateStatus | null {
  return useSyncExternalStore(subscribe, () => status);
}

export function openUpdateProgress(): void {
  progress = { startVersion: status?.current ?? "" };
  emit();
}

export function openUpdates(): void {
  dialogOpen = true;
  emit();
  void refreshUpdateStatus();
}

function readDismissed(): string | null {
  try {
    return localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}
function writeDismissed(v: string): void {
  try {
    localStorage.setItem(DISMISS_KEY, v);
  } catch {
    // ohne Speicher: Hinweis kommt beim nächsten Laden wieder
  }
}

const fmt = (ms: number) => fmtDateTime(ms, { dateStyle: "short", timeStyle: "short" });

async function install(): Promise<void> {
  const docker = status?.mode === "docker";
  // Updates-Fenster zuerst schließen, damit die Rückfrage nicht dahinter liegt
  dialogOpen = false;
  emit();
  const sw = status?.branch && status.deployedBranch && status.branch !== status.deployedBranch;
  const older = !!status?.version && compareVersions(status.version, status.current) < 0;
  const switchText = sw
    ? (older
        ? t("Wechsel von Zweig „{von}“ auf „{nach}“ (Version {alt} → {neu}, also zurück auf einen älteren Stand).", {
            von: status!.deployedBranch ?? "",
            nach: status!.branch ?? "",
            alt: status!.current,
            neu: status!.version ?? "",
          })
        : t("Wechsel von Zweig „{von}“ auf „{nach}“.", { von: status!.deployedBranch ?? "", nach: status!.branch ?? "" })) + " "
    : "";
  const ok = await confirmDialog({
    title: sw
      ? t("Zweig „{zweig}“ (Version {version}) einspielen?", { zweig: status!.branch ?? "", version: status?.version ?? "?" })
      : status?.version
        ? t("Version {version} jetzt einspielen?", { version: status.version })
        : t("Neue Version jetzt einspielen?"),
    text: switchText + (docker
      ? t("Der Docker-Host holt den signierten Stand, baut den Container neu und startet ihn neu (je nach Rechner 5–15 Minuten). Laufende Terminal-Sitzungen enden dabei. Das Protokoll wird live angezeigt.")
      : t("AgentDeck lädt den signierten Stand von GitHub, richtet ihn ein und startet neu (meist unter einer Minute, mit neuer Claude- oder Codex-Version einige Minuten länger). Laufende Terminal-Sitzungen bleiben erhalten. Das Protokoll wird live angezeigt.")),
    confirmLabel: t("Einspielen"),
  });
  if (!ok) return;
  try {
    await api.updateInstall();
    dialogOpen = false;
    openUpdateProgress();
  } catch (err) {
    toast((err as Error).message, "error");
  }
}

// Genau diese Version (Git-Tag) einspielen, auch eine ältere
async function installVersion(version: string): Promise<void> {
  const cur = status?.current ?? "";
  const older = compareVersions(version, cur) < 0;
  const test = version.includes("-");
  const ok = await confirmDialog({
    title: t("Version {version} einspielen?", { version }),
    text:
      t("Läuft gerade: {version}.", { version: cur }) +
      " " +
      (older ? t("{version} ist älter; Funktionen, die danach dazukamen, fehlen dann. Zurück geht es jederzeit über diese Auswahl.", { version }) + " " : "") +
      (test ? t("Das ist ein Vorabstand vom Zweig beta; danach wird auch weiter beta geprüft.") : t("Danach wird wieder main geprüft.")) +
      " " +
      (status?.mode === "docker"
        ? t("Der Docker-Host holt den Stand von GitHub, prüft die Signatur, baut den Container neu und startet ihn (5–15 Minuten). Laufende Terminal-Sitzungen enden dabei.")
        : t("Der Stand wird von GitHub geholt und nur eingespielt, wenn er signiert ist. Laufende Terminal-Sitzungen bleiben erhalten.")),
    confirmLabel: t("Einspielen"),
    danger: older,
  });
  if (!ok) return;
  try {
    await api.updateInstall(version);
    openUpdateProgress();
  } catch (err) {
    toast((err as Error).message, "error");
  }
}

// branch: anderen Zweig wählen und gleich prüfen
async function checkNow(branch?: string): Promise<void> {
  try {
    const before = status?.checkedAt ?? 0;
    await api.updateCheck(branch);
    // Der Helfer löscht den Auftrag schon zu Beginn und holt erst danach (git fetch). „checking“ ist darum
    // zu früh false; auf ein Ergebnis warten, das neuer ist als der Stand vor dem Klick.
    let fresh = false;
    for (let i = 0; i < 30 && !fresh; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const s = await refreshUpdateStatus();
      fresh = !!s && (s.checkedAt ?? 0) > before;
    }
    const s = status;
    if (!fresh) return toast(t("Die Prüfung dauert ungewöhnlich lange (über 45 s). Bitte gleich noch einmal nachsehen."), "warn");
    if (s?.note) toast(s.note, "warn");
    toast(
      s?.error
        ? t("Prüfung fehlgeschlagen: {fehler}", { fehler: s.error })
        : s?.available
          ? s.branch && s.branch !== "main"
            ? t("Zweig {zweig}: Version {version} ist verfügbar.", { zweig: s.branch, version: s.version ?? "" })
            : t("Version {version} ist verfügbar.", { version: s.version ?? "" })
          : t("AgentDeck ist aktuell."),
      s?.error ? "error" : "info",
    );
  } catch (err) {
    toast((err as Error).message, "error");
  }
}

// Hinweis: Update-Helfer auf dem Docker-Host einmal neu einrichten (Host konnte es ohne root nicht selbst)
function HelperRefreshText() {
  return (
    <span>
      {t("Der Update-Helfer auf dem Docker-Host muss einmal neu eingerichtet werden (Sicherheits-Update). Im Ordner docker/ des AgentDeck-Repos ausführen:")} <code>{HELPER_REFRESH_CMD}</code>
    </span>
  );
}

// ---------- Hinweis unten ----------
export function UpdateBanner() {
  const s = useUpdateStatus();
  const prog = useSyncExternalStore(subscribe, () => progress);
  const [dismissed, setDismissed] = useState<string | null>(readDismissed);
  // nur bis zum Neuladen wegklickbar: Der Hinweis bleibt, bis der Befehl ausgeführt wurde
  const [refreshLater, setRefreshLater] = useState(false);

  useEffect(() => {
    void refreshUpdateStatus();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshUpdateStatus();
    }, POLL_MS);
    // auch beim Wiederverbinden (z. B. nach einem Neustart) und beim Zurückkehren in den Tab
    const onEvent = (e: Event) => {
      if ((e as CustomEvent<{ type: string }>).detail.type === "hello") void refreshUpdateStatus();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshUpdateStatus();
    };
    window.addEventListener("agentdeck:event", onEvent);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("agentdeck:event", onEvent);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (prog) return null;
  if (s?.installing) {
    return (
      <div className="update-notice card at-bottom" role="status">
        <span>{t("Ein Update wird gerade eingespielt.")}</span>
        <button className="ghost" onClick={openUpdateProgress}>
          <ScrollText size={14} /> {t("Protokoll ansehen")}
        </button>
      </div>
    );
  }
  if (s?.helperRefresh && !refreshLater) {
    return (
      <div className="update-notice card at-bottom" role="status">
        <HelperRefreshText />
        <button
          className="ghost"
          onClick={() =>
            void navigator.clipboard?.writeText(HELPER_REFRESH_CMD).then(
              () => toast(t("Befehl kopiert"), "ok"),
              () => toast(t("Kopieren nicht möglich"), "error"),
            )
          }
        >
          {t("Befehl kopieren")}
        </button>
        <button className="ghost" onClick={() => setRefreshLater(true)}>
          {t("Später")}
        </button>
      </div>
    );
  }
  if (!s?.available || !s.version || dismissed === s.version || s.installing) return null;
  const first = s.changelog[0] ? changelogItems(s.changelog[0])[0] : undefined;
  return (
    <div className="update-notice card at-bottom" role="status">
      <span>
        <strong>
          {s.branch && s.deployedBranch && s.branch !== s.deployedBranch
            ? t("Zweig „{zweig}“ (Version {version}) bereit zum Einspielen", { zweig: s.branch, version: s.version })
            : s.branch && s.branch !== "main"
              ? t("Neue Version {version} verfügbar (Zweig {zweig})", { version: s.version, zweig: s.branch })
              : t("Neue Version {version} verfügbar", { version: s.version })}
        </strong>
        {first ? ` – ${first.replace(/^(Neu|New):\s*/, "")}` : ""}
      </span>
      <button className="ghost" onClick={openUpdates}>
        <Sparkles size={14} /> {t("Was ist neu?")}
      </button>
      <button onClick={() => void install()}>
        <Download size={14} /> {t("Jetzt einspielen")}
      </button>
      <button
        className="ghost"
        onClick={() => {
          writeDismissed(s.version!);
          setDismissed(s.version);
        }}
      >
        {t("Später")}
      </button>
    </div>
  );
}

// ---------- Dialog ----------
export function UpdatesHost() {
  const open = useSyncExternalStore(subscribe, () => dialogOpen);
  const prog = useSyncExternalStore(subscribe, () => progress);
  const s = useUpdateStatus();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        dialogOpen = false;
        emit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (prog) return <UpdateProgress startVersion={prog.startVersion} />;
  if (!open) return null;
  const close = () => {
    dialogOpen = false;
    emit();
  };

  return (
    <div className="overlay" onMouseDown={close}>
      <div className="dialog card changelog" role="dialog" aria-label={t("Updates")} onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="row">
          <Download size={18} /> {t("Updates")}
        </h2>
        {s?.helperRefresh && (
          <p className="warn small">
            <HelperRefreshText />
          </p>
        )}
        {!s ? (
          <p className="muted">{t("Lese Stand …")}</p>
        ) : !s.supported ? (
          <p className="muted">{t("Hier wird nicht über die Oberfläche aktualisiert (z. B. im Docker-Container: update.sh). Laufende Version {version}.", { version: s.current })}</p>
        ) : (
          <>
            <dl className="about-facts">
              <dt>{t("Läuft")}</dt>
              <dd>
                {t("Version {version}", { version: s.current })}
                {s.deployedBranch ? <span className="muted"> · {t("Zweig {zweig}", { zweig: s.deployedBranch })}</span> : null}
              </dd>
              {s.choice && s.branch && (
                <>
                  <dt>{t("Zweig")}</dt>
                  <dd>
                    {s.branch}
                    <span className="muted small"> · {t("ändern unter Einstellungen → System & Updates")}</span>
                  </dd>
                </>
              )}
              <dt>{t("Auf GitHub")}</dt>
              <dd>
                {s.error ? <span className="error">{s.error}</span> : s.version ? (s.commitDate ? t("Version {version} vom {datum}", { version: s.version, datum: fmt(s.commitDate) }) : t("Version {version}", { version: s.version })) : "–"}
                {s.version && !s.signed && !s.error ? <span className="warn"> {t("(nicht signiert, wird nicht eingespielt)")}</span> : null}
              </dd>
              <dt>{t("Geprüft")}</dt>
              <dd>
                {s.checking ? t("läuft gerade …") : s.checkedAt ? fmt(s.checkedAt) : t("noch nie")} · {t("automatisch alle 6 Stunden")}
              </dd>
            </dl>
            {s.note && <p className="warn small">{s.note}</p>}
            {s.available ? (
              <div className="changelog-list">
                {s.changelog.length === 0 && (
                  <p className="muted">
                    {s.branch && s.deployedBranch && s.branch !== s.deployedBranch
                      ? t("Wechsel auf Zweig „{zweig}“ (Version {version}).", { zweig: s.branch, version: s.version ?? "" })
                      : t("Neuer Stand ohne Changelog-Eintrag.")}
                  </p>
                )}
                {s.changelog.map((e) => (
                  <section key={e.version} className="current">
                    <h3>
                      {t("Version {version}", { version: e.version })}
                      {e.date ? <span className="muted small"> · {fmtDate(`${e.date}T12:00:00`)}</span> : null}
                    </h3>
                    <ul>
                      {changelogItems(e).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            ) : (
              !s.error && <p>{t("AgentDeck ist aktuell.")}</p>
            )}
            {s.installing && (
              <p className="notice small">
                {t("Update wird eingespielt …")}{" "}
                <button className="link-btn" onClick={openUpdateProgress}>
                  {t("Protokoll ansehen")}
                </button>
              </p>
            )}
            {s.installLog && (
              <details>
                <summary className="small">{t("Protokoll des letzten Einspielens")}</summary>
                <pre className="publish-log">{s.installLog}</pre>
              </details>
            )}
          </>
        )}
        <div className="row end">
          {s?.supported && (
            <button
              type="button"
              className="ghost"
              disabled={busy || s.checking}
              onClick={async () => {
                setBusy(true);
                await checkNow();
                setBusy(false);
              }}
            >
              <RefreshCw size={14} /> {busy ? t("Prüfe …") : t("Jetzt prüfen")}
            </button>
          )}
          {s?.available && (
            <button type="button" disabled={s.installing} onClick={() => void install()}>
              <Download size={14} /> {t("Jetzt einspielen")}
            </button>
          )}
          <button type="button" className={s?.available ? "ghost" : ""} autoFocus onClick={close}>
            {t("Schließen")}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Fortschritt schätzen ----------
type Profile = NonNullable<UpdateStatus["installProfile"]>;

// Schrittzeilen von install.sh ("==> Titel") in der Reihenfolge des Protokolls
function stepTitles(log: string): string[] {
  const out: string[] = [];
  for (const line of log.split("\n")) {
    // eslint-disable-next-line no-control-regex
    const m = /^==> (.*)$/.exec(line.replace(/\x1b\[[0-9;]*m/g, "").trimEnd());
    if (m?.[1]) out.push(m[1]);
  }
  return out;
}

// Ohne gespeicherte Zeiten: grobe Gewichte je Schritt, die langen Schritte zählen mehr
const FALLBACK_STEPS = 28;
const fallbackWeight = (title: string) => (/^(AgentDeck bauen|Building AgentDeck)/.test(title) ? 20 : /^Claude Code/.test(title) ? 10 : /Codex/.test(title) ? 3 : 1);
const FALLBACK_TOTAL = FALLBACK_STEPS - 3 + 20 + 10 + 3;

// Anteil (0–1) und Restzeit in Sekunden (nur mit Profil). seenAt: Zeitpunkt, zu dem Schritt i erstmals im Protokoll stand.
function estimate(titles: string[], seenAt: number[], profile: Profile | null, now: number): { pct: number; rest: number | null } {
  if (!titles.length) return { pct: 0, rest: profile ? profile.total : null };
  const cur = titles.length - 1;
  const inStep = Math.max(0, (now - (seenAt[cur] ?? now)) / 1000);
  if (!profile) {
    // abgeschlossene Schritte voll, der laufende wächst mit der Zeit bis 90 % seines Gewichts (ca. 1 s je Einheit)
    const done = titles.slice(0, cur).reduce((a, title) => a + fallbackWeight(title), 0);
    const w = fallbackWeight(titles[cur] ?? "");
    const partial = Math.min(inStep / (w * 6), 0.9) * w;
    return { pct: Math.min((done + partial) / Math.max(FALLBACK_TOTAL, done + w), 0.97), rest: null };
  }
  // Schritte der Reihe nach im Profil suchen; unbekannte Schritte (diesmal neu) halten den Balken an
  let from = 0;
  let k = -1;
  let curMatched = false;
  titles.forEach((title, h) => {
    const idx = profile.steps.findIndex((s, n) => n >= from && s.title === title);
    if (idx >= 0) {
      k = idx;
      from = idx + 1;
      if (h === cur) curMatched = true;
    }
  });
  let pos = 0;
  if (k >= 0) {
    const base = profile.steps[k]!.at;
    const next = profile.steps[k + 1]?.at ?? profile.total;
    pos = curMatched ? base + Math.min(inStep, (next - base) * 0.95) : next;
  }
  return { pct: Math.min(pos / profile.total, 0.99), rest: Math.max(0, Math.round(profile.total - pos)) };
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

// ---------- Protokollfenster während des Updates ----------
function UpdateProgress({ startVersion }: { startVersion: string }) {
  const [log, setLog] = useState("");
  const [phase, setPhase] = useState<"running" | "restarting" | "done" | "failed">("running");
  const [newVersion, setNewVersion] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [now, setNow] = useState(Date.now());
  const seenAt = useRef<number[]>([]);
  const pre = useRef<HTMLPreElement>(null);
  const started = useRef(Date.now());

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      setNow(Date.now());
      try {
        const s = await api.updateStatus();
        if (!alive) return;
        status = s;
        // Profil nur einmal übernehmen: Am Ende des Laufs schreibt der Helfer schon das neue
        if (s.installProfile) setProfile((p) => p ?? s.installProfile);
        if (s.installLog) {
          setLog(s.installLog);
          const n = stepTitles(s.installLog).length;
          while (seenAt.current.length < n) seenAt.current.push(Date.now());
        }
        const last = (s.installLog ?? "").trimEnd().split("\n").pop() ?? "";
        if (s.current !== startVersion) {
          setNewVersion(s.current);
          setPhase("done");
        } else if (/^(FEHLGESCHLAGEN|FAILED)/.test(last)) setPhase("failed");
        else if (/^(Fertig|Done)/.test(last)) setPhase("done");
        else setPhase("running");
      } catch {
        // Server startet neu (VM: Dienst, Docker: Container)
        if (alive) setPhase((p) => (p === "done" || p === "failed" ? p : "restarting"));
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 1500);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [startVersion]);

  // Automatisch ans Ende scrollen, solange man nicht selbst hochgescrollt hat. Ob man „unten“ ist, wird beim Scrollen
  // gemerkt, nicht erst nach dem Einfügen: Zwischen zwei Abfragen kommen oft viele Zeilen dazu (npm ci, Build), dann
  // läge das Ende schon weit unter der Ansicht und das Mitscrollen hörte fälschlich auf.
  const follow = useRef(true);
  const onScroll = () => {
    const el = pre.current;
    if (el) follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  };
  useEffect(() => {
    const el = pre.current;
    if (el && log && follow.current) el.scrollTop = el.scrollHeight;
  }, [log]);

  const close = () => {
    progress = null;
    emit();
  };
  const finished = phase === "done" || phase === "failed";
  const secs = Math.round((now - started.current) / 1000);
  const titles = stepTitles(log);
  const est = phase === "done" ? { pct: 1, rest: 0 } : estimate(titles, seenAt.current, profile, now);
  const pctText = `${Math.round(est.pct * 100)} %`;

  return (
    <div className="overlay">
      <div className="dialog card update-progress" role="dialog" aria-label={t("Update-Protokoll")}>
        <h2 className="row">
          <ScrollText size={18} /> {phase === "done" ? t("Update abgeschlossen") : phase === "failed" ? t("Update fehlgeschlagen") : t("Update läuft …")}
        </h2>
        <p className={`small ${phase === "failed" ? "error" : "muted"}`}>
          {phase === "running" && t("Wird eingespielt … ({zeit})", { zeit: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` })}
          {phase === "restarting" && t("AgentDeck startet neu – Verbindung kurz unterbrochen, das Protokoll läuft weiter …")}
          {phase === "done" && (newVersion ? t("Version {version} läuft. Bitte die Seite neu laden.", { version: newVersion }) : t("Fertig. Bitte die Seite neu laden."))}
          {phase === "failed" && t("Das Update ist fehlgeschlagen; die bisherige Version läuft weiter. Details im Protokoll.")}
        </p>
        {phase !== "failed" && (
          <div className="update-progress-bar">
            <div className="update-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(est.pct * 100)}>
              <div style={{ width: `${est.pct * 100}%` }} />
            </div>
            <div className="row small muted">
              <span className="grow">{finished ? t("Fertig") : titles.length ? t("Schritt: {schritt}", { schritt: titles[titles.length - 1]! }) : t("Startet …")}</span>
              <span>
                {pctText}
                {!finished && (est.rest !== null
                    ? est.rest < 5
                      ? ` · ${t("gleich fertig")}`
                      : ` · ${t("noch ca. {zeit}", { zeit: mmss(est.rest) })}`
                    : ` · ${t("Schätzung (erstes Update mit Zeitmessung)")}`)}
              </span>
            </div>
          </div>
        )}
        <pre ref={pre} className="publish-log update-log" onScroll={onScroll}>
          {log || t("Warte auf die ersten Zeilen …")}
        </pre>
        <div className="row end">
          {!finished && <span className="muted tiny grow">{t("Das Fenster kann offen bleiben; das Update läuft auch ohne weiter.")}</span>}
          <button type="button" className={phase === "done" ? "ghost" : ""} onClick={close}>
            {t("Schließen")}
          </button>
          {phase === "done" && (
            <button type="button" onClick={() => window.location.reload()}>
              <RefreshCw size={14} /> {t("Neu laden")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- Einstellungen → System & Updates: Zweig wählen ----------
// Welcher Zweig auf GitHub geprüft und eingespielt wird (main = normale Versionen, beta = Vorabstände zum Ausprobieren).
// Die Wahl merkt sich der Root-Helfer (agentdeck-update-check); sie gilt auch für die automatische Prüfung.
export function UpdateBranchSection() {
  const s = useUpdateStatus();
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState("");
  useEffect(() => {
    void refreshUpdateStatus();
  }, []);
  if (!s) return <p className="muted">{t("Lese Stand …")}</p>;
  if (s.helperRefresh)
    return (
      <p className="warn">
        <HelperRefreshText />
      </p>
    );
  if (!s.supported) return <p className="muted">{t("Hier wird nicht über die Oberfläche aktualisiert. Laufende Version {version}.", { version: s.current })}</p>;
  if (!s.choice)
    return (
      <p className="muted">
        {t(
          "Laufende Version {version}. Zweig und Version lassen sich hier noch nicht wählen: Der Update-Helfer auf dem Docker-Host ist zu alt. Im Ordner docker/ einmal {befehl1} und danach {befehl2} ausführen.",
          { version: s.current, befehl1: "./update.sh", befehl2: "sudo ./host/install-host-helper.sh" },
        )}
      </p>
    );
  const options = [...new Set(["main", "beta", ...s.branches, ...(s.branch ? [s.branch] : [])])].sort((a, b) =>
    a === "main" ? -1 : b === "main" ? 1 : a === "beta" ? -1 : b === "beta" ? 1 : a.localeCompare(b),
  );
  const label = (b: string) => (b === "main" ? t("main – normale Versionen") : b === "beta" ? t("beta – Vorabstand zum Testen") : b);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    await fn();
    setBusy(false);
  };
  return (
    <div className="stack">
      <dl className="about-facts">
        <dt>{t("Läuft")}</dt>
        <dd>
          {t("Version {version}", { version: s.current })}
          {s.deployedBranch ? ` · ${t("Zweig {zweig}", { zweig: s.deployedBranch })}` : ""}
        </dd>
        <dt>{t("Zweig")}</dt>
        <dd>
          <select value={s.branch ?? "main"} disabled={busy || s.checking || s.installing} onChange={(e) => void run(() => checkNow(e.target.value))}>
            {options.map((b) => (
              <option key={b} value={b} disabled={b !== "main" && !s.branches.includes(b)}>
                {label(b)}
                {b !== "main" && !s.branches.includes(b) ? ` ${t("(gibt es gerade nicht)")}` : ""}
              </option>
            ))}
          </select>
        </dd>
        <dt>{t("Auf GitHub")}</dt>
        <dd>
          {s.error ? <span className="error">{s.error}</span> : s.version ? (s.commitDate ? t("Version {version} vom {datum}", { version: s.version, datum: fmt(s.commitDate) }) : t("Version {version}", { version: s.version })) : "–"}
          {s.version && !s.signed && !s.error ? <span className="warn"> {t("(nicht signiert, wird nicht eingespielt)")}</span> : null}
        </dd>
        <dt>{t("Geprüft")}</dt>
        <dd>{s.checking || busy ? t("läuft gerade …") : s.checkedAt ? fmt(s.checkedAt) : t("noch nie")}</dd>
        <dt>{t("Version wählen")}</dt>
        <dd>
          {s.versions.length === 0 ? (
            <span className="muted">{t("Noch keine Versionen auf GitHub (Tags v…). „Jetzt prüfen“ holt die Liste.")}</span>
          ) : (
            <span className="row">
              <select value={pick} disabled={busy || s.installing} onChange={(e) => setPick(e.target.value)}>
                <option value="">{t("– bestimmte Version –")}</option>
                {s.versions.map((v) => (
                  <option key={v.version} value={v.version}>
                    {v.version}
                    {v.test ? ` · ${t("Beta")}` : ""}
                    {v.version === s.current ? ` · ${t("läuft")}` : ""}
                  </option>
                ))}
              </select>
              <button type="button" className="ghost" disabled={!pick || pick === s.current || busy || s.installing} onClick={() => void installVersion(pick)}>
                <Download size={14} /> {t("Einspielen")}
              </button>
              <span className="muted small">{t("Zur Auswahl stehen alle veröffentlichten Versionen ab 0.3.0.")}</span>
            </span>
          )}
        </dd>
      </dl>
      {s.note && <p className="warn small">{s.note}</p>}
      <p className="muted small">
        {t(
          "Geprüft und eingespielt wird nur der gewählte Zweig, auch bei der automatischen Prüfung alle 6 Stunden. Nach dem Umstellen erscheint der Stand dieses Zweigs zum Einspielen; zurück auf main geht auch auf eine ältere Version.",
        )}
      </p>
      <div className="row">
        <button type="button" className="ghost" disabled={busy || s.checking} onClick={() => void run(() => checkNow())}>
          <RefreshCw size={14} /> {t("Jetzt prüfen")}
        </button>
        {s.available && (
          <button type="button" disabled={s.installing} onClick={() => void install()}>
            <Download size={14} /> {s.branch && s.deployedBranch && s.branch !== s.deployedBranch
              ? t("Zweig {zweig} einspielen", { zweig: s.branch })
              : t("Version {version} einspielen", { version: s.version ?? "" })}
          </button>
        )}
        {s.installing && (
          <button type="button" className="ghost" onClick={openUpdateProgress}>
            <ScrollText size={14} /> {t("Protokoll ansehen")}
          </button>
        )}
      </div>
    </div>
  );
}
