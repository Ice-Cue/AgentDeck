// Sprache der Kommandozeilen-Programme (deck-blender/deck-comfy, agentdeck-admin). Ohne HTTP-Anfrage gilt:
// Umgebungsvariable AGENTDECK_LANG (de/en), sonst LANG beginnt mit „de“ → Deutsch, sonst die globale
// Einstellung ui.language (aus dem Datenordner), sonst Deutsch.
import { isLang, type Lang, setLangSource } from "../../../shared/src/i18n.ts";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ConfigStore } from "../config-store.ts";
import { freshInstallLang } from "../wiki/scaffold.ts";

export function cliLang(dataDir: () => string): Lang {
  const env = process.env.AGENTDECK_LANG?.trim().toLowerCase();
  if (isLang(env)) return env;
  if (process.env.LANG?.toLowerCase().startsWith("de")) return "de";
  try {
    // Neuinstallation, bevor AgentDeck die Einstellung gesetzt hat (z. B. Passwort setzen beim ersten Start):
    // Sprache aus der Merkdatei der Installation
    const dir = dataDir();
    if (!existsSync(join(dir, "config", "settings.json"))) {
      const fresh = freshInstallLang(join(dir, "wiki-vorlage.neu"));
      if (fresh) return fresh;
    }
    // Rohwert ohne sanitizeSettings (dessen Warnungen riefen t() und damit wieder diese Funktion auf)
    return new ConfigStore(dir).getGlobalLanguage();
  } catch {
    // Datenordner nicht lesbar: Standard
  }
  return "de";
}

// Sprachquelle für t()/tn() setzen; ermittelt wird beim ersten Text (danach fest)
export function installCliLang(dataDir: () => string): void {
  let cached: Lang | null = null;
  setLangSource(() => (cached ??= cliLang(dataDir)));
}
