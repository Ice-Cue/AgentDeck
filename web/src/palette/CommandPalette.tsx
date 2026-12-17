// Befehlspalette: alle Aktionen, Panels und Layout-Vorlagen durchsuchen und ausführen.
import { t } from "../../../shared/src/i18n.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatShortcut, effectiveKeymap } from "../keymap/keys.ts";
import { allActions, runAction } from "../registry/actions.ts";
import { isExpert, keymapOverrides, setState, useAppState } from "../state/store.ts";

// Einfache Suche: alle Wörter müssen vorkommen; Treffer am Wortanfang zuerst.
function score(text: string, query: string): number {
  const low = text.toLowerCase();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  let s = 0;
  for (const w of words) {
    const i = low.indexOf(w);
    if (i < 0) return -1;
    s += i === 0 || low[i - 1] === " " ? 2 : 1;
  }
  return s;
}

export function CommandPalette() {
  const open = useAppState((s) => s.paletteOpen);
  const bundle = useAppState((s) => s.bundle);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const keymap = useMemo(() => effectiveKeymap(keymapOverrides(bundle)), [bundle]);
  const results = useMemo(() => {
    if (!open) return [];
    const expert = isExpert();
    return allActions()
      .filter((a) => expert || !a.expert)
      .map((a) => ({ a, s: query ? score(`${a.category} ${a.title}`, query) : 0 }))
      .filter((r) => r.s >= 0)
      .sort((x, y) => y.s - x.s)
      .slice(0, 60)
      .map((r) => r.a);
    // bundle: Layout-Vorlagen können sich ändern
  }, [open, query, bundle]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
      window.setTimeout(() => input.current?.focus(), 0);
    }
  }, [open]);

  if (!open) return null;
  const close = () => setState({ paletteOpen: false });
  const run = (id: string) => {
    close();
    runAction(id);
  };

  return (
    <div className="overlay" onMouseDown={close}>
      <div className="palette" role="dialog" aria-label={t("Befehlspalette")} onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={input}
          placeholder={t("Befehl, Panel oder Layout suchen …")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
            else if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter" && results[index]) run(results[index].id);
          }}
        />
        <ul>
          {results.map((a, i) => (
            <li key={a.id} className={i === index ? "active" : ""} onMouseEnter={() => setIndex(i)} onClick={() => run(a.id)}>
              <span className="muted small">{a.category}</span>
              <span className="grow">{a.title}</span>
              {keymap[a.id]?.[0] && <kbd>{formatShortcut(keymap[a.id]![0]!)}</kbd>}
            </li>
          ))}
          {results.length === 0 && <li className="muted">{t("Nichts gefunden")}</li>}
        </ul>
      </div>
    </div>
  );
}
