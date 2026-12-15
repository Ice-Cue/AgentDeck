// Tastenkürzel des KI-Werkzeugs einer Sitzung (Claude Code, Codex, pi …): Knopf in der Bereichskopfzeile,
// Liste als Aufklapper darunter. Die Kürzel stehen als Daten beim Anbieter (providers.json → shortcuts).
import { TriangleAlert } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, type ProviderView } from "../api.ts";
import { BROWSER_RESERVED, formatShortcut, shortcutWarning } from "../keymap/keys.ts";
import { toast } from "../state/store.ts";
import { t } from "../../../shared/src/i18n.ts";

interface Request {
  x: number; // rechte Kante des Knopfs
  y: number;
  providerId: string;
  providerName: string;
}

let current: Request | null = null;
let providers: ProviderView[] | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
let version = 0;
function notify(): void {
  version++;
  for (const l of listeners) l();
}

function loadProviders(): Promise<void> {
  loading ??= api
    .providers()
    .then((r) => {
      providers = r.providers;
      notify();
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

export function showProviderShortcuts(el: HTMLElement, providerId: string, providerName: string): void {
  // zweiter Klick auf denselben Knopf schließt
  if (current?.providerId === providerId) return closeProviderShortcuts();
  const r = el.getBoundingClientRect();
  current = { x: r.right, y: r.bottom + 4, providerId, providerName };
  notify();
  // bei jedem Öffnen frisch holen (Anbieter können inzwischen geändert sein); bis dahin der letzte Stand
  void loadProviders().catch((err: Error) => toast(err.message, "error"));
}

export function closeProviderShortcuts(): void {
  current = null;
  notify();
}

// eine Alternative: Folge von Kombinationen mit Leerzeichen getrennt ("Ctrl+X Ctrl+K", "Escape Escape")
function Keys({ seq }: { seq: string }) {
  const chords = seq.split(" ").filter(Boolean);
  return (
    <span className="kb-seq">
      {chords.map((c, i) => (
        <kbd key={i}>{formatShortcut(c)}</kbd>
      ))}
    </span>
  );
}

export function ProviderShortcutsHost() {
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
  const req = current;
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });

  // rechtsbündig unter dem Knopf, im Fenster halten
  useLayoutEffect(() => {
    if (!req || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({
      x: Math.max(4, Math.min(req.x - r.width, window.innerWidth - r.width - 4)),
      y: Math.max(4, Math.min(req.y, window.innerHeight - r.height - 4)),
    });
  }, [req, providers]);

  useEffect(() => {
    if (!req) return;
    const close = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      // Klick auf den eigenen Knopf schließt über showProviderShortcuts
      if (e.target instanceof Element && e.target.closest(".ad-shortcuts-btn")) return;
      closeProviderShortcuts();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeProviderShortcuts();
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("resize", closeProviderShortcuts);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", closeProviderShortcuts);
    };
  }, [req]);

  if (!req) return null;
  const provider = providers?.find((p) => p.id === req.providerId);
  const list = provider?.shortcuts ?? [];
  const groups = [...new Set(list.map((s) => s.group))];
  const reserved = list.some((s) => s.keys.some((k) => k.split(" ").some((c) => BROWSER_RESERVED.has(c))));
  return (
    <div ref={ref} className="menu context-menu shortcuts-popup" role="dialog" aria-label={t("Tastenkürzel von {anbieter}", { anbieter: provider?.name ?? req.providerName })} style={{ left: pos.x, top: pos.y }}>
      <div className="menu-title">{t("Tastenkürzel von {anbieter}", { anbieter: provider?.name ?? req.providerName })}</div>
      {!providers ? (
        <p className="muted small shortcuts-empty">{t("Lade …")}</p>
      ) : list.length === 0 ? (
        <p className="muted small shortcuts-empty">{t("Für diesen Anbieter sind keine Tastenkürzel hinterlegt.")}</p>
      ) : (
        // eine Tabelle für alle Gruppen, damit die Spalten über die Gruppen hinweg bündig stehen
        <table className="shortcuts-table">
          {groups.map((g) => (
            <tbody key={g}>
              <tr>
                <th colSpan={2}>{g}</th>
              </tr>
              {list
                .filter((s) => s.group === g)
                .map((s, i) => {
                  const warn = s.keys
                    .flatMap((k) => k.split(" "))
                    .map((c) => (BROWSER_RESERVED.has(c) ? shortcutWarning(c) : null))
                    .find(Boolean);
                  return (
                    <tr key={i}>
                      <td className="shortcuts-keys">
                        {s.keys.map((k, j) => (
                          <span key={j} className="shortcuts-alt">
                            {j > 0 && <span className="muted">&nbsp;/ </span>}
                            <Keys seq={k} />
                          </span>
                        ))}
                        {warn && (
                          <span className="shortcuts-warn" title={warn}>
                            <TriangleAlert size={12} />
                          </span>
                        )}
                      </td>
                      <td>{s.label}</td>
                    </tr>
                  );
                })}
            </tbody>
          ))}
        </table>
      )}
      {provider?.shortcutsHelp && <p className="muted tiny shortcuts-help">{provider.shortcutsHelp}</p>}
      {reserved && (
        <p className="muted tiny shortcuts-help">
          <TriangleAlert size={12} /> {t("Markierte Kürzel hält der Browser meist zurück; sie kommen dann nicht im Terminal an.")}
        </p>
      )}
    </div>
  );
}
