// Text ins Terminal einfügen am Handy: Langes Drücken markiert dort, das Browser-Menü
// „Einfügen“ erscheint im Terminal also nicht. Erst die Zwischenablage direkt lesen;
// erlaubt der Browser das nicht, öffnet sich ein normales Textfeld zum Einfügen.
import { ClipboardPaste, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "../state/store.ts";
import { pasteToSession } from "./images.ts";
import { t } from "../../../shared/src/i18n.ts";

const EVENT = "agentdeck:terminal-paste";

export async function pasteFromClipboard(sessionId: string): Promise<void> {
  let text = "";
  try {
    text = await navigator.clipboard.readText();
  } catch {
    // nicht erlaubt oder nicht vorhanden (nur über HTTPS): weiter mit dem Textfeld
  }
  if (text && pasteToSession(sessionId, text)) return;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { id: sessionId, text } }));
}

export function PasteSheetHost() {
  const [req, setReq] = useState<{ id: string; text: string } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setReq((e as CustomEvent<{ id: string; text: string }>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return req ? <PasteSheet sessionId={req.id} initial={req.text} onClose={() => setReq(null)} /> : null;
}

function PasteSheet({ sessionId, initial, onClose }: { sessionId: string; initial: string; onClose: () => void }) {
  const [text, setText] = useState(initial);
  const insert = () => {
    if (pasteToSession(sessionId, text)) onClose();
    else toast(t("Terminal nicht verbunden. Der Text bleibt hier stehen, bitte gleich noch einmal versuchen."), "warn");
  };
  return (
    <div className="overlay text-sheet-overlay">
      <div className="dialog card wide text-sheet">
        <div className="row">
          <strong className="grow">{t("Text einfügen")}</strong>
          <button className="icon-btn" title={t("Schließen")} onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <p className="muted tiny">{t("Lange ins Feld drücken und „Einfügen“ wählen. Der Text kommt ohne Enter ins Terminal.")}</p>
        <textarea className="text-sheet-body" autoFocus rows={8} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row end wrap">
          <button className="ghost" onClick={onClose}>
            {t("Abbrechen")}
          </button>
          <button disabled={!text} onClick={insert}>
            <ClipboardPaste size={15} /> {t("Ins Terminal einfügen")}
          </button>
        </div>
      </div>
    </div>
  );
}
