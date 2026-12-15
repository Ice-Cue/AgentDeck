// Daten für das Wiki-Panel: zuletzt geänderte Notizen, Todo-Übersicht, letzte Log-Einträge.
import { existsSync, readFileSync, statSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import type { WikiOverview, WikiTodo } from "../../../shared/src/wiki.ts";

// Notizen einsammeln (ohne versteckte Ordner wie .git/.obsidian und ohne ausgeschlossene Namen)
async function collectNotes(root: string, skip: Set<string>, max = 20_000): Promise<{ path: string; mtime: number }[]> {
  const out: { path: string; mtime: number }[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (depth > 12 || out.length >= max) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".") || skip.has(e.name)) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) await walk(p, depth + 1);
      else if (e.isFile() && e.name.toLowerCase().endsWith(".md")) {
        try {
          out.push({ path: relative(root, p), mtime: (await stat(p)).mtimeMs });
        } catch {
          /* inzwischen weg */
        }
      }
    }
  };
  await walk(root, 0);
  return out;
}

// Todo.md lesen: Abschnitte „Offene Fragen“ und „Offen“ (gleiche Regeln wie der Hook todo-reminder.mjs)
export function parseTodo(text: string, today: string): { questions: WikiTodo[]; open: WikiTodo[]; due: WikiTodo[] } {
  const questions: WikiTodo[] = [];
  const open: WikiTodo[] = [];
  const due: WikiTodo[] = [];
  let section = "";
  text
    .replace(/\r/g, "")
    .split("\n")
    .forEach((line, i) => {
      const h = /^##\s+(.+?)\s*$/.exec(line);
      if (h) {
        // Überschriften der deutschen und der englischen Wiki-Vorlage
        const name = h[1]!.toLowerCase();
        section = name === "offene fragen" || name === "open questions" ? "fragen" : name === "offen" || name === "open" ? "offen" : "";
        return;
      }
      if (!line.startsWith("- [ ] ")) return;
      if (!section) return;
      const b = /\*\*(.+?)\*\*/.exec(line);
      const item: WikiTodo = {
        title: (b ? b[1]! : line.slice(6, 90)).replace(/`/g, ""),
        since: /➕\s*(\d{4}-\d{2}-\d{2})/.exec(line)?.[1] ?? null,
        due: /\u{1F4C5}\s*(\d{4}-\d{2}-\d{2})/u.exec(line)?.[1] ?? null,
        tags: [...line.matchAll(/(?:^|\s)#([\p{L}\d_/-]+)/gu)].map((m) => m[1]!),
        line: i + 1,
      };
      (section === "fragen" ? questions : open).push(item);
      if (item.due && item.due <= today) due.push(item);
    });
  return { questions, open, due };
}

// Letzte Einträge aus log.md: Zeilen „## [JJJJ-MM-TT] art | Titel“
export function parseLog(text: string, n: number): { date: string; kind: string; title: string; line: number }[] {
  const out: { date: string; kind: string; title: string; line: number }[] = [];
  text
    .replace(/\r/g, "")
    .split("\n")
    .forEach((l, i) => {
      const m = /^## \[(\d{4}-\d{2}-\d{2})\]\s*(\w+)\s*\|\s*(.+?)\s*$/.exec(l);
      if (m) out.push({ date: m[1]!, kind: m[2]!, title: m[3]!, line: i + 1 });
    });
  return out.slice(-n).reverse();
}

const readText = (p: string) => {
  try {
    return statSync(p).size < 8 * 1024 * 1024 ? readFileSync(p, "utf8") : "";
  } catch {
    return "";
  }
};

export async function wikiOverview(vault: string, opts: { recent: number; quickLinks: string[]; skip: string[] }): Promise<WikiOverview> {
  if (!existsSync(vault)) return { exists: false, recent: [], questions: [], open: [], due: [], openCount: 0, log: [], links: [] };
  const notes = await collectNotes(vault, new Set(opts.skip));
  notes.sort((a, b) => b.mtime - a.mtime);
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  const todo = parseTodo(readText(join(vault, "Todo.md")), today);
  return {
    exists: true,
    recent: notes.slice(0, opts.recent),
    questions: todo.questions,
    open: todo.open.slice(0, 40),
    openCount: todo.open.length,
    due: todo.due,
    log: parseLog(readText(join(vault, "log.md")), 8),
    links: opts.quickLinks.filter((l) => !l.includes("..")).map((l) => ({ path: l, exists: existsSync(join(vault, l)) })),
  };
}
