// Bereichsleiste: Einträge verweisen auf Panels, Layout-Vorlagen, Aktionen oder Untermenüs.
// Reihenfolge per Ziehen änderbar (auf ein Untermenü ziehen = hinein), Sichtbarkeit in den Einstellungen.
import { ChevronRight, Info } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ActivityItem } from "../../../shared/src/docs.ts";
import { t } from "../../../shared/src/i18n.ts";
import { displayName } from "../lang.ts";
import { PANELS_BY_ID } from "../../../shared/src/panels.ts";
import { findAction, runAction } from "../registry/actions.ts";
import { effectiveActivityBar, shownActivityBar, useAppState, useExpert, useSetting } from "../state/store.ts";
import { openAbout } from "../ui/About.tsx";
import { useUpdateStatus } from "../ui/Updates.tsx";
import { iconFor } from "../ui/icons.ts";
import { childrenOf, itemKey } from "./activityGroups.ts";
import { applyTemplateById, openPanel } from "./workbench.ts";

export function itemInfo(item: ActivityItem, layoutName: (id: string) => string | undefined) {
  if (item.kind === "group") return { label: item.label ? t(item.label) : t("Untermenü"), icon: iconFor(item.icon ?? "folder") };
  if (item.kind === "panel") {
    const m = PANELS_BY_ID.get(item.ref);
    return { label: m ? t(m.title) : item.ref, icon: iconFor(m?.icon) };
  }
  if (item.kind === "layout") return { label: t("Layout: {name}", { name: layoutName(item.ref) ?? item.ref }), icon: iconFor("layout") };
  const icon = item.ref === "palette.open" ? "command" : item.ref === "ai.sharedRules" ? "rules" : item.ref.startsWith("ai.") ? "bot" : "list";
  return { label: findAction(item.ref)?.title ?? item.ref, icon: iconFor(icon) };
}

// Kurzzeichen für Layout-Einträge, damit gleiche Symbole unterscheidbar sind ("KI + Editor" → "KE")
export function abbreviate(name: string): string {
  const words = name.split(/[^A-Za-zÄÖÜäöü0-9]+/).filter(Boolean);
  return (words.length > 1 ? words.slice(0, 2).map((w) => w[0]) : [...(words[0] ?? "?")].slice(0, 2)).join("").toUpperCase();
}

export function activate(item: ActivityItem): void {
  if (item.kind === "panel") openPanel(item.ref);
  else if (item.kind === "layout") applyTemplateById(item.ref);
  else if (item.kind === "action") runAction(item.ref);
}

interface Flyout {
  group: string;
  x: number;
  y: number;
}

export function ActivityBar() {
  const bundle = useAppState((s) => s.bundle);
  const position = useSetting<string>("ui.activityBar.position");
  const labels = useSetting<string>("ui.activityBar.labels") === "icons+text";
  const expert = useExpert();
  const items = useMemo(() => shownActivityBar(effectiveActivityBar(bundle), expert), [bundle, expert]);
  const [flyout, setFlyout] = useState<Flyout | null>(null);
  const layoutName = (id: string) => {
    const n = bundle?.layouts.find((l) => l.id === id)?.name;
    return n === undefined ? undefined : displayName(n);
  };
  const horizontal = position === "top" || position === "bottom";

  // Untermenü schließen: Klick daneben, Escape, Fenstergröße
  useEffect(() => {
    if (!flyout) return;
    const close = () => setFlyout(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".activity-flyout, .activity-item.group")) close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", close);
    };
  }, [flyout]);

  const openFlyout = (group: string, el: HTMLElement) => {
    if (flyout?.group === group) return setFlyout(null);
    const r = el.getBoundingClientRect();
    // neben der Leiste aufklappen, je nach Lage der Leiste
    const x = position === "right" ? r.left - 4 : horizontal ? r.left : r.right + 4;
    const y = position === "bottom" ? r.top - 4 : horizontal ? r.bottom + 4 : r.top;
    setFlyout({ group, x, y });
  };

  const button = (item: ActivityItem) => {
    const key = itemKey(item);
    const { label, icon: Icon } = itemInfo(item, layoutName);
    const isGroup = item.kind === "group";
    return (
      <button
        key={key}
        className={`activity-item ${isGroup ? "group" : ""} ${flyout?.group === item.ref && isGroup ? "open" : ""}`}
        title={isGroup ? t("{name} (Untermenü)", { name: label }) : label}
        // Reihenfolge und Untermenüs nur in den Einstellungen (Darstellung → Leisten bearbeiten), nicht per Ziehen hier
        draggable={false}
        onClick={(e) => (isGroup ? openFlyout(item.ref, e.currentTarget) : activate(item))}
      >
        <Icon size={20} strokeWidth={1.75} />
        {labels ? <span>{label}</span> : item.kind === "layout" && <span className="mini">{abbreviate(layoutName(item.ref) ?? item.ref)}</span>}
        {isGroup && <ChevronRight size={10} className="group-mark" />}
      </button>
    );
  };

  const open = flyout ? items.find((i) => i.kind === "group" && i.ref === flyout.group) : undefined;
  const flyoutItems = open ? childrenOf(items, open.ref).filter((i) => i.visible) : [];
  const update = useUpdateStatus();
  return (
    <nav className={`activity-bar ${horizontal ? "horizontal" : "vertical"} ${labels ? "with-labels" : ""}`} aria-label={t("Bereiche")}>
      {items.filter((i) => i.visible && !i.group).map(button)}
      {/* fester letzter Eintrag, nicht verschieb- oder ausblendbar */}
      <button
        className="activity-item about-item"
        title={update?.available ? t("Über AgentDeck – Version {version} verfügbar", { version: update.version ?? "" }) : t("Über AgentDeck")}
        onClick={openAbout}
      >
        <Info size={20} strokeWidth={1.75} />
        {update?.available && <span className="update-dot" aria-label={t("Update verfügbar")} />}
        {labels && <span>{t("Über AgentDeck")}</span>}
      </button>
      {flyout && open && (
        <div
          className={`activity-flyout pos-${position}`}
          style={{
            left: position === "right" ? undefined : flyout.x,
            right: position === "right" ? window.innerWidth - flyout.x : undefined,
            top: position === "bottom" ? undefined : flyout.y,
            bottom: position === "bottom" ? window.innerHeight - flyout.y : undefined,
          }}
          role="menu"
        >
          <div className="activity-flyout-title">{open.label ? t(open.label) : t("Untermenü")}</div>
          {flyoutItems.length === 0 && <div className="muted small pad">{t("Leer. Einträge in den Einstellungen oder per Ziehen hinzufügen.")}</div>}
          {flyoutItems.map((c) => {
            const { label, icon: Icon } = itemInfo(c, layoutName);
            return (
              <button
                key={itemKey(c)}
                role="menuitem"
                onClick={() => {
                  setFlyout(null);
                  activate(c);
                }}
              >
                <Icon size={16} /> {label}
              </button>
            );
          })}
        </div>
      )}
    </nav>
  );
}
