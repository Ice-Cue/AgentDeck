// Feste Leiste unter dem Terminal einer KI-Sitzung: eigenes Eingabefeld und der Stand der Sitzung
// (Modell, belegter Kontext, Kontingente 5h/7d). Claude Code zeichnet seine Eingabezeile und Statuszeile als
// letzte Zeilen des Terminals; beim Hochscrollen oder während einer Frage sind sie nicht zu sehen. Diese Leiste
// bleibt stehen. Den Stand liefert die AgentDeck-Statuszeile von Claude (GET /api/ai/sessions/:id/status).
import { SendHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { SessionStatus, UsageWindow } from "../../../shared/src/usage.ts";
import { api } from "../api.ts";
import { resetText } from "../ai/UsagePanel.tsx";
import { useSetting } from "../state/store.ts";
import { uploadImages, writeToSession } from "./images.ts";
import { t } from "../../../shared/src/i18n.ts";

const POLL_MS = 4000;
// Zeit zwischen Text und Enter: Kommen beide in einem Stück, hält Claude Code das Enter für einen Teil des
// eingefügten Textes und schickt nicht ab
const ENTER_DELAY_MS = 80;
const HISTORY_MAX = 50;

// frühere Eingaben je Sitzung (nur in diesem Fenster, solange es offen ist)
const history = new Map<string, string[]>();

function level(pct: number): string {
  return pct >= 90 ? "crit" : pct >= 70 ? "warn" : "";
}

function Meter({ label, pct, title }: { label: string; pct: number; title: string }) {
  const p = Math.round(pct);
  return (
    <span className="session-meter" title={title}>
      <span className="tiny muted">{label}</span>
      <span className="usage-bar">
        <span className={level(p)} ref={(el) => el?.style.setProperty("width", `${p}%`)} />
      </span>
      <span className="tiny">{p} %</span>
    </span>
  );
}

function windowTitle(w: UsageWindow): string {
  const reset = resetText(w.resetsAt);
  return t("Kontingent {fenster}: {n} % verbraucht", { fenster: w.label, n: Math.round(w.usedPercent) }) + (reset ? ` · ${reset}` : "");
}

export function SessionBar({ sessionId, visible, showInput }: { sessionId: string; visible: boolean; showInput: boolean }) {
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [text, setText] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const histPos = useRef<number>(-1);
  const enabled = useSetting<boolean>("terminal.sessionBar");

  // Stand abfragen, solange das Panel zu sehen ist
  useEffect(() => {
    setStatus(null);
  }, [sessionId]);
  useEffect(() => {
    if (!enabled || !visible) return;
    let stopped = false;
    let timer: number | undefined;
    const load = async () => {
      if (document.visibilityState === "visible") {
        try {
          const r = await api.sessionStatus(sessionId);
          if (!stopped) setStatus(r.status);
        } catch {
          /* nächster Versuch */
        }
      }
      if (!stopped) timer = window.setTimeout(() => void load(), POLL_MS);
    };
    void load();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [sessionId, visible, enabled]);

  // Feld wächst mit dem Text bis etwa 6 Zeilen
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  if (!enabled) return null;

  const send = () => {
    const value = text.replace(/\s+$/, "");
    if (!value) {
      // leeres Feld: nur Enter (z. B. um eine Auswahl in Claude zu bestätigen)
      writeToSession(sessionId, "\r", { focus: false });
      return;
    }
    // mehrzeilig als Einfügung (Bracketed Paste), sonst würde jede Zeile einzeln abgeschickt
    const body = value.includes("\n") ? `\x1b[200~${value}\x1b[201~` : value;
    if (!writeToSession(sessionId, body, { focus: false })) return;
    window.setTimeout(() => writeToSession(sessionId, "\r", { focus: false }), ENTER_DELAY_MS);
    const list = (history.get(sessionId) ?? []).filter((x) => x !== value);
    list.push(value);
    history.set(sessionId, list.slice(-HISTORY_MAX));
    histPos.current = -1;
    setText("");
  };

  const browse = (dir: -1 | 1): boolean => {
    const list = history.get(sessionId) ?? [];
    if (!list.length) return false;
    let pos = histPos.current === -1 ? list.length : histPos.current;
    pos += dir;
    if (pos < 0) pos = 0;
    if (pos >= list.length) {
      histPos.current = -1;
      setText("");
      return true;
    }
    histPos.current = pos;
    setText(list[pos]!);
    return true;
  };

  const windows = (status?.windows ?? []).filter((w) => /^(5h|7d)$/.test(w.label));
  const shown = status && (status.model || status.contextPercent !== null || windows.length > 0) ? status : null;
  if (!showInput && !shown) return null;

  return (
    <div className="session-bar">
      {showInput && (
        <div className="session-input">
          <textarea
            ref={area}
            rows={1}
            value={text}
            placeholder={t("Nachricht an die KI … (Enter senden, Umschalt+Enter neue Zeile)")}
            aria-label={t("Nachricht an die KI")}
            onChange={(e) => {
              histPos.current = -1;
              setText(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && (text === "" || histPos.current !== -1) && !text.includes("\n")) {
                if (browse(e.key === "ArrowUp" ? -1 : 1)) e.preventDefault();
              } else if (e.key === "Escape" && text === "") {
                // leeres Feld: Escape geht an die KI (z. B. Antwort abbrechen, Frage schließen)
                e.preventDefault();
                writeToSession(sessionId, "\x1b", { focus: false });
              }
            }}
            onPaste={(e) => {
              const dt = e.clipboardData;
              if (dt.types.includes("text/plain")) return;
              const files = [...dt.items].filter((i) => i.kind === "file").map((i) => i.getAsFile()).filter((f): f is File => !!f);
              if (!files.length) return;
              e.preventDefault();
              void uploadImages(sessionId, files, "screenshot");
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("Files")) e.preventDefault();
            }}
            onDrop={(e) => {
              const files = [...e.dataTransfer.files];
              if (!files.length) return;
              e.preventDefault();
              void uploadImages(sessionId, files, "bild");
            }}
          />
          <button className="icon-btn" title={t("Senden (Enter)")} onClick={send}>
            <SendHorizontal size={15} />
          </button>
        </div>
      )}
      {shown && (
        <div className="session-status">
          {shown.model && <span className="tiny muted session-model">{shown.model}</span>}
          {shown.contextPercent !== null && (
            <Meter
              label={t("Kontext")}
              pct={shown.contextPercent}
              title={
                shown.contextSize
                  ? t("Kontext: {n} % von {groesse} Tokens belegt", { n: Math.round(shown.contextPercent), groesse: shown.contextSize.toLocaleString() })
                  : t("Kontext: {n} % belegt", { n: Math.round(shown.contextPercent) })
              }
            />
          )}
          {windows.map((w) => (
            <Meter key={w.label} label={w.label} pct={w.usedPercent} title={windowTitle(w)} />
          ))}
        </div>
      )}
    </div>
  );
}
