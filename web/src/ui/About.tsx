// „Über AgentDeck“: Version, eingespielter Stand und Credits. Fester letzter Eintrag
// der Bereichsleiste (und im „Mehr“-Menü am Handy), nicht ausblendbar.
import { Bug, ExternalLink, Globe, Sparkles } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { fmtDateTime, t } from "../../../shared/src/i18n.ts";
import { useAppState } from "../state/store.ts";
import { openBugReport } from "./BugReport.tsx";
import { openChangelog } from "./Changelog.tsx";
import { openUpdates, useUpdateStatus } from "./Updates.tsx";

// PayPal.me-Name für den Spendenknopf; leer = Knopf ausgeblendet
const PAYPAL_ME = "IceCueDE";

// GitHub-Zeichen (Octicon „mark-github“, MIT); Lucide 1.x hat keine Markensymbole mehr
function Github({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

let open = false;
const listeners = new Set<() => void>();
function setOpen(v: boolean) {
  open = v;
  for (const l of listeners) l();
}

export function openAbout(): void {
  setOpen(true);
}

const fmt = (ms: number) => fmtDateTime(ms, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function AboutHost() {
  const isOpen = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
  );
  const system = useAppState((s) => s.system);
  const update = useUpdateStatus();
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);
  if (!isOpen) return null;

  return (
    <div className="overlay" onMouseDown={() => setOpen(false)}>
      <div className="dialog card about" role="dialog" aria-label={t("Über AgentDeck")} onMouseDown={(e) => e.stopPropagation()}>
        <h2>AgentDeck</h2>
        <p className="muted">{t("Selbst gehostete Weboberfläche für KI-Coding-CLIs.")}</p>
        <dl className="about-facts">
          <dt>{t("Version")}</dt>
          <dd>
            {system?.version ?? "…"}{" "}
            <button
              type="button"
              className="link-btn about-whatsnew"
              onClick={() => {
                setOpen(false);
                openChangelog();
              }}
            >
              <Sparkles size={12} /> {t("Was ist neu?")}
            </button>
          </dd>
          {update?.supported && (
            <>
              <dt>{t("Updates")}</dt>
              <dd>
                <button
                  type="button"
                  className={`link-btn ${update.available ? "update-available" : ""}`}
                  onClick={() => {
                    setOpen(false);
                    openUpdates();
                  }}
                >
                  {update.available
                    ? t("Version {version} verfügbar – Details", { version: update.version ?? "" })
                    : update.error
                      ? t("Prüfung fehlgeschlagen – Details")
                      : t("aktuell – Details")}
                </button>
              </dd>
            </>
          )}
          <dt>{t("Stand")}</dt>
          <dd>{system?.revision ? <code>{system.revision}</code> : t("unbekannt")}</dd>
          {system?.deployedAt ? (
            <>
              <dt>{t("Eingespielt")}</dt>
              <dd>{fmt(system.deployedAt)}</dd>
            </>
          ) : null}
          <dt>{t("Lizenz")}</dt>
          <dd>
            <a href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noopener noreferrer">
              AGPL-3.0
            </a>{" "}
            ·{" "}
            <a href="https://github.com/Ice-Cue/AgentDeck" target="_blank" rel="noopener noreferrer">
              {t("Quellcode")}
            </a>
          </dd>
          {system?.hostname ? (
            <>
              <dt>{t("Server")}</dt>
              <dd>{system.hostname}</dd>
            </>
          ) : null}
        </dl>
        <p className="about-credits">
          {t("Entwickelt von {name}", { name: "Ice-Cue" })}
        </p>
        <p className="about-links">
          <a href="https://ice-cue.de" target="_blank" rel="noopener noreferrer">
            <Globe size={14} /> ice-cue.de
          </a>
          <a href="https://github.com/Ice-Cue" target="_blank" rel="noopener noreferrer">
            <Github size={14} /> github.com/Ice-Cue
          </a>
        </p>
        <p className="muted tiny">© {new Date(system?.deployedAt ?? Date.now()).getFullYear()} Ice-Cue</p>
        <div className="row end">
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setOpen(false);
              openBugReport();
            }}
          >
            <Bug size={14} /> {t("Fehler melden")}
          </button>
          {PAYPAL_ME && (
            <a className="button ghost about-donate" href={`https://paypal.me/${PAYPAL_ME}`} target="_blank" rel="noopener noreferrer">
              <span aria-hidden="true">☕</span> Buy me a Coffee <ExternalLink size={12} />
            </a>
          )}
          <button type="button" autoFocus onClick={() => setOpen(false)}>
            {t("Schließen")}
          </button>
        </div>
      </div>
    </div>
  );
}
