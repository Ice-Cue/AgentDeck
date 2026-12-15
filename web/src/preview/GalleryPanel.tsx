// Panel "gallery": Bilder als Raster, neueste zuerst; Großansicht mit Metadaten.
// Ohne Ordner: alle Bilder auf dem Server (alle lokalen Stammordner). Mit Ordner (z. B. über
// „Als Galerie zeigen“ im Explorer): nur die Bilder dieses Ordners, wahlweise samt Unterordnern.
import { openIndex, stepId } from "./lightbox.ts";
import type { IDockviewPanelProps } from "dockview-react";
import { CheckSquare, ChevronLeft, ChevronRight, Download, FolderTree, Globe, Link, Link2Off, RefreshCw, Trash2, X } from "lucide-react";
import { type KeyboardEvent as ReactKeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FileEntry, GalleryImage } from "../../../shared/src/api.ts";
import { t, tn } from "../../../shared/src/i18n.ts";
import { activeFolder, baseName, ensureRoots, extOf, type FileRef, filesApi, formatBytes, formatTime, onDirChanged, parentPath, rawUrl, rootById, watchDir } from "../files/fileApi.ts";
import { PngMetaView } from "./PngMeta.tsx";
import { showContextMenu } from "../files/ContextMenu.tsx";
import { menuFor, startFileDrag } from "../files/fileActions.ts";
import { toast } from "../state/store.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { useBoxSelect } from "../ui/useBoxSelect.ts";

type Params = { folder?: FileRef; follow?: boolean; recursive?: boolean };

const refOf = (img: GalleryImage): FileRef => ({ root: img.root, path: img.path });
const idOf = (img: GalleryImage) => `${img.root}:${img.path}`;

export function GalleryPanel({ api: panel, params }: IDockviewPanelProps<Params>) {
  const [folder, setFolder] = useState<FileRef | null>(params.folder ?? null);
  const [follow, setFollow] = useState(params.follow ?? false);
  const [recursive, setRecursive] = useState(params.recursive ?? true);
  const [items, setItems] = useState<GalleryImage[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null); // ID des groß angezeigten Bildes (lightbox.ts)
  const [selectMode, setSelectMode] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const ids = useMemo(() => items.map(idOf), [items]);
  const sel = useBoxSelect(gridRef, gridRef, ids, selectMode);
  // Rahmen auf freier Fläche gezogen: Auswahlmodus einschalten
  useEffect(() => {
    if (sel.selected.size > 0 && !selectMode) setSelectMode(true);
  }, [sel.selected, selectMode]);
  const all = folder === null;

  useEffect(() => {
    panel.updateParameters({ ...(folder ? { folder } : {}), follow, recursive });
    panel.setTitle(folder ? t("Galerie · {name}", { name: baseName(folder.path) || folder.root }) : t("Galerie · alle Bilder"));
  }, [folder, follow, recursive, panel]);

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ panelId: string; folder: FileRef | null }>).detail;
      if (d.panelId !== panel.id) return;
      setFolder(d.folder);
      setFollow(false);
    };
    window.addEventListener("agentdeck:gallery-open", on);
    return () => window.removeEventListener("agentdeck:gallery-open", on);
  }, [panel.id]);

  useEffect(() => {
    if (!follow) return;
    const now = activeFolder();
    if (now) setFolder(now);
    const on = (e: Event) => setFolder((e as CustomEvent<FileRef>).detail);
    window.addEventListener("agentdeck:explorer-folder", on);
    return () => window.removeEventListener("agentdeck:explorer-folder", on);
  }, [follow]);

  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    try {
      await ensureRoots();
      const r = await filesApi.images(folder, recursive);
      if (n !== seq.current) return; // inzwischen anderer Ordner gewählt
      setItems(r.images);
      setTruncated(r.truncated);
      setError(null);
    } catch (err) {
      if (n !== seq.current) return;
      setError((err as Error).message);
      setItems([]);
      setTruncated(false);
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [folder, recursive]);

  useEffect(() => {
    setOpen(null);
    void load();
    // Nur der gewählte Ordner wird beobachtet; Unterordner melden sich, wenn sie anderswo offen sind
    const stop = folder ? watchDir(folder) : () => {};
    let timer: number | undefined;
    const off = onDirChanged((r) => {
      const hit =
        r.root === "*" ||
        (folder === null ? true : r.root === folder.root && (r.path === folder.path || (recursive && (folder.path === "" || r.path.startsWith(`${folder.path}/`)))));
      if (!hit) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void load(), folder === null ? 2000 : 500);
    });
    return () => {
      window.clearTimeout(timer);
      off();
      stop();
    };
  }, [folder, recursive, load]);

  const openIdx = openIndex(ids, open);
  const current = openIdx >= 0 ? items[openIdx] : undefined;

  // Markierte Bilder in den Papierkorb ihres Stammordners (lässt sich über „Papierkorb …“ zurückholen)
  const trashSelected = async () => {
    const chosen = items.filter((img) => sel.selected.has(idOf(img)));
    if (!chosen.length) return;
    const ok = await confirmDialog({
      title: tn(chosen.length, "1 Bild in den Papierkorb verschieben?", "{n} Bilder in den Papierkorb verschieben?"),
      text: t("Die Bilder landen im Papierkorb ihres Stammordners und lassen sich dort mit „Wiederherstellen“ zurückholen."),
      confirmLabel: t("In den Papierkorb"),
      danger: true,
    });
    if (!ok) return;
    let done = 0;
    for (const img of chosen) {
      try {
        await filesApi.trash(refOf(img));
        done++;
      } catch (err) {
        toast(t("{name}: {fehler}", { name: baseName(img.path), fehler: (err as Error).message }), "error");
      }
    }
    if (done) toast(tn(done, "1 Bild in den Papierkorb verschoben", "{n} Bilder in den Papierkorb verschoben"), "ok");
    sel.clear();
    void load();
  };

  // Entf löscht die Markierung (mit Rückfrage), Strg+A markiert alle, Esc hebt die Markierung auf
  const onGridKey = (e: ReactKeyboardEvent) => {
    // Großansicht offen: Entf und Strg+A dürfen nicht unsichtbar auf das Raster dahinter wirken
    if (open !== null) return;
    if (e.key === "Delete" && sel.selected.size) {
      e.preventDefault();
      void trashSelected();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && items.length) {
      e.preventDefault();
      setSelectMode(true);
      sel.setSelected(new Set(ids));
    } else if (e.key === "Escape" && sel.selected.size) {
      sel.clear();
    }
  };

  // Gleiches Kontextmenü wie im Explorer (Rechtsklick bzw. Langdruck am Handy)
  const menu = (e: { preventDefault: () => void; clientX: number; clientY: number }, img: GalleryImage) => {
    e.preventDefault();
    const root = rootById(img.root);
    if (!root) return;
    const name = baseName(img.path);
    const entry: FileEntry = { name, type: "file", size: img.size, mtime: img.mtime, ignored: false };
    const entries = menuFor({ ref: refOf(img), root, entry, isDir: false, inGit: false, reload: () => void load() });
    if (entries.length) showContextMenu({ x: e.clientX, y: e.clientY, title: name, items: entries });
  };

  useEffect(() => {
    if (open === null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") setOpen((o) => stepId(ids, o, 1));
      if (e.key === "ArrowLeft") setOpen((o) => stepId(ids, o, -1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, ids]);

  // Wo liegt das Bild? Bei „alle“ mit Stammordner, sonst relativ zum gewählten Ordner
  const where = (img: GalleryImage): string => {
    const dir = parentPath(img.path);
    if (all) return `${rootById(img.root)?.label ?? img.root}: ${dir || "/"}`;
    const base = folder.path;
    const rel = base && dir.startsWith(base) ? dir.slice(base.length).replace(/^\//, "") : dir;
    return rel;
  };

  return (
    <div className="gallery">
      <div className="preview-bar">
        <span className="ellipsis grow small">{all ? t("Alle Bilder auf dem Server") : `${folder.root}: ${folder.path || "/"}`}</span>
        <span className="muted tiny" title={truncated ? t("Es gibt mehr Bilder; angezeigt werden die neuesten.") : undefined}>
          {loading ? t("lädt …") : truncated ? t("{n}+ Bilder", { n: items.length }) : tn(items.length, "1 Bild", "{n} Bilder")}
        </span>
        {!all && (
          <button className={`icon-btn ${recursive ? "on" : ""}`} title={recursive ? t("Mit Unterordnern (aus: nur dieser Ordner)") : t("Nur dieser Ordner (an: mit Unterordnern)")} onClick={() => setRecursive(!recursive)}>
            <FolderTree size={15} />
          </button>
        )}
        <button className={`icon-btn ${follow ? "on" : ""}`} title={follow ? t("Folgt dem Explorer (aus)") : t("Dem im Explorer gewählten Ordner folgen")} onClick={() => setFollow(!follow)}>
          {follow ? <Link size={15} /> : <Link2Off size={15} />}
        </button>
        {!all && (
          <button
            className="icon-btn"
            title={t("Alle Bilder auf dem Server zeigen")}
            onClick={() => {
              setFollow(false);
              setFolder(null);
            }}
          >
            <Globe size={15} />
          </button>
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
        <div className="preview-bar selection-bar">
          <span className="small grow">{tn(sel.selected.size, "1 Bild markiert", "{n} Bilder markiert")}</span>
          <button className="ghost" onClick={() => sel.setSelected(new Set(ids))}>
            {t("Alle")}
          </button>
          <button className="ghost" onClick={sel.clear}>
            {t("Markierung aufheben")}
          </button>
          <button className="danger" onClick={() => void trashSelected()} title={t("In den Papierkorb (Entf)")}>
            <Trash2 size={14} /> {t("In den Papierkorb")}
          </button>
        </div>
      )}
      {error && <p className="error pad">{error}</p>}
      {!loading && !error && items.length === 0 && <p className="muted pad">{all ? t("Keine Bilder gefunden.") : t("In diesem Ordner gibt es keine Bilder.")}</p>}
      <div
        ref={gridRef}
        className={`thumb-grid gallery-grid ${selectMode ? "selecting" : ""}`}
        tabIndex={0}
        onMouseDown={(ev) => {
          ev.currentTarget.focus({ preventScroll: true });
          sel.onMouseDown(ev);
        }}
        onKeyDown={onGridKey}
      >
        {sel.box && <div className="box-select" style={{ left: sel.box.x, top: sel.box.y, width: sel.box.w, height: sel.box.h }} />}
        {items.map((img, i) => {
          const name = baseName(img.path);
          const loc = where(img);
          const id = idOf(img);
          return (
            <figure
              key={id}
              data-sel-id={id}
              className={`thumb ${sel.selected.has(id) ? "selected" : ""}`}
              draggable={!selectMode}
              onDragStart={(ev) => startFileDrag(ev, refOf(img))}
              onClick={(ev) => {
                // Strg/Umschalt-Klick schaltet in den Auswahlmodus
                if ((ev.ctrlKey || ev.metaKey || ev.shiftKey) && !selectMode) setSelectMode(true);
                if (sel.click(id, ev)) return;
                setOpen(id);
              }}
              onContextMenu={(ev) => menu(ev, img)}
              title={`${name}${loc ? `\n${loc}` : ""}\n${formatBytes(img.size)} · ${formatTime(img.mtime)}`}
            >
              <img src={`${rawUrl(refOf(img))}&v=${img.mtime}`} alt={name} loading="lazy" />
              <figcaption>
                <span className="tiny ellipsis">{name}</span>
              </figcaption>
            </figure>
          );
        })}
      </div>
      {current && (
        <div className="lightbox" onClick={() => setOpen(null)}>
          <div className="lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <div className="row">
              <strong className="ellipsis grow" title={`${current.root}: ${current.path}`}>
                {baseName(current.path)}
              </strong>
              <span className="muted tiny">
                {formatBytes(current.size)} · {formatTime(current.mtime)}
              </span>
              <button className="icon-btn" disabled={openIdx === 0} onClick={() => setOpen((o) => stepId(ids, o, -1))} title={t("Vorheriges (←)")}>
                <ChevronLeft size={16} />
              </button>
              <button className="icon-btn" disabled={openIdx === items.length - 1} onClick={() => setOpen((o) => stepId(ids, o, 1))} title={t("Nächstes (→)")}>
                <ChevronRight size={16} />
              </button>
              <a className="icon-btn" href={rawUrl(refOf(current), true)} download={baseName(current.path)} title={t("Herunterladen")}>
                <Download size={16} />
              </a>
              <button className="icon-btn" onClick={() => setOpen(null)} title={t("Schließen (Esc)")}>
                <X size={16} />
              </button>
            </div>
            <div className="lightbox-body">
              <img
                src={`${rawUrl(refOf(current))}&v=${current.mtime}`}
                alt={baseName(current.path)}
                draggable
                onDragStart={(ev) => startFileDrag(ev, refOf(current))}
                onContextMenu={(ev) => menu(ev, current)}
              />
              {extOf(current.path) === "png" && (
                <div className="lightbox-meta">
                  <PngMetaView fileRef={refOf(current)} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
