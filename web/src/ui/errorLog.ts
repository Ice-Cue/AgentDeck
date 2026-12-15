// Letzte Fehler im Browser (für „Fehler melden“): window.onerror und nicht abgefangene Promise-Fehler.
// Wird früh in main.tsx geladen; hält höchstens 20 Einträge, nichts verlässt das Gerät ohne Meldung.
const MAX = 20;
const entries: string[] = [];

function push(text: string): void {
  const line = `${new Date().toLocaleTimeString("de-DE")} ${text}`.replace(/\s+/g, " ").slice(0, 400);
  entries.push(line);
  if (entries.length > MAX) entries.shift();
}

window.addEventListener("error", (e) => {
  const where = e.filename ? ` (${e.filename.replace(location.origin, "")}:${e.lineno}:${e.colno})` : "";
  push(`Fehler: ${e.message || String(e.error)}${where}`);
});
window.addEventListener("unhandledrejection", (e) => {
  const r = e.reason as { message?: unknown } | undefined;
  push(`Promise: ${typeof r?.message === "string" ? r.message : String(e.reason)}`);
});

export function recentErrors(): string[] {
  return [...entries];
}
