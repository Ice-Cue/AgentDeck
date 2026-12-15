// Globaler Tastatur-Listener: ordnet Kürzel Aktionen zu.
import { runAction } from "../registry/actions.ts";
import { getState, keymapOverrides } from "../state/store.ts";
import { effectiveKeymap, eventToShortcut, passesThroughTerminal } from "./keys.ts";

let capturing = false;
// Während im Keymap-Editor eine Taste aufgenommen wird, keine Aktionen auslösen.
export function setCapturing(on: boolean): void {
  capturing = on;
}

function isTextInput(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLInputElement) return !["checkbox", "radio", "button", "range", "color"].includes(el.type);
  return el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable;
}

export function installKeymap(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (capturing || e.defaultPrevented) return;
    const shortcut = eventToShortcut(e);
    if (!shortcut) return;
    const target = e.target as Element | null;
    const inTerminal = !!target?.closest?.(".xterm, [data-terminal]");
    if (inTerminal && passesThroughTerminal(shortcut)) return;
    // In Textfeldern nur Kürzel mit Modifier oder Funktionstasten
    if (isTextInput(target) && !/^(Ctrl|Alt|Meta)\+|^F\d/.test(shortcut)) return;

    const keymap = effectiveKeymap(keymapOverrides(getState().bundle));
    const action = Object.entries(keymap).find(([, keys]) => keys.includes(shortcut))?.[0];
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    runAction(action);
  };
  window.addEventListener("keydown", onKey, true);
  return () => window.removeEventListener("keydown", onKey, true);
}
