// Tastenkürzel: Umwandlung von Tastendrücken in Text wie "Ctrl+Shift+P",
// Auflösen der Keymap (Standard + Geräte-Abweichungen) und Konfliktprüfung.
import defaults from "../../../shared/defaults/ui.json";
import { t } from "../../../shared/src/i18n.ts";

export const DEFAULT_KEYMAP: Record<string, string[]> = defaults.keymap;

const NAMED: Record<string, string> = {
  " ": "Space",
  ",": "Comma",
  ".": "Period",
  "-": "Minus",
  "+": "Plus",
  "#": "Hash",
  "/": "Slash",
  Escape: "Escape",
  Enter: "Enter",
  Tab: "Tab",
  Backspace: "Backspace",
  Delete: "Delete",
  Insert: "Insert",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  ArrowUp: "ArrowUp",
  ArrowDown: "ArrowDown",
  ArrowLeft: "ArrowLeft",
  ArrowRight: "ArrowRight",
};

// Ergibt null für reine Modifier-Tasten oder nicht belegbare Tasten.
export function eventToShortcut(e: KeyboardEvent): string | null {
  if (["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock", "Dead"].includes(e.key)) return null;
  // AltGr auf deutschen Tastaturen meldet Ctrl+Alt. Ergibt die Taste ein Sonderzeichen
  // (z. B. @, €, ²), ist das Texteingabe und kein Kürzel.
  if (e.ctrlKey && e.altKey && e.key.length === 1 && !/^[a-z0-9]$/i.test(e.key)) return null;

  let key: string | undefined;
  if (/^Digit[0-9]$/.test(e.code)) key = e.code.slice(5); // Ziffern unabhängig von Umschalt
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(e.key)) key = e.key;
  else if (e.key.length === 1 && /^[a-z]$/i.test(e.key)) key = e.key.toUpperCase();
  else key = NAMED[e.key] ?? (/^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : undefined);
  if (!key) return null;

  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Meta");
  parts.push(key);
  return parts.join("+");
}

const LABELS: Record<string, string> = {
  Ctrl: t("Strg"),
  Shift: t("Umschalt"),
  Meta: "Win",
  Comma: ",",
  Period: ".",
  Minus: "-",
  Plus: "+",
  Hash: "#",
  Slash: "/",
  Space: t("Leertaste"),
  Enter: t("Eingabe"),
  Escape: "Esc",
  Delete: t("Entf"),
  Insert: t("Einfg"),
  Home: t("Pos1"),
  End: t("Ende"),
  PageUp: t("Bild↑"),
  PageDown: t("Bild↓"),
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};
export function formatShortcut(s: string): string {
  return s
    .split("+")
    .map((p) => LABELS[p] ?? p)
    .join("+");
}

// Vom Browser belegt; eine Webseite kann sie meist nicht abfangen.
export const BROWSER_RESERVED = new Set([
  "Ctrl+N",
  "Ctrl+Shift+N",
  "Ctrl+T",
  "Ctrl+Shift+T",
  "Ctrl+W",
  "Ctrl+Shift+W",
  "Ctrl+Tab",
  "Ctrl+Shift+Tab",
  "Ctrl+Shift+Q",
  "Alt+F4",
]);
// Vom Browser belegt, aber abfangbar; Hinweis beim Zuweisen.
export const BROWSER_DEFAULTS = new Set(["Ctrl+P", "Ctrl+F", "Ctrl+R", "Ctrl+L", "Ctrl+D", "Ctrl+H", "Ctrl+J", "F5", "F11", "F12", "Ctrl+Shift+I", "Ctrl+Shift+J"]);
// In Firefox öffnet Ctrl+Shift+P ein privates Fenster und lässt sich nicht abfangen.
export const FIREFOX_RESERVED = new Set(["Ctrl+Shift+P"]);

// Im Terminal gehen Ctrl+Buchstabe (Ctrl+C, Ctrl+D, Ctrl+R …), Alt+Taste und
// Tab/Escape an die Shell. Globale Kürzel greifen dort nur mit Ctrl+Shift,
// Ctrl+Alt oder als Funktionstaste.
export function passesThroughTerminal(shortcut: string): boolean {
  const parts = shortcut.split("+");
  const key = parts[parts.length - 1]!;
  const mods = new Set(parts.slice(0, -1));
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(key)) return false;
  if (mods.has("Ctrl") && (mods.has("Shift") || mods.has("Alt"))) {
    // Ctrl+Shift+C/V bleiben Kopieren/Einfügen im Terminal
    return mods.has("Shift") && !mods.has("Alt") && (key === "C" || key === "V");
  }
  return true;
}

export function effectiveKeymap(overrides: Record<string, string[]> | undefined): Record<string, string[]> {
  return { ...DEFAULT_KEYMAP, ...(overrides ?? {}) };
}

export interface Conflict {
  shortcut: string;
  actions: string[];
}

export function findConflicts(keymap: Record<string, string[]>): Conflict[] {
  const byKey = new Map<string, string[]>();
  for (const [action, keys] of Object.entries(keymap)) {
    for (const k of keys) byKey.set(k, [...(byKey.get(k) ?? []), action]);
  }
  return [...byKey.entries()].filter(([, a]) => a.length > 1).map(([shortcut, actions]) => ({ shortcut, actions }));
}

export function shortcutWarning(shortcut: string): string | null {
  if (BROWSER_RESERVED.has(shortcut)) return t("vom Browser reserviert, funktioniert in der Regel nicht");
  if (FIREFOX_RESERVED.has(shortcut)) return t("in Firefox reserviert (privates Fenster), dort nicht nutzbar");
  if (BROWSER_DEFAULTS.has(shortcut)) return t("überschreibt eine Browser-Funktion");
  if (passesThroughTerminal(shortcut)) return t("greift nicht, solange ein Terminal den Fokus hat");
  return null;
}
