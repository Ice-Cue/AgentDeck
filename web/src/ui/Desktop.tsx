// AgentDeck Desktop (App für Windows und Linux): Abschnitt in Einstellungen → Konto & Geräte (Download des
// neuesten Releases) und Hinweis, wenn AgentDeck in einer älteren Fassung der App läuft. Die App meldet sich über
// window.agentdeckDesktop = { version, platform } (Initialisierungsskript der App; version ab 0.2.2, platform ab
// 0.3.0 – ältere Fassungen gab es nur für Windows).
import { Download, ExternalLink, MonitorDown, Package, RefreshCw, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { DesktopRelease, DesktopReleaseInfo } from "../../../shared/src/api.ts";
import { fmtDate, t } from "../../../shared/src/i18n.ts";
import { compareVersions } from "../../../shared/src/version.ts";
import { api } from "../api.ts";

const DISMISS_KEY = "agentdeck.desktopUpdateDismissed";

type Platform = "windows" | "linux";

const desktopInfo = () => (window as unknown as { agentdeckDesktop?: { version?: unknown; platform?: unknown } }).agentdeckDesktop;

// Version der App, in der diese Seite läuft (null = normaler Browser)
export function desktopAppVersion(): string | null {
  const v = desktopInfo()?.version;
  return typeof v === "string" && /^\d+(\.\d+){1,3}$/.test(v) ? v : null;
}

// System der App (null = normaler Browser); Fassungen vor 0.3.0 melden keins und liefen nur unter Windows
function desktopAppPlatform(): Platform | null {
  if (!desktopAppVersion()) return null;
  return desktopInfo()?.platform === "linux" ? "linux" : "windows";
}

// Für die Reihenfolge der Downloads: System der App, im Browser nach dem User-Agent geraten
function preferredPlatform(): Platform {
  const app = desktopAppPlatform();
  if (app) return app;
  const ua = navigator.userAgent;
  return /Linux|X11/.test(ua) && !/Android/.test(ua) ? "linux" : "windows";
}

// Datei für ein Update auf diesem System
function updateUrl(rel: DesktopRelease, platform: Platform): string | null {
  return platform === "linux" ? (rel.appImageUrl ?? rel.debUrl) : rel.setupUrl;
}

let cached: Promise<DesktopReleaseInfo> | null = null;
const loadLatest = (refresh = false) => {
  if (refresh || !cached) cached = api.desktopLatest(refresh).catch((err: Error) => ({ release: null, checkedAt: Date.now(), error: err.message }));
  return cached;
};

const link = (href: string, ghost: boolean, children: ReactNode) => (
  <a className={ghost ? "button ghost" : "button"} href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

function WindowsDownloads({ rel, primary, newer }: { rel: DesktopRelease; primary: boolean; newer: boolean }) {
  if (!rel.setupUrl && !rel.portableUrl) return null;
  return (
    <div className="row wrap">
      <strong className="small" style={{ minWidth: "4.5em" }}>Windows</strong>
      {rel.setupUrl &&
        link(
          rel.setupUrl,
          !primary,
          <>
            <Download size={14} /> {primary && newer ? t("Update herunterladen ({version})", { version: rel.version }) : t("Installer herunterladen ({version})", { version: rel.version })}
          </>,
        )}
      {rel.portableUrl &&
        link(
          rel.portableUrl,
          true,
          <>
            <MonitorDown size={14} /> {t("Ohne Installation (portable)")}
          </>,
        )}
    </div>
  );
}

function LinuxDownloads({ rel, primary, newer }: { rel: DesktopRelease; primary: boolean; newer: boolean }) {
  if (!rel.appImageUrl && !rel.debUrl) return null;
  return (
    <div className="row wrap">
      <strong className="small" style={{ minWidth: "4.5em" }}>Linux</strong>
      {rel.appImageUrl &&
        link(
          rel.appImageUrl,
          !primary,
          <>
            <Download size={14} /> {primary && newer ? t("Update herunterladen ({version})", { version: rel.version }) : t("AppImage herunterladen ({version})", { version: rel.version })}
          </>,
        )}
      {rel.debUrl &&
        link(
          rel.debUrl,
          !primary || !!rel.appImageUrl,
          <>
            <Package size={14} /> {t("Paket .deb (Debian, Ubuntu)")}
          </>,
        )}
    </div>
  );
}

export function DesktopAppView() {
  const [info, setInfo] = useState<DesktopReleaseInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const installed = desktopAppVersion();
  const platform = preferredPlatform();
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
  const reload = (
    <button className="icon-btn" title={t("Neu laden")} disabled={busy} onClick={() => void refresh()}>
      <RefreshCw size={15} />
    </button>
  );

  return (
    <div className="stack">
      <p className="muted small">
        {t("AgentDeck Desktop zeigt AgentDeck unter Windows und Linux in einem eigenen Fenster: ohne Adressleiste und Tabs, mit gespeicherter Anmeldung, Fenstergröße und -position. Beim ersten Start fragt die App nach der Adresse dieser AgentDeck-Instanz.")}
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
          {platform === "linux" ? (
            <>
              <LinuxDownloads rel={rel} primary newer={newer} />
              <WindowsDownloads rel={rel} primary={false} newer={false} />
            </>
          ) : (
            <>
              <WindowsDownloads rel={rel} primary newer={newer} />
              <LinuxDownloads rel={rel} primary={false} newer={false} />
            </>
          )}
          <div className="row wrap">
            {rel.releaseUrl &&
              link(
                rel.releaseUrl,
                true,
                <>
                  <ExternalLink size={14} /> {t("Was ist neu?")}
                </>,
              )}
            {reload}
          </div>
          <p className="muted tiny">
            {rel.publishedAt ? t("Veröffentlicht am {datum}.", { datum: fmtDate(rel.publishedAt) }) + " " : ""}
            {t("Adresse und Anmeldung bleiben bei einem Update erhalten.")}
          </p>
          <p className="muted tiny">
            {t("Windows: Installation nur für den eigenen Benutzer, ohne Adminrechte. Zum Aktualisieren den neuen Installer starten. Beim ersten Start warnt Windows evtl. vor einem unbekannten Herausgeber (Weitere Informationen → Trotzdem ausführen).")}
          </p>
          <p className="muted tiny">
            {t("Linux: Die AppImage braucht keine Installation (mit chmod +x ausführbar machen, dann starten), das .deb-Paket installiert sudo apt install ./<Datei>.deb. Nötig ist WebKitGTK 4.1 (libwebkit2gtk-4.1-0, ab Ubuntu 22.04 bzw. Debian 12).")}
          </p>
        </>
      ) : (
        <p className="muted small">
          {info.error ?? t("Es ist noch keine Version der Desktop-App veröffentlicht.")} {reload}
        </p>
      )}
    </div>
  );
}

// Hinweis unten, wenn AgentDeck in einer älteren App-Fassung läuft (je Version wegklickbar)
export function DesktopUpdateNotice() {
  const installed = desktopAppVersion();
  const platform = desktopAppPlatform();
  const [latest, setLatest] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY));
  useEffect(() => {
    if (!installed || !platform) return;
    void loadLatest().then((i) => {
      // nur hinweisen, wenn es die neue Fassung auch für dieses System gibt
      const u = i.release ? updateUrl(i.release, platform) : null;
      if (i.release && u) {
        setLatest(i.release.version);
        setUrl(u);
      }
    });
  }, [installed, platform]);
  if (!installed || !latest || !url || dismissed === latest || compareVersions(latest, installed) <= 0) return null;
  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, latest);
    setDismissed(latest);
  };
  return (
    <div className="update-notice card at-bottom" role="status">
      <span>{t("Neue Desktop-App verfügbar: {neu} (installiert: {alt}).", { neu: latest, alt: installed })}</span>
      <a className="button" href={url} target="_blank" rel="noopener noreferrer">
        <Download size={14} /> {platform === "linux" ? t("Herunterladen") : t("Installer herunterladen")}
      </a>
      <button className="icon-btn" title={t("Ausblenden")} onClick={dismiss}>
        <X size={15} />
      </button>
    </div>
  );
}
