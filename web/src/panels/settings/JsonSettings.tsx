// "JSON bearbeiten": Einstellungen beider Ebenen im CodeMirror-Editor,
// beim Speichern gegen das Schema geprüft. Wird erst bei Bedarf geladen.
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { json, jsonParseLinter } from "@codemirror/lang-json";
import { bracketMatching, foldGutter, syntaxHighlighting, defaultHighlightStyle } from "@codemirror/language";
import { linter, lintGutter } from "@codemirror/lint";
import { searchKeymap } from "@codemirror/search";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";
import { t } from "../../../../shared/src/i18n.ts";
import { sanitizeSettings } from "../../../../shared/src/settings.ts";
import { toast, updateSettings, useAppState } from "../../state/store.ts";
import { cspNonce } from "../../ui/csp.ts";
import { germanPhrases } from "../../editor/setup.ts";

const editorTheme = EditorView.theme({
  "&": { height: "100%", fontSize: "var(--size-editor)", backgroundColor: "var(--c-bg)", color: "var(--c-text)" },
  ".cm-scroller": { fontFamily: "var(--font-editor)", lineHeight: "var(--lh-editor)" },
  ".cm-gutters": { backgroundColor: "var(--c-surface)", color: "var(--c-muted)", borderRight: "1px solid var(--c-border)" },
  ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--c-accent) 8%, transparent)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--c-text)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: "var(--c-selection) !important" },
  ".cm-cursor": { borderLeftColor: "var(--c-text)" },
});

export default function JsonSettings() {
  const settings = useAppState((s) => s.bundle?.settings);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const [dirty, setDirty] = useState(false);

  const text = JSON.stringify({ global: settings?.global ?? {}, device: settings?.device ?? {} }, null, 2);

  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: text,
        extensions: [
          lineNumbers(),
          foldGutter(),
          history(),
          bracketMatching(),
          highlightActiveLine(),
          syntaxHighlighting(defaultHighlightStyle),
          json(),
          lintGutter(),
          linter(jsonParseLinter()),
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
          editorTheme,
          germanPhrases,
          EditorView.cspNonce.of(cspNonce(host.current.ownerDocument) ?? ""),
          EditorView.updateListener.of((u) => u.docChanged && setDirty(true)),
        ],
      }),
    });
    view.current = v;
    return () => v.destroy();
    // Nur einmal anlegen; Neuladen über den Knopf
  }, []);

  const reload = () => {
    view.current?.dispatch({ changes: { from: 0, to: view.current.state.doc.length, insert: text } });
    setDirty(false);
  };

  const save = async () => {
    let data: unknown;
    try {
      data = JSON.parse(view.current?.state.doc.toString() ?? "");
    } catch (err) {
      return toast(t("Kein gültiges JSON: {fehler}", { fehler: (err as Error).message }), "error");
    }
    if (typeof data !== "object" || data === null || Array.isArray(data)) return toast(t("Erwartet: {form}", { form: '{ "global": {…}, "device": {…} }' }), "error");
    const { global: g = {}, device: d = {}, ...rest } = data as Record<string, unknown>;
    if (Object.keys(rest).length) return toast(t("Unbekannte Bereiche: {liste}", { liste: Object.keys(rest).join(", ") }), "error");
    const gs = sanitizeSettings(g, "global", "global");
    const ds = sanitizeSettings(d, "device", "device");
    const problems = [...gs.warnings, ...ds.warnings];
    if (problems.length) return toast(problems.join("\n"), "error");
    // Ganze Ebene ersetzen: Schlüssel, die fehlen, werden entfernt
    const clear = (cur: Record<string, unknown> | undefined, next: Record<string, unknown>) =>
      Object.fromEntries([...Object.keys(cur ?? {}).map((k) => [k, undefined]), ...Object.entries(next)]);
    const ok1 = await updateSettings("global", clear(settings?.global, gs.values));
    const ok2 = await updateSettings("device", clear(settings?.device, ds.values));
    if (ok1 && ok2) {
      setDirty(false);
      toast(t("Einstellungen gespeichert"), "ok");
    }
  };

  return (
    <div className="json-settings">
      <div className="row">
        <span className="muted small grow">{t("„global“ gilt für alle Geräte, „device“ nur für dieses Gerät. Unbekannte oder ungültige Werte werden abgelehnt.")}</span>
        <button className="ghost" onClick={reload}>
          {t("Neu laden")}
        </button>
        <button onClick={save} disabled={!dirty}>
          {t("Speichern")}
        </button>
      </div>
      <div ref={host} className="cm-host" />
    </div>
  );
}
