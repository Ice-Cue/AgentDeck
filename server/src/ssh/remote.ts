// Befehle für Shell-Sitzungen auf SSH-Hosts (Phase 14; KI-Sitzungen laufen nur auf der VM). Die Sitzung läuft in tmux auf der VM,
// darin „ssh -t <host> <skript>“. Das Skript wird von der Login-Shell des Hosts gelesen;
// alle Werte darin sind einzeln in einfache Anführungszeichen gesetzt.
import { t } from "../../../shared/src/i18n.ts";
import { agentEnv } from "./keys.ts";

export const shQuote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

// „cd“ in den Ordner; „~“ und „~/…“ werden auf dem Host aufgelöst
export function remoteCd(cwd: string | undefined): string {
  const c = (cwd ?? "").trim();
  if (!c || c === "~") return "cd";
  if (c.startsWith("~/")) return `cd ~/${shQuote(c.slice(2))}`;
  return `cd ${shQuote(c)}`;
}

// Bei fehlendem Ordner nicht abbrechen, sondern im Home bleiben und es sagen
const enter = (cwd: string | undefined) => `${remoteCd(cwd)} 2>/dev/null || echo ${shQuote(t("Ordner {ordner} gibt es auf dem Host nicht; Start im Home.", { ordner: cwd ?? "" }))}`;

export function remoteShellCommand(host: string, cwd: string | undefined): { command: string[]; env: Record<string, string> } {
  const script = `${enter(cwd)}; exec "\${SHELL:-/bin/sh}" -l`;
  return { command: ["ssh", "-t", "--", host, script], env: agentEnv() };
}
