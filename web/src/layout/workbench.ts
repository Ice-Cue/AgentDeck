// Steuerung der Arbeitsfläche (Dockview): Panels öffnen, Vorlagen anwenden,
// maximieren, einklappen, lösen, Layout speichern. Wird von Aktionen,
// Bereichsleiste und Befehlspalette benutzt.
import type { DockviewApi, DockviewGroupPanel, IDockviewPanel } from "dockview-react";
import { DockLayout, LayoutRecipe, type LayoutTemplate } from "../../../shared/src/docs.ts";
import { type Lang, LANGS, t } from "../../../shared/src/i18n.ts";
import { PANELS_BY_ID } from "../../../shared/src/panels.ts";
import { FIXED } from "../../../shared/src/settings.ts";
import { defaultTemplateId, getSetting, getState, saveDeviceDoc, saveLayouts, toast, updateSettings } from "../state/store.ts";
import { hasUnsavedChanges } from "../editor/EditorPanel.tsx";
import { confirmDialog } from "../ui/dialogs.tsx";
import { panelWindow, WINDOW_PANELS } from "../panels/panel-window.ts";
import { inDesktopApp } from "../ui/desktop-env.ts";

let dock: DockviewApi | null = null;
let restoring = false;
let saveTimer: number | undefined;
const collapsedSizes = new Map<string, { width: number; height: number }>();

// Layout gesperrt (Schloss in der Kopfzeile): Bereiche behalten ihre Größe und lassen sich nicht schließen,
// einklappen oder lösen. Tabs darin lassen sich weiter öffnen und schließen.
export function isLayoutLocked(): boolean {
  return getSetting<boolean>("layout.locked") === true;
}
export function toggleLayoutLock(): void {
  const on = !isLayoutLocked();
  if (on && dock?.hasMaximizedGroup()) dock.exitMaximizedGroup();
  void updateSettings("device", { "layout.locked": on });
  toast(on ? t("Layout gesperrt") : t("Layout entsperrt"));
}
// Benachrichtigungen stummschalten (Glocke in der Kopfzeile): gilt für alle Geräte, Hooks bleiben eingetragen.
export function toggleNotifyMute(): void {
  const on = getSetting<boolean>("notify.muted") !== true;
  void updateSettings("global", { "notify.muted": on });
  toast(on ? t("Benachrichtigungen stumm") : t("Benachrichtigungen an"));
}
function blockedByLock(): boolean {
  if (!isLayoutLocked()) return false;
  toast(t("Layout ist gesperrt (Schloss oben rechts)"), "info");
  return true;
}

export function setDockApi(api: DockviewApi | null): void {
  dock = api;
}

export function dockApi(): DockviewApi | null {
  return dock;
}

// Handy: immer nur eine Gruppe (ein Panel im Vollbild, die übrigen als Tabs)
let mobile = false;
let flattening = false;
export function setMobileMode(on: boolean): void {
  mobile = on;
  if (on) flattenGroups();
}
export function isMobileMode(): boolean {
  return mobile;
}
export function flattenGroups(): void {
  if (!dock || !mobile || flattening) return;
  if (dock.hasMaximizedGroup()) dock.exitMaximizedGroup();
  const groups = dock.groups;
  if (groups.length <= 1) return;
  flattening = true;
  try {
    const target = dock.activeGroup ?? groups[0]!;
    const active = dock.activePanel;
    for (const g of [...dock.groups]) {
      if (g === target) continue;
      for (const p of [...g.panels]) p.api.moveTo({ group: target });
      // leer gebliebene Bereiche (z. B. nach „Schließen, Bereich bleibt“) gibt es am Handy nicht
      if (g.panels.length === 0 && dock.groups.includes(g)) dock.removeGroup(g);
    }
    active?.api.setActive();
  } finally {
    flattening = false;
  }
}

function nextPanelId(type: string): string {
  for (let n = 1; ; n++) {
    const id = `${type}-${n}`;
    if (!dock?.getPanel(id)) return id;
  }
}

function titleFor(type: string, id: string, l?: Lang): string {
  const meta = PANELS_BY_ID.get(type);
  const n = Number(id.split("-").pop());
  const name = meta ? t(meta.title, undefined, l) : type;
  return n > 1 ? `${name} ${n}` : name;
}

// Gespeicherte Layouts enthalten die Reiter-Titel in der Sprache, in der sie gespeichert wurden:
// Standard-Titel (deutsch oder englisch) nach dem Laden in die aktuelle Sprache bringen.
// Eigene Titel (z. B. Name einer Terminal-Sitzung) bleiben unverändert.
function retitleDefaults(): void {
  if (!dock) return;
  for (const p of dock.panels) {
    const type = p.id.replace(/-\d+$/, "");
    if (!PANELS_BY_ID.has(type)) continue;
    const want = titleFor(type, p.id);
    const title = p.title ?? "";
    if (title !== want && LANGS.some((l) => titleFor(type, p.id, l) === title)) p.api.setTitle(want);
  }
}

// Öffnet ein Panel. Bei "nur einmal erlaubt" wird ein vorhandenes aktiviert.
// opts.groupId: in genau diesen Bereich öffnen (z. B. „+ Öffnen“ in einem leeren Bereich);
// ein Panel, das es nur einmal gibt, wird dorthin verschoben.
export function openPanel(type: string, params?: Record<string, unknown>, opts: { newInstance?: boolean; groupId?: string } = {}): void {
  if (!dock) return;
  // Einstellungen, Profile, SSH, Kontingente und GPU-Aufträge öffnen als Fenster über der Arbeitsfläche (volle
  // Höhe). Liegen sie schon als Tab im Layout (über „In diesem Bereich öffnen“ oder „Als Tab ins Layout“), wird
  // dieser Tab gezeigt.
  if (WINDOW_PANELS.has(type) && !opts.groupId) {
    const docked = dock.panels.find((p) => p.api.component === type);
    if (docked) return docked.api.setActive();
    return panelWindow.open(type, undefined, params);
  }
  const meta = PANELS_BY_ID.get(type);
  if (!meta) return toast(t("Unbekannter Panel-Typ {typ}", { typ: type }), "error");
  const target = opts.groupId ? dock.groups.find((g) => g.id === opts.groupId) : undefined;
  const existing = dock.panels.find((p) => p.api.component === type);
  if (existing && (!meta.multiple || (!opts.newInstance && !target))) {
    if (target && existing.group !== target) existing.api.moveTo({ group: target });
    existing.api.setActive();
    // Galerie ohne Ordner geöffnet (Leiste, Palette): zeigt wieder alle Bilder auf dem Server
    if (type === "gallery" && !params) window.dispatchEvent(new CustomEvent("agentdeck:gallery-open", { detail: { panelId: existing.id, folder: null } }));
    return;
  }
  const id = nextPanelId(type);
  dock.addPanel({
    id,
    component: type,
    title: titleFor(type, id),
    ...(params ? { params } : {}),
    ...placement(target?.id),
  });
}

// Wohin ein neues Panel kommt: in den genannten Bereich, sonst neben das aktive Panel,
// sonst in den aktiven (evtl. leeren) Bereich
function placement(groupId?: string) {
  if (!dock) return {};
  const group = groupId ? dock.groups.find((g) => g.id === groupId) : undefined;
  if (group) return { position: { referenceGroup: group.id, direction: "within" as const } };
  const active = dock.activePanel;
  if (active) return { position: { referencePanel: active.id, direction: "within" as const } };
  if (dock.activeGroup) return { position: { referenceGroup: dock.activeGroup.id, direction: "within" as const } };
  return {};
}

// Panel schließen, der Bereich bleibt stehen (zeigt dann „+ Öffnen“)
export function closePanelKeepArea(panel: { id: string } | undefined | null): void {
  if (!dock || !panel) return;
  const p = dock.getPanel(panel.id);
  if (p) dock.removePanel(p, { removeEmptyGroup: false });
}

// Leeren Bereich entfernen
export function removeArea(groupId: string): void {
  if (!dock || blockedByLock()) return;
  const g = dock.groups.find((x) => x.id === groupId);
  if (g) dock.removeGroup(g);
}

// Bereich samt allen Tabs schließen (Raster, schwebend oder Pop-out-Fenster).
// Terminal-Sitzungen laufen weiter (nur die Ansicht verschwindet); bei ungesicherten
// Änderungen im Editor wird vorher gefragt.
export async function closeArea(group?: DockviewGroupPanel): Promise<void> {
  const g = group ?? dock?.activeGroup;
  if (!dock || !g) return;
  // schwebende Fenster und Pop-outs gehören nicht zum festen Raster
  if (g.api.location.type === "grid" && blockedByLock()) return;
  const unsaved = g.panels.filter((p) => hasUnsavedChanges(p.id));
  if (unsaved.length) {
    const ok = await confirmDialog({
      title: t("Bereich schließen?"),
      text: t("{panels}: ungesicherte Änderungen gehen verloren.", { panels: unsaved.map((p) => p.title ?? p.id).join(", ") }),
      confirmLabel: t("Trotzdem schließen"),
      danger: true,
    });
    if (!ok || !dock.groups.includes(g)) return;
  }
  if (dock.hasMaximizedGroup()) dock.exitMaximizedGroup();
  const before = new Set(dock.groups.map((x) => x.id));
  dock.removeGroup(g);
  // Beim Pop-out legt Dockview evtl. einen leeren Ersatzbereich ins Raster: wieder entfernen
  for (const x of [...dock.groups]) if (!before.has(x.id) && x.panels.length === 0) dock.removeGroup(x);
  collapsedSizes.delete(g.id);
}

// Zeigt eine Terminal-Sitzung: vorhandenes Panel mit dieser Sitzung aktivieren,
// sonst ein neues Terminal-Panel neben dem aktiven Panel öffnen.
// nearPanelId: neues Panel als Tab neben diesem Panel (z. B. "+" in einer Terminal-Gruppe).
export function openTerminalSession(sessionId: string, nearPanelId?: string, groupId?: string): void {
  if (!dock) return;
  if (groupId && dock.groups.some((g) => g.id === groupId)) {
    const id = nextPanelId("terminal");
    dock.addPanel({ id, component: "terminal", title: titleFor("terminal", id), params: { sessionId }, ...placement(groupId) });
    return;
  }
  const existing = sessionPanel(sessionId);
  if (existing) {
    existing.api.setActive();
    return;
  }
  if (nearPanelId && dock.getPanel(nearPanelId)) {
    const id = nextPanelId("terminal");
    dock.addPanel({
      id,
      component: "terminal",
      title: titleFor("terminal", id),
      params: { sessionId },
      position: { referencePanel: nearPanelId, direction: "within" },
    });
    return;
  }
  openPanel("terminal", { sessionId }, { newInstance: true });
}

// Laufende Sitzung aus der Auswahl eines Bereichs: schon offen → dorthin wechseln, sonst als Tab in diesen Bereich
export function showSessionInArea(sessionId: string, groupId: string): void {
  if (!dock) return;
  const existing = sessionPanel(sessionId);
  if (!existing) return openTerminalSession(sessionId, undefined, groupId);
  // liegt der Tab hinter einem maximierten Bereich, wäre der Wechsel sonst nicht zu sehen
  if (existing.group.id !== groupId && dock.hasMaximizedGroup()) dock.exitMaximizedGroup();
  existing.api.setActive();
}

export function sessionPanel(sessionId: string): IDockviewPanel | undefined {
  return dock?.panels.find((p) => p.api.component === "terminal" && (p.params as { sessionId?: string } | undefined)?.sessionId === sessionId);
}

// ---------- Offene Panels beim Vorlagenwechsel mitnehmen ----------
// Eine Vorlage baut die Arbeitsfläche neu auf. Damit dabei keine offenen Terminals,
// Editoren, Vorschauen usw. verloren gehen, werden sie vorher gemerkt und danach
// wieder eingesetzt: zuerst in leere Panels gleicher Art aus der Vorlage (gleiche
// Stelle), sonst als Tab neben ein Panel gleicher Art bzw. neben das Hauptpanel.
interface OpenPanel {
  component: string;
  params: Record<string, unknown> | undefined;
  title: string | undefined;
  active: boolean;
}

function snapshotPanels(api: DockviewApi): OpenPanel[] {
  const activeId = api.activePanel?.id;
  return api.panels.map((p) => ({
    component: p.api.component,
    params: p.params as Record<string, unknown> | undefined,
    title: p.title,
    active: p.id === activeId,
  }));
}

// Was bei einer Panel-Art als Inhalt zählt. Reine Ansichtszustände (aufgeklappte
// Ordner, aktiver Tab, „folgt dem Editor“) zählen nicht; Panels ohne Eintrag hier
// (Explorer, Sitzungen, Einstellungen …) sind Werkzeuge, die die Vorlage festlegt.
const CONTENT_KEYS: Record<string, string[]> = {
  terminal: ["sessionId"],
  editor: ["files"],
  preview: ["ref"],
  gallery: ["folder"],
  diff: ["mode", "ref", "textId", "session", "commit", "path"],
  search: ["q", "root", "path"],
};

function isEmptyValue(v: unknown): boolean {
  return v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
}

// Schlüssel für den Inhalt eines Panels, undefined = leer
function contentKey(component: string, params: Record<string, unknown> | undefined): string | undefined {
  const keys = CONTENT_KEYS[component];
  if (!keys || !params) return undefined;
  if (component === "search" && isEmptyValue(params.q)) return undefined;
  const parts = keys.filter((k) => !isEmptyValue(params[k])).map((k) => [k, params[k]]);
  return parts.length ? JSON.stringify(parts) : undefined;
}

function panelContent(p: IDockviewPanel): string | undefined {
  return contentKey(p.api.component, p.params as Record<string, unknown> | undefined);
}

// Setzt die gemerkten Panels in die neue Arbeitsfläche ein.
// Rückgabe: Panel-ID der Vorlage → ID des Panels, das ihren Platz übernommen hat;
// dazu die ID des Panels, das vorher aktiv war.
function carryOver(api: DockviewApi, old: OpenPanel[]): { replaced: Map<string, string>; activeId: string | undefined } {
  const replaced = new Map<string, string>();
  let activeId: string | undefined;
  const anchor = api.activePanel ?? api.panels[0];
  for (const o of old) {
    const key = contentKey(o.component, o.params);
    if (key === undefined) continue; // leere Panels und Werkzeuge liefert die Vorlage
    const same = api.panels.filter((p) => p.api.component === o.component);
    const twin = same.find((p) => panelContent(p) === key);
    if (twin) {
      if (o.active) activeId = twin.id;
      continue;
    }
    const id = nextPanelId(o.component);
    const base = { id, component: o.component, title: o.title ?? titleFor(o.component, id), ...(o.params ? { params: o.params } : {}) };
    const slot = same.find((p) => panelContent(p) === undefined);
    if (slot) {
      // leeres Panel der Vorlage an gleicher Stelle ersetzen
      const index = slot.group.panels.indexOf(slot);
      api.addPanel({ ...base, position: { referencePanel: slot.id, direction: "within", index } });
      for (const [k, v] of replaced) if (v === slot.id) replaced.set(k, id);
      replaced.set(slot.id, id);
      slot.api.close();
    } else {
      const ref = same[0] ?? (anchor && api.getPanel(anchor.id) ? anchor : api.panels[0]);
      api.addPanel({ ...base, ...(ref ? { position: { referencePanel: ref.id, direction: "within" as const } } : {}) });
    }
    if (o.active) activeId = id;
  }
  return { replaced, activeId };
}

function applyRecipe(api: DockviewApi, recipe: LayoutRecipe, old: OpenPanel[]): void {
  api.clear();
  for (const step of recipe.recipe) {
    api.addPanel({
      id: step.id,
      component: step.component,
      title: step.title ?? titleFor(step.component, step.id),
      ...(step.params ? { params: step.params } : {}),
      ...(step.ref && api.getPanel(step.ref) ? { position: { referencePanel: step.ref, direction: step.direction ?? "within" } } : {}),
      ...(step.width ? { initialWidth: step.width } : {}),
      ...(step.height ? { initialHeight: step.height } : {}),
    });
  }
  const { replaced, activeId } = carryOver(api, old);
  const idOf = (id: string) => replaced.get(id) ?? id;
  // erstes Panel jeder Gruppe aktiv lassen, damit die Hauptansicht sichtbar ist
  const first = api.getPanel(idOf(recipe.recipe[0]!.id));
  first?.api.setActive();
  // vorher aktives Panel wieder nach vorn holen (z. B. das gerade benutzte Terminal)
  if (activeId) api.getPanel(activeId)?.api.setActive();
  if (recipe.maximize) api.getPanel(idOf(recipe.maximize))?.api.maximize();
}

// Pop-out-Fenster lassen sich beim Laden nicht automatisch öffnen (Popup-Sperre);
// sie werden deshalb nicht gespeichert.
function serialize(api: DockviewApi): DockLayout {
  const json = api.toJSON() as unknown as Record<string, unknown>;
  delete json.popoutGroups;
  return json as DockLayout;
}

export function applyTemplate(tpl: LayoutTemplate): void {
  if (!dock) return;
  restoring = true;
  const old = snapshotPanels(dock);
  try {
    const recipe = LayoutRecipe.safeParse(tpl.layout);
    if (recipe.success) applyRecipe(dock, recipe.data, old);
    else {
      dock.fromJSON(tpl.layout as never);
      retitleDefaults();
      const { activeId } = carryOver(dock, old);
      if (activeId) dock.getPanel(activeId)?.api.setActive();
    }
  } catch (err) {
    toast(t("Vorlage „{name}“ konnte nicht geladen werden: {fehler}", { name: tpl.name, fehler: (err as Error).message }), "error");
  } finally {
    restoring = false;
  }
  scheduleSave();
}

export function applyTemplateById(id: string): void {
  const tpl = getState().bundle?.layouts.find((l) => l.id === id);
  if (tpl) applyTemplate(tpl);
  else toast(t("Vorlage {id} nicht gefunden", { id }), "warn");
}

export function resetLayout(): void {
  applyTemplateById(defaultTemplateId(getState().bundle));
  toast(t("Layout zurückgesetzt"));
}

// Beim Start: letzter Zustand dieses Geräts oder die Standardvorlage.
export function restoreLayout(): void {
  if (!dock) return;
  const b = getState().bundle;
  const saved = b?.deviceDocs?.layout;
  if (getSetting<boolean>("layout.restoreLast") && saved) {
    const parsed = DockLayout.safeParse(saved);
    if (parsed.success) {
      restoring = true;
      try {
        dock.fromJSON(parsed.data as never);
        retitleDefaults();
        return;
      } catch (err) {
        toast(t("Gespeichertes Layout defekt ({fehler}), Standard wird geladen", { fehler: (err as Error).message }), "warn");
      } finally {
        restoring = false;
      }
    } else {
      toast(t("Gespeichertes Layout ist ungültig, Standard wird geladen"), "warn");
    }
  }
  applyTemplateById(defaultTemplateId(b));
}

export function scheduleSave(): void {
  if (restoring || !dock) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined;
    if (dock) void saveDeviceDoc("layout", serialize(dock), true);
  }, FIXED.layoutSaveDelayMs);
}

// Beim Verlassen oder Verstecken der Seite sofort speichern (statt erst nach der Verzögerung).
export function flushSave(): void {
  if (saveTimer === undefined || !dock) return;
  window.clearTimeout(saveTimer);
  saveTimer = undefined;
  const id = getState().bundle?.device?.id;
  if (!id) return;
  void fetch(`/api/devices/${encodeURIComponent(id)}/docs/layout`, {
    method: "PUT",
    keepalive: true,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data: serialize(dock) }),
  }).catch(() => {});
}

export async function saveAsTemplate(name: string, validity: "desktop" | "mobile"): Promise<void> {
  if (!dock) return;
  const b = getState().bundle;
  if (!b) return;
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "vorlage";
  let id = base;
  for (let n = 2; b.layouts.some((l) => l.id === id); n++) id = `${base}-${n}`;
  const template: LayoutTemplate = { id, name, validity, layout: serialize(dock) };
  if (await saveLayouts([...b.layouts, template])) toast(t("Vorlage „{name}“ gespeichert", { name }), "ok");
}

// Ersetzt eine Vorlage (mitgeliefert oder eigen) durch das aktuelle Layout.
export async function overwriteTemplate(id: string): Promise<boolean> {
  const b = getState().bundle;
  if (!dock || !b) return false;
  return saveLayouts(b.layouts.map((l) => (l.id === id ? { ...l, layout: serialize(dock!) } : l)));
}

function activeGroup(): DockviewGroupPanel | undefined {
  return dock?.activeGroup;
}

export function toggleMaximize(panel?: IDockviewPanel): void {
  const p = panel ?? dock?.activePanel;
  if (!p || !dock) return;
  if (dock.hasMaximizedGroup()) dock.exitMaximizedGroup();
  else p.api.maximize();
}

// Dockview kann nur Randgruppen einklappen. Für Gruppen im Raster wird die
// Gruppe auf ihre Kopfzeile verkleinert und beim zweiten Aufruf wiederhergestellt.
export function toggleCollapse(group?: DockviewGroupPanel): void {
  const g = group ?? activeGroup();
  if (!g || blockedByLock()) return;
  const prev = collapsedSizes.get(g.id);
  if (prev) {
    g.api.setSize({ width: prev.width, height: prev.height });
    collapsedSizes.delete(g.id);
    return;
  }
  collapsedSizes.set(g.id, { width: g.width, height: g.height });
  const header = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--tab-height"), 10) || 34;
  g.api.setSize({ height: header });
  if (g.height > header + 4) g.api.setSize({ width: 48 }); // nebeneinander angeordnet: schmal machen
}

export function isCollapsed(groupId: string): boolean {
  return collapsedSizes.has(groupId);
}

// Pop-out-Fenster sind eigene Seiten: Die Farben des Themes (CSS-Variablen und data-theme am <html> des
// Hauptfensters, gesetzt von applyTheme) gelten dort nicht, ohne Abgleich fällt es auf die dunklen Standardfarben
// zurück. Darum beim Öffnen übernehmen und bei jeder Änderung (Hell/Dunkel, Theme) nachziehen.
const popoutWindows = new Set<Window>();
let themeObserver: MutationObserver | null = null;
function copyTheme(win: Window): void {
  const from = document.documentElement;
  const to = win.document?.documentElement;
  if (!to) return;
  to.style.cssText = from.style.cssText;
  if (from.dataset.theme) to.dataset.theme = from.dataset.theme;
  else delete to.dataset.theme;
}
function watchPopoutTheme(win: Window): void {
  popoutWindows.add(win);
  // dockview meldet das Fenster vor dem Laden von popout.html; die Seite ersetzt dann das leere Dokument.
  // Darum sofort (falls schon geladen) und noch einmal beim Laden übernehmen, sonst erst bei der nächsten Änderung.
  copyTheme(win);
  win.addEventListener("load", () => copyTheme(win));
  themeObserver ??= new MutationObserver(() => {
    for (const w of popoutWindows) {
      if (w.closed) popoutWindows.delete(w);
      else copyTheme(w);
    }
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "data-theme"] });
}

export async function popout(group?: DockviewGroupPanel): Promise<void> {
  const g = group ?? activeGroup();
  if (!g || !dock || blockedByLock()) return;
  if (inDesktopApp()) {
    toast(t("In der Desktop-App gibt es keine eigenen Browserfenster. Stattdessen: Als Fenster in voller Höhe (Strg+Alt+F)."), "info");
    return;
  }
  const ok = await dock.addPopoutGroup(g, {
    popoutUrl: "/popout.html",
    onDidOpen: (e) => watchPopoutTheme(e.window),
    onWillClose: (e) => popoutWindows.delete(e.window),
  });
  if (!ok) toast(t("Pop-out-Fenster wurde blockiert. Popups für diese Seite erlauben."), "warn");
}

// ---------- Fenstermodus ----------
// Knopf in der Kopfzeile eines Bereichs bzw. Tastenkürzel (layout.toggleWindow):
// - Fenster über der Arbeitsfläche offen → als Tab zurück ins Layout (in den aktiven Bereich)
// - Panel aus WINDOW_PANELS im Layout → Tab schließen, als Fenster öffnen
// - anderes Panel im Layout → schwebendes Fenster in voller Höhe (dockview, behält Inhalt und Zustand)
// - Panel in einem schwebenden Fenster → zurück in den Bereich, aus dem es kam
// Panel-ID → Bereich im Layout vor dem Lösen. War das Panel allein im Bereich, verschwindet der Bereich beim
// Lösen; dann zählt die Lage neben einem anderen Bereich (Nachbar, Richtung, Größe), um ihn wieder aufzubauen.
// edge: Bereich lag über die ganze Länge am Rand der Arbeitsfläche (z. B. Explorer links über die volle Höhe)
type FloatOrigin = { group: string; neighbour?: string; edge?: boolean; direction?: "left" | "right" | "top" | "bottom"; width?: number; height?: number };
const floatedFrom = new Map<string, FloatOrigin>();

function originOf(group: DockviewGroupPanel): FloatOrigin {
  const origin: FloatOrigin = { group: group.id };
  if (!dock || group.panels.length > 1) return origin;
  const r = group.element.getBoundingClientRect();
  const grid = dock.groups.filter((g) => g.api.location.type === "grid").map((g) => g.element.getBoundingClientRect());
  if (grid.length > 1) {
    const all = {
      left: Math.min(...grid.map((b) => b.left)),
      right: Math.max(...grid.map((b) => b.right)),
      top: Math.min(...grid.map((b) => b.top)),
      bottom: Math.max(...grid.map((b) => b.bottom)),
    };
    const near = (a: number, b: number) => Math.abs(a - b) < 6;
    const fullH = near(r.top, all.top) && near(r.bottom, all.bottom);
    const fullW = near(r.left, all.left) && near(r.right, all.right);
    const edge: FloatOrigin["direction"] | undefined =
      fullH && near(r.left, all.left) ? "left" : fullH && near(r.right, all.right) ? "right" : fullW && near(r.top, all.top) ? "top" : fullW && near(r.bottom, all.bottom) ? "bottom" : undefined;
    if (edge) return { ...origin, edge: true, direction: edge, width: Math.round(r.width), height: Math.round(r.height) };
  }
  let best: { g: DockviewGroupPanel; d: number; dir: FloatOrigin["direction"] } | undefined;
  for (const g of dock.groups) {
    if (g === group || g.api.location.type !== "grid") continue;
    const o = g.element.getBoundingClientRect();
    // direkt angrenzend: gemeinsame Kante, Abstand der Mittelpunkte als Rangfolge
    const overlapY = Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top);
    const overlapX = Math.min(r.right, o.right) - Math.max(r.left, o.left);
    let dir: FloatOrigin["direction"] | undefined;
    if (overlapY > 0 && Math.abs(r.right - o.left) < 6) dir = "left";
    else if (overlapY > 0 && Math.abs(o.right - r.left) < 6) dir = "right";
    else if (overlapX > 0 && Math.abs(r.bottom - o.top) < 6) dir = "top";
    else if (overlapX > 0 && Math.abs(o.bottom - r.top) < 6) dir = "bottom";
    if (!dir) continue;
    const d = Math.hypot(r.left + r.width / 2 - (o.left + o.width / 2), r.top + r.height / 2 - (o.top + o.height / 2));
    if (!best || d < best.d) best = { g, d, dir };
  }
  if (best) Object.assign(origin, { neighbour: best.g.id, direction: best.dir, width: Math.round(r.width), height: Math.round(r.height) });
  return origin;
}

export function toggleWindowMode(panel?: IDockviewPanel): void {
  if (!dock) return;
  if (panelWindow.current() && !panel) {
    const p = panelWindow.params();
    const closed = panelWindow.close({ keepClosed: true })!;
    returnToTab(closed.type, closed.returnGroup, p);
    return;
  }
  const p = panel ?? dock.activePanel;
  if (!p) return;
  const type = p.api.component;
  if (p.group.api.location.type === "floating") return dockFloating(p.group);
  if (WINDOW_PANELS.has(type)) {
    const from = p.group.id;
    const params = p.params as Record<string, unknown> | undefined;
    p.api.close();
    panelWindow.open(type, from, params);
    return;
  }
  if (mobile) return toast(t("Am Handy gibt es keine schwebenden Fenster."), "warn");
  if (p.group.api.location.type !== "grid") return;
  // gesperrt: nur der aktive Tab wird geholt und sein Bereich bleibt (leer) im Raster stehen, damit sich keine
  // Größe ändert; das X des Fensters legt den Tab wieder dorthin zurück
  const keepArea = isLayoutLocked();
  floatedFrom.set(p.id, keepArea ? { group: p.group.id } : originOf(p.group));
  const box = { width: dock.width, height: dock.height };
  const width = Math.min(1100, Math.max(320, box.width - 32));
  const height = Math.max(200, box.height - 16);
  // der leere Bereich bleibt über closeEmptyGroups=false stehen (Workbench.tsx, solange gesperrt)
  dock.addFloatingGroup(p, { position: { top: 8, left: Math.max(0, Math.round((box.width - width) / 2)) }, width, height });
  p.api.setActive();
}

// alle Tabs eines schwebenden Fensters zurück ins Layout
export function dockFloating(group: DockviewGroupPanel): void {
  if (!dock) return;
  const panels = [...group.panels];
  const active = group.activePanel;
  const isGrid = (id?: string) => (id ? dock!.groups.find((g) => g.id === id && g.api.location.type === "grid") : undefined);
  // neu aufgebaute Bereiche: alter Bereich → neuer (weitere Tabs desselben Ursprungs kommen dazu)
  const rebuilt = new Map<string, DockviewGroupPanel>();
  for (const p of panels) {
    const from = floatedFrom.get(p.id);
    floatedFrom.delete(p.id);
    const same = (from && (isGrid(from.group) ?? rebuilt.get(from.group))) || undefined;
    const neighbour = isGrid(from?.neighbour);
    if (same) p.api.moveTo({ group: same, position: "center" });
    else if (from?.direction && (from.edge || neighbour)) {
      // Bereich an alter Stelle neu anlegen: am Rand der Arbeitsfläche bzw. neben dem Nachbarn
      if (from.edge) {
        const dir = from.direction === "top" ? "above" : from.direction === "bottom" ? "below" : from.direction;
        p.api.moveTo({ group: dock.addGroup({ direction: dir }), position: "center" });
      } else p.api.moveTo({ group: neighbour!, position: from.direction });
      const g = p.group;
      rebuilt.set(from.group, g);
      if (from.direction === "left" || from.direction === "right") from.width && g.api.setSize({ width: from.width });
      else from.height && g.api.setSize({ height: from.height });
    } else {
      const target = gridGroup();
      if (target) p.api.moveTo({ group: target, position: "center" });
      else p.api.moveTo({ position: "right" });
    }
  }
  // bei gesperrtem Layout (closeEmptyGroups aus) bliebe das leere schwebende Fenster sonst stehen
  if (group.panels.length === 0 && dock.groups.includes(group)) dock.removeGroup(group);
  active?.api.setActive();
}

// Fenster (z. B. Profile) als Tab zurück in den Bereich, aus dem es kam, sonst in den aktiven
function returnToTab(type: string, groupId: string | null, params?: Record<string, unknown>): void {
  if (!dock) return;
  const from = groupId ? dock.groups.find((g) => g.id === groupId && g.api.location.type === "grid") : undefined;
  const g = from ?? gridGroup();
  openPanel(type, params ?? panelWindow.lastParams(type), g ? { groupId: g.id } : {});
}
panelWindow.onReturn = returnToTab;

// ein Bereich im Layout (nicht schwebend, nicht ausgelöst): bevorzugt der aktive
function gridGroup(): DockviewGroupPanel | undefined {
  if (!dock) return undefined;
  const a = dock.activeGroup;
  if (a && a.api.location.type === "grid") return a;
  return dock.groups.find((g) => g.api.location.type === "grid");
}

export function closeActivePanel(): void {
  closePanelKeepArea(dock?.activePanel);
}

export function focusNext(): void {
  dock?.activateNext();
}

export function focusPrevious(): void {
  dock?.activatePrevious();
}

export function currentLayoutJSON(): DockLayout | null {
  return dock ? serialize(dock) : null;
}

export function loadLayoutJSON(data: unknown): boolean {
  if (!dock) return false;
  const parsed = DockLayout.safeParse(data);
  if (!parsed.success) {
    toast(t("Ungültiges Layout"), "error");
    return false;
  }
  try {
    dock.fromJSON(parsed.data as never);
    retitleDefaults();
    scheduleSave();
    return true;
  } catch (err) {
    toast(t("Layout nicht ladbar: {fehler}", { fehler: (err as Error).message }), "error");
    return false;
  }
}

// Bereichsleiste dieses Geräts auf die mitgelieferte zurücksetzen (mit Rückfrage). Löscht die eigene Leiste,
// damit später geänderte Standards automatisch gelten.
export async function resetActivityBar(): Promise<void> {
  const ok = await confirmDialog({
    title: t("Standardleiste wiederherstellen?"),
    text: t("Die Bereichsleiste dieses Geräts wird durch die mitgelieferte ersetzt (mit den Untermenüs Arbeiten, KI, Server und Layouts). Eigene Untermenüs und die Reihenfolge gehen verloren."),
    confirmLabel: t("Wiederherstellen"),
    danger: true,
  });
  if (ok && (await saveDeviceDoc("activity-bar", null))) toast(t("Bereichsleiste auf Standard zurückgesetzt"));
}
