// Hinweise rund um Updates:
// 1. Der Server meldet beim (Neu-)Verbinden seine Version („hello“). Weicht sie von der Version beim
//    Laden der Seite ab, läuft im Browser noch der alte Stand → „Neu laden“.
// 2. Nach dem Laden einer neueren Version als beim letzten Besuch: einmal „Neu in Version …“ mit
//    Link auf „Was ist neu?“. Die zuletzt gesehene Version merkt sich der Browser.
import { RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import type { ServerEvent } from "../../../shared/src/api.ts";
import { changelogItems, t } from "../../../shared/src/i18n.ts";
import { baseVersion } from "../../../shared/src/version.ts";
import { type ChangelogEntry, loadChangelog, openChangelog } from "./Changelog.tsx";

const SEEN_KEY = "agentdeck.lastSeenVersion";
let loadedVersion: string | null = null;

function readSeen(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}
function writeSeen(v: string): void {
  try {
    localStorage.setItem(SEEN_KEY, v);
  } catch {
    // ohne Speicher: Hinweis kommt beim nächsten Laden erneut, schadet nicht
  }
}

export function UpdateNotice() {
  const [next, setNext] = useState<string | null>(null);
  const [fresh, setFresh] = useState<{ version: string; entry: ChangelogEntry } | null>(null);

  useEffect(() => {
    const h = (e: Event) => {
      const ev = (e as CustomEvent<ServerEvent>).detail;
      if (ev.type !== "hello" || typeof ev.version !== "string") return;
      if (loadedVersion === null) {
        loadedVersion = ev.version;
        const seen = readSeen();
        // erster Besuch überhaupt: nichts zeigen, nur merken
        if (seen === null) writeSeen(ev.version);
        else if (seen !== ev.version) {
          const version = ev.version;
          void loadChangelog().then(
            (all) => {
              const entry = all.find((c) => c.version === baseVersion(version));
              if (entry) setFresh({ version, entry });
            },
            () => {}, // Hinweis kommt beim nächsten Laden
          );
        }
      } else if (ev.version !== loadedVersion) setNext(ev.version);
    };
    window.addEventListener("agentdeck:event", h);
    return () => window.removeEventListener("agentdeck:event", h);
  }, []);

  if (next) {
    return (
      <div className="update-notice card" role="status">
        <span>
          {t("AgentDeck wurde aktualisiert ({alt} → {neu}). Neu laden, um die neue Version zu nutzen.", { alt: loadedVersion ?? "", neu: next })}
        </span>
        <button onClick={() => window.location.reload()}>
          <RefreshCw size={14} /> {t("Neu laden")}
        </button>
        <button className="ghost" onClick={() => setNext(null)}>
          {t("Später")}
        </button>
      </div>
    );
  }
  if (fresh) {
    const items = changelogItems(fresh.entry);
    const done = () => {
      writeSeen(fresh.version);
      setFresh(null);
    };
    return (
      <div className="update-notice card" role="status">
        <span>
          <strong>{t("Neu in Version {version}:", { version: fresh.version })}</strong> {items[0]?.replace(/^(Neu|New):\s*/, "")}
          {items.length > 1 ? ` ${t("(+{n} weitere)", { n: items.length - 1 })}` : ""}
        </span>
        <button
          onClick={() => {
            done();
            openChangelog();
          }}
        >
          <Sparkles size={14} /> {t("Was ist neu?")}
        </button>
        <button className="ghost" onClick={done}>
          {t("OK")}
        </button>
      </div>
    );
  }
  return null;
}
