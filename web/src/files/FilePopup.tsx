// Datei-Vorschau als Popup (z. B. nach Klick auf einen Pfad im Terminal).
// Zeigt Bilder, Markdown, Code usw. mit derselben Darstellung wie das Vorschau-Panel.
import { Download, ExternalLink, FileCode, FolderOpen, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FileContent } from "../../../shared/src/api.ts";
import { t } from "../../../shared/src/i18n.ts";
import { lazyPart } from "../ui/lazyPart.tsx";
import { baseName, type FileRef, filesApi, formatBytes, formatTime, rawUrl } from "./fileApi.ts";
import { useWatchParent } from "./hooks.ts";
import { openInEditor, openInPreview, revealInExplorer } from "./open.ts";

const PreviewContent = lazyPart(() => import("../preview/PreviewPanel.tsx").then((m) => m.PreviewContent));

const EVENT = "agentdeck:file-popup";

export function openFilePopup(ref: FileRef): void {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: ref }));
}

// Einmal in der App eingebunden; reagiert auf openFilePopup()
export function FilePopupHost() {
  const [ref, setRef] = useState<FileRef | null>(null);
  useEffect(() => {
    const on = (e: Event) => setRef((e as CustomEvent<FileRef>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  if (!ref) return null;
  return <FilePopup fileRef={ref} onNavigate={setRef} onClose={() => setRef(null)} />;
}

function FilePopup({ fileRef, onNavigate, onClose }: { fileRef: FileRef; onNavigate: (r: FileRef) => void; onClose: () => void }) {
  const [content, setContent] = useState<FileContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [force, setForce] = useState(false);

  const load = useCallback(
    async (quiet = false) => {
      try {
        const c = await filesApi.content(fileRef, force);
        setContent((old) => (quiet && old && old.hash === c.hash && old.mtime === c.mtime ? old : c));
        setError(null);
      } catch (err) {
        setError((err as Error).message);
        if (!quiet) setContent(null);
      }
    },
    [fileRef, force],
  );
  useEffect(() => {
    setContent(null);
    void load();
  }, [load]);
  useWatchParent(fileRef, () => void load(true));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const then = (fn: () => void) => () => {
    fn();
    onClose();
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="dialog card wide file-popup" onMouseDown={(e) => e.stopPropagation()}>
        <div className="row file-popup-bar">
          <strong className="ellipsis grow" title={`${fileRef.root}: ${fileRef.path}`}>
            {baseName(fileRef.path)}
          </strong>
          {content && <span className="muted tiny">{formatBytes(content.size)} · {formatTime(content.mtime)}</span>}
          <button className="icon-btn" title={t("Im Explorer zeigen")} onClick={then(() => revealInExplorer(fileRef))}>
            <FolderOpen size={15} />
          </button>
          <button className="icon-btn" title={t("Im Vorschau-Panel öffnen")} onClick={then(() => openInPreview(fileRef))}>
            <ExternalLink size={15} />
          </button>
          <button className="icon-btn" title={t("Im Editor öffnen")} disabled={content?.kind !== "text"} onClick={then(() => openInEditor(fileRef))}>
            <FileCode size={15} />
          </button>
          <a className="icon-btn" title={t("Herunterladen")} href={rawUrl(fileRef, true)} download={baseName(fileRef.path)}>
            <Download size={15} />
          </a>
          <button className="icon-btn" title={t("Schließen (Esc)")} onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="muted tiny ellipsis" title={fileRef.path}>
          {fileRef.root}: {fileRef.path}
        </div>
        <div className="file-popup-body">
          {error && <p className="error pad">{error}</p>}
          {!error && !content && <p className="muted pad">{t("Lade …")}</p>}
          {content && <PreviewContent fileRef={fileRef} content={content} onNavigate={onNavigate} onForce={() => setForce(true)} />}
        </div>
      </div>
    </div>
  );
}
