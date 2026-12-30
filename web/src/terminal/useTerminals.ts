// Liste der Terminal-Sitzungen als gemeinsamer Zustand (für Panels, Tabs und Kopfzeile),
// aktualisiert bei Live-Ereignissen vom Server.
import { useSyncExternalStore } from "react";
import type { ServerEvent, TerminalInfo } from "../../../shared/src/api.ts";
import { api } from "../api.ts";
import { t } from "../../../shared/src/i18n.ts";

export interface TerminalList {
  terminals: TerminalInfo[];
  serverUp: boolean;
  loaded: boolean;
  error: string | null;
}

let state: TerminalList = { terminals: [], serverUp: true, loaded: false, error: null };
const listeners = new Set<() => void>();
let started = false;
let loading: Promise<void> | null = null;

function set(next: TerminalList): void {
  state = next;
  for (const l of listeners) l();
}

export function reloadTerminals(): Promise<void> {
  loading ??= api
    .terminals()
    .then(
      // leere Antwort (z. B. Anfrage beim Neuladen der Seite abgebrochen): Liste behalten
      (r) => (Array.isArray(r.terminals) ? set({ ...r, loaded: true, error: null }) : undefined),
      (err: Error) => set({ ...state, loaded: true, error: err.message }),
    )
    .finally(() => {
      loading = null;
    });
  return loading;
}

function start(): void {
  if (started) return;
  started = true;
  void reloadTerminals();
  window.addEventListener("agentdeck:event", (e) => {
    const ev = (e as CustomEvent<ServerEvent>).detail;
    if (ev.type === "terminals-changed" || ev.type === "hello") void reloadTerminals();
  });
}

export function useTerminals(): TerminalList & { reload: () => void } {
  start();
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
  return { ...s, reload: () => void reloadTerminals() };
}

// außerhalb von React (z. B. offenes Menü): aktueller Stand und Meldung bei Änderungen
export const currentTerminals = (): TerminalInfo[] => state.terminals;
export function onTerminalsChange(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function terminalInfo(id: string | undefined): TerminalInfo | undefined {
  return id ? state.terminals.find((term) => term.id === id) : undefined;
}

// Anzeigename: eigener Name, sonst vom Programm gesetzter Titel (z. B. Claude-Sitzungsname), sonst der Titel der Sitzung
export function sessionLabel(term: TerminalInfo): string {
  return term.customTitle || term.liveTitle || term.title;
}

export function endReasonText(reason: string | null): string {
  switch (reason) {
    case "vm-neustart":
      return t("beendet (VM-Neustart)");
    case "beendet-ui":
      return t("beendet (über AgentDeck)");
    default:
      return t("beendet");
  }
}
