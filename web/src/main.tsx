import "./ui/errorLog.ts"; // zuerst: Browser-Fehler für „Fehler melden“ mitschreiben
import "./lang.ts"; // vor allen Oberflächen-Modulen: Sprache für t() festlegen
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles.css";
import { installStyleNonce } from "./ui/csp.ts";
import { installDesktopDownload } from "./ui/desktopDownload.ts";
import { installDesktopLinks } from "./ui/desktopLinks.ts";

installStyleNonce();
installDesktopDownload();
installDesktopLinks();

// Bildschirmtastatur am Handy: Seite auf den sichtbaren Bereich verkleinern, damit die
// Eingabezeile über der Tastatur bleibt (iOS kennt interactive-widget nicht)
// iPhone als App (Statusleiste durchscheinend, viewport-fit=cover): iOS meldet 100dvh bzw.
// innerHeight um die Höhe der Statusleiste zu klein, unten bleibt dann ein schwarzer Balken.
// Die App füllt dort immer den ganzen Bildschirm; screen.width/height sind auf iOS fest im Hochformat.
function iosStandaloneHeight(): number | null {
  if (!(navigator as Navigator & { standalone?: boolean }).standalone) return null;
  const portrait = window.matchMedia("(orientation: portrait)").matches;
  const h = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
  return h > window.innerHeight ? h : null;
}

const vv = window.visualViewport;
if (vv) {
  const fit = () => {
    // Nur bei offener Tastatur (sichtbarer Bereich deutlich kleiner als das Fenster); sonst gilt 100dvh
    const keyboard = window.innerHeight - vv.height > 80;
    if (keyboard) document.documentElement.style.setProperty("--app-height", `${Math.round(vv.height)}px`);
    else if (iosStandaloneHeight()) document.documentElement.style.setProperty("--app-height", `${iosStandaloneHeight()}px`);
    else document.documentElement.style.removeProperty("--app-height");
    // iOS schiebt sonst die ganze Seite nach oben
    if (window.scrollY) window.scrollTo(0, 0);
  };
  vv.addEventListener("resize", fit);
  vv.addEventListener("scroll", fit);
  fit();
}

// Kein Zoomen der Oberfläche (Handy-Pinch, Doppeltipp, Strg+Mausrad, Touchpad-Pinch, Strg+Plus/Minus/0):
// sonst wird alles skaliert und der sichtbare Ausschnitt verrutscht. Das viewport-Meta (user-scalable=no)
// reicht nicht: iOS Safari ignoriert es, und am PC zoomt der Browser trotzdem.
const noZoom = { passive: false } as const;
// iOS Safari: eigene Pinch-Gesten
for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(type, (e) => e.preventDefault(), noZoom);
}
// Zwei Finger auf dem Touchscreen (Android und iOS)
document.addEventListener(
  "touchmove",
  (e) => {
    if (e.touches.length > 1) e.preventDefault();
  },
  noZoom,
);
// Strg+Mausrad; Touchpad-Pinch kommt im Browser ebenfalls als wheel mit ctrlKey an
window.addEventListener(
  "wheel",
  (e) => {
    if (e.ctrlKey) e.preventDefault();
  },
  noZoom,
);
// Strg/Cmd + Plus, Minus, 0 (auch Ziffernblock)
const ZOOM_KEYS = new Set(["+", "-", "=", "0"]);
const ZOOM_CODES = new Set(["NumpadAdd", "NumpadSubtract", "Numpad0"]);
window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (ZOOM_KEYS.has(e.key) || ZOOM_CODES.has(e.code))) e.preventDefault();
});

// Service-Worker nur für die Installation als App (ohne Zwischenspeicher, siehe public/sw.js)
if ("serviceWorker" in navigator && window.isSecureContext && import.meta.env.PROD) {
  void navigator.serviceWorker.register("/sw.js").catch(() => {});
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
