// Syntaxhervorhebung mit Shiki (wird erst bei Bedarf geladen).
// Die JavaScript-Regex-Engine braucht kein WebAssembly (CSP ohne wasm-unsafe-eval).
// Farben werden per CSSOM gesetzt (style.color), nicht als style-Attribut im HTML.
import type { ThemedToken } from "shiki";
import { getSetting } from "../state/store.ts";
import { effectiveMode } from "../theme/theme.ts";

type HL = Awaited<ReturnType<typeof import("shiki")["createHighlighter"]>>;
let hlPromise: Promise<{ hl: HL; langs: Set<string>; aliases: Record<string, string> }> | null = null;

function highlighter() {
  hlPromise ??= (async () => {
    const shiki = await import("shiki");
    const hl = await shiki.createHighlighter({ themes: [], langs: [], engine: shiki.createJavaScriptRegexEngine() });
    return { hl, langs: new Set(Object.keys(shiki.bundledLanguages)), aliases: {} };
  })();
  return hlPromise;
}

// Dateiendung → Shiki-Sprache
const EXT: Record<string, string> = {
  ts: "typescript",
  tsx: "tsx",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  json: "json",
  jsonc: "jsonc",
  md: "markdown",
  py: "python",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  ps1: "powershell",
  yml: "yaml",
  yaml: "yaml",
  toml: "toml",
  css: "css",
  scss: "scss",
  html: "html",
  xml: "xml",
  svg: "xml",
  php: "php",
  go: "go",
  rs: "rust",
  java: "java",
  c: "c",
  h: "c",
  cpp: "cpp",
  hpp: "cpp",
  cs: "csharp",
  sql: "sql",
  lua: "lua",
  ini: "ini",
  conf: "ini",
  dockerfile: "docker",
  txt: "text",
  log: "log",
  diff: "diff",
  patch: "diff",
  vue: "vue",
  svelte: "svelte",
};

export function langForPath(path: string): string {
  const name = path.split("/").pop()?.toLowerCase() ?? "";
  if (name === "dockerfile") return "docker";
  if (name === "makefile") return "make";
  if (name.endsWith(".service") || name.endsWith(".timer")) return "ini";
  const ext = name.includes(".") ? name.split(".").pop()! : "";
  return EXT[ext] ?? (ext || "text");
}

export function codeTheme(): string {
  const t = getSetting<string>("preview.codeTheme");
  if (t !== "auto") return t;
  return effectiveMode(getSetting<"dark" | "light" | "auto">("ui.colorMode")) === "dark" ? "github-dark" : "github-light";
}

export async function tokenize(code: string, lang: string): Promise<ThemedToken[][] | null> {
  if (!lang || lang === "text" || code.length > 500_000) return null;
  try {
    const { hl, langs } = await highlighter();
    const shiki = await import("shiki");
    const id = langs.has(lang) ? lang : (shiki.bundledLanguagesAlias as Record<string, unknown>)[lang] ? lang : null;
    if (!id) return null;
    if (!hl.getLoadedLanguages().includes(id)) await hl.loadLanguage(id as never);
    const theme = codeTheme();
    if (!hl.getLoadedThemes().includes(theme)) await hl.loadTheme(theme as never);
    return hl.codeToTokens(code, { lang: id as never, theme: theme as never }).tokens;
  } catch {
    return null;
  }
}

// Ersetzt den Inhalt eines <code>-Elements durch farbige Spans.
export async function highlightElement(code: HTMLElement, lang: string): Promise<void> {
  const tokens = await tokenize(code.textContent ?? "", lang);
  if (!tokens || !code.isConnected) return;
  const frag = document.createDocumentFragment();
  tokens.forEach((line, i) => {
    for (const t of line) {
      const span = document.createElement("span");
      span.textContent = t.content;
      if (t.color) span.style.color = t.color;
      if (t.fontStyle && t.fontStyle & 1) span.style.fontStyle = "italic";
      if (t.fontStyle && t.fontStyle & 2) span.style.fontWeight = "bold";
      frag.appendChild(span);
    }
    if (i < tokens.length - 1) frag.appendChild(document.createTextNode("\n"));
  });
  code.replaceChildren(frag);
  code.classList.add("shiki-done");
}
