// Sprache der Oberfläche. Wird in main.tsx als eines der ersten Module geladen, damit t() schon in
// Modul-Konstanten anderer Dateien die richtige Sprache liefert. Gewechselt wird nur per Neuladen.
// Quelle der Wahrheit ist die Einstellung „ui.language“; localStorage merkt sie für den nächsten Start
// (und die Anmeldeseite), das Cookie sagt dem Server, in welcher Sprache er antworten soll.
import builtinLayouts from "../../shared/defaults/layouts.json";
import builtinThemes from "../../shared/defaults/themes.json";
import { isLang, type Lang, LANG_COOKIE, setLangSource, t } from "../../shared/src/i18n.ts";

const KEY = "agentdeck.lang";

function initial(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (isLang(v)) return v;
  } catch {
    /* privates Fenster: ohne gemerkte Sprache weiter */
  }
  // ohne localStorage: das zuletzt geschriebene Cookie (sonst lädt applyLang endlos neu)
  const c = new RegExp(`(?:^|; )${LANG_COOKIE}=(de|en)(?:;|$)`).exec(document.cookie)?.[1];
  if (isLang(c)) return c;
  return navigator.language.toLowerCase().startsWith("de") ? "de" : "en";
}

function writeCookie(l: Lang): void {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LANG_COOKIE}=${l}; Path=/; Max-Age=31536000; SameSite=Strict${secure}`;
}

export const currentLang: Lang = initial();
setLangSource(() => currentLang);
document.documentElement.lang = currentLang;
writeCookie(currentLang);

// Aufgerufen, wenn die Einstellungen (neu) da sind: weicht die Sprache ab, merken und neu laden.
// true = die Seite lädt gerade neu (dann nichts mehr zeichnen, laufende Anfragen werden abgebrochen).
export let reloadingForLang = false;
export function applyLang(l: unknown): boolean {
  if (reloadingForLang) return true;
  if (!isLang(l) || l === currentLang) return false;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* ohne Merken weiter */
  }
  writeCookie(l);
  reloadingForLang = true;
  location.reload();
  return true;
}

// Namen der mitgelieferten Themes und Layout-Vorlagen in der Anzeige übersetzen. Gespeichert bleibt der
// deutsche Name (sonst stünde nach einem Sprachwechsel die andere Sprache in den Daten); eigene oder
// umbenannte Einträge erscheinen unverändert.
const BUILTIN_NAMES = new Set<string>([...builtinThemes, ...builtinLayouts].map((x) => x.name));
export function displayName(name: string): string {
  return BUILTIN_NAMES.has(name) ? t(name) : name;
}
