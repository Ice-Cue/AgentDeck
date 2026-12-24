// Panel "preview": Markdown (Obsidian), Code mit Zeilennummern, Bilder, Videos und Audio.
// Folgt auf Wunsch dem Editor und lädt bei Änderungen von außen automatisch neu.
import { latestOnly } from "../ui/latest.ts";
import type { IDockviewPanelProps } from "dockview-react";
import { ArrowLeft, Bot, Download, FileCode, Link, Link2Off, RefreshCw } from "lucide-react";
import { type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import type { FileContent } from "../../../shared/src/api.ts";
import { t } from "../../../shared/src/i18n.ts";
import { baseName, extOf, type FileRef, filesApi, formatBytes, formatTime, rawUrl, refKey, sameRef } from "../files/fileApi.ts";
import { fileIndex, useAiWorkingOn, useWatchParent } from "../files/hooks.ts";
import { notePreviewPanel, openInEditor } from "../files/open.ts";
import { useSetting } from "../state/store.ts";
import { inDesktopApp } from "../ui/desktop-env.ts";
import { langForPath, tokenize } from "./highlight.ts";
import { enhance, renderMarkdown } from "./markdown.ts";
import { PngMetaView } from "./PngMeta.tsx";
import { HtmlView, isHtml } from "./HtmlView.tsx";

type Params = { ref?: FileRef; follow?: boolean };
type ThemedTokenLike = { content: string; color?: string; fontStyle?: number };

export function PreviewPanel({ api: panel, params }: IDockviewPanelProps<Params>) {
  const followDefault = useSetting<boolean>("ui.coupling.previewFollowsEditor");
  const [ref, setRef] = useState<FileRef | null>(params.ref ?? null);
  const [follow, setFollow] = useState<boolean>(params.follow ?? followDefault);
  const [history, setHistory] = useState<FileRef[]>([]);
  const [content, setContent] = useState<FileContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [force, setForce] = useState(false);
  const ai = useAiWorkingOn(ref);

  useEffect(() => {
    panel.updateParameters({ ...(ref ? { ref } : {}), follow });
    if (ref) panel.setTitle(t("Vorschau · {name}", { name: baseName(ref.path) }));
  }, [ref, follow, panel]);

  useEffect(() => {
    const d = panel.onDidActiveChange((e) => e.isActive && notePreviewPanel(panel.id));
    if (panel.isActive) notePreviewPanel(panel.id);
    return () => d.dispose();
  }, [panel]);

  const navigate = useCallback((next: FileRef, push = true) => {
    setRef((cur) => {
      if (cur && push && !sameRef(cur, next)) setHistory((h) => [...h.slice(-49), cur]);
      return next;
    });
    setForce(false);
  }, []);

  // Öffnen aus Explorer oder Links
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ panelId: string; ref: FileRef }>).detail;
      if (d.panelId === panel.id) navigate(d.ref);
    };
    window.addEventListener("agentdeck:preview-open", on);
    return () => window.removeEventListener("agentdeck:preview-open", on);
  }, [panel.id, navigate]);

  // Vorschau folgt dem Editor
  useEffect(() => {
    if (!follow) return;
    const on = (e: Event) => {
      const r = (e as CustomEvent<FileRef | null>).detail;
      if (r) navigate(r, false);
    };
    window.addEventListener("agentdeck:active-file", on);
    return () => window.removeEventListener("agentdeck:active-file", on);
  }, [follow, navigate]);

  const begin = useRef(latestOnly()).current;
  const load = useCallback(
    async (quiet = false) => {
      if (!ref) return;
      // schneller Dateiwechsel: eine spätere Antwort für die vorige Datei darf die neue nicht überschreiben
      const isLatest = begin();
      try {
        const c = await filesApi.content(ref, force);
        if (!isLatest()) return;
        setContent((old) => (quiet && old && old.hash === c.hash && old.mtime === c.mtime ? old : c));
        setError(null);
      } catch (err) {
        if (!isLatest()) return;
        setError((err as Error).message);
        if (!quiet) setContent(null);
      }
    },
    [ref, force, begin],
  );
  useEffect(() => {
    setContent(null);
    void load();
  }, [load]);
  useWatchParent(ref, () => void load(true));

  const back = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    navigate(prev, false);
  };

  return (
    <div className="preview">
      <div className="preview-bar">
        <button className="icon-btn" title={t("Zurück")} disabled={!history.length} onClick={back}>
          <ArrowLeft size={15} />
        </button>
        <span className="ellipsis grow small" title={ref ? `${ref.root}: ${ref.path}` : ""}>
          {ref ? ref.path || "/" : t("Keine Datei gewählt")}
        </span>
        {content && <span className="muted tiny">{formatBytes(content.size)} · {formatTime(content.mtime)}</span>}
        <button className={`icon-btn ${follow ? "on" : ""}`} title={follow ? t("Folgt dem Editor (aus)") : t("Dem Editor folgen")} onClick={() => setFollow(!follow)}>
          {follow ? <Link size={15} /> : <Link2Off size={15} />}
        </button>
        <button className="icon-btn" title={t("Im Editor öffnen")} disabled={!ref || content?.kind !== "text"} onClick={() => ref && openInEditor(ref)}>
          <FileCode size={15} />
        </button>
        {ref && content && (
          <a className="icon-btn" title={t("Herunterladen")} href={rawUrl(ref, true)} download={baseName(ref.path)}>
            <Download size={15} />
          </a>
        )}
        <button className="icon-btn" title={t("Neu laden")} disabled={!ref} onClick={() => void load()}>
          <RefreshCw size={15} />
        </button>
      </div>
      {ai.length > 0 && (
        <div className="ai-working small">
          <Bot size={14} /> {t("KI arbeitet hier: {sitzungen}", { sitzungen: ai.join(", ") })}
        </div>
      )}
      <div className="preview-body">
        {!ref && <p className="muted pad">{t("Eine Datei im Explorer wählen, oder die Vorschau dem Editor folgen lassen.")}</p>}
        {error && <p className="error pad">{error}</p>}
        {ref && content && <PreviewContent fileRef={ref} content={content} onNavigate={navigate} onForce={() => setForce(true)} />}
      </div>
    </div>
  );
}

export function PreviewContent({ fileRef, content, onNavigate, onForce }: { fileRef: FileRef; content: FileContent; onNavigate: (r: FileRef) => void; onForce: () => void }) {
  if (content.kind === "image") {
    return (
      <div className="preview-image">
        <img src={`${rawUrl(fileRef)}&v=${content.mtime}`} alt={baseName(fileRef.path)} />
        {extOf(fileRef.path) === "png" && <PngMetaView fileRef={fileRef} />}
      </div>
    );
  }
  // key: neu gerenderte Datei (andere Änderungszeit) startet einen frischen Player
  if (content.kind === "media") return <MediaView key={`${refKey(fileRef)}:${content.mtime}`} fileRef={fileRef} content={content} />;
  if (content.kind === "too-large" || content.kind === "binary") {
    return (
      <div className="pad stack">
        <p className="muted">
          {content.kind === "binary"
            ? t("Binärdatei – keine Textvorschau.")
            : t("Die Datei ist {groesse} groß (Grenze {grenze}).", { groesse: formatBytes(content.size), grenze: formatBytes(content.limit ?? 0) })}
        </p>
        <div className="row">
          {content.kind === "too-large" && !content.mime && (
            <button className="ghost" onClick={onForce}>
              {t("Trotzdem anzeigen")}
            </button>
          )}
          <a className="button ghost" href={rawUrl(fileRef, true)} download={baseName(fileRef.path)}>
            <Download size={15} /> {t("Herunterladen")}
          </a>
        </div>
      </div>
    );
  }
  if (extOf(fileRef.path) === "md") return <MarkdownView fileRef={fileRef} text={content.text ?? ""} onNavigate={onNavigate} />;
  if (isHtml(fileRef.path)) return <HtmlPreview fileRef={fileRef} content={content} />;
  return <CodeView text={content.text ?? ""} lang={langForPath(fileRef.path)} />;
}

// Video/Audio: Player des Browsers, der die Datei stückweise lädt (Spulen über Range)
function MediaView({ fileRef, content }: { fileRef: FileRef; content: FileContent }) {
  const [failed, setFailed] = useState(false);
  const src = `${rawUrl(fileRef)}&v=${content.mtime}`;
  // Desktop-App: „Herunterladen“ im Player-Menü liefe ohne „Speichern unter“, der Knopf oben kann es
  const controls = inDesktopApp() ? "nodownload" : undefined;
  if (failed) {
    return (
      <div className="pad stack">
        <p className="muted">{t("Der Browser kann diese Datei nicht abspielen. Entweder ist sie noch nicht fertig geschrieben oder das Format wird nicht unterstützt (gut geht MP4 mit H.264).")}</p>
        <div className="row">
          <button className="ghost" onClick={() => setFailed(false)}>
            {t("Erneut versuchen")}
          </button>
          <a className="button ghost" href={rawUrl(fileRef, true)} download={baseName(fileRef.path)}>
            <Download size={15} /> {t("Herunterladen")}
          </a>
        </div>
      </div>
    );
  }
  return (
    <div className="preview-media">
      {content.mime?.startsWith("audio/") ? (
        <audio src={src} controls controlsList={controls} preload="metadata" onError={() => setFailed(true)} />
      ) : (
        <video src={src} controls controlsList={controls} playsInline preload="metadata" onError={() => setFailed(true)} />
      )}
    </div>
  );
}

// HTML: gerenderte Ansicht oder Quelltext
function HtmlPreview({ fileRef, content }: { fileRef: FileRef; content: FileContent }) {
  const [source, setSource] = useState(false);
  return (
    <div className="html-preview">
      <div className="segmented html-switch">
        <button className={source ? "" : "on"} onClick={() => setSource(false)}>
          {t("Ansicht")}
        </button>
        <button className={source ? "on" : ""} onClick={() => setSource(true)}>
          {t("Quelltext")}
        </button>
      </div>
      {source ? <CodeView text={content.text ?? ""} lang="html" /> : <HtmlView fileRef={fileRef} reloadKey={content.hash} />}
    </div>
  );
}

export function MarkdownView({ fileRef, text, onNavigate, compact }: { fileRef: FileRef; text: string; onNavigate: (r: FileRef) => void; compact?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const maxDepth = useSetting<number>("preview.embedDepth");
  const [backlinks, setBacklinks] = useState<string[] | null>(null);
  const key = refKey(fileRef);

  useEffect(() => {
    let alive = true;
    void fileIndex(fileRef.root).then((files) => {
      if (!alive || !host.current) return;
      const ctx = { ref: fileRef, files };
      host.current.innerHTML = renderMarkdown(text, ctx);
      enhance(host.current, ctx, {
        depth: 0,
        maxDepth,
        loadNote: (path) =>
          filesApi.content({ root: fileRef.root, path }).then(
            (c) => (c.kind === "text" ? (c.text ?? "") : null),
            () => null,
          ),
      });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, text, maxDepth]);

  useEffect(() => {
    if (compact) return;
    setBacklinks(null);
    filesApi.backlinks(fileRef).then(
      (r) => setBacklinks(r.files),
      () => setBacklinks([]),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, compact]);

  const onClick = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a.wikilink");
    if (!a) return;
    e.preventDefault();
    const path = a.dataset.path;
    if (!path) return;
    const ref = { root: fileRef.root, path };
    if (e.ctrlKey || e.metaKey) openInEditor(ref);
    else onNavigate(ref);
  };

  return (
    <div className="markdown-wrap">
      <div className="markdown" ref={host} onClick={onClick} />
      {!compact && (
        <div className="backlinks">
          <h4>{t("Rückverweise")}</h4>
          {backlinks === null ? (
            <p className="muted small">{t("Suche …")}</p>
          ) : backlinks.length === 0 ? (
            <p className="muted small">{t("Keine Notiz verweist hierher.")}</p>
          ) : (
            <ul>
              {backlinks.map((b) => (
                <li key={b}>
                  <a href="#" className="wikilink" onClick={(e) => (e.preventDefault(), onNavigate({ root: fileRef.root, path: b }))}>
                    {b.replace(/\.md$/i, "")}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function CodeView({ text, lang }: { text: string; lang: string }) {
  const [tokens, setTokens] = useState<ThemedTokenLike[][] | null>(null);
  const theme = useSetting<string>("preview.codeTheme");
  const mode = useSetting<string>("ui.colorMode");
  useEffect(() => {
    let alive = true;
    setTokens(null);
    void tokenize(text, lang).then((tk) => alive && setTokens(tk));
    return () => {
      alive = false;
    };
  }, [text, lang, theme, mode]);
  const lines: ThemedTokenLike[][] = tokens ?? text.split("\n").map((l) => [{ content: l }]);
  return (
    <div className="code-view">
      {lines.map((line, i) => (
        <div className="code-line" key={i}>
          <span className="code-ln">{i + 1}</span>
          <span className="code-text">
            {line.map((tok, j) => (
              <span key={j} style={{ ...(tok.color ? { color: tok.color } : {}), ...(tok.fontStyle && tok.fontStyle & 1 ? { fontStyle: "italic" } : {}) }}>
                {tok.content}
              </span>
            ))}
            {line.length === 0 || (line.length === 1 && !line[0]!.content) ? "​" : null}
          </span>
        </div>
      ))}
    </div>
  );
}
