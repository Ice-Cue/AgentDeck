// AgentDeck Desktop (Windows-App): Abschnitt in Einstellungen → Konto & Geräte (Download des neuesten Releases)
// und Hinweis, wenn AgentDeck in einer älteren Fassung der App läuft. Die App meldet sich über
// window.agentdeckDesktop = { version } (Initialisierungsskript der App, ab 0.2.2).
import { Download, ExternalLink, MonitorDown, RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { DesktopReleaseInfo } from "../../../shared/src/api.ts";
import { fmtDate, t } from "../../../shared/src/i18n.ts";
import { compareVersions } from "../../../shared/src/version.ts";
import { api } from "../api.ts";

const DISMISS_KEY = "agentdeck.desktopUpdateDismissed";

// Version der App, in der diese Seite läuft (null = normaler Browser)
export function desktopAppVersion(): string | null {
  const v = (window as unknown as { agentdeckDesktop?: { version?: unknown } }).agentdeckDesktop?.version;
  return typeof v === "string" && /^\d+(\.\d+){1,3}$/.test(v) ? v : null;
}

let cached: Promise<DesktopReleaseInfo> | null = null;
const loadLatest = (refresh = false) => {
  if (refresh || !cached) cached = api.desktopLatest(refresh).catch((err: Error) => ({ release: null, checkedAt: Date.now(), error: err.message }));
  return cached;
};

export function DesktopAppView() {
  const [info, setInfo] = useState<DesktopReleaseInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const installed = desktopAppVersion();
  useEffect(() => {
    void loadLatest().then(setInfo);
  }, []);
  const refresh = async () => {
    setBusy(true);
    setInfo(await loadLatest(true));
    setBusy(false);
  };
  const rel = info?.release ?? null;
  const newer = !!(rel && installed && compareVersions(rel.version, installed) > 0);

  return (
    <div className="stack">
      <p className="muted small">
        {t("AgentDeck Desktop zeigt AgentDeck unter Windows in einem eigenen Fenster: ohne Adressleiste und Tabs, mit gespeicherter Anmeldung, Fenstergröße und -position. Beim ersten Start fragt die App nach der Adresse dieser AgentDeck-Instanz. Installation nur für den eigenen Benutzer, ohne Adminrechte.")}
      </p>
      {installed && (
        <p className="small">
          {t("Du nutzt gerade die Desktop-App {version}.", { version: installed })}{" "}
          {rel && !newer && <span className="badge ok">{t("aktuell")}</span>}
          {newer && <span className="badge warn">{t("Update verfügbar: {version}", { version: rel!.version })}</span>}
        </p>
      )}
      {!info ? (
        <p className="muted small">{t("Lade …")}</p>
      ) : rel ? (
        <>
          <div className="row wrap">
            <a className="button" href={rel.setupUrl} target="_blank" rel="noopener noreferrer">
              <Download size={14} /> {newer ? t("Update herunterladen ({version})", { version: rel.version }) : t("Installer herunterladen ({version})", { version: rel.version })}
            </a>
            {rel.portableUrl && (
              <a className="button ghost" href={rel.portableUrl} target="_blank" rel="noopener noreferrer">
                <MonitorDown size={14} /> {t("Ohne Installation (portable)")}
              </a>
            )}
            {rel.releaseUrl && (
              <a className="button ghost" href={rel.releaseUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14} /> {t("Was ist neu?")}
              </a>
            )}
            <button className="icon-btn" title={t("Neu laden")} disabled={busy} onClick={() => void refresh()}>
              <RefreshCw size={15} />
            </button>
          </div>
          <p className="muted tiny">
            {rel.publishedAt ? t("Veröffentlicht am {datum}.", { datum: fmtDate(rel.publishedAt) }) + " " : ""}
            {t("Zum Aktualisieren den Installer starten: Er ersetzt die App, Adresse und Anmeldung bleiben erhalten. Windows warnt beim ersten Start evtl. vor einem unbekannten Herausgeber (Weitere Informationen → Trotzdem ausführen).")}
          </p>
        </>
      ) : (
        <p className="muted small">
          {info.error ?? t("Es ist noch keine Version der Desktop-App veröffentlicht.")}{" "}
          <button className="icon-btn" title={t("Neu laden")} disabled={busy} onClick={() => void refresh()}>
            <RefreshCw size={15} />
          </button>
        </p>
      )}
    </div>
  );
}

// Hinweis unten, wenn AgentDeck in einer älteren App-Fassung läuft (je Version wegklickbar)
export function DesktopUpdateNotice() {
  const installed = desktopAppVersion();
  const [latest, setLatest] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY));
  useEffect(() => {
    if (!installed) return;
    void loadLatest().then((i) => {
      if (i.release) {
        setLatest(i.release.version);
        setUrl(i.release.setupUrl);
      }
    });
  }, [installed]);
  if (!installed || !latest || !url || dismissed === latest || compareVersions(latest, installed) <= 0) return null;
  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, latest);
    setDismissed(latest);
  };
  return (
    <div className="update-notice card at-bottom" role="status">
      <span>{t("Neue Desktop-App verfügbar: {neu} (installiert: {alt}).", { neu: latest, alt: installed })}</span>
      <a className="button" href={url} target="_blank" rel="noopener noreferrer">
        <Download size={14} /> {t("Installer herunterladen")}
      </a>
      <button className="icon-btn" title={t("Ausblenden")} onClick={dismiss}>
        <X size={15} />
      </button>
    </div>
  );
}
