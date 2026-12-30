// Arbeitsfläche mit andockbaren Panels (Dockview).
import {
  DockviewDefaultTab,
  type DockviewReadyEvent,
  DockviewReact,
  type DockviewTheme,
  type IDockviewHeaderActionsProps,
  type IDockviewPanelHeaderProps,
  type IWatermarkPanelProps,
} from "dockview-react";
import "dockview-react/dist/styles/dockview.css";
import { AppWindow, Bot, ChevronsDownUp, ChevronsUpDown, ExternalLink, Keyboard, Layers, ListTree, Maximize2, Minimize2, Plus, Power, SquareTerminal, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api as http } from "../api.ts";
import { PANEL_COMPONENTS } from "../registry/panels.tsx";
import { keymapOverrides, toast, useAppState, useSetting } from "../state/store.ts";
import { effectiveKeymap, formatShortcut } from "../keymap/keys.ts";
import { inDesktopApp } from "../ui/desktop-env.ts";
import { currentTerminals, onTerminalsChange, reloadTerminals, sessionLabel, useTerminals } from "../terminal/useTerminals.ts";
import { cspNonce } from "../ui/csp.ts";
import {
  closeArea,
  closePanelKeepArea,
  dockFloating,
  flattenGroups,
  flushSave,
  isCollapsed,
  isLayoutLocked,
  isMobileMode,
  openPanel,
  openTerminalSession,
  popout,
  removeArea,
  restoreLayout,
  scheduleSave,
  setDockApi,
  sessionPanel,
  setMobileMode,
  showSessionInArea,
  toggleCollapse,
  toggleMaximize,
  toggleWindowMode,
} from "./workbench.ts";
import { fmtDateTime, t } from "../../../shared/src/i18n.ts";
import type { TerminalInfo } from "../../../shared/src/api.ts";
import { PANELS } from "../../../shared/src/panels.ts";
import { closeContextMenu, contextMenuAnchor, refreshContextMenu, showContextMenu, type MenuEntry } from "../files/ContextMenu.tsx";
import { newAiSession } from "../ai/NewAiSession.tsx";
import { profileLabel, useProfiles } from "../ai/profileList.ts";
import { chooseQuickProfile, quickStart } from "../ai/quickStart.ts";
import { iconFor } from "../ui/icons.ts";
import { renameSession } from "../terminal/renameSession.ts";
import { TabPicker } from "./TabPicker.tsx";
import { showProviderShortcuts } from "../ai/ProviderShortcuts.tsx";

const THEME: DockviewTheme = { name: "agentdeck", className: "dockview-theme-agentdeck" };

function Tab(props: IDockviewPanelHeaderProps) {
  const { terminals } = useTerminals();
  const sessionId = (props.params as { sessionId?: string } | undefined)?.sessionId;
  const info = props.api.component === "terminal" ? terminals.find((term) => term.id === sessionId) : undefined;
  // Terminal-Sitzungen direkt im Reiter umbenennen (Rechtsklick); leer = wieder automatischer Name
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(false);
  const [draft, setDraft] = useState("");
  const canRename = !!info && info.endedAt === null;
  const finish = async (save: boolean) => {
    // nur einmal abschließen (Esc entfernt das Feld, danach kann noch ein blur kommen)
    if (!editingRef.current) return;
    editingRef.current = false;
    setEditing(false);
    if (!save || !info) return;
    const name = draft.trim() || info.liveTitle || info.title;
    if (name === props.api.title) return;
    try {
      await renameSession(info.id, name);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };
  return (
    <div
      className={`ad-tab ${info?.color ? "colored" : ""}`}
      ref={(el) => el?.style.setProperty("--profile-color", info?.color ?? "transparent")}
      onDoubleClick={() => !editing && toggleMaximize(props.containerApi.getPanel(props.api.id))}
      onContextMenu={(e) => {
        if (!canRename) return;
        e.preventDefault();
        setDraft(props.api.title ?? "");
        editingRef.current = true;
        setEditing(true);
      }}
      onAuxClick={(e) => {
        // Mittelklick schließt den Tab; der Bereich bleibt stehen
        if (e.button === 1) closePanelKeepArea(props.containerApi.getPanel(props.api.id));
      }}
      title={canRename ? t("Doppelklick: maximieren / zurück · Rechtsklick: umbenennen") : t("Doppelklick: maximieren / zurück")}
    >
      {editing ? (
        <input
          className="ad-tab-rename"
          value={draft}
          maxLength={120}
          autoFocus
          draggable={false}
          aria-label={t("Name der Sitzung")}
          placeholder={info?.liveTitle || info?.title}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void finish(true)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") e.currentTarget.blur();
            else if (e.key === "Escape") void finish(false);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onDragStart={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        />
      ) : (
        <DockviewDefaultTab {...props} closeActionOverride={() => closePanelKeepArea(props.containerApi.getPanel(props.api.id))} />
      )}
    </div>
  );
}

// „+“ links in der Tab-Leiste, direkt hinter dem letzten Tab (wie „Neuer Tab“ im Browser)
function GroupAdd({ group }: IDockviewHeaderActionsProps) {
  return (
    <div className="ad-group-add">
      <button className="icon-btn" title={t("In diesem Bereich öffnen …")} onClick={(e) => openAreaMenu(e.currentTarget, group.id)}>
        <Plus size={16} />
      </button>
    </div>
  );
}

function GroupActions({ api, containerApi, group, activePanel, panels }: IDockviewHeaderActionsProps) {
  const [maximized, setMaximized] = useState(() => containerApi.hasMaximizedGroup());
  const [collapsed, setCollapsed] = useState(() => isCollapsed(group.id));
  // gesperrt: nichts, was die Größe ändert oder den Bereich aus dem Raster nimmt
  const locked = useSetting<boolean>("layout.locked");
  useEffect(() => {
    const d = containerApi.onDidMaximizedGroupChange(() => setMaximized(containerApi.hasMaximizedGroup()));
    return () => d.dispose();
  }, [containerApi]);
  // am Handy kein Teilen, Maximieren oder Auslösen (nur eine Gruppe)
  const inGrid = api.location.type === "grid" && !isMobileMode();
  const changeable = inGrid && !locked;
  const floating = api.location.type === "floating";
  const windowKey = useAppState((s) => effectiveKeymap(keymapOverrides(s.bundle))["layout.toggleWindow"]?.[0]);
  // aktiver Tab ist eine KI-Sitzung: Tastenkürzel ihres Werkzeugs (nicht in gelösten Fenstern, die Liste
  // erscheint im Hauptfenster)
  const { terminals } = useTerminals();
  const sessionId = activePanel?.api.component === "terminal" ? (activePanel.params as { sessionId?: string } | undefined)?.sessionId : undefined;
  const aiSession = sessionId ? terminals.find((x) => x.id === sessionId && x.kind === "ai" && x.providerId) : undefined;
  // Laufende Sitzungen und Schnellstart: nur wo Terminals liegen (oder noch nichts), nicht in Explorer & Co.
  const forSessions = api.location.type !== "popout" && (isMobileMode() || panels.length === 0 || panels.some((p) => p.api.component === "terminal"));
  return (
    <div className="ad-group-actions">
      {forSessions && (
        <>
          <button className="icon-btn ad-sessions-btn" aria-haspopup="menu" title={t("Laufende Sitzung öffnen …")} onClick={(e) => openSessionsMenu(e.currentTarget, group.id)}>
            <ListTree size={15} />
          </button>
          <QuickStartButton groupId={group.id} />
        </>
      )}
      {aiSession && api.location.type !== "popout" && (
        <button
          className="icon-btn ad-shortcuts-btn"
          title={t("Tastenkürzel von {anbieter}", { anbieter: aiSession.providerName ?? aiSession.providerId ?? "" })}
          onClick={(e) => showProviderShortcuts(e.currentTarget, aiSession.providerId!, aiSession.providerName ?? aiSession.providerId!)}
        >
          <Keyboard size={15} />
        </button>
      )}
      {changeable && !maximized && (
        <button
          className="icon-btn"
          title={collapsed ? t("Ausklappen") : t("Einklappen")}
          onClick={() => {
            toggleCollapse(group);
            setCollapsed(isCollapsed(group.id));
          }}
        >
          {collapsed ? <ChevronsUpDown size={15} /> : <ChevronsDownUp size={15} />}
        </button>
      )}
      {inGrid && (
        <button className="icon-btn" title={maximized ? t("Wiederherstellen") : t("Maximieren")} onClick={() => toggleMaximize(group.activePanel)}>
          {maximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
      )}
      {/* im schwebenden Fenster legt das X die Tabs zurück ins Layout, darum dort kein eigener Knopf */}
      {/* auch gesperrt: holt nur den aktiven Tab, der Bereich bleibt dabei im Raster stehen */}
      {inGrid && (
        <button
          className="icon-btn"
          title={t("Als Fenster in voller Höhe") + (windowKey ? ` (${formatShortcut(windowKey)})` : "")}
          onClick={() => group.activePanel && toggleWindowMode(group.activePanel)}
        >
          <AppWindow size={15} />
        </button>
      )}
      {/* Pop-out braucht Zugriff auf die Seite des neuen Fensters; in der Desktop-App ist jedes Fenster
          abgeschottet, dort gibt es stattdessen den Fenstermodus */}
      {changeable && !inDesktopApp() && (
        <button className="icon-btn" title={t("In eigenes Fenster lösen")} onClick={() => void popout(group)}>
          <ExternalLink size={15} />
        </button>
      )}
      {!isMobileMode() && !(locked && api.location.type === "grid") && (
        <button
          className="icon-btn"
          title={floating ? t("Fenster schließen (Tabs zurück ins Layout)") + (windowKey ? ` (${formatShortcut(windowKey)})` : "") : api.location.type === "popout" ? t("Fenster samt Tabs schließen") : t("Bereich samt Tabs schließen")}
          onClick={() => (floating ? dockFloating(group) : void closeArea(group))}
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}

// Blitz: neue Sitzung mit der Lieblings-KI ohne Dialog; Rechtsklick (am Handy lange drücken) wechselt die Lieblings-KI
function QuickStartButton({ groupId }: { groupId: string }) {
  const favorite = useSetting<string>("ai.quickProfile");
  const { profiles, providers } = useProfiles();
  const profile = profiles.find((p) => p.id === favorite);
  return (
    <button
      className="icon-btn ad-quick-btn"
      title={profile ? t("{profil} sofort starten · Rechtsklick: andere KI wählen", { profil: profileLabel(profile, providers) }) : t("Schnellstart: Lieblings-KI wählen und starten")}
      onClick={(e) => void quickStart(e.currentTarget, groupId)}
      onContextMenu={(e) => {
        e.preventDefault();
        chooseQuickProfile(e.currentTarget);
      }}
    >
      <Zap size={15} />
    </button>
  );
}

// Auswahl aller laufenden Sitzungen: zuerst die hier noch nicht geöffneten, darunter die offenen (Klick wechselt dorthin).
// Rechts in jeder Zeile „Beenden“ mit Nachfrage im Knopf. Das Menü bleibt offen, bis man daneben klickt.
function sessionEntries(groupId: string): MenuEntry[] {
  const running = currentTerminals()
    .filter((x) => x.endedAt === null && !ending.has(x.id))
    .sort((a, b) => b.createdAt - a.createdAt);
  const closed = running.filter((x) => !sessionPanel(x.id));
  const opened = running.filter((x) => sessionPanel(x.id));
  // mehrere Sitzungen heißen oft gleich („Claude Code“): Ordner dazu, sonst beendet man leicht die falsche
  const folder = (x: TerminalInfo) => {
    const name = x.cwd.split("/").filter(Boolean).pop();
    return name && !sessionLabel(x).includes(name) ? name : undefined;
  };
  const entry = (x: TerminalInfo): MenuEntry => ({
    id: x.id,
    label: sessionLabel(x),
    detail: folder(x),
    icon: x.kind === "ai" ? Bot : SquareTerminal,
    color: x.color ?? undefined,
    hint: [x.profileName, x.cwd, t("seit {zeit}", { zeit: fmtDateTime(x.createdAt) })].filter(Boolean).join(" · "),
    checked: sessionPanel(x.id)?.api.isVisible ?? false,
    run: () => showSessionInArea(x.id, groupId),
    action: { label: t("Beenden"), icon: Power, confirm: t("Beenden?"), run: () => endSession(x.id) },
  });
  const items: MenuEntry[] = closed.map(entry);
  if (closed.length > 1) {
    items.push({ id: "open-all", label: t("Alle {n} hier öffnen", { n: closed.length }), icon: Layers, run: () => closed.forEach((x) => showSessionInArea(x.id, groupId)) });
  }
  if (closed.length && opened.length) items.push("-");
  items.push(...opened.map(entry));
  return items;
}

// gerade beendete Sitzungen sofort aus der Liste nehmen; schlägt es fehl, kommen sie zurück
const ending = new Set<string>();
function endSession(id: string): void {
  ending.add(id);
  http
    .endTerminal(id)
    .then(reloadTerminals, (err: Error) => toast(err.message, "error"))
    .finally(() => {
      ending.delete(id);
      refreshContextMenu();
    });
}

function openSessionsMenu(el: HTMLElement, groupId: string): void {
  if (contextMenuAnchor() === el) return closeContextMenu();
  const items = sessionEntries(groupId);
  if (!items.length) return toast(t("Keine laufende Sitzung."));
  const r = el.getBoundingClientRect();
  showContextMenu({ x: r.left, y: r.bottom + 4, title: t("Laufende Sitzungen"), items, anchor: el, className: "pick-menu", refresh: () => sessionEntries(groupId) });
}
// neue, umbenannte oder anderswo beendete Sitzungen im offenen Menü nachziehen
onTerminalsChange(refreshContextMenu);

// Panels, die man in einem leeren Bereich ohne weitere Angaben öffnen kann
const OPENABLE = PANELS.filter((p) => !["terminal", "diff", "attachments", "gallery"].includes(p.id));

// Menü „In diesem Bereich öffnen“: für „+“ oben in jedem Bereich und „+ Öffnen …“ im leeren Bereich
function openAreaMenu(el: HTMLElement, groupId: string | undefined): void {
  const r = el.getBoundingClientRect();
  const items: MenuEntry[] = [
    {
      id: "shell",
      label: t("Neues Terminal"),
      icon: SquareTerminal,
      run: () =>
        void http.newShell().then(
          (s) => openTerminalSession(s.id, undefined, groupId),
          (err: Error) => toast(err.message, "error"),
        ),
    },
    { id: "ai", label: t("Neue KI-Sitzung …"), icon: Bot, run: () => void newAiSession(groupId ? { groupId } : {}) },
    "-",
    ...OPENABLE.map((p) => ({ id: p.id, label: t(p.title), icon: iconFor(p.icon), run: () => openPanel(p.id, undefined, { newInstance: p.multiple, ...(groupId ? { groupId } : {}) }) })),
  ];
  showContextMenu({ x: r.left, y: r.bottom + 4, title: t("In diesem Bereich öffnen"), items });
}

// Leerer Bereich (letzter Tab geschlossen) bzw. leere Arbeitsfläche: „+ Öffnen“ mit Auswahl
function Watermark({ group }: IWatermarkPanelProps) {
  const groupId = group?.id;
  const locked = useSetting<boolean>("layout.locked");
  const openMenu = (el: HTMLElement) => openAreaMenu(el, groupId);
  return (
    <div className="placeholder empty-area">
      <button className="empty-area-add" onClick={(e) => openMenu(e.currentTarget)} title={t("Auswählen, was hier geöffnet wird")}>
        <Plus size={22} /> {t("Öffnen …")}
      </button>
      {groupId && !isMobileMode() && !locked ? (
        <button className="ghost small" onClick={() => removeArea(groupId)} title={t("Diesen leeren Bereich entfernen")}>
          <X size={13} /> {t("Bereich schließen")}
        </button>
      ) : (
        <p className="muted small">{t("Oder über die Bereichsleiste bzw. die Befehlspalette (Strg+Umschalt+P / F1).")}</p>
      )}
    </div>
  );
}

export function Workbench({ mobile = false }: { mobile?: boolean }) {
  const locked = useSetting<boolean>("layout.locked");
  const onReady = (e: DockviewReadyEvent) => {
    setDockApi(e.api);
    restoreLayout();
    setMobileMode(mobile);
    // gesperrt: Tabs lassen sich weiter in andere Bereiche ziehen (Tab-Leiste oder Mitte), aber nicht an den Rand
    // eines Bereichs oder der Arbeitsfläche, denn dabei entstünde ein neuer Bereich. Ein ganzer Bereich (Ziehen an
    // der leeren Fläche der Tab-Leiste) lässt sich gar nicht verschieben, das würde das Raster umbauen.
    e.api.onWillDragGroup((ev) => {
      if (isLayoutLocked()) ev.nativeEvent.preventDefault();
    });
    e.api.onWillShowOverlay((ev) => {
      if (!isLayoutLocked()) return;
      const wholeArea = ev.getData()?.panelId === null;
      const intoArea = ev.kind === "tab" || ev.kind === "header_space" || (ev.kind === "content" && ev.position === "center");
      if (wholeArea || !intoArea || ev.edge) ev.preventDefault();
    });
    e.api.onDidLayoutChange(() => {
      // am Handy entstehen durch Vorlagen u. Ä. evtl. weitere Gruppen: zusammenlegen
      if (mobile && e.api.groups.length > 1) queueMicrotask(flattenGroups);
      scheduleSave();
    });
  };
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flushSave();
    };
    window.addEventListener("pagehide", flushSave);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      flushSave();
      window.removeEventListener("pagehide", flushSave);
      document.removeEventListener("visibilitychange", onHide);
      setDockApi(null);
    };
  }, []);

  return (
    <DockviewReact
      theme={THEME}
      components={PANEL_COMPONENTS}
      defaultTabComponent={Tab}
      prefixHeaderActionsComponent={TabPicker}
      leftHeaderActionsComponent={GroupAdd}
      rightHeaderActionsComponent={GroupActions}
      watermarkComponent={Watermark}
      popoutUrl="/popout.html"
      nonce={(doc: Document) => cspNonce(doc)}
      onReady={onReady}
      disableDnd={mobile}
      // am Handy übernimmt TabPicker (alle Tabs statt nur der abgeschnittenen)
      disableTabsOverflowList={mobile}
      // gesperrt: Raster fest (dockview sperrt die Trennbalken) und leer gewordene Bereiche bleiben stehen,
      // z. B. wenn der einzige Tab als Fenster geholt wird
      locked={locked}
      closeEmptyGroups={!locked}
      className={`workbench${mobile ? " mobile" : ""}${locked ? " locked" : ""}`}
    />
  );
}
