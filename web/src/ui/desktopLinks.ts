// Links in neue Fenster (target="_blank", Strg-/Umschalt-Klick) in der Desktop-App. Bis App 0.4.1 fängt das
// Opener-Plugin von Tauri solche Klicks ab und ruft einen Befehl auf, den AgentDeck-Seiten nicht ausführen dürfen:
// Es passiert nichts. window.open geht am Plugin vorbei; die App öffnet externe Adressen dann im Standardbrowser.
// Der Listener sitzt am document, läuft also vor dem des Plugins (window).
import { inDesktopApp } from "./desktop-env.ts";

export function installDesktopLinks(): void {
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.altKey || !inDesktopApp()) return;
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
    if (!a || a.hasAttribute("download") || !(a.target === "_blank" || e.ctrlKey || e.shiftKey)) return;
    if (!/^(https?|mailto|tel):$/.test(a.protocol)) return;
    e.preventDefault();
    window.open(a.href, "_blank", "noopener,noreferrer");
  });
}
