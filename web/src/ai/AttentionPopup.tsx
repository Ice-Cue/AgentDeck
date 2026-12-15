// Benachrichtigungen „KI ist fertig“ / „KI wartet auf dich“ in der Oberfläche:
// - meldet dem Server die Anwesenheit (Gerät, Seite sichtbar, zuletzt benutzte Sitzung), damit Push nur an
//   Geräte geht, die AgentDeck gerade nicht offen haben, und niemand gestört wird, der die Sitzung vor sich hat
// - zeigt Meldungen als Popup unten rechts (Einstellung notify.popup), im Hintergrund als Systemmeldung,
//   wenn auf diesem Gerät kein Push eingerichtet ist
// - öffnet eine Sitzung aus einer Push-Meldung (Adresse /?terminal=<id> oder Nachricht des Service-Workers)
import { BellRing, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { ServerEvent } from "../../../shared/src/api.ts";
import { openTerminalSession } from "../layout/workbench.ts";
import { sendLive } from "../live.ts";
import { getState, useSetting } from "../state/store.ts";
import { lastActiveSession } from "../terminal/images.ts";
import { fmtTime, t } from "../../../shared/src/i18n.ts";

type Attention = Extract<ServerEvent, { type: "ai-attention" }>;

const PUSH_FLAG = "agentdeck.pushActive"; // dieses Gerät hat ein Push-Abo (setzt NotificationsView)
const MAX = 4;

function sendPresence(): void {
  const device = getState().deviceId;
  if (!device) return;
  sendLive({ type: "presence", device, visible: document.visibilityState === "visible" && document.hasFocus(), terminal: lastActiveSession() ?? null });
}

function openFromUrl(): void {
  const params = new URLSearchParams(location.search);
  const id = params.get("terminal");
  if (!id || !/^[0-9a-f]{6,40}$/.test(id)) return;
  params.delete("terminal");
  const rest = params.toString();
  history.replaceState(null, "", `${location.pathname}${rest ? `?${rest}` : ""}${location.hash}`);
  // Layout muss erst stehen
  window.setTimeout(() => openTerminalSession(id), 800);
}

export function AttentionPopupHost() {
  const enabled = useSetting<boolean>("notify.popup");
  const [items, setItems] = useState<Attention[]>([]);

  // Anwesenheit melden
  useEffect(() => {
    sendPresence();
    const onEvent = (e: Event) => {
      const ev = (e as CustomEvent<ServerEvent>).detail;
      if (ev.type === "hello") sendPresence();
    };
    const events: [EventTarget, string][] = [
      [document, "visibilitychange"],
      [window, "focus"],
      [window, "blur"],
      [window, "agentdeck:active-session"],
    ];
    for (const [target, n] of events) target.addEventListener(n, sendPresence);
    window.addEventListener("agentdeck:event", onEvent);
    const keepAlive = window.setInterval(sendPresence, 60_000);
    return () => {
      for (const [target, n] of events) target.removeEventListener(n, sendPresence);
      window.removeEventListener("agentdeck:event", onEvent);
      window.clearInterval(keepAlive);
    };
  }, []);

  // Sitzung aus einer Push-Meldung öffnen
  useEffect(() => {
    openFromUrl();
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { type?: string; terminal?: string } | null;
      if (d?.type === "open-terminal" && typeof d.terminal === "string") openTerminalSession(d.terminal);
    };
    navigator.serviceWorker?.addEventListener("message", onMsg);
    return () => navigator.serviceWorker?.removeEventListener("message", onMsg);
  }, []);

  // Meldungen
  useEffect(() => {
    const on = (e: Event) => {
      const ev = (e as CustomEvent<ServerEvent>).detail;
      if (ev.type !== "ai-attention") return;
      const visible = document.visibilityState === "visible";
      // Sitzung ist hier gerade vorne und im Fokus: nichts zeigen
      if (visible && document.hasFocus() && lastActiveSession() === ev.terminalId) return;
      if (!visible) {
        // im Hintergrund: Push übernimmt, sonst Systemmeldung des Browsers (falls erlaubt)
        if (localStorage.getItem(PUSH_FLAG) !== "1" && "Notification" in window && Notification.permission === "granted") {
          void navigator.serviceWorker?.ready.then((r) => r.showNotification(ev.title, { body: ev.body, tag: `agentdeck-${ev.terminalId}`, data: { url: `/?terminal=${ev.terminalId}` } }));
        }
      }
      if (!getState().deviceId) return;
      setItems((list) => [ev, ...list.filter((x) => x.terminalId !== ev.terminalId)].slice(0, MAX));
    };
    window.addEventListener("agentdeck:event", on);
    return () => window.removeEventListener("agentdeck:event", on);
  }, []);

  if (!enabled || items.length === 0) return null;
  const close = (id: string) => setItems((list) => list.filter((x) => x.terminalId !== id));
  return (
    <>
      {items.map((it) => (
        <div key={it.terminalId} className={`devserver-popup card attention-popup ${it.kind}`} role="status">
          <div className="row">
            <BellRing size={16} />
            <strong className="grow ellipsis" title={it.title}>
              {it.title}
            </strong>
            <button className="icon-btn" title={t("Schließen")} onClick={() => close(it.terminalId)}>
              <X size={15} />
            </button>
          </div>
          {it.body && <p className="small attention-body">{it.body}</p>}
          <div className="row end">
            <span className="muted tiny grow">{fmtTime(it.at, { hour: "2-digit", minute: "2-digit" })}</span>
            <button
              className="small"
              onClick={() => {
                openTerminalSession(it.terminalId);
                close(it.terminalId);
              }}
            >
              {t("Zur Sitzung")}
            </button>
          </div>
        </div>
      ))}
    </>
  );
}

export { PUSH_FLAG };
