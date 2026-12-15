// Terminal-Schriftgröße pro Gerät ändern (Strg+Mausrad, Aktionen, Kürzel).
import { getSetting, updateSettings } from "../state/store.ts";
import { currentTokens } from "../theme/theme.ts";

let pending: number | null = null;
let timer: number | undefined;

export function currentTerminalFontSize(): number {
  return pending ?? (getSetting<number>("terminal.fontSize") || currentTokens()?.sizes.terminal || 14);
}

// delta in Pixeln; 0 = zurück auf die Größe aus dem Theme
export function changeTerminalFont(delta: number): void {
  if (delta === 0) {
    pending = null;
    void updateSettings("device", { "terminal.fontSize": undefined });
    return;
  }
  const next = Math.min(32, Math.max(8, currentTerminalFontSize() + delta));
  pending = next;
  window.dispatchEvent(new CustomEvent("agentdeck:terminal-font", { detail: next }));
  // Speichern gebündelt, damit schnelles Scrollen nicht viele Anfragen erzeugt
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    const value = pending;
    pending = null;
    if (value !== null) void updateSettings("device", { "terminal.fontSize": value });
  }, 400);
}
