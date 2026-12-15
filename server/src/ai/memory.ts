// Pfad des gemeinsamen Gedächtnisses aller KI-Werkzeuge (Einstellungen ai.sharedMemory, ai.claudeMemoryDir).
import { join, resolve } from "node:path";

export function sharedMemoryPath(setting: <T>(key: string) => T, vault: string): string | null {
  if (!setting<boolean>("ai.sharedMemory")) return null;
  return resolve((setting<string>("ai.claudeMemoryDir") ?? "").trim() || join(vault, ".claude-gedaechtnis"));
}
