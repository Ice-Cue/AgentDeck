// Untere Navigationsleiste am Handy: die ersten 5 sichtbaren Einträge der Bereichsleiste
// (Reihenfolge und Untermenüs aus Einstellungen → Darstellung → Leisten bearbeiten) und „Mehr“ für den Rest.
import { Info, MoreHorizontal, X } from "lucide-react";
import { openAbout } from "../ui/About.tsx";
import { useEffect, useMemo, useState } from "react";
import { t } from "../../../shared/src/i18n.ts";
import type { ActivityItem } from "../../../shared/src/docs.ts";
import { effectiveActivityBar, shownActivityBar, useAppState, useExpert } from "../state/store.ts";
import { activate, itemInfo } from "./ActivityBar.tsx";
import { childrenOf, itemKey } from "./activityGroups.ts";

const SLOTS = 5;

export function BottomNav() {
  const bundle = useAppState((s) => s.bundle);
  const expert = useExpert();
  const items = useMemo(() => shownActivityBar(effectiveActivityBar(bundle), expert), [bundle, expert]);
  const layoutName = (id: string) => bundle?.layouts.find((l) => l.id === id)?.name;
  // null = zu; "more" = alle übrigen; sonst ID eines Untermenüs
  const [sheet, setSheet] = useState<string | null>(null);

  const top = items.filter((i) => i.visible && !i.group);
  const slots = top.slice(0, SLOTS);
  const rest = top.slice(SLOTS);

  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheet(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet]);

  const press = (item: ActivityItem) => {
    if (item.kind === "group") setSheet(sheet === item.ref ? null : item.ref);
    else {
      setSheet(null);
      activate(item);
    }
  };

  const row = (item: ActivityItem) => {
    const { label, icon: Icon } = itemInfo(item, layoutName);
    return (
      <button key={itemKey(item)} className="sheet-item" onClick={() => press(item)}>
        <Icon size={20} /> <span>{label}</span>
      </button>
    );
  };

  const group = sheet && sheet !== "more" ? items.find((i) => i.kind === "group" && i.ref === sheet) : undefined;
  return (
    <>
      {sheet && (
        <div className="bottom-sheet-overlay" onClick={() => setSheet(null)}>
          <div className="bottom-sheet" onClick={(e) => e.stopPropagation()} role="menu">
            <div className="row">
              <strong className="grow">{group ? (group.label ? t(group.label) : t("Untermenü")) : t("Mehr")}</strong>
              <button className="icon-btn" title={t("Schließen")} onClick={() => setSheet(null)}>
                <X size={18} />
              </button>
            </div>
            {group ? (
              childrenOf(items, group.ref)
                .filter((c) => c.visible)
                .map(row)
            ) : (
              <>
                {rest.map((it) =>
                  it.kind === "group" ? (
                    <div key={itemKey(it)} className="sheet-group">
                      <div className="muted tiny sheet-group-title">{it.label || t("Untermenü")}</div>
                      {childrenOf(items, it.ref)
                        .filter((c) => c.visible)
                        .map(row)}
                    </div>
                  ) : (
                    row(it)
                  ),
                )}
                {rest.length === 0 && <p className="muted small">{t("Keine weiteren Einträge. Reihenfolge und Auswahl: Einstellungen → Darstellung → Leisten bearbeiten.")}</p>}
                {/* fester letzter Eintrag */}
                <button
                  className="sheet-item about-item"
                  onClick={() => {
                    setSheet(null);
                    openAbout();
                  }}
                >
                  <Info size={20} /> <span>{t("Über AgentDeck")}</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}
      <nav className="bottom-nav" aria-label={t("Navigation")}>
        {slots.map((item) => {
          const { label, icon: Icon } = itemInfo(item, layoutName);
          const short = item.kind === "layout" ? (layoutName(item.ref) ?? t("Layout")) : label;
          return (
            <button key={itemKey(item)} className={`bottom-nav-item ${sheet === item.ref ? "open" : ""}`} onClick={() => press(item)} title={label}>
              <Icon size={22} strokeWidth={1.75} />
              <span>{short.replace(/ …$/, "")}</span>
            </button>
          );
        })}
        <button className={`bottom-nav-item ${sheet === "more" ? "open" : ""}`} onClick={() => setSheet(sheet === "more" ? null : "more")} title={t("Mehr")}>
          <MoreHorizontal size={22} strokeWidth={1.75} />
          <span>{t("Mehr")}</span>
        </button>
      </nav>
    </>
  );
}
