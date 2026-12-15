// Läuft AgentDeck in der Desktop-App (Tauri)? Ab App 0.2.2 meldet sie sich über window.agentdeckDesktop;
// ältere Fassungen erkennt man an __TAURI_INTERNALS__, das Tauri 2 in jede Seite einfügt.
export function inDesktopApp(): boolean {
  const w = window as unknown as Record<string, unknown>;
  return !!w.agentdeckDesktop || "__TAURI_INTERNALS__" in w;
}
