// Kopierten Terminal-Text aufräumen (ohne React, testbar: tools/copy-text-test.ts).
// Claude Code & Co. rücken ihre Antworten ein (Text hinter „● “ beginnt in Spalte 3), tmux und xterm füllen
// Zeilen mit Leerzeichen auf. Eingefügt in eine Mail stand dann vor jeder Zeile ein Abstand.
// Entfernt wird nur die gemeinsame Einrückung (relative Einrückung, z. B. von Code oder Listen, bleibt) und
// Leerraum am Zeilenende. Die erste Zeile zählt nicht mit, wenn sie weniger eingerückt ist: Die Markierung
// beginnt oft mitten in der Zeile oder beim „●“.
// Zitate (Markdown „> “) zeichnet Claude Code mit einem Strich „▎“ vor jeder Zeile. Steht er vor allen
// Folgezeilen, fällt er mitsamt dem Leerzeichen dahinter weg; der Text darin wird wie oben ausgerichtet.
const QUOTE_BAR = /^[▎▍▌│┃] ?/;

function dedent(lines: string[], firstCounts = false): string[] {
  const indent = (l: string) => l.length - l.replace(/^[ \u00a0]+/, "").length;
  const rest = lines.slice(firstCounts ? 0 : 1).filter((l) => l !== "");
  const common = rest.length ? Math.min(...rest.map(indent)) : indent(lines[0] ?? "");
  if (common === 0) return lines;
  return lines.map((l, i) => (i === 0 ? l.slice(Math.min(common, indent(l))) : l.slice(common)));
}

export function tidyCopiedText(text: string): string {
  let lines = dedent(text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/[ \t\u00a0]+$/, "")));
  const rest = lines.slice(1).filter((l) => l !== "");
  const bar = rest[0]?.[0];
  if (bar && QUOTE_BAR.test(bar) && rest.every((l) => l[0] === bar)) {
    lines = dedent(lines.map((l) => (l[0] === bar ? l.replace(QUOTE_BAR, "") : l)), lines[0]?.[0] === bar);
  }
  return lines.join("\n");
}
