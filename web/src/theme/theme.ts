// Theme-Tokens → CSS-Variablen. xterm.js, CodeMirror und Shiki lesen ihre Farben
// später ebenfalls über tokenColor() aus denselben Tokens.
import type { Theme, ThemeTokens } from "../../../shared/src/docs.ts";

const DENSITY: Record<ThemeTokens["density"], { pad: number; gap: number; tab: number }> = {
  kompakt: { pad: 4, gap: 4, tab: 28 },
  normal: { pad: 8, gap: 8, tab: 34 },
  luftig: { pad: 12, gap: 12, tab: 40 },
};

let current: Theme | null = null;

export function applyTheme(theme: Theme): void {
  current = theme;
  const t = theme.tokens;
  const s = document.documentElement.style;
  for (const [name, value] of Object.entries(t.colors)) s.setProperty(`--c-${name}`, value);
  s.setProperty("--font-ui", t.fonts.ui);
  s.setProperty("--font-editor", t.fonts.editor);
  s.setProperty("--font-terminal", t.fonts.terminal);
  s.setProperty("--size-ui", `${t.sizes.ui}px`);
  s.setProperty("--size-editor", `${t.sizes.editor}px`);
  s.setProperty("--size-terminal", `${t.sizes.terminal}px`);
  s.setProperty("--lh-ui", String(t.lineHeight.ui));
  s.setProperty("--lh-editor", String(t.lineHeight.editor));
  s.setProperty("--lh-terminal", String(t.lineHeight.terminal));
  const d = DENSITY[t.density];
  s.setProperty("--pad", `${d.pad}px`);
  s.setProperty("--gap", `${d.gap}px`);
  s.setProperty("--tab-height", `${d.tab}px`);
  s.setProperty("--radius", `${t.radius}px`);
  document.documentElement.dataset.theme = theme.base;
  document.documentElement.style.colorScheme = theme.base;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t.colors.surface);
  window.dispatchEvent(new CustomEvent("agentdeck:theme", { detail: theme }));
}

// Hell/Dunkel aus Einstellung und ggf. Systemvorgabe
export type ColorMode = "dark" | "light" | "auto";
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

export function effectiveMode(mode: ColorMode): "dark" | "light" {
  if (mode === "auto") return systemDark.matches ? "dark" : "light";
  return mode;
}

export function onSystemModeChange(fn: () => void): () => void {
  systemDark.addEventListener("change", fn);
  return () => systemDark.removeEventListener("change", fn);
}

export function currentTokens(): ThemeTokens | null {
  return current?.tokens ?? null;
}

export function currentBase(): "dark" | "light" {
  return current?.base ?? "dark";
}
