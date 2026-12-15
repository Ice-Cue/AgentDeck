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

// ---------- Gemeinsame Regeln aller Profile (gemeinsame-regeln.md) nachziehen ----------
// Ältere Fassungen der Regeldatei wiesen die KI an, in Projekten `ln -s CLAUDE.md AGENTS.md` anzulegen, und
// nannten das Wiki „verknüpft als AGENTS.md“. Beim Sitzungsstart werden genau diese Zeilen (vollständig, in
// den bekannten Fassungen) durch die neue Fassung ersetzt. Alles andere in der Datei, auch eigene
// Änderungen des Nutzers, bleibt unverändert; eine umformulierte Zeile wird nicht angefasst.
const RULES_PROJECT_LINE = {
  de: "- Projektregeln stehen in der `CLAUDE.md` des Projektordners. Lege **keine** Verknüpfungen (Symlinks) an, auch nicht `AGENTS.md → CLAUDE.md`: Windows kann sie über die Netzlaufwerke nicht kopieren oder sichern. Andere KI-Werkzeuge finden die Regeln trotzdem (sie lesen `CLAUDE.md` mit, sonst legt AgentDeck beim Start einer Sitzung eine kleine Verweisdatei an).",
  en: "- Project rules are in the `CLAUDE.md` of the project folder. Do **not** create links (symlinks), not even `AGENTS.md → CLAUDE.md`: Windows cannot copy or back them up over the network drives. Other AI tools still find the rules (they also read `CLAUDE.md`, otherwise AgentDeck creates a small pointer file when a session starts).",
};
// Hinweis auf deck-project (0.3.4): folgt direkt auf die Projektregel-Zeile; fehlt er dort, wird er ergänzt
const RULES_NEW_PROJECT_LINE = {
  de: "- Neue Projekte legst du mit `deck-project new <Name>` an (Hilfe: `deck-project --help`), nicht von Hand mit `mkdir`: So entstehen sie genau wie über „Projekt erstellen“ in AgentDeck (Vorlage, `CLAUDE.md`, `.agentdeck.json`, git).",
  en: "- Create new projects with `deck-project new <name>` (help: `deck-project --help`), not by hand with `mkdir`: that way they are set up exactly like “Create project” in AgentDeck (template, `CLAUDE.md`, `.agentdeck.json`, git).",
};
const OLD_PROJECT_LINES: { de: boolean; line: string }[] = [
  { de: true, line: "- Projektregeln stehen in der `CLAUDE.md` bzw. `AGENTS.md` des Projektordners. Beide zeigen auf dieselbe Datei: Legst du in einem Projekt eine davon an, die andere als Verknüpfung darauf anlegen (`ln -s CLAUDE.md AGENTS.md`). AgentDeck legt fehlende Verknüpfungen beim Start einer Sitzung selbst an." },
  { de: true, line: "- Projektregeln stehen in der `CLAUDE.md` bzw. `AGENTS.md` des Projektordners (beide zeigen auf dieselbe Datei). Legst du in einem Projekt eine dieser Dateien an, die jeweils andere als Verknüpfung darauf anlegen (`ln -s CLAUDE.md AGENTS.md`)." },
  { de: false, line: "- Project rules are in the `CLAUDE.md` or `AGENTS.md` of the project folder. Both point to the same file: if you create one of them in a project, create the other as a link to it (`ln -s CLAUDE.md AGENTS.md`). AgentDeck creates missing links itself when a session starts." },
];
// Wiki-Zeile: Pfad bleibt, nur der Zusatz über die Verknüpfung entfällt
const OLD_WIKI_LINE = [
  /^(- Das Wiki \(Obsidian-Vault\) liegt unter `[^`]+`\. Seine Regeln stehen in `[^`]+\/CLAUDE\.md`) \((?:für Codex verknüpft als `AGENTS\.md`|für andere KI-Werkzeuge verknüpft als `AGENTS\.md` bzw\. `GEMINI\.md`)\)\.$/,
  /^(- The wiki \(Obsidian vault\) is at `[^`]+`\. Its rules are in `[^`]+\/CLAUDE\.md`) \(linked as `AGENTS\.md` or `GEMINI\.md` for other AI tools\)\.$/,
];

export function migrateSharedRules(text: string): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(eol).map((line) => {
    const old = OLD_PROJECT_LINES.find((o) => o.line === line);
    if (old) return RULES_PROJECT_LINE[old.de ? "de" : "en"];
    for (const re of OLD_WIKI_LINE) {
      const m = re.exec(line);
      if (m) return `${m[1]}.`;
    }
    return line;
  });
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]!);
    const l = lines[i] === RULES_PROJECT_LINE.de ? "de" : lines[i] === RULES_PROJECT_LINE.en ? "en" : null;
    if (l && !text.includes("deck-project")) out.push(RULES_NEW_PROJECT_LINE[l]);
  }
  return out.join(eol);
}
