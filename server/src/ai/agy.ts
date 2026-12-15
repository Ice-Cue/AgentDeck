// Google Antigravity CLI (agy): Einstellungen beim Sitzungsstart. agy kennt keine Config-Variable; alles liegt
// in ~/.gemini (Anmeldung, Verlauf, Einstellungen). Jedes Profil startet darum mit eigenem Home
// (profile-home.ts) und hat so sein eigenes Google-Konto.
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { t } from "../../../shared/src/i18n.ts";


function writeAtomic(file: string, content: string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, content, { mode: 0o600 });
  renameSync(tmp, file);
}

// Normaler Terminalmodus (altScreenMode "never"): Verlauf in tmux, Markieren und Kopieren wie bei den
// anderen Werkzeugen. Gemeinsame Regeln als globale Anweisungsdatei ~/.gemini/GEMINI.md verknüpfen.
// Vorhandenes (eigene Einstellung, eigene GEMINI.md) bleibt unberührt.
export function applyAgySettings(sharedRules: string | null, home: string = homedir()): string[] {
  const gemini = () => join(home, ".gemini");
  const warnings: string[] = [];
  const dir = join(gemini(), "antigravity-cli");
  const file = join(dir, "settings.json");
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    let settings: Record<string, unknown> = {};
    if (existsSync(file)) {
      const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(t("kein JSON-Objekt"));
      settings = parsed as Record<string, unknown>;
    }
    if (settings.altScreenMode === undefined) {
      settings.altScreenMode = "never";
      writeAtomic(file, `${JSON.stringify(settings, null, 2)}\n`);
    }
  } catch (err) {
    warnings.push(t("Antigravity: {datei} wurde nicht angepasst ({fehler}).", { datei: file, fehler: (err as Error).message }));
  }
  if (sharedRules && existsSync(sharedRules)) {
    const link = join(gemini(), "GEMINI.md");
    try {
      lstatSync(link);
    } catch {
      try {
        symlinkSync(sharedRules, link);
      } catch (err) {
        warnings.push(t("Antigravity: gemeinsame Regeln nicht verknüpft ({fehler}).", { fehler: (err as Error).message }));
      }
    }
  }
  return warnings;
}
