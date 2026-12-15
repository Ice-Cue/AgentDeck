// Einstellungen → System: Update-Zweig von AgentDeck, Systempakete der VM (apt) und Neustart.
// Zeigt alle verfügbaren Updates (apt list --upgradable), „Paketlisten holen“ (apt update),
// „Alle aktualisieren“ (apt upgrade) mit Live-Protokoll und – wenn ein Update es verlangt – den Neustart.
// Die Root-Arbeit machen Helfer auf der VM (install/templates/agentdeck-apt, agentdeck-reboot).
import { Power, RefreshCw, ShieldAlert, Download } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SystemPackagesStatus } from "../../../../shared/src/api.ts";
import { fmtDateTime, t, tn } from "../../../../shared/src/i18n.ts";
import { api } from "../../api.ts";
import { setState, toast } from "../../state/store.ts";
import { useTerminals } from "../../terminal/useTerminals.ts";
import { confirmDialog } from "../../ui/dialogs.tsx";
import { UpdateBranchSection } from "../../ui/Updates.tsx";

const fmt = (ms: number) => fmtDateTime(ms);

export async function askReboot(): Promise<void> {
  const ok = await confirmDialog({
    title: t("VM jetzt neu starten?"),
    text: t("Ein Systemupdate verlangt einen Neustart. AgentDeck ist dabei etwa eine Minute nicht erreichbar und verbindet sich danach von selbst neu. Laufende Terminal- und KI-Sitzungen werden beendet; ungesicherte Änderungen im Editor gehen verloren."),
    confirmLabel: t("Neu starten"),
    danger: true,
  });
  if (!ok) return;
  try {
    await api.systemReboot();
    toast(t("Die VM startet neu …"), "info");
  } catch (err) {
    toast((err as Error).message, "error");
  }
}

export function SystemView() {
  const [s, setS] = useState<SystemPackagesStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const logRef = useRef<HTMLPreElement>(null);
  const { terminals } = useTerminals();
  const running = terminals.filter((term) => term.endedAt === null).length;

  const load = useCallback(async () => {
    try {
      const next = await api.systemPackages();
      setS(next);
      // Kopfzeile („Neustart ausstehend“) gleich mitziehen
      setState((st) => (st.system ? { system: { ...st.system, rebootRequired: next.rebootRequired } } : {}));
    } catch (err) {
      toast((err as Error).message, "error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // während eines Laufs alle 1,5 s nachsehen
  useEffect(() => {
    if (!s?.running) return;
    const timer = window.setTimeout(() => void load(), 1500);
    return () => window.clearTimeout(timer);
  }, [s, load]);

  // Protokoll mitscrollen
  useEffect(() => {
    const el = logRef.current;
    if (el && s?.running) el.scrollTop = el.scrollHeight;
  }, [s?.log, s?.running]);

  async function run(action: "update" | "upgrade") {
    if (action === "upgrade") {
      const n = s?.packages.length ?? 0;
      const ok = await confirmDialog({
        title: n ? tn(n, "1 Paket aktualisieren?", "{n} Pakete aktualisieren?") : t("Pakete aktualisieren?"),
        text: t("Holt zuerst die aktuellen Paketlisten und spielt dann alle verfügbaren Updates ein (apt upgrade, es wird nichts entfernt). Dienste werden dabei nicht automatisch neu gestartet, Terminal-Sitzungen laufen weiter. Das Protokoll erscheint hier live."),
        confirmLabel: t("Aktualisieren"),
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      await api.systemPackagesRun(action);
      // der Helfer startet über die path-Unit; kurz warten, dann laufend nachsehen
      await new Promise((r) => setTimeout(r, 600));
      await load();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  if (!s) return <p className="muted">{t("Lade …")}</p>;

  const q = filter.trim().toLowerCase();
  const list = q ? s.packages.filter((p) => p.name.toLowerCase().includes(q)) : s.packages;
  const security = s.packages.filter((p) => p.security).length;

  return (
    <div className="stack">
      <div className="settings-section">
        <h3 className="settings-section-title">{t("AgentDeck-Updates")}</h3>
        <UpdateBranchSection />
      </div>

      <div className="settings-section">
        <h3 className="settings-section-title">{t("Neustart der VM")}</h3>
        {s.rebootRequired ? (
          <div className="notice warn">
            <p>
              {t("Ein Systemupdate verlangt einen Neustart der VM.")}
              {s.rebootPackages.length > 0 && <span className="small"> {t("Auslöser: {pakete}.", { pakete: s.rebootPackages.join(", ") })}</span>}
              {running > 0 && (
                <span className="small">
                  {" "}
                  {tn(running, "Gerade läuft 1 Terminal-Sitzung, die dabei endet.", "Gerade laufen {n} Terminal-Sitzungen, die dabei enden.")}
                </span>
              )}
            </p>
            {s.rebootSupported ? (
              <button className="danger" disabled={s.running} onClick={() => void askReboot()} title={s.running ? t("Erst nach der Paketaktualisierung") : undefined}>
                <Power size={14} /> {t("VM jetzt neu starten …")}
              </button>
            ) : (
              <p className="muted small">{t("Der Helfer für den Neustart fehlt noch (wird beim nächsten Einspielen von AgentDeck eingerichtet).")}</p>
            )}
          </div>
        ) : (
          <p className="muted">{t("Kein Neustart ausstehend.")}</p>
        )}
      </div>

      <div className="settings-section">
        <h3 className="settings-section-title">{t("Systempakete (apt)")}</h3>
        {!s.supported && (
          <p className="notice warn small">
            {t("Der Helfer für Systempakete fehlt noch (wird beim nächsten Einspielen von AgentDeck eingerichtet). Die Liste unten ist trotzdem aktuell.")}
          </p>
        )}
        <p className="small">
          {s.packages.length === 0 ? (
            <>{t("Alle Pakete sind aktuell.")}</>
          ) : security > 0 ? (
            <>{tn(s.packages.length, "1 Update verfügbar, davon {sicher} Sicherheitsupdate(s).", "{n} Updates verfügbar, davon {sicher} Sicherheitsupdate(s).", { sicher: security })}</>
          ) : (
            <>{tn(s.packages.length, "1 Update verfügbar.", "{n} Updates verfügbar.")}</>
          )}{" "}
          <span className="muted">{t("Paketlisten vom {zeit}.", { zeit: s.listsUpdatedAt ? fmt(s.listsUpdatedAt) : "–" })}</span>
        </p>
        <div className="row">
          <button className="ghost" disabled={!s.supported || s.running || busy} onClick={() => void run("update")} title={t("apt update: holt die aktuellen Paketlisten")}>
            <RefreshCw size={14} /> {t("Paketlisten holen")}
          </button>
          <button disabled={!s.supported || s.running || busy || s.packages.length === 0} onClick={() => void run("upgrade")} title="apt update + apt upgrade">
            <Download size={14} /> {t("Alle aktualisieren")}
          </button>
          {s.running && <span className="muted small">{t("läuft …")}</span>}
        </div>

        {s.packages.length > 0 && (
          <>
            {s.packages.length > 10 && <input placeholder={t("Pakete filtern …")} value={filter} onChange={(e) => setFilter(e.target.value)} />}
            <div className="apt-list">
              <table>
                <thead>
                  <tr>
                    <th>{t("Paket")}</th>
                    <th>{t("Installiert")}</th>
                    <th>{t("Neu")}</th>
                    <th>{t("Quelle")}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((p) => (
                    <tr key={p.name}>
                      <td>
                        {p.security && <ShieldAlert size={13} className="apt-security" aria-label={t("Sicherheitsupdate")} />} {p.name}
                      </td>
                      <td className="muted">{p.from}</td>
                      <td>{p.to}</td>
                      <td className="muted">{p.suite}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {s.log && (
          <details open={s.running || undefined}>
            <summary className="small">{s.running ? t("Protokoll (läuft)") : s.logAt ? t("Protokoll vom {zeit}", { zeit: fmt(s.logAt) }) : t("Protokoll")}</summary>
            <pre ref={logRef} className="publish-log apt-log">
              {s.log}
            </pre>
          </details>
        )}
      </div>
    </div>
  );
}
