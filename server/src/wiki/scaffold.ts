// Wiki-Vorlage: legt bei einer NEUINSTALLATION in einem LEEREN Vault-Ordner einmalig ein fertiges LLM-Wiki an
// (shared/defaults/wiki-vorlage). Grundsätze:
// - Nur Neuinstallation: install.sh bzw. das Docker-Startskript legen <data>/wiki-vorlage.neu an, wenn der Datenordner
//   noch ganz neu ist. Fehlt die Datei (Update einer bestehenden Installation), legt AgentDeck im Wiki nie etwas an.
// - Ein vorhandenes Wiki wird nie angefasst: hat der Ordner irgendeinen Eintrag (außer lost+found), passiert nichts.
// - Höchstens einmal: danach steht <data>/wiki-vorlage.done, und es wird nie wieder geprüft.
// - Sprache: Zeile 2 der Merkdatei wiki-vorlage.neu ist der Sprachcode (de/en, fehlt = de). Bei "en" kommen
//   shared/defaults/wiki-vorlage-en und memory-index.en.md zum Einsatz.
import { execFile } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const TEMPLATE_DIRS = {
  de: fileURLToPath(new URL("../../../shared/defaults/wiki-vorlage/", import.meta.url)),
  en: fileURLToPath(new URL("../../../shared/defaults/wiki-vorlage-en/", import.meta.url)),
} as const;
const MEMORY_INDEXES = {
  de: fileURLToPath(new URL("../../../shared/defaults/memory-index.md", import.meta.url)),
  en: fileURLToPath(new URL("../../../shared/defaults/memory-index.en.md", import.meta.url)),
} as const;
// Dateien, in denen Platzhalter ersetzt werden
const TEXT_EXT = /\.(md|json|txt|base)$/;

export interface ScaffoldOptions {
  vault: string;
  // Merkdatei im Datenordner: Gab es hier schon einmal ein Wiki, wird nie wieder angelegt – auch nicht, wenn der
  // Vault später leer erscheint (z. B. Daten-Disk nicht eingehängt oder Ordner bewusst geleert).
  markerFile: string;
  // von install.sh / Docker-Startskript bei einer Neuinstallation angelegt; erste Zeile = Name des Wikis,
  // zweite Zeile = Sprachcode (de/en, fehlt = de)
  freshFile: string;
  memoryDir: string | null; // gemeinsames Gedächtnis; liegt es im Vault, wird MEMORY.md mit angelegt
  log: (msg: string) => void;
}

export type ScaffoldResult = "angelegt" | "vorhanden";

// leer = fehlt oder enthält nichts außer lost+found
export function vaultIsEmpty(vault: string): boolean {
  if (!existsSync(vault)) return true;
  return readdirSync(vault).filter((n) => n !== "lost+found").length === 0;
}

// Sprachcode aus Zeile 2 der Merkdatei-Inhalte; alles außer "en" gilt als Deutsch
function langOf(text: string): "de" | "en" {
  const code = (text.replace(/\r/g, "").split("\n")[1] ?? "").trim().toLowerCase();
  return code === "en" ? "en" : "de";
}

// Sprache einer Neuinstallation (Zeile 2 von wiki-vorlage.neu); null, wenn die Merkdatei fehlt (keine Neuinstallation).
// Für app.ts: dort lässt sich bei einer Neuinstallation die globale Einstellung ui.language setzen. Muss VOR
// ensureWikiScaffold aufgerufen werden, weil diese die Merkdatei löscht.
export function freshInstallLang(freshFile: string): "de" | "en" | null {
  try {
    return langOf(readFileSync(freshFile, "utf8"));
  } catch {
    return null;
  }
}

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    out.push(p);
    if (e.isDirectory()) walk(p, out);
  }
  return out;
}

function git(cwd: string, args: string[]): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise((resolve) => {
    execFile("git", ["-C", cwd, ...args], { timeout: 30_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }, (e, stdout, stderr) =>
      resolve({ ok: !e, out: String(stdout), err: String(stderr) }),
    );
  });
}

export async function ensureWikiScaffold(o: ScaffoldOptions): Promise<ScaffoldResult> {
  if (existsSync(o.markerFile)) return "vorhanden";
  const mark = (why: string) => writeFileSync(o.markerFile, `${new Date().toISOString()} ${why}\n`, { mode: 0o600 });
  if (!existsSync(o.freshFile)) {
    mark("bestehende Installation: keine Wiki-Vorlage");
    return "vorhanden";
  }
  // Name des Wikis aus der Merkdatei (install.sh: Frage bzw. WIKI_NAME, Docker: WIKI_NAME in .env)
  const freshText = readFileSync(o.freshFile, "utf8");
  const wanted = (freshText.split("\n")[0] ?? "").replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 60);
  const lang = langOf(freshText);
  const templateDir = TEMPLATE_DIRS[lang];
  rmSync(o.freshFile, { force: true });
  if (!vaultIsEmpty(o.vault)) {
    mark("Wiki war schon vorhanden");
    return "vorhanden";
  }
  mkdirSync(o.vault, { recursive: true, mode: 0o755 });
  // Eintrag für Eintrag kopieren; wurde inzwischen etwas angelegt, bricht cpSync ab statt zu überschreiben
  for (const entry of readdirSync(templateDir)) {
    cpSync(join(templateDir, entry), join(o.vault, entry), { recursive: true, errorOnExist: true, force: false });
  }

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const name = wanted || "Wiki";
  const values: Record<string, string> = { name, date, vault: o.vault, memory: o.memoryDir ?? "" };

  // Rechte wie im Vault üblich (Samba legt mit 0664/0775 an), Platzhalter ersetzen
  for (const p of walk(o.vault)) {
    const st = statSync(p);
    if (st.isDirectory()) {
      chmodSync(p, 0o755);
      continue;
    }
    chmodSync(p, p.endsWith(".mjs") ? 0o755 : 0o644);
    if (!TEXT_EXT.test(p)) continue;
    const text = readFileSync(p, "utf8");
    const next = text.replace(/\{\{(name|date|vault|memory)\}\}/g, (_m, k: string) => values[k] ?? "");
    if (next !== text) writeFileSync(p, next);
  }

  // Name des Wikis für die Hook-Skripte; gehört ab jetzt dem Nutzer
  writeFileSync(join(o.vault, ".claude", "wiki.json"), JSON.stringify({ name }, null, 2) + "\n", { mode: 0o644 });
  // Kein AGENTS.md als Verknüpfung (Windows kann sie über Samba nicht kopieren, Issue #3): Codex, pi und
  // Antigravity finden CLAUDE.md beim Sitzungsstart (ai.linkInstructionFiles).
  // Gemeinsames Gedächtnis, wenn es im Vault liegt (sonst legt es der Sitzungsstart an)
  if (o.memoryDir && !relative(o.vault, o.memoryDir).startsWith("..")) {
    mkdirSync(o.memoryDir, { recursive: true, mode: 0o755 });
    const index = join(o.memoryDir, "MEMORY.md");
    if (!existsSync(index)) writeFileSync(index, readFileSync(MEMORY_INDEXES[lang], "utf8"), { mode: 0o644, flag: "wx" });
  }

  // git: Vorab-Sicherung und Sitzungsänderungen im Wiki-Panel brauchen ein Repo
  mark("Wiki aus der Vorlage angelegt");
  const init = await git(o.vault, ["init", "-q", "-b", "main"]);
  if (!init.ok) {
    o.log(`Wiki-Vorlage angelegt, aber git init fehlgeschlagen: ${init.err.trim()}`);
    return "angelegt";
  }
  const email = await git(o.vault, ["config", "user.email"]);
  const identity = email.ok && email.out.trim() ? [] : ["-c", "user.name=AgentDeck", "-c", "user.email=agentdeck@localhost.invalid"];
  await git(o.vault, ["add", "-A"]);
  const commit = await git(o.vault, [...identity, "commit", "-q", "--no-verify", "-m", "Wiki angelegt (AgentDeck-Vorlage)"]);
  if (!commit.ok) o.log(`Wiki-Vorlage angelegt, erster Commit fehlgeschlagen: ${commit.err.trim()}`);
  o.log(`Wiki „${name}“ aus der Vorlage angelegt: ${o.vault}`);
  return "angelegt";
}
