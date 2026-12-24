// Panel "editor": mehrere Dateien als Tabs, CodeMirror 6.
// Speichern mit Versionsprüfung (Hash): Wurde die Datei inzwischen woanders
// geändert, gibt es Vergleich, Überschreiben oder Neu laden. Änderungen von außen
// werden ohne eigene Änderungen automatisch übernommen, sonst als Hinweis gezeigt.
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { IDockviewPanelProps } from "dockview-react";
import { Bot, Columns2, Eye, FileDiff, RotateCcw, Save, WrapText, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EditorConfigInfo, FileContent } from "../../../shared/src/api.ts";
import { t } from "../../../shared/src/i18n.ts";
import { announceActiveFile, baseName, extOf, type FileRef, filesApi, formatBytes, onDirChanged, parentPath, refKey, sameRef, watchDir } from "../files/fileApi.ts";
import { fileIndex, useAiWorkingOn } from "../files/hooks.ts";
import { noteEditorPanel, openInPreview, openTextDiff } from "../files/open.ts";
import { MarkdownView } from "../preview/PreviewPanel.tsx";
import { HtmlView, isHtml } from "../preview/HtmlView.tsx";
import { getSetting, toast, useSetting } from "../state/store.ts";
import { cspNonce } from "../ui/csp.ts";
import { choiceDialog, confirmDialog } from "../ui/dialogs.tsx";
import { afterSave } from "./afterSave.ts";
import { baseExtensions, indentConf, indentExtension, languageConf, languageFor, wikilinkCompletion, wrapConf } from "./setup.ts";

type Params = { files?: FileRef[]; active?: number };

interface Doc {
  ref: FileRef;
  status: "loading" | "ready" | "error" | "too-large" | "binary";
  message?: string;
  state?: EditorState;
  baseHash: string | null; // Stand auf der Platte, auf dem die Bearbeitung beruht
  mtime: number;
  savedText: string;
  dirty: boolean;
  external: null | "changed" | "deleted";
  // Abgleich mit der Platte: nur die neueste Antwort zählt; während des Speicherns gar nicht abgleichen
  checkSeq?: number;
  saving?: boolean;
  editorconfig?: EditorConfigInfo;
  crlf: boolean;
  size: number;
}

const isMd = (r: FileRef) => extOf(r.path) === "md";

// Unsaved-Schutz für alle Editor-Panels
const dirtyPanels = new Set<string>();
window.addEventListener("beforeunload", (e) => {
  if (dirtyPanels.size) e.preventDefault();
});
// für „Bereich schließen“: hat dieses Panel ungesicherte Änderungen?
export function hasUnsavedChanges(panelId: string): boolean {
  return dirtyPanels.has(panelId);
}

export function EditorPanel({ api: panel, params }: IDockviewPanelProps<Params>) {
  const [tabs, setTabs] = useState<FileRef[]>(params.files ?? []);
  const [active, setActive] = useState<number>(Math.min(params.active ?? 0, Math.max(0, (params.files?.length ?? 1) - 1)));
  const [, bump] = useState(0);
  const rerender = useCallback(() => bump((n) => n + 1), []);
  const docs = useRef(new Map<string, Doc>());
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const shownKey = useRef<string | null>(null);
  const wrapDefault = useSetting<boolean>("editor.lineWrap");
  const wrapMdDefault = useSetting<boolean>("editor.lineWrapMarkdown");
  const autoReload = useSetting<boolean>("editor.autoReload");
  const [wrapOverride, setWrapOverride] = useState<boolean | null>(null);
  const [mdPreview, setMdPreview] = useState<boolean>(() => getSetting<boolean>("editor.markdownPreview"));
  const [previewText, setPreviewText] = useState("");
  const indexRef = useRef<string[]>([]);

  const current = tabs[active] ?? null;
  const currentKey = current ? refKey(current) : null;
  const doc = currentKey ? docs.current.get(currentKey) : undefined;
  const ai = useAiWorkingOn(current);
  const wrap = wrapOverride ?? (current && isMd(current) ? wrapMdDefault : wrapDefault);

  // Layout merken
  useEffect(() => {
    panel.updateParameters({ files: tabs, active });
    panel.setTitle(current ? `${baseName(current.path)}${doc?.dirty ? " ●" : ""}` : t("Editor"));
  }, [tabs, active, current, doc?.dirty, panel]);

  // aktives Panel / aktive Datei melden
  useEffect(() => {
    const announce = () => {
      noteEditorPanel(panel.id);
      if (current) announceActiveFile(current);
    };
    const d = panel.onDidActiveChange((e) => e.isActive && announce());
    if (panel.isActive) announce();
    return () => d.dispose();
  }, [panel, currentKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useRef<() => void>(() => {});

  // ---------- Datei laden ----------
  const createState = useCallback(
    async (ref: FileRef, c: FileContent): Promise<EditorState> => {
      const text = c.text ?? "";
      const crlf = c.editorconfig?.end_of_line === "crlf" || (!c.editorconfig?.end_of_line && /\r\n/.test(text.slice(0, 100_000)));
      const lang = await languageFor(baseName(ref.path));
      const extra = isMd(ref)
        ? [EditorState.languageData.of(() => [{ autocomplete: wikilinkCompletion(() => indexRef.current) }])]
        : [];
      return EditorState.create({
        doc: text,
        extensions: [
          baseExtensions({ onSave: () => save.current(), nonce: cspNonce(host.current?.ownerDocument) ?? "", extra }),
          ...(crlf ? [EditorState.lineSeparator.of("\r\n")] : []),
          languageConf.of(lang),
          indentConf.of(indentExtension(c.editorconfig, text)),
          wrapConf.of(wrap ? EditorView.lineWrapping : []),
          EditorView.updateListener.of((u) => {
            if (!u.docChanged) return;
            const key = refKey(ref);
            const d = docs.current.get(key);
            if (!d) return;
            const dirty = u.state.sliceDoc() !== d.savedText;
            if (dirty !== d.dirty) {
              d.dirty = dirty;
              rerender();
            }
            if (isMd(ref)) schedulePreview(u.state.doc.toString());
          }),
        ],
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rerender],
  );

  const loadDoc = useCallback(
    async (ref: FileRef, force = false) => {
      const key = refKey(ref);
      const d: Doc = docs.current.get(key) ?? { ref, status: "loading", baseHash: null, mtime: 0, savedText: "", dirty: false, external: null, crlf: false, size: 0 };
      d.status = "loading";
      docs.current.set(key, d);
      rerender();
      try {
        const c = await filesApi.content(ref, force);
        d.size = c.size;
        d.mtime = c.mtime;
        if (c.kind === "image" || c.kind === "media") {
          docs.current.delete(key);
          openInPreview(ref);
          setTabs((ts) => ts.filter((x) => !sameRef(x, ref)));
          return;
        }
        if (c.kind !== "text") {
          d.status = c.kind;
          d.message = c.kind === "binary" ? t("Binärdatei – kann nicht bearbeitet werden.") : t("Die Datei ist {groesse} groß (Grenze {grenze}).", { groesse: formatBytes(c.size), grenze: formatBytes(c.limit ?? 0) });
        } else {
          d.state = await createState(ref, c);
          d.baseHash = c.hash;
          d.savedText = d.state.sliceDoc();
          d.dirty = false;
          d.external = null;
          d.editorconfig = c.editorconfig;
          d.status = "ready";
          if (isMd(ref)) setPreviewText(d.savedText);
        }
      } catch (err) {
        d.status = "error";
        d.message = (err as Error).message;
      }
      if (shownKey.current === key) shownKey.current = null; // neu anzeigen
      rerender();
    },
    [createState, rerender],
  );

  // Tabs öffnen (aus Explorer, Vorschau …)
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ panelId: string; ref: FileRef; line?: number }>).detail;
      if (d.panelId !== panel.id) return;
      setTabs((ts) => {
        const i = ts.findIndex((x) => sameRef(x, d.ref));
        if (i >= 0) {
          setActive(i);
          return ts;
        }
        setActive(ts.length);
        return [...ts, d.ref];
      });
    };
    window.addEventListener("agentdeck:editor-open", on);
    return () => window.removeEventListener("agentdeck:editor-open", on);
  }, [panel.id]);

  // fehlende Dokumente laden
  useEffect(() => {
    for (const tab of tabs) if (!docs.current.has(refKey(tab))) void loadDoc(tab);
    for (const k of [...docs.current.keys()]) if (!tabs.some((tab) => refKey(tab) === k)) docs.current.delete(k);
    if (active >= tabs.length && tabs.length) setActive(tabs.length - 1);
  }, [tabs, active, loadDoc]);

  // Dateiliste für [[-Vervollständigung
  useEffect(() => {
    if (current && isMd(current)) void fileIndex(current.root).then((f) => (indexRef.current = f));
  }, [current]);

  // ---------- EditorView: aktives Dokument anzeigen ----------
  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({ parent: host.current, state: EditorState.create({ doc: "" }) });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
  }, []);

  // Stand des sichtbaren Dokuments vor dem Wechsel sichern
  const stash = () => {
    const v = view.current;
    const k = shownKey.current;
    if (!v || !k) return;
    const d = docs.current.get(k);
    if (d && d.status === "ready") d.state = v.state;
  };

  useEffect(() => {
    const v = view.current;
    if (!v) return;
    if (!doc || doc.status !== "ready" || !doc.state) return;
    // Nur beim Wechsel der Datei (oder nach Neuladen, dann ist shownKey null) den Stand setzen;
    // sonst würde jede Neuzeichnung die laufende Bearbeitung zurücksetzen.
    if (shownKey.current === currentKey) return;
    stash();
    v.setState(doc.state);
    shownKey.current = currentKey;
    if (isMd(doc.ref)) setPreviewText(doc.state.doc.toString());
    v.focus();
  });

  // Zeilenumbruch umschalten
  useEffect(() => {
    view.current?.dispatch({ effects: wrapConf.reconfigure(wrap ? EditorView.lineWrapping : []) });
  }, [wrap, currentKey]);

  // ungesicherte Änderungen für den Schutz beim Schließen der Seite
  useEffect(() => {
    if ([...docs.current.values()].some((d) => d.dirty)) dirtyPanels.add(panel.id);
    else dirtyPanels.delete(panel.id);
  });
  useEffect(() => () => void dirtyPanels.delete(panel.id), [panel.id]);

  // Markdown-Vorschau neben dem Editor (verzögert)
  const previewTimer = useRef<number | undefined>(undefined);
  const schedulePreview = (text: string) => {
    window.clearTimeout(previewTimer.current);
    previewTimer.current = window.setTimeout(() => setPreviewText(text), 300);
  };

  // ---------- Speichern ----------
  const textOf = (d: Doc): string => {
    const st = shownKey.current === refKey(d.ref) && view.current ? view.current.state : d.state!;
    // sliceDoc nutzt das Zeilenende der Datei (CRLF bleibt CRLF), doc.toString() immer LF
    let text = st.sliceDoc();
    const ec = d.editorconfig;
    if (ec?.trim_trailing_whitespace) text = text.replace(/[ \t]+(\r?\n)/g, "$1").replace(/[ \t]+$/, "");
    if (ec?.insert_final_newline && text && !text.endsWith("\n")) text += st.lineBreak;
    return text;
  };

  const replaceDoc = (d: Doc, text: string, hash: string, mtime: number) => {
    const key = refKey(d.ref);
    const isShown = shownKey.current === key && view.current;
    const st = isShown ? view.current!.state : d.state!;
    const tr = st.update({ changes: { from: 0, to: st.doc.length, insert: text } });
    if (isShown) view.current!.dispatch(tr);
    d.state = tr.state;
    d.savedText = tr.state.sliceDoc();
    d.baseHash = hash;
    d.mtime = mtime;
    d.dirty = false;
    d.external = null;
    rerender();
  };

  const doSave = useCallback(
    async (d: Doc, force = false) => {
      if (d.status !== "ready") return;
      const stateOf = () => (shownKey.current === refKey(d.ref) && view.current ? view.current.state : d.state!);
      const raw = stateOf().sliceDoc();
      const text = textOf(d);
      d.saving = true;
      try {
        const res = await filesApi.save(d.ref, text, d.baseHash, force);
        d.saving = false;
        if (res.ok) {
          // Bereinigung (.editorconfig) nur übernehmen, wenn seit dem Start nicht weitergetippt wurde –
          // sonst bliebe vom Getippten nichts übrig (siehe afterSave.ts)
          const next = afterSave(raw, text, stateOf().sliceDoc());
          if (next.replaceWith !== null) replaceDoc(d, next.replaceWith, res.hash, res.mtime);
          d.savedText = text;
          d.baseHash = res.hash;
          d.mtime = res.mtime;
          d.dirty = next.dirty;
          d.external = null;
          rerender();
          toast(t("{name} gespeichert", { name: baseName(d.ref.path) }), "ok");
          return;
        }
        const c = res.conflict;
        const choice = await choiceDialog({
          title: t("{name} wurde inzwischen geändert", { name: baseName(d.ref.path) }),
          text: c?.hash
            ? t("Die Datei auf der Platte ist nicht mehr der Stand, den du bearbeitet hast (z. B. hat eine KI-Sitzung sie geändert).")
            : t("Die Datei existiert inzwischen (oder wurde neu angelegt)."),
          choices: [
            ...(c?.text !== null && c?.text !== undefined ? [{ id: "diff", label: t("Unterschiede ansehen") }] : []),
            { id: "reload", label: t("Neu laden (eigene Änderungen verwerfen)") },
            { id: "overwrite", label: t("Überschreiben"), danger: true },
          ],
        });
        if (choice === "diff" && c?.text !== null && c?.text !== undefined) {
          openTextDiff({ title: baseName(d.ref.path), leftLabel: t("Auf der Platte"), rightLabel: t("Deine Fassung"), left: c.text, right: text });
        } else if (choice === "reload") await loadDoc(d.ref);
        else if (choice === "overwrite") await doSave(d, true);
      } catch (err) {
        d.saving = false;
        toast(t("Speichern fehlgeschlagen: {fehler}", { fehler: (err as Error).message }), "error");
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loadDoc, rerender],
  );

  save.current = () => {
    if (doc) void doSave(doc);
  };

  // ---------- Änderungen von außen ----------
  const dirsKey = useMemo(() => [...new Set(tabs.map((tab) => refKey({ root: tab.root, path: parentPath(tab.path) })))].sort().join("\n"), [tabs]);
  useEffect(() => {
    if (!dirsKey) return;
    const dirs = dirsKey.split("\n").map((k) => {
      const [root, path] = k.split("\0") as [string, string];
      return { root, path };
    });
    const stops = dirs.map((d) => watchDir(d));
    const check = async (d: Doc) => {
      if (d.status !== "ready" || d.saving) return;
      const seq = (d.checkSeq = (d.checkSeq ?? 0) + 1);
      try {
        const c = await filesApi.content(d.ref);
        // ältere Antwort (spätere Prüfung läuft schon) oder inzwischen wird gespeichert: nichts übernehmen,
        // sonst zeigte der Editor einen älteren Stand oder meldete die eigene Speicherung als „außerhalb geändert“
        if (seq !== d.checkSeq || d.saving) return;
        if (c.kind !== "text" || c.hash === d.baseHash) return;
        // eigener, gerade gespeicherter Stand (Ereignis kam vor der Antwort)
        const shown = shownKey.current === refKey(d.ref) && view.current ? view.current.state : d.state!;
        if ((c.text ?? "") === shown.sliceDoc()) {
          d.baseHash = c.hash;
          d.mtime = c.mtime;
          return;
        }
        if (!d.dirty && getSetting<boolean>("editor.autoReload")) replaceDoc(d, c.text ?? "", c.hash, c.mtime);
        else if (d.external !== "changed") {
          d.external = "changed";
          rerender();
        }
      } catch (err) {
        if (seq !== d.checkSeq) return;
        if ((err as { status?: number }).status === 404 && d.external !== "deleted") {
          d.external = "deleted";
          rerender();
        }
      }
    };
    const off = onDirChanged((r) => {
      for (const d of docs.current.values()) {
        if (r.root === "*" || (r.root === d.ref.root && r.path === parentPath(d.ref.path))) void check(d);
      }
    });
    return () => {
      off();
      for (const s of stops) s();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirsKey, autoReload]);

  // ---------- Tabs ----------
  const closeTab = async (i: number) => {
    const ref = tabs[i];
    if (!ref) return;
    const d = docs.current.get(refKey(ref));
    if (d?.dirty) {
      const choice = await choiceDialog({
        title: t("{name} hat ungespeicherte Änderungen", { name: baseName(ref.path) }),
        choices: [
          { id: "save", label: t("Speichern"), primary: true },
          { id: "discard", label: t("Verwerfen"), danger: true },
        ],
      });
      if (!choice) return;
      if (choice === "save") {
        await doSave(d);
        if (d.dirty) return;
      }
    }
    if (shownKey.current === refKey(ref)) shownKey.current = null;
    docs.current.delete(refKey(ref));
    setTabs((ts) => ts.filter((_, j) => j !== i));
    setActive((a) => (a > i ? a - 1 : a === i ? Math.max(0, i - 1) : a));
  };

  const switchTo = (i: number) => {
    stash();
    setActive(i);
  };

  const showEditor = doc?.status === "ready";
  const md = current ? isMd(current) : false;
  const html = current ? isHtml(current.path) : false;

  return (
    <div className="editor-panel">
      <div className="editor-tabs" role="tablist">
        {tabs.map((tab, i) => {
          const d = docs.current.get(refKey(tab));
          return (
            <div
              key={refKey(tab)}
              role="tab"
              aria-selected={i === active}
              className={`editor-tab ${i === active ? "active" : ""}`}
              title={`${tab.root}: ${tab.path}`}
              onClick={() => switchTo(i)}
              onAuxClick={(e) => e.button === 1 && void closeTab(i)}
            >
              <span className="ellipsis">{baseName(tab.path)}</span>
              {d?.dirty && <span className="dirty-dot" title={t("Ungespeichert")}>●</span>}
              {d?.external && <span className="warn tiny" title={t("Von außen geändert")}>!</span>}
              <button className="icon-btn tiny-btn" title={t("Schließen")} onClick={(e) => (e.stopPropagation(), void closeTab(i))}>
                <X size={12} />
              </button>
            </div>
          );
        })}
        <span className="grow" />
        {current && (
          <span className="row editor-actions">
            <button className="icon-btn" data-action="save" title={t("Speichern (Strg+S)")} disabled={!doc?.dirty} onClick={() => save.current()}>
              <Save size={15} />
            </button>
            <button className={`icon-btn ${wrap ? "on" : ""}`} title={t("Zeilenumbruch")} onClick={() => setWrapOverride(!wrap)}>
              <WrapText size={15} />
            </button>
            {(md || html) && (
              <button className={`icon-btn ${mdPreview ? "on" : ""}`} title={html ? t("Gerenderte Seite daneben (aktualisiert beim Speichern)") : t("Markdown-Vorschau daneben")} onClick={() => setMdPreview(!mdPreview)}>
                <Columns2 size={15} />
              </button>
            )}
            <button className="icon-btn" title={t("In Vorschau öffnen")} onClick={() => openInPreview(current)}>
              <Eye size={15} />
            </button>
          </span>
        )}
      </div>
      {ai.length > 0 && (
        <div className="ai-working small">
          <Bot size={14} /> {t("KI arbeitet hier: {sitzungen} – Änderungen können sich überschneiden.", { sitzungen: ai.join(", ") })}
        </div>
      )}
      {doc?.external === "changed" && (
        <div className="notice warn editor-banner small">
          {doc.dirty ? t("Die Datei wurde außerhalb geändert und du hast eigene Änderungen.") : t("Die Datei wurde außerhalb geändert.")}
          <button className="ghost" onClick={() => void loadDoc(doc.ref)}>
            <RotateCcw size={14} /> {t("Neu laden")}
          </button>
          <button
            className="ghost"
            onClick={async () => {
              const c = await filesApi.content(doc.ref);
              openTextDiff({ title: baseName(doc.ref.path), leftLabel: t("Auf der Platte"), rightLabel: t("Deine Fassung"), left: c.text ?? "", right: textOf(doc) });
            }}
          >
            <FileDiff size={14} /> {t("Vergleichen")}
          </button>
          <button
            className="ghost"
            onClick={() => {
              doc.external = null;
              rerender();
            }}
          >
            {t("Ausblenden")}
          </button>
        </div>
      )}
      {doc?.external === "deleted" && (
        <div className="notice warn editor-banner small">{t("Die Datei wurde gelöscht oder verschoben. Speichern legt sie neu an.")}</div>
      )}
      <div className={`editor-body ${(md || html) && mdPreview && showEditor ? "split" : ""}`}>
        <div className="editor-host" ref={host} hidden={!showEditor} />
        {html && mdPreview && showEditor && current && doc && (
          <div className="editor-md-preview editor-html-preview">
            <HtmlView fileRef={current} reloadKey={doc.mtime} />
          </div>
        )}
        {md && mdPreview && showEditor && current && (
          <div className="editor-md-preview">
            <MarkdownView fileRef={current} text={previewText} onNavigate={(r) => openInPreview(r)} compact />
          </div>
        )}
        {!current && <p className="muted pad">{t("Keine Datei offen. Im Explorer eine Datei anklicken oder über das Kontextmenü öffnen.")}</p>}
        {doc?.status === "loading" && <p className="muted pad">{t("Lade …")}</p>}
        {doc?.status === "error" && <p className="error pad">{doc.message}</p>}
        {(doc?.status === "too-large" || doc?.status === "binary") && (
          <div className="pad stack">
            <p className="muted">{doc.message}</p>
            {doc.status === "too-large" && (
              <button
                className="ghost"
                onClick={async () => {
                  if (await confirmDialog({ title: t("Große Datei öffnen?"), text: t("Der Editor kann bei sehr großen Dateien langsam werden."), confirmLabel: t("Öffnen") })) void loadDoc(doc.ref, true);
                }}
              >
                {t("Trotzdem öffnen")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
