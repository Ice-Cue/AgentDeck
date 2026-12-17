// Bereich als Fenster über der Arbeitsfläche: volle Höhe, etwa 1100 px breit, schließt mit X, Esc oder Klick daneben.
// Für Einstellungen, Profile, SSH, Kontingente, GPU-Aufträge und Suche. Statt der dockview-API bekommt das Panel nur
// params (die Suche meldet Änderungen über panelWindow.remember).
import type { IDockviewPanelProps } from "dockview-react";
import { PanelTop, X } from "lucide-react";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { t } from "../../../shared/src/i18n.ts";
import { PANELS_BY_ID } from "../../../shared/src/panels.ts";
import { toggleWindowMode } from "../layout/workbench.ts";
import { effectiveKeymap, formatShortcut } from "../keymap/keys.ts";
import { PANEL_COMPONENTS } from "../registry/panels.tsx";
import { keymapOverrides, useAppState } from "../state/store.ts";
import { panelWindow } from "./panel-window.ts";
import "./panel-window.css";

export function PanelWindow() {
  const type = useSyncExternalStore(panelWindow.subscribe, panelWindow.current);
  const seq = useSyncExternalStore(panelWindow.subscribe, panelWindow.seq);
  const box = useRef<HTMLDivElement>(null);
  const bundle = useAppState((st) => st.bundle);
  const shortcut = useMemo(() => effectiveKeymap(keymapOverrides(bundle))["layout.toggleWindow"]?.[0], [bundle]);

  useEffect(() => {
    if (!type) return;
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // Esc schließt, außer ein Feld darin hat ihn schon verwendet (z. B. Tastenkürzel aufnehmen)
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        panelWindow.close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [type]);

  if (!type) return null;
  const meta = PANELS_BY_ID.get(type);
  const Component = PANEL_COMPONENTS[type];
  if (!meta || !Component) return null;
  const fromTab = panelWindow.fromTab();
  const tabTitle = t("Als Tab ins Layout") + (shortcut ? ` (${formatShortcut(shortcut)})` : "");
  return (
    <div className="overlay panel-window-overlay" onMouseDown={() => panelWindow.close()}>
      <div ref={box} tabIndex={-1} role="dialog" aria-label={t(meta.title)} className="card panel-window" onMouseDown={(e) => e.stopPropagation()}>
        <div className="row panel-window-bar">
          <strong className="grow">{t(meta.title)}</strong>
          {/* aus einem Tab geholt: das X legt es zurück, darum dann kein eigener Knopf */}
          {!fromTab && (
            <button className="icon-btn" title={tabTitle} onClick={() => toggleWindowMode()}>
              <PanelTop size={16} />
            </button>
          )}
          <button className="icon-btn" title={fromTab ? t("Schließen (zurück in den Tab, Esc)") : t("Schließen (Esc)")} onClick={() => panelWindow.close()}>
            <X size={16} />
          </button>
        </div>
        <div className="panel-window-body">
          <Component key={seq} {...({ params: panelWindow.params() ?? {} } as IDockviewPanelProps)} />
        </div>
      </div>
    </div>
  );
}
