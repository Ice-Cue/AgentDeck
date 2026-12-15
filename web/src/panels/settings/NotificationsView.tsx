// Einstellungen → Benachrichtigungen: Push auf diesem Gerät einrichten, abschalten, testen.
// Web Push braucht HTTPS und einen Service-Worker; am iPhone/iPad nur in der Home-Bildschirm-App (iOS 16.4+).
import { BellRing, BellOff, Send } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { t } from "../../../../shared/src/i18n.ts";
import { api } from "../../api.ts";
import { PUSH_FLAG } from "../../ai/AttentionPopup.tsx";
import { getState, toast } from "../../state/store.ts";

type Status = "laden" | "nicht-unterstuetzt" | "aus" | "an" | "abgelehnt";

const b64ToBytes = (b64: string) => {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.ready);
}

export function NotificationsView() {
  const [status, setStatus] = useState<Status>("laden");
  const [busy, setBusy] = useState(false);
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;

  const refresh = useCallback(async () => {
    if (!supported) return setStatus("nicht-unterstuetzt");
    if (Notification.permission === "denied") return setStatus("abgelehnt");
    const reg = await registration();
    const sub = await reg?.pushManager.getSubscription();
    localStorage.setItem(PUSH_FLAG, sub ? "1" : "0");
    setStatus(sub ? "an" : "aus");
  }, [supported]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const enable = async () => {
    const device = getState().deviceId;
    if (!device) return;
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== "granted") {
        toast(t("Benachrichtigungen wurden nicht erlaubt."), "warn");
        return;
      }
      const reg = await registration();
      if (!reg) throw new Error(t("Service-Worker nicht verfügbar."));
      const { publicKey } = await api.pushKey();
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }));
      await api.pushSubscribe(device, sub.toJSON());
      toast(t("Push ist auf diesem Gerät eingerichtet."), "ok");
    } catch (err) {
      toast(t("Push konnte nicht eingerichtet werden: {fehler}", { fehler: (err as Error).message }), "error");
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const sub = await (await registration())?.pushManager.getSubscription();
      if (sub) {
        await api.pushUnsubscribe(sub.endpoint).catch(() => {});
        await sub.unsubscribe();
      }
      toast(t("Push auf diesem Gerät abgeschaltet."), "ok");
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  const test = async () => {
    const device = getState().deviceId;
    if (!device) return;
    try {
      await api.pushTest(device);
      toast(t("Testmeldung gesendet. Sie kommt auch, wenn AgentDeck offen ist."), "ok");
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="stack">
      <h3>{t("Push auf diesem Gerät")}</h3>
      <p className="muted small">
        {t("Meldungen kommen auch, wenn AgentDeck geschlossen ist. Solange AgentDeck auf einem Gerät sichtbar offen ist, zeigt es dort stattdessen das Popup. Die Nachricht ist für dieses Gerät verschlüsselt; der Push-Dienst (Apple, Google, Mozilla) sieht nur die Zustellung.")}
      </p>
      {status === "nicht-unterstuetzt" && (
        <p className="notice warn small">
          {ios && !standalone
            ? t("Am iPhone/iPad geht Push nur in der App vom Home-Bildschirm (Teilen → „Zum Home-Bildschirm“, iOS 16.4 oder neuer). Dort diese Seite erneut öffnen.")
            : t("Dieser Browser unterstützt hier kein Web Push (nötig: HTTPS und Service-Worker).")}
        </p>
      )}
      {status === "abgelehnt" && (
        <p className="notice warn small">
          {t("Benachrichtigungen sind für AgentDeck im Browser blockiert. Bitte in den Website-Einstellungen des Browsers erlauben und die Seite neu laden.")}
        </p>
      )}
      <div className="row">
        {status === "an" ? (
          <>
            <span className="badge ok">{t("eingerichtet")}</span>
            <button className="ghost" disabled={busy} onClick={() => void test()}>
              <Send size={14} /> {t("Testmeldung senden")}
            </button>
            <button className="ghost danger-text" disabled={busy} onClick={() => void disable()}>
              <BellOff size={14} /> {t("Abschalten")}
            </button>
          </>
        ) : (
          <button disabled={busy || status === "nicht-unterstuetzt" || status === "abgelehnt" || status === "laden"} onClick={() => void enable()}>
            <BellRing size={14} /> {t("Push auf diesem Gerät aktivieren")}
          </button>
        )}
      </div>
    </div>
  );
}
