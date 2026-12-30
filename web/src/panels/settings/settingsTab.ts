// Einstellungen auf einer bestimmten Gruppe öffnen (z. B. aus der Kopfzeile „Neustart ausstehend“).
// Eigene Datei, damit die Kopfzeile nicht alle Einstellungsansichten mitlädt.
import { SETTING_GROUP_ALIASES } from "../../../../shared/src/settings.ts";
import { openPanel } from "../../layout/workbench.ts";

export const resolveGroup = (id: string) => SETTING_GROUP_ALIASES[id] ?? id;

let pendingTab: string | null = null;
export function openSettingsTab(id: string): void {
  pendingTab = resolveGroup(id);
  openPanel("settings");
  window.dispatchEvent(new CustomEvent("agentdeck:settings-tab", { detail: pendingTab }));
}
export const peekSettingsTab = (): string | null => pendingTab;
export function clearSettingsTab(): void {
  pendingTab = null;
}
