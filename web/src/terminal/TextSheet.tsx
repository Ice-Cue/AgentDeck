// Inhalt einer Sitzung als normaler Text (samt Verlauf aus tmux): Am Handy kann
// xterm.js nicht per Finger markieren; hier geht Markieren und Kopieren wie gewohnt.
import { Copy, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "../state/store.ts";
import { tidyCopiedText } from "./copyText.ts";
import { t } from "../../../shared/src/i18n.ts";

const EVENT = "agentdeck:terminal-text";

export function openTerminalText(sessionId: string): void {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: sessionId }));
}

export function TerminalTextHost() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setId((e as CustomEvent<string>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return id ? <TextSheet sessionId={id} onClose={() => setId(null)} /> : null;
}

function TextSheet({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  // letzte Markierung merken: Ein Tipp auf den Knopf kann sie auf iOS sonst aufheben
  const lastSel = useRef("");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/terminals/${encodeURIComponent(sessionId)}/text?lines=5000`, { credentials: "same-origin" });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? `Fehler ${res.status}`);
      setText(data.text ?? "");
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [sessionId]);

  useEffect(() => {
    void load();
  }, [load]);
  // ans Ende springen (neueste Ausgabe)
  useEffect(() => {
    if (text !== null && area.current) area.current.scrollTop = area.current.scrollHeight;
  }, [text]);

  const copy = async (what: string, doneText: string) => {
    try {
      await navigator.clipboard.writeText(what);
      toast(doneText, "info");
    } catch {
      toast(t("Kopieren nicht erlaubt. Bitte Text markieren und über das Menü des Handys kopieren."), "warn");
    }
  };
  const selection = () => {
    const a = area.current;
    const now = a && a.selectionEnd > a.selectionStart ? a.value.slice(a.selectionStart, a.selectionEnd) : "";
    return now || lastSel.current;
  };
  const remember = () => {
    const a = area.current;
    if (a && a.selectionEnd > a.selectionStart) lastSel.current = a.value.slice(a.selectionStart, a.selectionEnd);
  };

  return (
    <div className="overlay text-sheet-overlay" onMouseDown={onClose}>
      <div className="dialog card wide text-sheet" onMouseDown={(e) => e.stopPropagation()}>
        <div className="row">
          <strong className="grow">{t("Text der Sitzung")}</strong>
          <button className="icon-btn" title={t("Neu laden")} onClick={() => void load()}>
            <RefreshCw size={16} />
          </button>
          <button className="icon-btn" title={t("Schließen")} onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <p className="muted tiny">{t("Lange auf den Text drücken, dann die Griffe ziehen (oder „Alles auswählen“ im Menü). Ganz unten steht die neueste Ausgabe.")}</p>
        {error && <p className="error">{error}</p>}
        {/* Schreibgeschütztes Textfeld: auf iOS/Android das zuverlässigste Markieren (Lupe, Griffe), ohne Tastatur */}
        <textarea
          ref={area}
          className="text-sheet-body"
          readOnly
          value={text ?? t("Lade …")}
          wrap="soft"
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          onSelect={remember}
          onMouseUp={remember}
          onTouchEnd={remember}
        />
        <div className="row end wrap">
          <button
            className="ghost"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const sel = selection();
              if (sel) void copy(tidyCopiedText(sel), t("Markierung kopiert."));
              else toast(t("Erst Text markieren (lange drücken)."), "warn");
            }}
          >
            <Copy size={15} /> {t("Markierung kopieren")}
          </button>
          <button onClick={() => void copy(text ?? "", t("Alles kopiert."))}>
            <Copy size={15} /> {t("Alles kopieren")}
          </button>
          <button className="ghost" onClick={onClose}>
            <X size={15} /> {t("Schließen")}
          </button>
        </div>
      </div>
    </div>
  );
}
