// Panel "explorer": Baum über alle Stammordner (Wiki, Projekte, weitere).
// Ordner werden erst beim Aufklappen geladen und – solange aufgeklappt und klein
// genug – live überwacht. Kontextmenü per Rechtsklick, Taste oder Langdruck.
import type { IDockviewPanelProps } from "dockview-react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  Eye,
  EyeOff,
  File,
  FileCode,
  FileImage,
  FileMusic,
  FileText,
  FileVideoCamera,
  Folder,
  FolderGit2,
  FolderOpen,
  Folders,
  Server,
  GitBranch,
  Link2,
  Link2Off,
  RefreshCw,
} from "lucide-react";
import { type DragEvent, type KeyboardEvent, type MouseEvent, type TouchEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FileEntry, FileListResponse, FileRoot, GitInfo } from "../../../shared/src/api.ts";
import { t, tn } from "../../../shared/src/i18n.ts";
import { toast, updateSettings, useSetting } from "../state/store.ts";
import { showContextMenu } from "./ContextMenu.tsx";
import {
  announceFolder,
  extOf,
  type FileRef,
  filesApi,
  formatBytes,
  formatTime,
  isAudio,
  isImage,
  isMedia,
  isViewOnly,
  joinPath,
  onDirChanged,
  parentPath,
  reloadRoots,
  refKey,
  useRoots,
  watchDir,
} from "./fileApi.ts";
import { type FileCtx, menuFor, startFileDrag } from "./fileActions.ts";
import { openInEditor, openInPreview, takePendingReveal } from "./open.ts";
import { uploadFiles } from "./upload.ts";

// Datenformat beim Ziehen eines Eintrags innerhalb des Explorers (Verschieben); zusätzlich setzt der Explorer
// das allgemeine Format FILE_DRAG_TYPE, damit ein Terminal beim Ablegen den Pfad einfügt
const MOVE_TYPE = "application/x-agentdeck-move";

interface DirState {
  data?: FileListResponse;
  loading: boolean;
  error?: string;
}

interface Row {
  key: string;
  ref: FileRef;
  root: FileRoot;
  entry: FileEntry | null;
  depth: number;
  isDir: boolean;
  expanded: boolean;
  gitKey?: string; // Schlüssel des git-Stands, falls Projekt
}

type Params = { expanded?: string[] };

const CODE_EXT = new Set(["ts", "tsx", "js", "jsx", "mjs", "cjs", "json", "py", "sh", "bash", "css", "scss", "html", "yml", "yaml", "toml", "php", "go", "rs", "java", "c", "h", "cpp", "sql", "ps1", "lua"]);

function iconFor(row: Row) {
  if (!row.entry) return row.root.kind === "wiki" ? BookOpen : row.root.kind === "projects" ? Folders : row.root.kind === "remote" ? Server : Folder;
  if (row.entry.outside || row.entry.broken) return Link2Off;
  if (row.isDir) return row.entry.git ? FolderGit2 : row.expanded ? FolderOpen : Folder;
  if (isImage(row.ref.path)) return FileImage;
  if (isMedia(row.ref.path)) return isAudio(row.ref.path) ? FileMusic : FileVideoCamera;
  const ext = extOf(row.ref.path);
  if (ext === "md" || ext === "txt") return FileText;
  if (CODE_EXT.has(ext)) return FileCode;
  return File;
}

// Farbgruppe des Symbols nach Dateityp (Farben in styles.css)
const KIND_BY_EXT: Record<string, string> = {
  html: "html", htm: "html", xml: "html", svg: "img",
  css: "css", scss: "css", less: "css",
  js: "js", mjs: "js", cjs: "js", jsx: "js",
  ts: "ts", tsx: "ts",
  json: "json", yml: "json", yaml: "json", toml: "json", ini: "json", conf: "json", env: "json",
  md: "md", txt: "md",
  py: "py", sh: "sh", bash: "sh", ps1: "sh",
  php: "php", go: "go", rs: "rs", java: "rs", c: "rs", cpp: "rs", h: "rs",
  png: "img", jpg: "img", jpeg: "img", gif: "img", webp: "img", avif: "img", ico: "img", bmp: "img",
  blend: "blend", zip: "zip", gz: "zip", tar: "zip", "7z": "zip", pdf: "pdf",
};
function kindOf(row: Row): string {
  if (!row.entry) return "root";
  if (row.entry.outside || row.entry.broken) return "";
  if (row.isDir) return row.entry.git ? "git" : "dir";
  if (isMedia(row.ref.path)) return "media";
  return KIND_BY_EXT[extOf(row.ref.path)] ?? "";
}

export function ExplorerPanel({ api: panel, params }: IDockviewPanelProps<Params>) {
  const { roots, loaded } = useRoots();
  const showHidden = useSetting<boolean>("files.showHidden");
  const gitEvery = useSetting<number>("files.gitRefreshSeconds");
  const followFile = useSetting<boolean>("ui.coupling.explorerFollowsFile");
  const longPressMs = useSetting<number>("files.longPressMs");
  const [dirs, setDirs] = useState<Map<string, DirState>>(new Map());
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(params.expanded ?? ["wiki\0", "projekte\0"]));
  const [selected, setSelected] = useState<string | null>(null);
  const [git, setGit] = useState<Map<string, GitInfo | null>>(new Map());
  const [dropKey, setDropKey] = useState<string | null>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const dirsRef = useRef(dirs);
  dirsRef.current = dirs;

  // aufgeklappte Ordner im Layout merken
  useEffect(() => {
    panel.updateParameters({ expanded: [...expanded] });
  }, [expanded, panel]);

  const loadGit = useCallback(async (root: string, paths: string[]) => {
    if (paths.length === 0) return;
    try {
      const r = await filesApi.git(root, paths);
      setGit((g) => {
        const n = new Map(g);
        for (const [p, info] of Object.entries(r.results)) n.set(refKey({ root, path: p }), info);
        return n;
      });
    } catch {
      /* git-Stand ist nur Zusatzinfo */
    }
  }, []);

  const load = useCallback(
    async (ref: FileRef) => {
      const key = refKey(ref);
      setDirs((d) => new Map(d).set(key, { ...d.get(key), loading: true }));
      try {
        const data = await filesApi.list(ref);
        setDirs((d) => new Map(d).set(key, { data, loading: false }));
        const gitPaths = data.entries.filter((e) => e.git && !e.outside).map((e) => joinPath(ref.path, e.name));
        if (data.git) gitPaths.push(ref.path);
        void loadGit(ref.root, gitPaths);
      } catch (err) {
        setDirs((d) => new Map(d).set(key, { loading: false, error: (err as Error).message }));
      }
    },
    [loadGit],
  );

  // aufgeklappte Ordner laden (einmal pro Ordner)
  useEffect(() => {
    if (!loaded) return;
    for (const key of expanded) {
      if (dirs.has(key)) continue;
      const [root, path] = key.split("\0") as [string, string];
      if (roots.some((r) => r.id === root && r.exists)) void load({ root, path });
    }
  }, [expanded, dirs, roots, loaded, load]);

  // Überwachung der aufgeklappten, kleinen Ordner
  const watching = useRef(new Map<string, () => void>());
  useEffect(() => {
    const want = new Set([...expanded].filter((k) => dirs.get(k)?.data?.watchable));
    for (const [k, stop] of watching.current) {
      if (!want.has(k)) {
        stop();
        watching.current.delete(k);
      }
    }
    for (const k of want) {
      if (watching.current.has(k)) continue;
      const [root, path] = k.split("\0") as [string, string];
      watching.current.set(k, watchDir({ root, path }));
    }
  }, [expanded, dirs]);
  useEffect(
    () => () => {
      for (const stop of watching.current.values()) stop();
      watching.current.clear();
    },
    [],
  );

  // Live-Änderungen: betroffenen Ordner kurz verzögert neu laden
  useEffect(() => {
    const timers = new Map<string, number>();
    const off = onDirChanged((r) => {
      const keys = r.root === "*" ? [...dirsRef.current.keys()] : [refKey(r)];
      for (const k of keys) {
        if (!dirsRef.current.has(k)) continue;
        window.clearTimeout(timers.get(k));
        timers.set(
          k,
          window.setTimeout(() => {
            const [root, path] = k.split("\0") as [string, string];
            void load({ root, path });
          }, 150),
        );
      }
    });
    return () => {
      off();
      for (const tm of timers.values()) window.clearTimeout(tm);
    };
  }, [load]);

  // git-Stand regelmäßig auffrischen, solange das Panel sichtbar ist
  useEffect(() => {
    if (!gitEvery) return;
    const iv = window.setInterval(() => {
      if (document.visibilityState !== "visible" || !panel.isVisible) return;
      const byRoot = new Map<string, string[]>();
      for (const k of git.keys()) {
        const [root, path] = k.split("\0") as [string, string];
        byRoot.set(root, [...(byRoot.get(root) ?? []), path]);
      }
      for (const [root, paths] of byRoot) void loadGit(root, paths);
    }, gitEvery * 1000);
    return () => window.clearInterval(iv);
  }, [gitEvery, git, loadGit, panel]);

  const reloadDir = useCallback(
    (ref: FileRef) => {
      if (dirsRef.current.has(refKey(ref))) void load(ref);
    },
    [load],
  );

  // andere Stellen (z. B. Papierkorb-Dialog) melden geänderte Ordner
  useEffect(() => {
    const on = (e: Event) => reloadDir((e as CustomEvent<FileRef>).detail);
    window.addEventListener("agentdeck:dir-changed", on);
    return () => window.removeEventListener("agentdeck:dir-changed", on);
  }, [reloadDir]);

  const toggle = (key: string, open?: boolean) => {
    setExpanded((e) => {
      const n = new Set(e);
      const want = open ?? !n.has(key);
      if (want) n.add(key);
      else n.delete(key);
      return n;
    });
  };

  // Datei aus dem Editor im Baum zeigen
  const reveal = useCallback(
    (ref: FileRef) => {
      setExpanded((e) => {
        const n = new Set(e);
        n.add(refKey({ root: ref.root, path: "" }));
        let p = parentPath(ref.path);
        const parts: string[] = [];
        while (p) {
          parts.push(p);
          p = parentPath(p);
        }
        for (const x of parts) n.add(refKey({ root: ref.root, path: x }));
        return n;
      });
      setSelected(refKey(ref));
    },
    [],
  );
  useEffect(() => {
    if (!followFile) return;
    const on = (e: Event) => {
      const r = (e as CustomEvent<FileRef | null>).detail;
      if (r) reveal(r);
    };
    window.addEventListener("agentdeck:active-file", on);
    return () => window.removeEventListener("agentdeck:active-file", on);
  }, [followFile, reveal]);

  // Ausdrücklich angeforderter Ordner (z. B. „Im Explorer zeigen“ im Projekte-Panel):
  // aufklappen, markieren und hinscrollen, sobald die Zeile geladen ist
  const scrollTarget = useRef<string | null>(null);
  const revealExplicit = useCallback(
    (r: FileRef) => {
      reveal(r);
      setExpanded((x) => new Set(x).add(refKey(r)));
      scrollTarget.current = refKey(r);
      takePendingReveal();
    },
    [reveal],
  );
  useEffect(() => {
    const pending = takePendingReveal();
    if (pending) revealExplicit(pending);
    const on = (e: Event) => {
      const r = (e as CustomEvent<FileRef | null>).detail;
      if (r) revealExplicit(r);
    };
    window.addEventListener("agentdeck:reveal", on);
    return () => window.removeEventListener("agentdeck:reveal", on);
  }, [revealExplicit]);

  // sichtbare Zeilen
  const rows = useMemo(() => {
    const out: Row[] = [];
    const walk = (root: FileRoot, dir: string, depth: number) => {
      const st = dirs.get(refKey({ root: root.id, path: dir }));
      for (const e of st?.data?.entries ?? []) {
        if (e.ignored && !showHidden) continue;
        const ref = { root: root.id, path: joinPath(dir, e.name) };
        const key = refKey(ref);
        const isDir = (e.type === "dir" || e.linkType === "dir") && !e.outside && !e.broken;
        const open = isDir && expanded.has(key);
        out.push({ key, ref, root, entry: e, depth, isDir, expanded: open, ...(e.git ? { gitKey: key } : {}) });
        if (open) walk(root, ref.path, depth + 1);
      }
    };
    for (const root of roots) {
      const ref = { root: root.id, path: "" };
      const key = refKey(ref);
      const open = root.exists && expanded.has(key);
      const st = dirs.get(key);
      out.push({ key, ref, root, entry: null, depth: 0, isDir: true, expanded: open, ...(st?.data?.git ? { gitKey: key } : {}) });
      if (open) walk(root, "", 1);
    }
    return out;
  }, [roots, dirs, expanded, showHidden]);

  // liegt ein Eintrag in einem git-Projekt?
  const inGit = (row: Row) => {
    if (row.gitKey) return true;
    let p = row.ref.path;
    while (true) {
      if (git.get(refKey({ root: row.ref.root, path: p }))) return true;
      if (!p) return false;
      p = parentPath(p);
    }
  };

  // Zeile zu einem Schlüssel; ohne CSS-Selektor, weil der Schlüssel ein Null-Zeichen enthält
  // (CSS.escape macht daraus U+FFFD, der Selektor träfe nie)
  const rowElement = (key: string): HTMLElement | undefined =>
    [...(treeRef.current?.querySelectorAll<HTMLElement>("[data-key]") ?? [])].find((el) => el.dataset.key === key);

  // nach einem ausdrücklichen „zeigen“ zur Zeile scrollen, sobald sie da ist
  useEffect(() => {
    const key = scrollTarget.current;
    if (!key || !rows.some((r) => r.key === key)) return;
    const el = rowElement(key);
    if (!el) return;
    scrollTarget.current = null;
    el.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [rows]);

  const ctxFor = (row: Row): FileCtx => ({ ref: row.ref, root: row.root, entry: row.entry, isDir: row.isDir, inGit: inGit(row), reload: reloadDir });

  const openMenu = (row: Row, x: number, y: number) => {
    setSelected(row.key);
    const items = menuFor(ctxFor(row));
    if (items.length) showContextMenu({ x, y, title: row.entry ? row.entry.name : row.root.label, items });
  };

  const activate = (row: Row) => {
    setSelected(row.key);
    if (row.isDir) {
      if (!row.root.exists) return toast(t("Der Stammordner {pfad} existiert nicht.", { pfad: row.root.path }), "warn");
      announceFolder(row.ref);
      toggle(row.key);
      return;
    }
    if (row.entry?.outside) return toast(t("Dieser Verweis führt aus dem Stammordner hinaus und ist gesperrt."), "warn");
    if (row.entry?.broken) return toast(t("Das Ziel dieses Verweises existiert nicht."), "warn");
    if (isViewOnly(row.ref.path)) openInPreview(row.ref);
    else openInEditor(row.ref);
  };

  // Langdruck am Handy
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const touchStart = (row: Row) => (e: TouchEvent) => {
    const tp = e.touches[0];
    if (!tp) return;
    const p = { timer: 0, x: tp.clientX, y: tp.clientY, fired: false };
    p.timer = window.setTimeout(() => {
      p.fired = true;
      openMenu(row, p.x, p.y);
    }, longPressMs);
    press.current = p;
  };
  const touchMove = (e: TouchEvent) => {
    const tp = e.touches[0];
    const p = press.current;
    if (p && tp && Math.hypot(tp.clientX - p.x, tp.clientY - p.y) > 10) window.clearTimeout(p.timer);
  };
  const touchEnd = (e: TouchEvent) => {
    const p = press.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    if (p.fired) e.preventDefault(); // kein Klick nach dem Menü
  };

  const onKey = (e: KeyboardEvent) => {
    const i = rows.findIndex((r) => r.key === selected);
    const row = rows[i];
    const go = (n: number) => {
      const next = rows[Math.max(0, Math.min(rows.length - 1, n))];
      if (next) {
        setSelected(next.key);
        rowElement(next.key)?.scrollIntoView({ block: "nearest" });
      }
    };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i < 0 ? 0 : i - 1);
    else if (!row) return;
    else if (e.key === "ArrowRight" && row.isDir) {
      if (!row.expanded) toggle(row.key, true);
      else go(i + 1);
    } else if (e.key === "ArrowLeft") {
      if (row.isDir && row.expanded) toggle(row.key, false);
      else {
        const parent = refKey({ root: row.ref.root, path: parentPath(row.ref.path) });
        if (row.entry) go(rows.findIndex((r) => r.key === parent));
      }
    } else if (e.key === "Enter") activate(row);
    else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      const el = rowElement(row.key);
      const r = el?.getBoundingClientRect();
      openMenu(row, (r?.left ?? 0) + 24, (r?.bottom ?? 0) - 4);
    } else return;
    e.preventDefault();
  };

  // Hochladen per Ziehen auf einen Ordner; Einträge des Explorers selbst werden dorthin verschoben
  const dropTarget = (row: Row): FileRef => (row.isDir ? row.ref : { root: row.ref.root, path: parentPath(row.ref.path) });
  const onDragStart = (row: Row) => (e: DragEvent) => {
    if (!row.entry || row.entry.outside) return e.preventDefault();
    // gleiches Format wie die Galerie: das Terminal fügt dann den Pfad ein; target für das Verschieben
    startFileDrag(e, row.ref, row.isDir);
    e.dataTransfer.setData(MOVE_TYPE, JSON.stringify({ root: row.ref.root, path: row.ref.path, target: row.root.target.id }));
    e.dataTransfer.effectAllowed = "copyMove";
  };
  const onDragOver = (row: Row) => (e: DragEvent) => {
    if (row.entry?.outside) return;
    const internal = e.dataTransfer.types.includes(MOVE_TYPE);
    if (!internal && !e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = internal ? "move" : "copy";
    setDropKey(refKey(dropTarget(row)));
  };
  const moveTo = async (src: FileRef, dir: FileRef) => {
    if (parentPath(src.path) === dir.path && src.root === dir.root) return;
    try {
      const r = await filesApi.move(src, dir);
      toast(t("Verschoben nach {pfad}", { pfad: r.path }), "ok");
      reloadDir({ root: src.root, path: parentPath(src.path) });
      reloadDir(dir);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };
  const onDrop = (row: Row) => (e: DragEvent) => {
    const moved = e.dataTransfer.getData(MOVE_TYPE);
    if (moved) {
      e.preventDefault();
      setDropKey(null);
      try {
        const m = JSON.parse(moved) as { root: string; path: string; target: string };
        if (m.target !== row.root.target.id) return toast(t("Verschieben zwischen verschiedenen Rechnern ist nicht möglich."), "warn");
        void moveTo({ root: m.root, path: m.path }, dropTarget(row));
      } catch {
        /* fremde Daten: ignorieren */
      }
      return;
    }
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    setDropKey(null);
    const dir = dropTarget(row);
    void uploadFiles(dir, [...e.dataTransfer.files], () => reloadDir(dir));
  };

  const refreshAll = () => {
    void reloadRoots();
    for (const k of dirs.keys()) {
      const [root, path] = k.split("\0") as [string, string];
      void load({ root, path });
    }
  };

  return (
    <div className="explorer">
      <div className="explorer-bar">
        <span className="muted small grow">{t("Dateien")}</span>
        <button
          className={`icon-btn ${showHidden ? "on" : ""}`}
          title={showHidden ? t("Ausgeblendete verbergen") : t("Ausgeblendete anzeigen")}
          onClick={() => void updateSettings("device", { "files.showHidden": !showHidden })}
        >
          {showHidden ? <Eye size={15} /> : <EyeOff size={15} />}
        </button>
        <button className="icon-btn" title={t("Alle zuklappen")} onClick={() => setExpanded(new Set())}>
          <ChevronsDownUp size={15} />
        </button>
        <button className="icon-btn" title={t("Neu laden")} onClick={refreshAll}>
          <RefreshCw size={15} />
        </button>
      </div>
      <div className="explorer-tree" ref={treeRef} tabIndex={0} role="tree" onKeyDown={onKey} onDragLeave={() => setDropKey(null)}>
        {!loaded && <p className="muted small pad">{t("Lade …")}</p>}
        {rows.map((row) => {
          const Icon = iconFor(row);
          const st = row.isDir ? dirs.get(row.key) : undefined;
          const gi = row.gitKey ? git.get(row.gitKey) : undefined;
          const e = row.entry;
          const title = e
            ? `${row.ref.path}\n${t("{groesse} · geändert {zeit}", { groesse: row.isDir ? t("Ordner") : formatBytes(e.size), zeit: formatTime(e.mtime) })}${e.outside ? `\n${t("Verweis führt aus dem Stammordner hinaus (gesperrt)")}` : ""}${e.broken ? `\n${t("Verweis ohne Ziel")}` : ""}`
            : `${row.root.path}\n${t("Ziel: {ziel}", { ziel: row.root.target.label })}`;
          return (
            <div key={row.key}>
              <div
                data-key={row.key}
                role="treeitem"
                aria-expanded={row.isDir ? row.expanded : undefined}
                aria-selected={selected === row.key}
                className={[
                  "tree-row",
                  row.entry ? "" : "tree-root",
                  row.root.highlight && !row.entry ? "highlight" : "",
                  selected === row.key ? "selected" : "",
                  e?.ignored ? "ignored" : "",
                  e?.outside || e?.broken ? "outside" : "",
                  dropKey === row.key ? "drop" : "",
                ].join(" ")}
                style={{ paddingLeft: 6 + row.depth * 14 }}
                title={title}
                onClick={() => activate(row)}
                onContextMenu={(ev: MouseEvent) => {
                  ev.preventDefault();
                  openMenu(row, ev.clientX, ev.clientY);
                }}
                onTouchStart={touchStart(row)}
                onTouchMove={touchMove}
                onTouchEnd={touchEnd}
                draggable={!!row.entry && !row.entry.outside}
                onDragStart={onDragStart(row)}
                onDragOver={onDragOver(row)}
                onDrop={onDrop(row)}
              >
                <span className="tree-chevron">{row.isDir && (row.expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />)}</span>
                <Icon size={15} className={`tree-icon k-${kindOf(row)}`} />
                <span className="tree-name ellipsis">{e ? e.name : row.root.label}</span>
                {!e && <span className="chip tiny">{row.root.target.kind === "local" ? t("lokal") : row.root.target.label}</span>}
                {!e && !row.root.exists && <span className="chip warn tiny">{t("fehlt")}</span>}
                {e?.type === "symlink" && !e.outside && !e.broken && <Link2 size={12} className="muted" />}
                {gi && (
                  <span className="git-chip tiny" title={`${t("Branch {branch}", { branch: gi.branch })}${gi.ahead ? `, ${t("{n} voraus", { n: gi.ahead })}` : ""}${gi.behind ? `, ${t("{n} zurück", { n: gi.behind })}` : ""}\n${tn(gi.changes, "1 Änderung", "{n} Änderungen")}`}>
                    <GitBranch size={11} />
                    {gi.branch}
                    {gi.changes > 0 && <span className="git-changes">{gi.changes}</span>}
                    {gi.ahead > 0 && <span>↑{gi.ahead}</span>}
                    {gi.behind > 0 && <span>↓{gi.behind}</span>}
                  </span>
                )}
                {st?.loading && <span className="muted tiny">…</span>}
              </div>
              {row.isDir && row.expanded && st?.error && (
                <div className="tree-note error tiny" style={{ paddingLeft: 26 + row.depth * 14 }}>
                  {st.error}
                </div>
              )}
              {row.isDir && row.expanded && st?.data?.truncated && (
                <div className="tree-note muted tiny" style={{ paddingLeft: 26 + row.depth * 14 }}>
                  {t("Nur {n} von {gesamt} Einträgen angezeigt.", { n: st.data.entries.length, gesamt: st.data.total })}
                </div>
              )}
              {row.isDir && row.expanded && st?.data && !st.data.watchable && row.root.target.kind === "local" && (
                <div className="tree-note muted tiny" style={{ paddingLeft: 26 + row.depth * 14 }}>
                  {t("Großer Ordner: keine Live-Aktualisierung.")}
                </div>
              )}
              {row.isDir && row.expanded && st?.data && st.data.entries.length === 0 && (
                <div className="tree-note muted tiny" style={{ paddingLeft: 26 + row.depth * 14 }}>
                  {t("leer")}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
