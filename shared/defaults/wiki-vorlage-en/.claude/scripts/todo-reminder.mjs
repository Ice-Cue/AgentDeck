// Gibt beim Sessionstart eine kurze Uebersicht der offenen Fragen und faelligen Punkte aus Todo.md aus.
// Die Ausgabe landet als Kontext bei Claude (SessionStart-Hook). Laeuft unter Windows und Linux (Node 22+).
// Vorlage aus AgentDeck (shared/defaults/wiki-vorlage-en). Name des Wikis steht in .claude/wiki.json.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

try {
  const vault = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const file = join(vault, "Todo.md");
  let name = "Wiki";
  try {
    const n = JSON.parse(readFileSync(join(vault, ".claude", "wiki.json"), "utf8"))?.name;
    if (typeof n === "string" && n.trim()) name = n.trim();
  } catch {
    /* ohne wiki.json: "Wiki" */
  }
  if (existsSync(file)) {
    const pad = (n) => String(n).padStart(2, "0");
    const now = new Date();
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    let section = "";
    const fragen = [];
    const faellig = [];
    let offen = 0;
    for (const line of readFileSync(file, "utf8").replace(/\r/g, "").split("\n")) {
      const h = /^##\s+(.+?)\s*$/.exec(line);
      if (h) {
        section = h[1];
        continue;
      }
      if (!line.startsWith("- [ ] ")) continue;
      const b = /\*\*(.+?)\*\*/.exec(line);
      const title = b ? b[1] : line.slice(6, 66);
      const since = /➕\s*(\d{4}-\d{2}-\d{2})/.exec(line)?.[1] ?? "";
      const due = /\u{1F4C5}\s*(\d{4}-\d{2}-\d{2})/u.exec(line)?.[1] ?? null;
      // englische Vorlage: "Open questions"/"Open"; deutsche Überschriften werden weiter erkannt
      if (section === "Open questions" || section === "Offene Fragen") fragen.push(`${title} (since ${since})`);
      else if (section === "Open" || section === "Offen") offen++;
      else continue;
      if (due && due <= today) faellig.push(`${title} (due ${due})`);
    }
    if (fragen.length || offen || faellig.length) {
      const out = [`Todo.md (${name}): ${fragen.length} open questions, ${offen} open items, ${faellig.length} due/overdue.`];
      if (fragen.length) out.push("Open questions for the user:", ...fragen.slice(0, 8).map((f) => `- ${f}`));
      if (faellig.length) out.push("Due/overdue:", ...faellig.slice(0, 5).map((f) => `- ${f}`));
      out.push("Ask at a suitable moment; enter new open questions/loose ends in Todo.md (rules at the top of the file).");
      process.stdout.write(out.join("\n") + "\n");
    }
  }
} catch {
  // Hook darf eine Session nie blockieren
}
