// Einstellungen auf einer bestimmten Gruppe öffnen (z. B. aus der Kopfzeile „Neustart ausstehend“).
// Eigene Datei, damit die Kopfzeile nicht alle Einstellungsansichten mitlädt.
import { SETTING_GROUP_ALIASES } from "../../../../shared/src/settings.ts";
import { openPanel } from "../../layout/workbench.ts";
import { sendPanelTab } from "../../ui/panelTab.ts";

export const SETTINGS_TAB = "agentdeck:settings-tab";
export interface SettingsTarget {
  group: string;
  section?: string | undefined; // Zwischenüberschrift (deutscher Text aus dem Schema), zu der gescrollt wird
}

export function openSettingsTab(id: string, section?: string): void {
  openPanel("settings");
  sendPanelTab(SETTINGS_TAB, { group: SETTING_GROUP_ALIASES[id] ?? id, section } satisfies SettingsTarget);
}
