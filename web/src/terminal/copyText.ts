// Kopierten Terminal-Text aufräumen (ohne React, testbar: tools/copy-text-test.ts).
// Claude Code & Co. rücken ihre Antworten ein (Text hinter „● “ beginnt in Spalte 3), tmux und xterm füllen
// Zeilen mit Leerzeichen auf. Eingefügt in eine Mail stand dann vor jeder Zeile ein Abstand.
// Entfernt wird nur die gemeinsame Einrückung (relative Einrückung, z. B. von Code oder Listen, bleibt) und
// Leerraum am Zeilenende. Die erste Zeile zählt nicht mit, wenn sie weniger eingerückt ist: Die Markierung
// beginnt oft mitten in der Zeile oder beim „●“.
export function tidyCopiedText(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/[ \t\u00a0]+$/, ""));
  const indent = (l: string) => l.length - l.replace(/^[ \u00a0]+/, "").length;
  const rest = lines.slice(1).filter((l) => l !== "");
  const common = rest.length ? Math.min(...rest.map(indent)) : indent(lines[0] ?? "");
  if (common === 0) return lines.join("\n");
  return lines.map((l, i) => (i === 0 ? l.slice(Math.min(common, indent(l))) : l.slice(common))).join("\n");
}
