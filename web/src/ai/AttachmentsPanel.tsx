// Panel "attachments": Anhänge (Bilder, PDFs, Archive, sonstige Dateien) als Miniaturen; erneut einfügen oder löschen.
// Anhänge liegen im Arbeitsordner der Sitzung (Unterordner .deck-anhaenge). Gewählt wird daher ein Arbeitsordner,
// nicht eine Sitzung: Sitzungen im selben Ordner teilen sich die Anhänge. Die Wahl folgt der zuletzt benutzten Sitzung.
// Markieren per Klick (Strg/Umschalt), Rahmen ziehen oder Strg+A; Entf löscht die Markierung nach Rückfrage.
import { quotePath } from "../terminal/shellQuote.ts";
import { latestOnly } from "../ui/latest.ts";
import { CheckSquare, ClipboardPaste, File, FileArchive, FileText, RefreshCw, Trash2 } from "lucide-react";
import { type KeyboardEvent as ReactKeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type AttachmentInfo } from "../api.ts";
import { archiveExt, isImageAttachmentName } from "../../../shared/src/attachments.ts";
import { toast } from "../state/store.ts";
import { formatSize, lastActiveSession, writeToSession } from "../terminal/images.ts";
import { useTerminals } from "../terminal/useTerminals.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { useBoxSelect } from "../ui/useBoxSelect.ts";
import { t, tn } from "../../../shared/src/i18n.ts";

// siehe shellQuote.ts (auch Steuerzeichen im Namen)
const quote = quotePath;

const folderLabel = (cwd: string) => cwd.replace(/\/+$/, "").split("/").pop() || cwd;

export function AttachmentsPanel() {
  const { terminals } = useTerminals();
  // laufende lokale Sitzungen je Arbeitsordner
  const running = terminals.filter((term) => term.endedAt === null && !term.host);
  const folders = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const term of running) m.set(term.cwd, [...(m.get(term.cwd) ?? []), term.id]);
    return m;
  }, [running]);
  const cwdOf = useCallback((id: string | undefined) => (id ? running.find((term) => term.id === id)?.cwd : undefined), [running]);

  const [cwd, setCwd] = useState<string | undefined>(() => cwdOf(lastActiveSession()));
  // folgt der zuletzt benutzten Terminal-Sitzung
  useEffect(() => {
    const on = (e: Event) => {
      const c = cwdOf((e as CustomEvent<string | undefined>).detail);
      if (c) setCwd(c);
    };
    window.addEventListener("agentdeck:active-session", on);
    return () => window.removeEventListener("agentdeck:active-session", on);
  }, [cwdOf]);
  // noch nichts gewählt (oder Ordner hat keine Sitzung mehr): erster vorhandener Ordner
  useEffect(() => {
    if (cwd && folders.has(cwd)) return;
    const fallback = cwdOf(lastActiveSession()) ?? [...folders.keys()][0];
    if (fallback !== cwd) setCwd(fallback);
  }, [cwd, folders, cwdOf]);

  // Sitzung für Abruf und Einfügen: die zuletzt benutzte, wenn sie in diesem Ordner läuft, sonst die erste dort
  const sessionId = useMemo(() => {
    if (!cwd) return undefined;
    const last = lastActiveSession();
    const ids = folders.get(cwd) ?? [];
    return last && ids.includes(last) ? last : ids[0];
  }, [cwd, folders]);

  // Liste merkt sich, zu welcher Sitzung sie gehört: Eine Liste aus dem vorigen Ordner wird nie unter der
  // neuen Sitzung gezeigt (Entf/Einfügen träfen sonst Namen aus Ordner A über Sitzung B)
  const [loaded, setLoaded] = useState<{ sid: string | null; list: AttachmentInfo[] }>({ sid: null, list: [] });
  const items = useMemo(() => (loaded.sid === sessionId ? loaded.list : []), [loaded, sessionId]);
  const begin = useRef(latestOnly()).current;
  const [format, setFormat] = useState("{pfad}");
  const [selectMode, setSelectMode] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const ids = useMemo(() => items.map((a) => a.name), [items]);
  const sel = useBoxSelect(gridRef, scrollRef, ids, selectMode);
  useEffect(() => {
    if (sel.selected.size > 0 && !selectMode) setSelectMode(true);
  }, [sel.selected, selectMode]);

  const load = useCallback(async () => {
    const isLatest = begin();
    if (!sessionId) return setLoaded({ sid: null, list: [] });
    try {
      const r = await api.attachments(sessionId);
      if (!isLatest()) return;
      setLoaded({ sid: sessionId, list: r.attachments });
      setFormat(r.imageRefFormat);
    } catch (err) {
      if (isLatest()) toast((err as Error).message, "error");
    }
  }, [sessionId]);
  // nach einer Rückfrage (Löschen) den Stand der dann aktuellen Sitzung laden, nicht den der alten Closure
  const loadRef = useRef(load);
  loadRef.current = load;
  // Markierung gilt nur im Ordner, in dem sie gemacht wurde
  useEffect(() => {
    sel.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);
  useEffect(() => {
    void load();
    const on = () => void load();
    window.addEventListener("agentdeck:attachment", on);
    return () => window.removeEventListener("agentdeck:attachment", on);
  }, [load]);

  const insert = (a: AttachmentInfo) => {
    if (!sessionId) return;
    const image = isImageAttachmentName(a.name) && !a.name.startsWith("datei-");
    if (image && !format) return toast(t("Dieser Anbieter nimmt keine Bilder per Pfad an."), "warn");
    // Archive, PDFs und sonstige Dateien immer als reiner Pfad; das Anbieter-Format (z. B. @pfad) gilt nur für Bilder
    if (!writeToSession(sessionId, `${image ? format.replace("{pfad}", quote(a.relPath)) : quote(a.relPath)} `)) {
      toast(t("Die Sitzung ist in keinem Terminal-Panel offen."), "warn");
    }
  };

  const remove = async (names: string[]) => {
    if (!sessionId || !names.length) return;
    const ok = await confirmDialog({
      title: names.length === 1 ? t("{name} löschen?", { name: names[0]! }) : tn(names.length, "1 Anhang löschen?", "{n} Anhänge löschen?"),
      text: t("Anhänge werden endgültig gelöscht (nicht in den Papierkorb)."),
      confirmLabel: t("Löschen"),
      danger: true,
    });
    if (!ok) return;
    for (const name of names) await api.deleteAttachment(sessionId, name).catch((err: Error) => toast(`${name}: ${err.message}`, "error"));
    sel.clear();
    await loadRef.current();
  };

  const onGridKey = (e: ReactKeyboardEvent) => {
    if (e.key === "Delete" && sel.selected.size) {
      e.preventDefault();
      void remove([...sel.selected]);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && items.length) {
      e.preventDefault();
      setSelectMode(true);
      sel.setSelected(new Set(ids));
    } else if (e.key === "Escape" && sel.selected.size) sel.clear();
  };

  const fileIcon = (name: string) => (name.endsWith(".pdf") ? <FileText size={40} /> : archiveExt(name) ? <FileArchive size={40} /> : <File size={40} />);

  return (
    <div className="panel-scroll stack" ref={scrollRef}>
      <div className="row">
        {folders.size > 1 ? (
          <select className="grow" value={cwd ?? ""} title={cwd} onChange={(e) => setCwd(e.target.value || undefined)}>
            {[...folders.keys()].map((c) => (
              <option key={c} value={c} title={c}>
                {folderLabel(c)}
              </option>
            ))}
          </select>
        ) : (
          <span className="grow small ellipsis" title={cwd}>
            {cwd ? folderLabel(cwd) : t("Keine laufende Sitzung.")}
          </span>
        )}
        <button
          className={`icon-btn ${selectMode ? "on" : ""}`}
          title={selectMode ? t("Auswählen beenden") : t("Auswählen (Klick markiert, Ziehen zieht einen Rahmen; auch mit Strg+Klick)")}
          onClick={() => {
            if (selectMode) sel.clear();
            setSelectMode(!selectMode);
          }}
        >
          <CheckSquare size={15} />
        </button>
        <button className="icon-btn" title={t("Neu laden")} onClick={() => void load()}>
          <RefreshCw size={15} />
        </button>
      </div>
      {sel.selected.size > 0 && (
        <div className="row selection-bar">
          <span className="small grow">{tn(sel.selected.size, "1 Anhang markiert", "{n} Anhänge markiert")}</span>
          <button className="ghost" onClick={() => sel.setSelected(new Set(ids))}>
            {t("Alle")}
          </button>
          <button className="ghost" onClick={sel.clear}>
            {t("Markierung aufheben")}
          </button>
          <button className="danger" title={t("Löschen (Entf)")} onClick={() => void remove([...sel.selected])}>
            <Trash2 size={14} /> {t("Löschen")}
          </button>
        </div>
      )}
      {sessionId && items.length === 0 && <p className="muted">{t("Keine Anhänge in diesem Ordner.")}</p>}
      <div
        ref={gridRef}
        className={`thumb-grid ${selectMode ? "selecting" : ""}`}
        tabIndex={0}
        onMouseDown={(ev) => {
          ev.currentTarget.focus({ preventScroll: true });
          sel.onMouseDown(ev);
        }}
        onKeyDown={onGridKey}
      >
        {sel.box && <div className="box-select" style={{ left: sel.box.x, top: sel.box.y, width: sel.box.w, height: sel.box.h }} />}
        {sessionId &&
          items.map((a) => (
            <figure
              key={a.name}
              data-sel-id={a.name}
              className={`thumb ${sel.selected.has(a.name) ? "selected" : ""}`}
              onClick={(ev) => {
                if ((ev.target as HTMLElement).closest("button")) return; // Knöpfe im Kärtchen
                if ((ev.ctrlKey || ev.metaKey || ev.shiftKey) && !selectMode) setSelectMode(true);
                sel.click(a.name, ev);
              }}
            >
              {isImageAttachmentName(a.name) && !a.name.startsWith("datei-") ? (
                <img src={`/api/terminals/${encodeURIComponent(sessionId)}/attachments/${encodeURIComponent(a.name)}`} alt={a.name} loading="lazy" draggable={false} />
              ) : (
                <div className="thumb-file">{fileIcon(a.name)}</div>
              )}
              <figcaption>
                <span className="tiny ellipsis" title={a.relPath}>
                  {a.name}
                </span>
                <span className="muted tiny">{formatSize(a.size)}</span>
                <span className="row">
                  <button className="icon-btn" title={t("Pfad erneut ins Terminal einfügen")} onClick={() => insert(a)}>
                    <ClipboardPaste size={15} />
                  </button>
                  <button className="icon-btn danger-text" title={t("Löschen")} onClick={() => void remove([a.name])}>
                    <Trash2 size={15} />
                  </button>
                </span>
              </figcaption>
            </figure>
          ))}
      </div>
    </div>
  );
}
