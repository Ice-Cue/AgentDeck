// Einstellungen als Fenster über der Arbeitsfläche: volle Höhe, etwa 1100 px breit, schließt mit X oder Esc.
import { X } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { t } from "../../../../shared/src/i18n.ts";
import { SettingsPanel } from "./SettingsPanel.tsx";
import { settingsWindow } from "./settings-window.ts";
import "./settings-window.css";

export function SettingsWindow() {
  const open = useSyncExternalStore(settingsWindow.subscribe, settingsWindow.isOpen);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // Esc schließt, außer ein Feld darin hat ihn schon verwendet (z. B. Tastenkürzel aufnehmen)
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        settingsWindow.close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="overlay settings-window-overlay" onMouseDown={() => settingsWindow.close()}>
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-label={t("Einstellungen")}
        className="card settings-window"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="row settings-window-bar">
          <strong className="grow">{t("Einstellungen")}</strong>
          <button className="icon-btn" title={t("Schließen (Esc)")} onClick={() => settingsWindow.close()}>
            <X size={16} />
          </button>
        </div>
        <div className="settings-window-body">
          <SettingsPanel />
        </div>
      </div>
    </div>
  );
}
