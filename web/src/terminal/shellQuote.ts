// Pfad zum Einfügen ins Terminal bzw. in die KI-Konsole (ohne React, testbar: tools/shell-quote-test.ts).
// Einfache Anführungszeichen schützen in der Shell, aber ein Steuerzeichen im Namen (z. B. \r aus einem Archiv
// oder von einer KI angelegt) schickte die Eingabe vorzeitig ab – der Rest liefe als weiterer Prompt. Solche
// Namen werden als $'…' mit Escapes geschrieben: Bash und zsh verstehen das, in der KI-Konsole steht es lesbar.
export function quotePath(p: string): string {
  if (/^[A-Za-z0-9._/@+-]+$/.test(p)) return p;
  // eslint-disable-next-line no-control-regex
  if (!/[\x00-\x1f\x7f]/.test(p)) return `'${p.replace(/'/g, `'\\''`)}'`;
  let out = "";
  for (const ch of p) {
    const c = ch.charCodeAt(0);
    if (ch === "\\") out += "\\\\";
    else if (ch === "'") out += "\\'";
    else if (c < 0x20 || c === 0x7f) out += `\\x${c.toString(16).padStart(2, "0")}`;
    else out += ch;
  }
  return `$'${out}'`;
}
