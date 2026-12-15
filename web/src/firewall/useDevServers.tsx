// Laufende Test-Server und Firewall-Zustand: gemeinsam für Einstellungen → Firewall und das Popup.
// Neu geladen bei Live-Ereignissen („devservers-changed“, „firewall-changed“), beim
// (Wieder-)Verbinden und – solange Server laufen – alle paar Sekunden.
import { useCallback, useEffect, useState } from "react";
import type { ServerEvent } from "../../../shared/src/api.ts";
import type { FirewallInfo, FirewallListener } from "../../../shared/src/firewall.ts";
import { toast } from "../state/store.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { t } from "../../../shared/src/i18n.ts";

export function useDevServers(pollMs: number | null): { info: FirewallInfo | null; error: string | null; reload: () => Promise<void> } {
  const [info, setInfo] = useState<FirewallInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const r = await fetch("/api/firewall", { credentials: "same-origin" });
      if (!r.ok) throw new Error(t("Fehler {status}", { status: r.status }));
      setInfo((await r.json()) as FirewallInfo);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  const busy = (info?.listeners ?? []).some((l) => l.state !== "eigener-dienst");
  useEffect(() => {
    void reload();
    const onEvent = (e: Event) => {
      const ev = (e as CustomEvent<ServerEvent>).detail;
      if (ev.type === "devservers-changed" || ev.type === "hello") void reload();
      // der Helfer braucht einen Moment, bis der Port wirklich offen ist
      if (ev.type === "firewall-changed" || ev.type === "devservers-changed") window.setTimeout(() => void reload(), 1500);
    };
    window.addEventListener("agentdeck:event", onEvent);
    return () => window.removeEventListener("agentdeck:event", onEvent);
  }, [reload]);

  useEffect(() => {
    if (pollMs === null || !busy) return;
    const timer = window.setInterval(() => void reload(), pollMs);
    return () => window.clearInterval(timer);
  }, [pollMs, busy, reload]);

  return { info, error, reload };
}

// Server mit Rückfrage beenden; true = beendet
export async function killServer(l: FirewallListener): Promise<boolean> {
  const ok = await confirmDialog({
    title: t("Server auf Port {port} beenden?", { port: l.port }),
    text: (
      <>
        <code>{l.command || "?"}</code>
        {l.cwd && <div className="muted small">{l.cwd}</div>}
        <p className="small">{t("Erst normal beenden, nach 5 s erzwungen. Läuft er in einem Terminal, bleibt das Terminal offen.")}</p>
      </>
    ),
    confirmLabel: t("Beenden"),
    danger: true,
  });
  if (!ok) return false;
  try {
    const r = await fetch("/api/firewall/kill", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ port: l.port }),
    });
    const data = (await r.json().catch(() => ({}))) as { error?: string; forced?: boolean };
    if (!r.ok) throw new Error(data.error ?? t("Fehler {status}", { status: r.status }));
    toast(data.forced ? t("Server auf Port {port} beendet (erzwungen).", { port: l.port }) : t("Server auf Port {port} beendet.", { port: l.port }), "ok");
    return true;
  } catch (err) {
    toast((err as Error).message, "error");
    return false;
  }
}

export const STATE_LABEL: Record<FirewallListener["state"], { text: string; cls: string; hint?: string }> = {
  offen: { text: t("offen"), cls: "ok" },
  "wird-geoeffnet": { text: t("wird geöffnet …"), cls: "" },
  "nur-lokal": { text: t("nur lokal"), cls: "warn", hint: t("Lauscht nur auf 127.0.0.1 – mit --host 0.0.0.0 (bzw. HOST=0.0.0.0) starten, damit er von außen erreichbar ist.") },
  ausserhalb: { text: t("außerhalb des Bereichs"), cls: "muted", hint: t("Port liegt nicht im eingestellten Bereich; bei Bedarf unter „Immer offen“ eintragen.") },
  ausgenommen: { text: t("ausgenommen"), cls: "muted" },
  aus: { text: t("automatisch aus"), cls: "muted" },
  "eigener-dienst": { text: "AgentDeck", cls: "muted", hint: t("Die Oberfläche selbst – nur über den Proxy erreichbar.") },
};
