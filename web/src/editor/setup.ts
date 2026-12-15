// CodeMirror-Grundausstattung für den Editor: Suchen/Ersetzen, Mehrfachcursor,
// Klammern, Falten, Vervollständigung; Sprachen werden bei Bedarf nachgeladen.
import { autocompletion, closeBrackets, closeBracketsKeymap, type CompletionContext, type CompletionResult, completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import {
  bracketMatching,
  defaultHighlightStyle,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  LanguageDescription,
  syntaxHighlighting,
} from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { highlightSelectionMatches, searchKeymap, search } from "@codemirror/search";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import {
  crosshairCursor,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { EditorConfigInfo } from "../../../shared/src/api.ts";
import { lang } from "../../../shared/src/i18n.ts";

export const languageConf = new Compartment();
export const wrapConf = new Compartment();
export const indentConf = new Compartment();

export const editorTheme = EditorView.theme({
  "&": { height: "100%", fontSize: "var(--size-editor)", backgroundColor: "var(--c-bg)", color: "var(--c-text)" },
  ".cm-scroller": { fontFamily: "var(--font-editor)", lineHeight: "var(--lh-editor)" },
  ".cm-gutters": { backgroundColor: "var(--c-surface)", color: "var(--c-muted)", borderRight: "1px solid var(--c-border)" },
  ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--c-accent) 7%, transparent)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--c-text)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: "var(--c-selection) !important" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--c-text)" },
  ".cm-searchMatch": { backgroundColor: "color-mix(in srgb, var(--c-warn) 35%, transparent)" },
  ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "color-mix(in srgb, var(--c-accent) 40%, transparent)" },
  ".cm-panels": { backgroundColor: "var(--c-surface)", color: "var(--c-text)" },
  ".cm-panels.cm-panels-bottom": { borderTop: "1px solid var(--c-border)" },
  ".cm-panel input, .cm-panel button": { fontSize: "inherit" },
  ".cm-tooltip": { backgroundColor: "var(--c-surface)", border: "1px solid var(--c-border)", color: "var(--c-text)" },
  ".cm-tooltip-autocomplete ul li[aria-selected]": { backgroundColor: "var(--c-accent)", color: "var(--c-accentText)" },
  ".cm-foldPlaceholder": { backgroundColor: "var(--c-surface2)", border: "none", color: "var(--c-muted)" },
});

// Syntaxfarben für alle Sprachen (HTML, CSS, JS, Python, Markdown …).
// Die Farben kommen aus CSS-Variablen (--syn-*), getrennt für Hell und Dunkel (styles.css).
const synStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword], color: "var(--syn-keyword)" },
  { tag: [tags.tagName], color: "var(--syn-tag)" },
  { tag: [tags.attributeName, tags.propertyName], color: "var(--syn-attr)" },
  { tag: [tags.string, tags.special(tags.string), tags.attributeValue, tags.regexp], color: "var(--syn-string)" },
  { tag: [tags.number, tags.bool, tags.null, tags.atom, tags.unit], color: "var(--syn-number)" },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], color: "var(--syn-comment)", fontStyle: "italic" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.macroName], color: "var(--syn-function)" },
  { tag: [tags.typeName, tags.className, tags.namespace, tags.standard(tags.variableName)], color: "var(--syn-type)" },
  { tag: [tags.definition(tags.variableName), tags.local(tags.variableName)], color: "var(--syn-variable)" },
  { tag: [tags.operator, tags.punctuation, tags.bracket, tags.angleBracket, tags.separator], color: "var(--syn-punct)" },
  { tag: [tags.meta, tags.processingInstruction, tags.documentMeta, tags.annotation], color: "var(--syn-meta)" },
  { tag: [tags.escape, tags.character, tags.color, tags.constant(tags.variableName)], color: "var(--syn-number)" },
  { tag: tags.invalid, color: "var(--c-error)" },
  // Markdown
  { tag: tags.heading1, fontWeight: "700", color: "var(--syn-heading)", textDecoration: "underline" },
  { tag: [tags.heading2, tags.heading3, tags.heading4, tags.heading5, tags.heading6], fontWeight: "700", color: "var(--syn-heading)" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.link, color: "var(--syn-tag)" },
  { tag: tags.url, color: "var(--syn-comment)" },
  { tag: tags.monospace, color: "var(--syn-string)" },
  { tag: [tags.quote, tags.contentSeparator], color: "var(--syn-comment)" },
  { tag: tags.list, color: "var(--syn-keyword)" },
]);

// Deutsche Texte für CodeMirror (Suchen/Ersetzen, Falten, Zeilensprung, Vervollständigung).
// Nur bei deutscher Oberfläche; auf Englisch bleiben die eingebauten Texte von CodeMirror.
export const germanPhrases: Extension = lang() !== "de" ? [] : EditorState.phrases.of({
  Find: "Suchen",
  Replace: "Ersetzen",
  next: "weiter",
  previous: "zurück",
  all: "alle",
  "match case": "Groß/klein beachten",
  regexp: "Regulärer Ausdruck",
  "by word": "ganzes Wort",
  replace: "ersetzen",
  "replace all": "alle ersetzen",
  close: "schließen",
  "current match": "aktueller Treffer",
  "replaced $ matches": "$ Treffer ersetzt",
  "replaced match on line $": "Treffer in Zeile $ ersetzt",
  "on line": "in Zeile",
  "Go to line": "Gehe zu Zeile",
  go: "los",
  "Folded lines": "Eingeklappte Zeilen",
  "Unfolded lines": "Ausgeklappte Zeilen",
  to: "bis",
  "folded code": "eingeklappter Code",
  unfold: "ausklappen",
  "Fold line": "Zeile einklappen",
  "Unfold line": "Zeile ausklappen",
  "Selection deleted": "Auswahl gelöscht",
  Completions: "Vorschläge",
  "Control character": "Steuerzeichen",
});

export function baseExtensions(opts: { onSave: () => void; nonce: string; extra?: Extension[] }): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    foldGutter(),
    drawSelection(),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    syntaxHighlighting(synStyle),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    bracketMatching(),
    closeBrackets(),
    autocompletion(),
    rectangularSelection(),
    crosshairCursor(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    search({ top: false }),
    keymap.of([
      { key: "Mod-s", preventDefault: true, run: () => (opts.onSave(), true) },
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      ...foldKeymap,
      ...completionKeymap,
      indentWithTab,
    ]),
    editorTheme,
    germanPhrases,
    EditorView.cspNonce.of(opts.nonce),
    ...(opts.extra ?? []),
  ];
}

export function indentExtension(ec: EditorConfigInfo | undefined, text: string): Extension {
  // ohne .editorconfig: aus dem Inhalt raten (Tab oder Anzahl Leerzeichen)
  let style = ec?.indent_style;
  let size = ec?.indent_size;
  if (!style) {
    const lines = text.split("\n", 2000);
    const tabs = lines.filter((l) => l.startsWith("\t")).length;
    const spaces = lines.filter((l) => /^ {2,}\S/.test(l));
    style = tabs > spaces.length ? "tab" : "space";
    if (!size && spaces.length) {
      const widths = spaces.map((l) => /^ +/.exec(l)![0].length);
      size = widths.some((w) => w % 4 !== 0) ? 2 : 4;
    }
  }
  const tab = ec?.tab_width ?? size ?? 4;
  return [EditorState.tabSize.of(tab), indentUnit.of(style === "tab" ? "\t" : " ".repeat(size ?? 2))];
}

// Sprache zur Datei, bei Bedarf geladen. Markdown erhält Code-Sprachen für ```-Blöcke.
export async function languageFor(filename: string): Promise<Extension> {
  if (/\.(md|markdown)$/i.test(filename)) return markdown({ base: markdownLanguage, codeLanguages: languages });
  const desc = LanguageDescription.matchFilename(languages, filename);
  if (!desc) return [];
  try {
    return await desc.load();
  } catch {
    return [];
  }
}

// [[ → Notizen und Dateien des Stammordners vorschlagen
export function wikilinkCompletion(files: () => string[]) {
  return (ctx: CompletionContext): CompletionResult | null => {
    const m = ctx.matchBefore(/!?\[\[[^\]\n|#]*/);
    if (!m) return null;
    const start = m.from + m.text.indexOf("[[") + 2;
    const typed = ctx.state.sliceDoc(start, ctx.pos).toLowerCase();
    const list = files();
    const options = list
      .filter((f) => !typed || f.toLowerCase().includes(typed))
      .slice(0, 300)
      .map((f) => {
        const name = f.split("/").pop()!;
        const label = name.replace(/\.md$/i, "");
        return { label, detail: f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "", apply: f.endsWith(".md") ? label : name, type: f.endsWith(".md") ? "text" : "variable" };
      });
    // schließende Klammern ergänzen, falls noch nicht da
    const after = ctx.state.sliceDoc(ctx.pos, ctx.pos + 2);
    return {
      from: start,
      options: options.map((o) => ({ ...o, apply: after === "]]" ? o.apply : `${o.apply}]]` })),
      validFor: /^[^\]\n|#]*$/,
    };
  };
}
