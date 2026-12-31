// Einen Bereich öffnen und dort gleich einen Reiter wählen. Der Bereich lädt evtl. erst nach (ui/lazyPart.tsx) und
// hört dann noch nicht zu: Der Wunsch bleibt liegen, bis der Bereich ihn mit onPanelTab() abholt.
const waiting = new Map<string, unknown>();

export function sendPanelTab(event: string, detail: unknown): void {
  waiting.set(event, detail);
  window.dispatchEvent(new CustomEvent(event, { detail }));
}

// Im Effekt des Bereichs aufrufen (nicht beim Zeichnen: React darf das wiederholen); Rückgabe zum Abmelden
export function onPanelTab<T>(event: string, fn: (detail: T) => void): () => void {
  const on = (e: Event) => {
    waiting.delete(event);
    fn((e as CustomEvent<T>).detail);
  };
  window.addEventListener(event, on);
  if (waiting.has(event)) {
    const detail = waiting.get(event) as T;
    waiting.delete(event);
    fn(detail);
  }
  return () => window.removeEventListener(event, on);
}
