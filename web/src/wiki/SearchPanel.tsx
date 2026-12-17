// Panel "search": Volltextsuche mit rg in einem Stammordner (Wiki, Projekte, …) oder einem Unterordner.
// Treffer nach Datei gruppiert; Klick öffnet die Datei im Editor an der Zeile.
import type { IDockviewPanelProps } from "dockview-react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { SearchMatch, SearchResponse } from "../../../shared/src/wiki.ts";
import { useRoots } from "../files/fileApi.ts";
import { openInEditor } from "../files/open.ts";
import { wikiApi } from "./wikiApi.ts";
import { t, tn } from "../../../shared/src/i18n.ts";
import { panelWindow } from "../panels/panel-window.ts";

type Params = { root?: string; path?: string; q?: string };

function Highlight({ m }: { m: SearchMatch }) {
  const parts: ReactNode[] = [];
  let pos = 0;
  m.ranges.forEach(([a, b], i) => {
    if (a > pos) parts.push(m.text.slice(pos, a));
    parts.push(<mark key={i}>{m.text.slice(a, b)}</mark>);
    pos = b;
  });
  parts.push(m.text.slice(pos));
  return <>{parts}</>;
}

// Im Fenster über der Arbeitsfläche (PanelWindow) gibt es keine dockview-API (panel ist dann undefined).
export function SearchPanel({ api: panel, params: given }: IDockviewPanelProps<Params>) {
  const params: Params = given ?? {};
  const { roots } = useRoots();
  const [root, setRoot] = useState(params.root ?? "wiki");
  const [path, setPath] = useState(params.path ?? "");
  const [q, setQ] = useState(params.q ?? "");
  const [regex, setRegex] = useState(false);
  const [caseSensitive, setCase] = useState(false);
  const [word, setWord] = useState(false);
  const [glob, setGlob] = useState("");
  const [res, setRes] = useState<SearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    if (panel) panel.updateParameters({ root, path, q });
    else panelWindow.remember("search", { root, path, q });
  }, [panel, root, path, q]);

  const run = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!q.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const r = await wikiApi.search({ root, path: path.trim().replace(/^\/+|\/+$/g, ""), q, regex, caseSensitive, word, glob });
      setRes(r);
      setCollapsed(new Set());
      panel?.setTitle(t("Suche · {begriff}", { begriff: q.length > 20 ? `${q.slice(0, 20)}…` : q }));
    } catch (err) {
      setRes(null);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // Beim Öffnen mit Suchbegriff (z. B. aus einem anderen Panel) gleich suchen
  useEffect(() => {
    if (params.q) void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // im Fenster: Fenster schließen, damit der Editor dahinter zu sehen ist (die Suche bleibt gemerkt)
  const openHit = (file: string, line: number) => {
    if (!panel) panelWindow.close();
    void openInEditor({ root, path: file }, { line });
  };

  const toggle = (p: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n;
    });

  return (
    <div className="panel-scroll stack">
      <form className="stack" onSubmit={run}>
        <div className="row">
          <input ref={input} className="grow" placeholder={t("Suchen …")} value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="submit" disabled={busy || !q.trim()} title={t("Suchen (Enter)")}>
            <Search size={15} />
          </button>
        </div>
        <div className="row wrap small">
          <select value={root} onChange={(e) => setRoot(e.target.value)} title={t("Stammordner")}>
            {roots.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
          <input className="grow" placeholder={t("Unterordner (optional)")} value={path} onChange={(e) => setPath(e.target.value)} />
          <input placeholder={t("Dateien, z. B. *.md")} value={glob} onChange={(e) => setGlob(e.target.value)} style={{ width: "9em" }} />
        </div>
        <div className="row wrap small">
          <label className="switch">
            <input type="checkbox" checked={caseSensitive} onChange={(e) => setCase(e.target.checked)} />
            <span>{t("Groß/klein")}</span>
          </label>
          <label className="switch">
            <input type="checkbox" checked={word} onChange={(e) => setWord(e.target.checked)} />
            <span>{t("Ganzes Wort")}</span>
          </label>
          <label className="switch">
            <input type="checkbox" checked={regex} onChange={(e) => setRegex(e.target.checked)} />
            <span>{t("Regulärer Ausdruck")}</span>
          </label>
        </div>
      </form>
      {error && <p className="error">{error}</p>}
      {busy && <p className="muted small">{t("Suche …")}</p>}
      {res && !busy && (
        <p className="muted small">
          {tn(res.files.length, "{treffer} Treffer in 1 Datei", "{treffer} Treffer in {n} Dateien", { treffer: res.total })}
          {res.truncated ? " " + t("– abgebrochen, bitte genauer suchen (Grenze in den Einstellungen)") : ""}
        </p>
      )}
      {res?.files.map((f) => (
        <div key={f.path} className="search-file">
          <button className="link-btn search-file-name" onClick={() => toggle(f.path)} title={f.path}>
            {collapsed.has(f.path) ? <ChevronRight size={13} /> : <ChevronDown size={13} />} {f.path} <span className="badge muted">{f.matches.length}</span>
          </button>
          {!collapsed.has(f.path) &&
            f.matches.map((m, i) => (
              <button key={i} className="search-hit" onClick={() => openHit(f.path, m.line)}>
                <span className="search-line">{m.line}</span>
                <span className="search-text">
                  <Highlight m={m} />
                </span>
              </button>
            ))}
        </div>
      ))}
    </div>
  );
}
