// Tastenkürzel aufnehmen: Knopf drücken, dann die gewünschte Kombination.
import { useEffect, useState } from "react";
import { t } from "../../../../shared/src/i18n.ts";
import { eventToShortcut } from "../../keymap/keys.ts";
import { setCapturing } from "../../keymap/listener.ts";

export function ShortcutCapture({ onCapture, label, value }: { onCapture: (s: string) => void; label: string; value?: string }) {
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!active) return;
    setCapturing(true);
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        setActive(false);
        return;
      }
      const s = eventToShortcut(e);
      if (!s) return; // nur Modifier gedrückt, weiter warten
      setActive(false);
      onCapture(s);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      setCapturing(false);
    };
  }, [active, onCapture]);

  return (
    <button type="button" className={`ghost kbd-btn ${active ? "capturing" : ""}`} onClick={() => setActive(true)} title={value}>
      {active ? t("Taste drücken … (Esc bricht ab)") : label}
    </button>
  );
}
