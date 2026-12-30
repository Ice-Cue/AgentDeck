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
// statusLine: Befehl der mitgelieferten Statuszeile; nur eintragen, wenn das Profil keine hat, und nur die eigene
// (am Dateinamen erkannt) bei geändertem Pfad nachziehen.
export const AGY_STATUSLINE_MARK = "agentdeck-agy-statusline.mjs";
export function applyAgySettings(sharedRules: string | null, home: string = homedir(), statusLine?: string): string[] {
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
    let changed = false;
    if (settings.altScreenMode === undefined) {
      settings.altScreenMode = "never";
      changed = true;
    }
    if (statusLine) {
      const old = settings.statusLine as { command?: unknown } | null | undefined;
      const ours = typeof old?.command === "string" && old.command.includes(AGY_STATUSLINE_MARK);
      if (old === undefined || (ours && old?.command !== statusLine)) {
        settings.statusLine = { ...(ours ? old : {}), type: "command", command: statusLine };
        changed = true;
      }
    }
    if (changed) writeAtomic(file, `${JSON.stringify(settings, null, 2)}\n`);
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
