// „Was ist neu?“: Änderungen je Version aus shared/defaults/changelog.json (neueste zuerst).
// Aufruf: openChangelog(); markiert die laufende Version.
import { Sparkles } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { baseVersion } from "../../../shared/src/version.ts";
import { changelogItems, fmtDate as fmtLocalDate, t } from "../../../shared/src/i18n.ts";
import { useAppState } from "../state/store.ts";

export interface ChangelogEntry {
  version: string;
  date: string;
  items: string[];
  items_en?: string[];
}
// eigene Datei im Build: wird nur nach einem Update und in diesem Fenster gebraucht
export const loadChangelog = (): Promise<ChangelogEntry[]> => import("../../../shared/defaults/changelog.json").then((m) => m.default as ChangelogEntry[]);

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
  const [entries, setEntries] = useState<ChangelogEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    setFailed(false);
    loadChangelog().then(setEntries, () => setFailed(true));
  }, [isOpen]);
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
          {!entries && <p className="muted">{failed ? t("Änderungen ließen sich nicht laden. Bitte die Seite neu laden.") : t("Lade …")}</p>}
          {entries?.map((e) => (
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
