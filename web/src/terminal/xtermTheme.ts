// Farben und Schrift für xterm.js aus denselben Theme-Tokens wie die übrige Oberfläche.
import type { ITheme } from "@xterm/xterm";
import type { ThemeTokens } from "../../../shared/src/docs.ts";

const ANSI_DARK = {
  black: "#000000",
  red: "#cd3131",
  green: "#0dbc79",
  yellow: "#e5e510",
  blue: "#2472c8",
  magenta: "#bc3fbc",
  cyan: "#11a8cd",
  white: "#e5e5e5",
  brightBlack: "#666666",
  brightRed: "#f14c4c",
  brightGreen: "#23d18b",
  brightYellow: "#f5f543",
  brightBlue: "#3b8eea",
  brightMagenta: "#d670d6",
  brightCyan: "#29b8db",
  brightWhite: "#ffffff",
};

const ANSI_LIGHT = {
  black: "#000000",
  red: "#cd3131",
  green: "#00a854",
  yellow: "#8c7a00",
  blue: "#0451a5",
  magenta: "#bc05bc",
  cyan: "#0598bc",
  white: "#555555",
  brightBlack: "#666666",
  brightRed: "#cd3131",
  brightGreen: "#14a83c",
  brightYellow: "#9a8a00",
  brightBlue: "#0451a5",
  brightMagenta: "#bc05bc",
  brightCyan: "#0598bc",
  brightWhite: "#333333",
};

// selection: Markierfarbe aus Einstellungen → Terminal (dieselbe wie für tmux), sonst die Theme-Auswahl.
// xterm.js legt deckende Auswahlfarben nur mit 30 % Deckkraft über den Text (im hellen Theme kaum sichtbar);
// mit Alphawert fe gilt die Farbe als durchscheinend und wird so gut wie deckend gezeichnet.
export function xtermTheme(tokens: ThemeTokens, base: "dark" | "light", selection?: { bg: string; fg: string }): ITheme {
  const c = tokens.colors;
  const hex = /^#[0-9a-fA-F]{6}$/;
  const selBg = selection && hex.test(selection.bg) ? `${selection.bg}fe` : c.selection;
  const selFg = selection && hex.test(selection.fg) ? selection.fg : undefined;
  return {
    background: c.bg,
    foreground: c.text,
    cursor: c.accent,
    cursorAccent: c.bg,
    selectionBackground: selBg,
    selectionInactiveBackground: selBg,
    ...(selFg ? { selectionForeground: selFg } : {}),
    scrollbarSliderBackground: `${c.muted}55`,
    ...(base === "light" ? ANSI_LIGHT : ANSI_DARK),
  };
}
