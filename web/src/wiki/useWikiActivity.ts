// Laufende KI-Sitzungen mit Wiki-Zugriff (im Vault gestartet oder „Wiki einbinden“).
import type { TerminalInfo } from "../../../shared/src/api.ts";
import { useTerminals } from "../terminal/useTerminals.ts";

export function hasWikiAccess(t: TerminalInfo): boolean {
  return t.kind === "ai" && (t.isWiki || t.includeWiki);
}

export function useWikiSessionsRunning(): TerminalInfo[] {
  const { terminals } = useTerminals();
  return terminals.filter((t) => t.endedAt === null && hasWikiAccess(t));
}
