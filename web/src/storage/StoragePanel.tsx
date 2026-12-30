// Panel „Speicherplatz“: gefahrlos Löschbares (mit Auswahl) und die größten Ordner und Dateien zum Durchklicken.
// Eigene Dateien wandern höchstens in den Papierkorb; Platz wird erst frei, wenn der geleert wird.
import { ChevronDown, ChevronRight, FolderSearch, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fmtDate, t, tn } from "../../../shared/src/i18n.ts";
import type { CleanItem, CleanKind, StorageEntry, StorageState } from "../../../shared/src/storage.ts";
import { filesApi, formatBytes } from "../files/fileApi.ts";
import { revealInExplorer } from "../files/open.ts";
import { panelWindow } from "../panels/panel-window.ts";
import { toast } from "../state/store.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { storageApi } from "./storageApi.ts";

const KINDS: { kind: CleanKind; title: string }[] = [
  { kind: "node_modules", title: t("Pakete in Projekten (node_modules)") },
  { kind: "venv", title: t("Python-Umgebungen in Projekten") },
  { kind: "cache", title: t("Zwischenspeicher von Programmen") },
  { kind: "trash", title: t("Papierkorb") },
];
const FIRST_FOLDERS = 25;
// innerhalb solcher Ordner nichts einzeln wegwerfen
const INTERNAL = /(^|\/)(\.git|node_modules)(\/|$)/;

export function StoragePanel() {
  const [state, setState] = useState<StorageState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [cleaning, setCleaning] = useState(false);
  const asked = useRef(false);

  const load = useCallback(async () => {
    try {
      const next = await storageApi.state();
      setState(next);
      setError(null);
      // beim ersten Öffnen von selbst suchen; ein vorhandenes Ergebnis bleibt stehen
      if (!asked.current && !next.busy && next.scannedAt === null) {
        asked.current = true;
        await storageApi.scan();
        setState({ ...next, busy: "scan" });
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  const busy = state?.busy ?? null;
  useEffect(() => {
    void load();
    if (!busy) return;
    const timer = setInterval(() => void load(), 1500);
    return () => clearInterval(timer);
  }, [load, busy]);

  const items = state?.items ?? [];
  const chosen = items.filter((i) => picked.has(i.id));
  const sum = (l: { size: number }[]) => l.reduce((n, i) => n + i.size, 0);
  const pick = (ids: string[], on: boolean) =>
    setPicked((p) => {
      const next = new Set(p);
      for (const id of ids) if (on) next.add(id); else next.delete(id);
      return next;
    });

  const rescan = async () => {
    try {
      await storageApi.scan();
      setState((s) => (s ? { ...s, busy: "scan" } : s));
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };
  const clean = async () => {
    const trash = chosen.some((i) => i.kind === "trash");
    const ok = await confirmDialog({
      title: t("{groesse} endgültig löschen?", { groesse: formatBytes(sum(chosen)) }),
      text: (
        <>
          {tn(chosen.length, "1 Eintrag wird gelöscht.", "{n} Einträge werden gelöscht.")} {t("Pakete und Zwischenspeicher kommen bei Bedarf zurück.")}
          {trash && <strong> {t("Dateien im Papierkorb sind danach endgültig weg.")}</strong>}
        </>
      ),
      confirmLabel: t("Löschen"),
      danger: true,
    });
    if (!ok) return;
    setCleaning(true);
    try {
      const r = await storageApi.clean(chosen.map((i) => i.id));
      setPicked(new Set());
      if (r.freed) toast(t("{groesse} freigegeben.", { groesse: formatBytes(r.freed) }), "ok");
      for (const f of r.failed) toast(`${f.path}: ${f.error}`, "warn");
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setCleaning(false);
      await load();
    }
  };

  if (error) return <p className="error pad">{error}</p>;
  if (!state) return <p className="muted pad">{t("Lade …")}</p>;
  return (
    <div className="panel-scroll stack storage">
      <div className="row wrap">
        <button className="ghost" disabled={busy !== null} onClick={() => void rescan()}>
          <RefreshCw size={15} /> {t("Neu suchen")}
        </button>
        <span className="muted small grow">
          {busy === "scan" ? t("Suche läuft …") : state.scannedAt !== null ? t("Durchsucht: {ordner}", { ordner: state.bases.join(", ") }) : ""}
        </span>
        <button className="danger" disabled={!chosen.length || busy !== null || cleaning} onClick={() => void clean()}>
          <Trash2 size={15} /> {cleaning ? t("Lösche …") : chosen.length ? t("{groesse} löschen", { groesse: formatBytes(sum(chosen)) }) : t("Auswahl löschen")}
        </button>
      </div>
      {state.error && !busy && <p className="notice warn">{state.error}</p>}
      {state.scannedAt !== null && (
        <>
          <h3>{t("Gefahrlos löschbar ({groesse})", { groesse: formatBytes(sum(items)) })}</h3>
          <p className="muted small">{t("Kommt bei Bedarf von selbst oder mit einem Befehl zurück. Was gerade benutzt wird oder in git steckt, bleibt stehen.")}</p>
          {items.length === 0 && <p className="muted">{t("Nichts gefunden.")}</p>}
          {KINDS.map(({ kind, title }) => (
            <KindList key={kind} title={title} items={items.filter((i) => i.kind === kind)} picked={picked} onPick={pick} />
          ))}
          <Biggest state={state} onTrashed={load} />
        </>
      )}
    </div>
  );
}

function KindList({ title, items, picked, onPick }: { title: string; items: CleanItem[]; picked: Set<string>; onPick: (ids: string[], on: boolean) => void }) {
  if (!items.length) return null;
  const all = items.every((i) => picked.has(i.id));
  return (
    <section>
      <label className="row storage-row">
        <input type="checkbox" checked={all} onChange={() => onPick(items.map((i) => i.id), !all)} />
        <strong className="grow">{title}</strong>
        <strong className="storage-size">{formatBytes(items.reduce((n, i) => n + i.size, 0))}</strong>
      </label>
      {items.map((i) => (
        <label key={i.id} className="row storage-row indent" title={`${i.path}\n${i.hint}`}>
          <input type="checkbox" checked={picked.has(i.id)} onChange={(e) => onPick([i.id], e.target.checked)} />
          <span className="grow ellipsis">
            {i.label}
            {i.usedAt !== null && <span className="muted tiny"> · {t("Projekt zuletzt geändert {datum}", { datum: fmtDate(i.usedAt) })}</span>}
          </span>
          <span className="storage-size">{formatBytes(i.size)}</span>
        </label>
      ))}
    </section>
  );
}

function Biggest({ state, onTrashed }: { state: StorageState; onTrashed: () => Promise<void> }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [more, setMore] = useState<Set<string>>(new Set());
  // Unterordner je Ordner (die Liste ist schon nach Größe sortiert)
  const children = useMemo(() => {
    const map = new Map<string, StorageEntry[]>();
    for (const f of state.folders) {
      const parent = f.path.slice(0, f.path.lastIndexOf("/"));
      const list = map.get(parent);
      if (list) list.push(f);
      else map.set(parent, [f]);
    }
    return map;
  }, [state.folders]);
  const flip = (set: typeof setOpen, path: string) =>
    set((s) => {
      const next = new Set(s);
      if (!next.delete(path)) next.add(path);
      return next;
    });

  const trash = async (e: StorageEntry) => {
    const ok = await confirmDialog({
      title: t("„{name}“ in den Papierkorb legen?", { name: e.rel ?? e.path }),
      text: t("{groesse}. Von dort lässt es sich zurückholen; Platz wird erst frei, wenn du den Papierkorb leerst.", { groesse: formatBytes(e.size) }),
      confirmLabel: t("In den Papierkorb"),
      danger: true,
    });
    if (!ok) return;
    try {
      await filesApi.trash({ root: e.root!, path: e.rel! });
      setGone((g) => new Set(g).add(e.path));
      toast(t("In den Papierkorb gelegt. „Neu suchen“ zeigt ihn zum Leeren an."), "ok");
      await onTrashed();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };
  const actions = (e: StorageEntry) =>
    e.root !== null && e.rel !== null ? (
      <>
        <button
          className="icon-btn"
          title={t("Im Explorer zeigen")}
          onClick={() => {
            panelWindow.close();
            revealInExplorer({ root: e.root!, path: e.rel! });
          }}
        >
          <FolderSearch size={14} />
        </button>
        {!INTERNAL.test(e.rel) && (
          <button className="icon-btn" title={t("In den Papierkorb …")} onClick={() => void trash(e)}>
            <Trash2 size={14} />
          </button>
        )}
      </>
    ) : null;

  const folder = (e: StorageEntry, depth: number, max: number): React.ReactNode => {
    if (gone.has(e.path)) return null;
    const kids = children.get(e.path) ?? [];
    const isOpen = open.has(e.path);
    return (
      <div key={e.path}>
        <div className="row storage-row" style={{ paddingLeft: depth * 16 }}>
          <button className="link-btn grow ellipsis" disabled={!kids.length} title={e.path} onClick={() => flip(setOpen, e.path)}>
            {kids.length ? isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} /> : <span className="storage-gap" />} {depth ? e.path.slice(e.path.lastIndexOf("/") + 1) : e.path}
          </button>
          {actions(e)}
          <span className="storage-bar" aria-hidden="true">
            <span style={{ width: `${max ? Math.max(2, (e.size / max) * 100) : 0}%` }} />
          </span>
          <span className="storage-size">{formatBytes(e.size)}</span>
        </div>
        {isOpen && list(kids, depth + 1, e.path, e.size)}
      </div>
    );
  };
  const list = (entries: StorageEntry[], depth: number, key: string, max: number) => (
    <>
      {(more.has(key) ? entries : entries.slice(0, FIRST_FOLDERS)).map((e) => folder(e, depth, max))}
      {!more.has(key) && entries.length > FIRST_FOLDERS && (
        <button className="link-btn small" style={{ marginLeft: depth * 16 }} onClick={() => flip(setMore, key)}>
          {t("… und {n} weitere", { n: entries.length - FIRST_FOLDERS })}
        </button>
      )}
    </>
  );

  const tops = state.folders.filter((f) => state.bases.includes(f.path));
  const files = state.files.filter((f) => !gone.has(f.path) && ![...gone].some((g) => f.path.startsWith(`${g}/`)));
  return (
    <>
      <h3>{t("Größte Ordner")}</h3>
      <p className="muted small">{t("Ab 10 MB, zum Aufklappen. Eigene Dateien löscht AgentDeck hier nie direkt, sie kommen in den Papierkorb.")}</p>
      <div>{tops.map((e) => folder(e, 0, e.size))}</div>
      <h3>{t("Größte Dateien")}</h3>
      {files.length === 0 && <p className="muted">{t("Keine Datei über 50 MB.")}</p>}
      <div>
        {(more.has("dateien") ? files : files.slice(0, FIRST_FOLDERS)).map((e) => (
          <div key={e.path} className="row storage-row" title={e.path}>
            <span className="grow ellipsis">
              {e.path.slice(e.path.lastIndexOf("/") + 1)} <span className="muted tiny">{e.path.slice(0, e.path.lastIndexOf("/"))}</span>
            </span>
            {e.mtime !== null && <span className="muted tiny">{fmtDate(e.mtime)}</span>}
            {actions(e)}
            <span className="storage-size">{formatBytes(e.size)}</span>
          </div>
        ))}
        {!more.has("dateien") && files.length > FIRST_FOLDERS && (
          <button className="link-btn small" onClick={() => flip(setMore, "dateien")}>
            {t("… und {n} weitere", { n: files.length - FIRST_FOLDERS })}
          </button>
        )}
      </div>
    </>
  );
}
