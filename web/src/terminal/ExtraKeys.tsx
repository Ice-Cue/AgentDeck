// Zusatz-Tastenleiste unter dem Terminal (vor allem fürs Handy): Tasten, die eine
// Bildschirmtastatur nicht hat. Belegung kommt als Daten aus shared/defaults/ui.json.
import { Paperclip } from "lucide-react";
import { useRef } from "react";
import defaults from "../../../shared/defaults/ui.json";
import { guessDeviceKind, useAppState, useSetting } from "../state/store.ts";
import { uploadImages, writeToSession } from "./images.ts";
import { pasteFromClipboard } from "./PasteSheet.tsx";
import { openTerminalText } from "./TextSheet.tsx";
import { t } from "../../../shared/src/i18n.ts";

interface KeyDef {
  label: string;
  title: string;
  send?: string; // Zeichenfolge wie getippt (Steuerzeichen als \u-Escapes)
  action?: "image" | "text" | "paste";
}

const KEYS = (defaults as { terminalKeys: KeyDef[] }).terminalKeys;

// Reihenfolge und Sichtbarkeit aus terminal.extraKeysOrder (Beschriftungen, „-“ = ausgeblendet);
// neue Tasten aus einem Update erscheinen hinten
export function orderedKeys(order: string[]): { key: KeyDef; visible: boolean }[] {
  const out: { key: KeyDef; visible: boolean }[] = [];
  const seen = new Set<string>();
  for (const entry of order) {
    const hidden = entry.startsWith("-");
    const label = hidden ? entry.slice(1) : entry;
    const key = KEYS.find((k) => k.label === label);
    if (!key || seen.has(label)) continue;
    seen.add(label);
    out.push({ key, visible: !hidden });
  }
  for (const key of KEYS) if (!seen.has(key.label)) out.push({ key, visible: true });
  return out;
}

export function useShowExtraKeys(): boolean {
  const mode = useSetting<string>("terminal.extraKeys");
  const kind = useAppState((s) => s.bundle?.device?.kind);
  if (mode === "always") return true;
  if (mode === "never") return false;
  return kind === "mobile" || guessDeviceKind() === "mobile" || window.matchMedia("(pointer: coarse)").matches;
}

export function ExtraKeys({ sessionId }: { sessionId: string }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const order = useSetting<string[]>("terminal.extraKeysOrder") ?? [];
  const keys = orderedKeys(order)
    .filter((k) => k.visible)
    .map((k) => k.key);
  return (
    <div className="extra-keys" role="toolbar" aria-label={t("Zusatztasten")}>
      {keys.map((k) => (
        <button
          key={k.label}
          className="extra-key"
          // Tooltips stehen deutsch in ui.json; englische Fassung im Wörterbuch web-ai-terminal
          title={t(k.title)}
          // Fokus im Terminal lassen, damit die Bildschirmtastatur offen bleibt
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (k.action === "image") fileInput.current?.click();
            else if (k.action === "text") openTerminalText(sessionId);
            else if (k.action === "paste") void pasteFromClipboard(sessionId);
            else if (k.send) writeToSession(sessionId, k.send);
          }}
        >
          {k.action === "image" ? <Paperclip size={16} /> : t(k.label)}
        </button>
      ))}
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void uploadImages(sessionId, files, "bild");
        }}
      />
    </div>
  );
}
