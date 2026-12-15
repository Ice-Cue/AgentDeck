// Mehrsprachigkeit (Deutsch/Englisch) für Oberfläche, Server und Kommandozeile.
//
// Grundsatz wie bei gettext: Der deutsche Text IST der Schlüssel. Im Code steht weiter der deutsche Satz,
// eingepackt in t(…); die englische Fassung steht in shared/src/i18n/en/<bereich>.ts unter genau diesem Satz.
//   t("Speichern fehlgeschlagen: {fehler}", { fehler: msg })
//   tn(anzahl, "eine Datei", "{n} Dateien")
// Regeln:
// - Das erste Argument von t/tn ist immer ein fester Text in "…" (kein Template-String, keine Verkettung),
//   sonst findet tools/i18n-check.mjs ihn nicht. Veränderliches nur über {platzhalter}.
// - Fehlt die englische Fassung, erscheint der deutsche Text (nichts bricht). „npm run check“ meldet fehlende.
// - Datum und Zahlen über locale() bzw. fmtDateTime/fmtDate/fmtTime/fmtNum, nie fest "de-DE".
// Welche Sprache gilt, legt die Umgebung fest: Oberfläche = Einstellung „ui.language“ des Geräts,
// Server = Cookie der Anfrage (agentdeck_lang), sonst die globale Einstellung (siehe setLangSource).
import { EN } from "./i18n/en/index.ts";

export type Lang = "de" | "en";
export const LANGS: readonly Lang[] = ["de", "en"];
export const LANG_COOKIE = "agentdeck_lang";
export type I18nParams = Record<string, string | number>;

export function isLang(v: unknown): v is Lang {
  return v === "de" || v === "en";
}

let source: () => Lang = () => "de";

// Oberfläche, Server und CLI setzen hier, woher die aktuelle Sprache kommt
export function setLangSource(fn: () => Lang): void {
  source = fn;
}

// Schutz gegen Wiedereintritt: ruft die Sprachquelle selbst t() auf (z. B. über Warnungen beim Lesen von
// Einstellungen), gilt für diese inneren Texte Deutsch statt einer endlosen Rekursion.
let resolving = false;
export function lang(): Lang {
  if (resolving) return "de";
  resolving = true;
  try {
    const l = source();
    return isLang(l) ? l : "de";
  } catch {
    return "de";
  } finally {
    resolving = false;
  }
}

function fill(text: string, params?: I18nParams): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

// Übersetzt einen deutschen Text in die aktuelle Sprache (oder die angegebene)
export function t(de: string, params?: I18nParams, l: Lang = lang()): string {
  return fill(l === "de" ? de : (EN[de] ?? de), params);
}

// Einzahl/Mehrzahl; {n} steht für die Anzahl
export function tn(n: number, one: string, other: string, params?: I18nParams, l: Lang = lang()): string {
  return t(n === 1 ? one : other, { n: fmtNum(n, undefined, l), ...params }, l);
}

// Einträge eines Changelog-Eintrags in der aktuellen Sprache (englisch, wenn vorhanden, sonst deutsch)
export function changelogItems(e: { items: string[]; items_en?: string[] }, l: Lang = lang()): string[] {
  return l === "en" && e.items_en?.length ? e.items_en : e.items;
}

// Gibt es eine Übersetzung? (für Texte, die nicht im Code stehen, z. B. aus dem Einstellungs-Schema)
export function hasTranslation(de: string): boolean {
  return de in EN;
}

export function locale(l: Lang = lang()): string {
  return l === "de" ? "de-DE" : "en-GB";
}

type DateIn = number | string | Date;
const toDate = (d: DateIn) => (d instanceof Date ? d : new Date(d));

export function fmtDateTime(d: DateIn, opts: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" }, l?: Lang): string {
  return toDate(d).toLocaleString(locale(l), opts);
}
export function fmtDate(d: DateIn, opts?: Intl.DateTimeFormatOptions, l?: Lang): string {
  return toDate(d).toLocaleDateString(locale(l), opts);
}
export function fmtTime(d: DateIn, opts?: Intl.DateTimeFormatOptions, l?: Lang): string {
  return toDate(d).toLocaleTimeString(locale(l), opts);
}
export function fmtNum(n: number, opts?: Intl.NumberFormatOptions, l?: Lang): string {
  return n.toLocaleString(locale(l), opts);
}
