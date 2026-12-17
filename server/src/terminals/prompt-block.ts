// Unterer Block von Claude Code im klassischen Modus: Eingabekasten (Trennlinie, Zeile mit „❯“, Trennlinie)
// und alles darunter (Statuszeile, „auto mode on …“). Beim Hochscrollen im Verlauf zeigt AgentDeck diesen Block
// als Kopie unten im Terminal (TerminalView), damit Eingabe und Statuszeile sichtbar bleiben.
// lines: untere Zeilen des echten Bildschirms mit Farben (capture-pane -e). Rückgabe [] = kein Block erkannt.

// eslint-disable-next-line no-control-regex
const ESC = /\x1b\[[0-9;:?<=>]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][0-9A-Za-z]|\x1b[=>78]/g;
const plain = (s: string) => s.replace(ESC, "");
const BORDER = /^\s*─{8,}\s*$/;
const MAX_BLOCK = 16;

export function claudePromptBlock(lines: string[]): string[] {
  let end = lines.length;
  while (end > 0 && !plain(lines[end - 1]!).trim()) end--;
  const borders: number[] = [];
  for (let i = 0; i < end; i++) if (BORDER.test(plain(lines[i]!))) borders.push(i);
  // von unten: das letzte Paar Trennlinien, zwischen denen die Eingabezeile („❯“) steht
  for (let k = borders.length - 1; k > 0; k--) {
    const top = borders[k - 1]!;
    const bottom = borders[k]!;
    if (end - top > MAX_BLOCK) break;
    const inner = lines.slice(top + 1, bottom).map(plain);
    if (inner.length && /^\s*[❯>]/.test(inner[0]!)) return lines.slice(top, end);
  }
  return [];
}
