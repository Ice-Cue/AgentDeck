// „Was ist neu?“: Änderungen je Version aus shared/defaults/changelog.json (neueste zuerst).
// Aufruf: openChangelog(); markiert die laufende Version.
import { Sparkles } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import changelog from "../../../shared/defaults/changelog.json";
import { baseVersion } from "../../../shared/src/version.ts";
import { changelogItems, fmtDate as fmtLocalDate, t } from "../../../shared/src/i18n.ts";
import { useAppState } from "../state/store.ts";

export interface ChangelogEntry {
  version: string;
  date: string;
  items: string[];
  items_en?: string[];
}
export const CHANGELOG = changelog as ChangelogEntry[];

let open = false;
const listeners = new Set<() => void>();
function set(v: boolean) {
  open = v;
  for (const l of listeners) l();
}
export function openChangelog(): void {
  set(true);
}

const fmtDate = (d: string) => fmtLocalDate(`${d}T12:00:00`, { day: "2-digit", month: "2-digit", year: "numeric" });

export function ChangelogHost() {
  const isOpen = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
  );
  // Vorabstand vom Zweig beta (0.3.1-beta.3) gehört zum Eintrag seiner Version
  const current = useAppState((s) => (s.system?.version ? baseVersion(s.system.version) : null));
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && set(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);
  if (!isOpen) return null;

  return (
    <div className="overlay" onMouseDown={() => set(false)}>
      <div className="dialog card changelog" role="dialog" aria-label={t("Was ist neu?")} onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="row">
          <Sparkles size={18} /> {t("Was ist neu?")}
        </h2>
        <div className="changelog-list">
          {CHANGELOG.map((e) => (
            <section key={e.version} className={e.version === current ? "current" : ""}>
              <h3>
                {t("Version {version}", { version: e.version })}
                <span className="muted small"> · {fmtDate(e.date)}</span>
                {e.version === current && <span className="badge ok">{t("läuft")}</span>}
              </h3>
              <ul>
                {changelogItems(e).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="row end">
          <button type="button" autoFocus onClick={() => set(false)}>
            {t("Schließen")}
          </button>
        </div>
      </div>
    </div>
  );
}
