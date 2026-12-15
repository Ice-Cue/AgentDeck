// Fenstertitel, den ein Programm im Terminal setzt (z. B. Claude Code: Sitzungsname).
// Kopf-Zeichen wie Spinner/Sterne entfernen, Länge begrenzen; Standardtitel von
// Shell/tmux (Hostname, Programmname, user@host:pfad) zählen nicht. Leer = kein Titel.
export function cleanTerminalTitle(t: string): string {
  const clean = t.replace(/^[^\p{L}\p{N}]+/u, "").trim().slice(0, 80);
  if (!clean || /^(agentdeck|bash|sh|zsh|claude|codex|gemini|pi|agy|antigravity|tmux)$/i.test(clean) || /^\S+@\S+:/.test(clean)) return "";
  return clean;
}
