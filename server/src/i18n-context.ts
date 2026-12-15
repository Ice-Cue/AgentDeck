// Sprache für Texte des Servers: je Anfrage aus dem Cookie der Oberfläche (agentdeck_lang), sonst die
// globale Einstellung „ui.language“ (z. B. für Benachrichtigungen, Hintergrundaufgaben, Kommandozeile).
// Danach liefert t() aus shared/src/i18n.ts überall im Server die passende Sprache, ohne dass die
// Anfrage durchgereicht werden muss.
import { AsyncLocalStorage } from "node:async_hooks";
import { isLang, type Lang, LANG_COOKIE, setLangSource } from "../../shared/src/i18n.ts";

const als = new AsyncLocalStorage<{ lang: Lang }>();

export function installLangSource(globalLang: () => unknown): void {
  setLangSource(() => {
    const l = als.getStore()?.lang ?? globalLang();
    return isLang(l) ? l : "de";
  });
}

// Für einen onRequest-Hook im Callback-Stil: der Rest der Anfrage läuft im Kontext der Sprache
export function runWithRequestLang(cookies: Record<string, string | undefined> | undefined, next: () => void): void {
  const c = cookies?.[LANG_COOKIE];
  if (isLang(c)) als.run({ lang: c }, next);
  else next();
}

// Eigene Sprache für einen Abschnitt (z. B. Rückmeldung an eine bestimmte Sitzung)
export function withLang<T>(lang: Lang, fn: () => T): T {
  return als.run({ lang }, fn);
}
