// Gemeinsames Neuladen der SSH-Panels: bei „ssh-changed“, beim (Wieder-)Verbinden
// und wenn ein Terminal endet (z. B. nach ssh-keygen oder ssh-add im Terminal).
import { useEffect, useRef } from "react";
import type { ServerEvent } from "../../../shared/src/api.ts";
import { useTerminals } from "../terminal/useTerminals.ts";

export function useSshReload(reload: () => void): void {
  const ref = useRef(reload);
  ref.current = reload;
  const { terminals } = useTerminals();
  const ended = terminals.filter((t) => t.endedAt !== null).length;
  useEffect(() => {
    const on = (e: Event) => {
      const ev = (e as CustomEvent<ServerEvent>).detail;
      if (ev.type === "ssh-changed" || ev.type === "hello") ref.current();
    };
    window.addEventListener("agentdeck:event", on);
    return () => window.removeEventListener("agentdeck:event", on);
  }, []);
  useEffect(() => {
    ref.current();
  }, [ended]);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
