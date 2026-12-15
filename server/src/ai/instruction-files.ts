// Projektregeln für alle Werkzeuge (Einstellung ai.linkInstructionFiles).
//
// Claude liest CLAUDE.md, Codex/pi/Antigravity lesen AGENTS.md. Früher legte AgentDeck die fehlende Datei als
// Verknüpfung an (AGENTS.md → CLAUDE.md). Über eine Samba-Freigabe sieht Windows solche Verknüpfungen als
// Reparse-Punkt; Kopieren, Abgleich und Sicherung scheitern daran (Issue #3). Darum jetzt ohne Verknüpfung:
// - Werkzeuge, die die vorhandene Datei selbst lesen (pi liest CLAUDE.md, Codex per
//   project_doc_fallback_filenames, Antigravity liest GEMINI.md), bekommen nichts angelegt.
// - Sonst entsteht eine kleine echte Datei mit einem Verweis (bei Claude als Import „@AGENTS.md“).
import { lstatSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Namen der Anweisungsdateien, die in einem Ordner dieselben Regeln meinen (CLAUDE.md ist das Original)
export const INSTRUCTION_FILES = ["CLAUDE.md", "AGENTS.md", "GEMINI.md"];

// Codex: Ersatznamen, wenn ein Ordner kein AGENTS.md hat (config.toml: project_doc_fallback_filenames)
export const CODEX_READS_ALSO = ["CLAUDE.md", "GEMINI.md"];

// Welche Dateien ein Werkzeug außer seiner eigenen von sich aus liest
const READS_ALSO: Record<string, string[]> = {
  codex: CODEX_READS_ALSO,
  pi: ["CLAUDE.md"], // pi: AGENTS.md, sonst CLAUDE.md
  antigravity: ["GEMINI.md"],
};

// Erste Zeile der Verweisdatei; daran erkennt AgentDeck seine eigene Datei
export const POINTER_MARK = "<!-- Von AgentDeck angelegt";

const exists = (path: string) => {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
};

export const pointerText = (wanted: string, source: string, language: "de" | "en"): string => {
  const head = `${POINTER_MARK}${language === "en" ? " (created by AgentDeck)" : ""} -->`;
  if (wanted === "CLAUDE.md") {
    // Claude Code bindet @-Verweise in CLAUDE.md als Inhalt ein
    return language === "en"
      ? `${head}\n# Project rules\n\nThe rules for this folder are in ${source}:\n\n@${source}\n`
      : `${head}\n# Projektregeln\n\nDie Regeln dieses Ordners stehen in ${source}:\n\n@${source}\n`;
  }
  return language === "en"
    ? `${head}\n# Project rules\n\nThe rules for this folder are in \`${source}\` in the same folder. Read that file completely before you start working and follow it like this file.\n`
    : `${head}\n# Projektregeln\n\nDie Regeln dieses Ordners stehen in \`${source}\` im selben Ordner. Lies diese Datei vor der Arbeit vollständig und befolge sie wie diese Datei.\n`;
};

export type InstructionResult = { action: "none" } | { action: "native"; source: string } | { action: "pointer"; source: string };

// Sorgt dafür, dass das Werkzeug im Ordner cwd Projektregeln findet. Überschreibt nie eine vorhandene Datei.
export const ensureInstructionFile = (cwd: string, wanted: string, providerId: string, language: "de" | "en"): InstructionResult => {
  if (!INSTRUCTION_FILES.includes(wanted) || exists(join(cwd, wanted))) return { action: "none" };
  const source = INSTRUCTION_FILES.find((n) => n !== wanted && exists(join(cwd, n)));
  if (!source) return { action: "none" };
  const native = (READS_ALSO[providerId] ?? []).find((n) => exists(join(cwd, n)));
  if (native) return { action: "native", source: native };
  writeFileSync(join(cwd, wanted), pointerText(wanted, source, language), { mode: 0o644, flag: "wx" });
  return { action: "pointer", source };
};
