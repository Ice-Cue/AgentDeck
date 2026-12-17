// Aktions-Registry: Jede Aktion hat eine ID, einen Titel und eine Funktion.
// Befehlspalette, Bereichsleiste, Menüs und Tastenkürzel verweisen nur auf IDs.
// Standard-Kürzel stehen als Daten in shared/defaults/ui.json.
import { t } from "../../../shared/src/i18n.ts";
import { displayName } from "../lang.ts";
import { openBugReport } from "../ui/BugReport.tsx";
import { PANELS } from "../../../shared/src/panels.ts";
import { api } from "../api.ts";
import { newAiSession } from "../ai/NewAiSession.tsx";
import { changeTerminalFont } from "../terminal/fontSize.ts";
import { effectiveMode } from "../theme/theme.ts";
import {
  openTerminalSession,
  closeActivePanel,
  closeArea,
  focusNext,
  focusPrevious,
  openPanel,
  popout,
  resetActivityBar,
  toggleWindowMode,
  resetLayout,
  applyTemplateById,
  toggleCollapse,
  toggleLayoutLock,
  toggleNotifyMute,
  toggleMaximize,
} from "../layout/workbench.ts";
import { getSetting, getState, isExpert, setState, setUiMode, toast, updateSettings } from "../state/store.ts";

export interface Action {
  id: string;
  title: string;
  category: string;
  run: () => void | Promise<void>;
  // nur im Modus „Expert“ in der Befehlspalette (Tastenkürzel gelten immer)
  expert?: boolean;
}

// Aktionen, die ein Eingabefeld brauchen, öffnen einen Dialog in der Oberfläche.
type UiHooks = { saveLayoutAs: () => void; logout: () => void };
let ui: UiHooks = { saveLayoutAs: () => {}, logout: () => {} };
export function setUiHooks(h: UiHooks): void {
  ui = h;
}

const STATIC: Action[] = [
  { id: "palette.open", title: t("Befehlspalette öffnen"), category: t("Allgemein"), run: () => setState({ paletteOpen: true }) },
  { id: "bugs.report", title: t("Fehler melden …"), category: t("Allgemein"), run: () => openBugReport() },
  {
    id: "activityBar.toggle",
    title: t("Bereichsleiste ein-/ausblenden"),
    category: t("Ansicht"),
    run: () => setState((s) => ({ activityBarVisible: !s.activityBarVisible })),
  },
  {
    id: "activityBar.reset",
    title: t("Bereichsleiste auf Standard zurücksetzen …"),
    category: t("Ansicht"),
    run: () => void resetActivityBar(),
  },
  {
    id: "ui.toggleMode",
    title: t("Basic/Expert umschalten"),
    category: t("Ansicht"),
    run: () => {
      const next = isExpert() ? "basic" : "expert";
      setUiMode(next);
      toast(next === "expert" ? t("Modus Expert: alle Einstellungen und Bereiche sichtbar") : t("Modus Basic: nur die wichtigsten Einstellungen und Bereiche"));
    },
  },
  {
    id: "theme.toggle",
    title: t("Hell/Dunkel umschalten"),
    category: t("Ansicht"),
    run: () => {
      const now = effectiveMode(getSetting<"dark" | "light" | "auto">("ui.colorMode"));
      void updateSettings("device", { "ui.colorMode": now === "dark" ? "light" : "dark" });
    },
  },
  {
    id: "theme.system",
    title: t("Hell/Dunkel wie das System"),
    category: t("Ansicht"),
    run: () => void updateSettings("device", { "ui.colorMode": "auto" }),
  },
  { id: "ai.newSession", title: t("Neue KI-Sitzung …"), category: t("KI"), run: () => void newAiSession() },
  {
    id: "ai.sharedRules",
    title: t("Gemeinsame Regeln bearbeiten"),
    category: t("KI"),
    run: () => {
      openPanel("profiles");
      // Panel ist ggf. schon offen: Reiter per Ereignis umschalten
      window.setTimeout(() => window.dispatchEvent(new CustomEvent("agentdeck:profiles-tab", { detail: "regeln" })), 50);
    },
  },
  { id: "ai.wikiSession", title: t("Wiki-Sitzung …"), category: t("KI"), run: () => void newAiSession({ wiki: true }) },
  { id: "search.wiki", title: t("Im Wiki suchen"), category: t("Suche"), run: () => openPanel("search", { root: "wiki" }, { newInstance: true }) },
  { id: "search.projects", title: t("In Projekten suchen"), category: t("Suche"), run: () => openPanel("search", { root: "projekte" }, { newInstance: true }) },
  {
    id: "wiki.sessionChanges",
    title: t("Wiki: Änderungen der KI-Sitzungen"),
    category: t("Wiki"),
    run: () => {
      openPanel("wiki");
      window.setTimeout(() => window.dispatchEvent(new CustomEvent("agentdeck:wiki-tab", { detail: "sitzungen" })), 50);
    },
  },
  {
    id: "terminal.newShell",
    title: t("Neue Shell"),
    category: t("Terminal"),
    run: async () => openTerminalSession((await api.newShell()).id),
  },
  { id: "terminal.fontLarger", title: t("Terminal-Schrift größer"), category: t("Terminal"), run: () => changeTerminalFont(1) },
  { id: "terminal.fontSmaller", title: t("Terminal-Schrift kleiner"), category: t("Terminal"), run: () => changeTerminalFont(-1) },
  { id: "terminal.fontReset", title: t("Terminal-Schrift zurücksetzen"), category: t("Terminal"), run: () => changeTerminalFont(0) },
  { id: "layout.toggleMaximize", title: t("Panel maximieren / wiederherstellen"), category: t("Layout"), run: () => toggleMaximize() },
  { id: "layout.toggleCollapse", title: t("Gruppe einklappen / ausklappen"), category: t("Layout"), run: () => toggleCollapse() },
  { id: "layout.popout", title: t("Gruppe in eigenes Fenster lösen"), category: t("Layout"), run: () => popout() },
  { id: "layout.toggleWindow", title: t("Fenstermodus: als Fenster / zurück ins Layout"), category: t("Layout"), run: () => toggleWindowMode() },
  { id: "layout.closePanel", title: t("Aktives Panel schließen"), category: t("Layout"), run: () => closeActivePanel() },
  { id: "layout.closeArea", title: t("Aktiven Bereich samt Tabs schließen"), category: t("Layout"), run: () => closeArea() },
  { id: "layout.toggleLock", title: t("Layout sperren / entsperren"), category: t("Layout"), run: () => toggleLayoutLock() },
  { id: "notify.toggleMute", title: t("Benachrichtigungen stummschalten / einschalten"), category: t("Benachrichtigungen"), run: () => toggleNotifyMute() },
  { id: "layout.reset", title: t("Layout zurücksetzen"), category: t("Layout"), run: () => resetLayout() },
  { id: "layout.saveAs", title: t("Layout als Vorlage speichern …"), category: t("Layout"), run: () => ui.saveLayoutAs() },
  { id: "panel.focusNext", title: t("Nächstes Panel"), category: t("Layout"), run: () => focusNext() },
  { id: "panel.focusPrevious", title: t("Vorheriges Panel"), category: t("Layout"), run: () => focusPrevious() },
  {
    id: "settings.export",
    title: t("Alle Einstellungen exportieren"),
    category: t("Einstellungen"),
    run: async () => {
      const data = await api.exportAll();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `agentdeck-einstellungen-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast(t("Export heruntergeladen"), "ok");
    },
  },
  {
    id: "files.toggleHidden",
    title: t("Explorer: ausgeblendete Dateien ein/aus"),
    category: t("Dateien"),
    run: () => void updateSettings("device", { "files.showHidden": !getSetting<boolean>("files.showHidden") }),
  },
  {
    id: "files.saveActive",
    title: t("Datei speichern"),
    category: t("Dateien"),
    run: () => {
      // Strg+S im Editor speichert direkt; hier für Palette und Handy
      document.querySelector<HTMLButtonElement>(`.dv-groupview.dv-active-group .editor-actions button[data-action="save"]`)?.click();
    },
  },
  { id: "auth.logout", title: t("Abmelden"), category: t("Sitzung"), run: () => ui.logout() },
];

// Statische plus abgeleitete Aktionen (je Panel-Typ und Layout-Vorlage).
export function allActions(): Action[] {
  const layouts = getState().bundle?.layouts ?? [];
  return [
    ...STATIC,
    ...PANELS.map((p) => ({
      id: `panel.open.${p.id}`,
      title: t("{panel} öffnen", { panel: t(p.title) }),
      category: t("Panels"),
      run: () => openPanel(p.id),
      expert: p.expert === true,
    })),
    ...PANELS.filter((p) => p.multiple).map((p) => ({
      id: `panel.new.${p.id}`,
      title: t("Neues Panel: {panel}", { panel: t(p.title) }),
      category: t("Panels"),
      run: () => openPanel(p.id, undefined, { newInstance: true }),
      expert: p.expert === true,
    })),
    ...layouts.map((l) => ({
      id: `layout.apply.${l.id}`,
      title: t("Layout: {name}", { name: displayName(l.name) }),
      category: t("Layout-Vorlagen"),
      run: () => applyTemplateById(l.id),
    })),
  ];
}

export function findAction(id: string): Action | undefined {
  return allActions().find((a) => a.id === id);
}

export function runAction(id: string): void {
  const a = findAction(id);
  if (!a) {
    toast(t("Unbekannte Aktion {id}", { id }), "warn");
    return;
  }
  void Promise.resolve(a.run()).catch((err: unknown) => toast((err as Error).message, "error"));
}
