// Tab-Auswahl in der Handy-Ansicht: Passen die Tabs nicht mehr nebeneinander, steht statt der Tab-Leiste ein Knopf
// mit dem aktiven Tab; er öffnet eine Liste aller Tabs (antippen = wechseln, X = schließen).
import type { IDockviewHeaderActionsProps, IDockviewPanel } from "dockview-react";
import { ChevronDown, Pencil, X } from "lucide-react";
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { t } from "../../../shared/src/i18n.ts";
import { PANELS_BY_ID } from "../../../shared/src/panels.ts";
import { closeContextMenu, contextMenuAnchor, showContextMenu, type MenuEntry } from "../files/ContextMenu.tsx";
import { toast } from "../state/store.ts";
import { renameSession } from "../terminal/renameSession.ts";
import { useTerminals } from "../terminal/useTerminals.ts";
import { promptDialog } from "../ui/dialogs.tsx";
import { iconFor } from "../ui/icons.ts";
import { closePanelKeepArea, isMobileMode } from "./workbench.ts";

const COLLAPSED = "ad-tabs-collapsed";

export function TabPicker(props: IDockviewHeaderActionsProps) {
  return isMobileMode() ? <MobileTabPicker {...props} /> : null;
}

function MobileTabPicker({ panels, activePanel }: IDockviewHeaderActionsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const { terminals } = useTerminals();

  // Passen alle Tabs neben „+“ und die Knöpfe rechts? Die Tabs behalten auch ausgeblendet (visibility) ihre
  // natürliche Breite, darum gilt dieselbe Rechnung in beide Richtungen und die Anzeige springt nicht hin und her.
  useLayoutEffect(() => {
    const header = ref.current?.closest<HTMLElement>(".dv-tabs-and-actions-container");
    const list = header?.querySelector<HTMLElement>(".dv-tabs-container");
    if (!header || !list) return;
    const sides = [...header.querySelectorAll<HTMLElement>(".dv-left-actions-container, .dv-right-actions-container")];
    const width = (els: Iterable<HTMLElement>) => [...els].reduce((sum, el) => sum + el.getBoundingClientRect().width, 0);
    const tabs = () => list.querySelectorAll<HTMLElement>(".dv-tab");
    const measure = () => {
      if (header.clientWidth === 0) return;
      const full = width(tabs()) > header.clientWidth - width(sides) + 1;
      header.classList.toggle(COLLAPSED, full);
      setCollapsed(full);
    };
    const sizes = new ResizeObserver(measure);
    const watch = () => {
      sizes.disconnect();
      for (const el of [header, ...sides, ...tabs()]) sizes.observe(el);
      measure();
    };
    const added = new MutationObserver(watch);
    added.observe(list, { childList: true });
    watch();
    return () => {
      added.disconnect();
      sizes.disconnect();
      header.classList.remove(COLLAPSED);
    };
  }, []);

  useEffect(() => {
    const d = activePanel?.api.onDidTitleChange(refresh);
    return () => d?.dispose();
  }, [activePanel]);

  const sessionOf = (p: IDockviewPanel | undefined) => {
    const id = p?.api.component === "terminal" ? (p.params as { sessionId?: string } | undefined)?.sessionId : undefined;
    return id ? terminals.find((x) => x.id === id) : undefined;
  };

  const open = (el: HTMLElement) => {
    if (contextMenuAnchor() === el) return closeContextMenu();
    const items: MenuEntry[] = panels.map((p) => ({
      id: p.id,
      label: p.api.title ?? p.id,
      icon: iconFor(PANELS_BY_ID.get(p.api.component)?.icon),
      color: sessionOf(p)?.color ?? undefined,
      checked: p.id === activePanel?.id,
      run: () => p.api.setActive(),
      action: { label: t("Tab schließen"), icon: X, run: () => closePanelKeepArea(p) },
    }));
    const session = sessionOf(activePanel);
    if (session && session.endedAt === null) {
      items.push("-", {
        id: "rename-session",
        label: t("Sitzung umbenennen"),
        icon: Pencil,
        run: () => void rename(session.id, activePanel?.api.title ?? "", session.liveTitle || session.title),
      });
    }
    const r = el.getBoundingClientRect();
    showContextMenu({ x: r.left, y: r.bottom + 2, items, anchor: el, className: "tab-menu" });
  };

  const color = sessionOf(activePanel)?.color;
  return (
    <div ref={ref} className="ad-tab-picker">
      {collapsed && (
        <button aria-haspopup="menu" title={t("Tab wählen")} onClick={(e) => open(e.currentTarget)}>
          {color && <span className="color-dot" style={{ background: color }} />}
          <span className="ellipsis grow">{activePanel?.api.title ?? t("Tab wählen")}</span>
          <span className="ad-tab-count">{panels.length}</span>
          <ChevronDown size={18} />
        </button>
      )}
    </div>
  );
}

async function rename(id: string, current: string, automatic: string): Promise<void> {
  const input = await promptDialog({ title: t("Sitzung umbenennen"), label: t("Name der Sitzung"), defaultValue: current, maxLength: 120 });
  if (input === null) return;
  const name = input.trim() || automatic;
  if (name === current) return;
  try {
    await renameSession(id, name);
  } catch (err) {
    toast((err as Error).message, "error");
  }
}
