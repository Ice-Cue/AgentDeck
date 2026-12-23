// Zentraler Zustand der Oberfläche: Konfigurationsdaten vom Server, Gerät,
// flüchtiger UI-Zustand. Ein einfacher Store mit useSyncExternalStore.
import { useSyncExternalStore } from "react";
import type { SystemInfo } from "../../../shared/src/api.ts";
import { ActivityBar, type ActivityItem, HeaderBar, Keymap, type LayoutTemplate, type Theme } from "../../../shared/src/docs.ts";
import { PANELS, PANELS_BY_ID } from "../../../shared/src/panels.ts";
import {
  type ResolvedSetting,
  resolveSetting,
  type SettingLevel,
  type SettingValue,
  type SettingValues,
} from "../../../shared/src/settings.ts";
import defaults from "../../../shared/defaults/ui.json";
import { ApiRequestError, api, type DeviceDoc, type StateBundle } from "../api.ts";
import type { LiveStatus } from "../live.ts";
import { applyLang } from "../lang.ts";
import { t } from "../../../shared/src/i18n.ts";

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "ok" | "warn" | "error";
}

export interface AppState {
  bundle: StateBundle | null;
  deviceId: string | null;
  loadError: string | null;
  system: SystemInfo | null;
  live: { status: LiveStatus; detail?: string };
  paletteOpen: boolean;
  activityBarVisible: boolean;
  toasts: Toast[];
}

const DEVICE_KEY = "agentdeck.device";
const cacheKey = (id: string) => `agentdeck.state.${id}`;

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function storageSet(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* privates Fenster o. Ä.: ohne lokalen Zwischenstand weiter */
  }
}

let state: AppState = {
  bundle: null,
  deviceId: storageGet(DEVICE_KEY),
  loadError: null,
  system: null,
  live: { status: "verbinde" },
  paletteOpen: false,
  activityBarVisible: true,
  toasts: [],
};
const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)): void {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  // Sprache geändert (hier, auf einem anderen Gerät global oder beim ersten Laden): neu laden, und zwar
  // bevor gezeichnet wird – sonst stolpern Panels über Anfragen, die das Neuladen abbricht
  if (p.bundle && applyLang(resolveSetting("ui.language", settingLayers()).value)) return;
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useAppState<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

// ---------- Meldungen ----------
let toastId = 0;
export function toast(text: string, kind: Toast["kind"] = "info"): void {
  const id = ++toastId;
  setState((s) => ({ toasts: [...s.toasts, { id, text, kind }] }));
  window.setTimeout(() => setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), kind === "error" ? 8000 : 4000);
}

function errorText(err: unknown): string {
  return err instanceof ApiRequestError || err instanceof Error ? err.message : t("Unbekannter Fehler");
}

// ---------- Laden ----------
function updateBundle(fn: (b: StateBundle) => StateBundle): void {
  const b = state.bundle;
  if (!b) return;
  const next = fn(b);
  setState({ bundle: next });
  if (state.deviceId) storageSet(cacheKey(state.deviceId), JSON.stringify(next));
}

export async function loadState(): Promise<void> {
  const id = state.deviceId;
  // Lokaler Zwischenstand für schnellen Start, danach der Stand vom Server
  if (id && !state.bundle) {
    const cached = storageGet(cacheKey(id));
    if (cached) {
      try {
        setState({ bundle: JSON.parse(cached) as StateBundle });
      } catch {
        storageSet(cacheKey(id), null);
      }
    }
  }
  try {
    const bundle = await api.state(id);
    if (id && !bundle.device) {
      // Gerät wurde auf dem Server gelöscht
      storageSet(DEVICE_KEY, null);
      storageSet(cacheKey(id), null);
      setState({ deviceId: null });
    }
    setState({ bundle, loadError: null });
    if (bundle.device) storageSet(cacheKey(bundle.device.id), JSON.stringify(bundle));
  } catch (err) {
    setState({ loadError: errorText(err) });
  }
}

export async function chooseDevice(id: string): Promise<void> {
  storageSet(DEVICE_KEY, id);
  setState({ deviceId: id, bundle: null });
  await loadState();
}

export async function createDevice(name: string, kind: "desktop" | "mobile"): Promise<void> {
  const device = await api.createDevice(name, kind);
  await chooseDevice(device.id);
}

export function guessDeviceKind(): "desktop" | "mobile" {
  return window.matchMedia("(pointer: coarse)").matches && window.innerWidth < 900 ? "mobile" : "desktop";
}

// ---------- Einstellungen ----------
export function settingLayers(s: AppState = state): Partial<Record<SettingLevel, SettingValues>> {
  return { global: s.bundle?.settings.global ?? {}, device: s.bundle?.settings.device ?? {} };
}

export function getSetting<T extends SettingValue>(key: string): T {
  return resolveSetting(key, settingLayers()).value as T;
}

export function useSetting<T extends SettingValue>(key: string): T {
  return useAppState((s) => resolveSetting(key, settingLayers(s)).value as T);
}

export function useResolvedSetting(key: string): ResolvedSetting {
  const layers = useAppState((s) => s.bundle?.settings);
  return resolveSetting(key, { global: layers?.global ?? {}, device: layers?.device ?? {} });
}

// value undefined = Wert auf dieser Ebene entfernen
export async function updateSettings(level: "global" | "device", changes: Record<string, SettingValue | undefined>): Promise<boolean> {
  const b = state.bundle;
  if (!b) return false;
  // nur die Änderungen schicken: Der Server führt sie mit seinem Stand zusammen (andere Geräte, andere Tabs)
  const set: SettingValues = {};
  const unset: string[] = [];
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined) unset.push(k);
    else set[k] = v;
  }
  try {
    if (level === "global") {
      const r = await api.patchGlobalSettings(set, unset);
      updateBundle((bb) => ({ ...bb, settings: { ...bb.settings, global: r.values } }));
    } else {
      if (!b.device) throw new Error(t("Kein Gerät gewählt"));
      const r = await api.patchDeviceSettings(b.device.id, set, unset);
      updateBundle((bb) => ({ ...bb, settings: { ...bb.settings, device: r.values } }));
    }
    return true;
  } catch (err) {
    toast(t("Speichern fehlgeschlagen: {fehler}", { fehler: errorText(err) }), "error");
    return false;
  }
}

// ---------- Dokumente pro Gerät ----------
const DOC_FIELD = { layout: "layout", "activity-bar": "activityBar", header: "header", keymap: "keymap" } as const;

export async function saveDeviceDoc(doc: DeviceDoc, data: unknown, quiet = false): Promise<boolean> {
  const b = state.bundle;
  if (!b?.device) return false;
  const field = DOC_FIELD[doc];
  updateBundle((bb) => ({
    ...bb,
    deviceDocs: { layout: null, activityBar: null, header: null, keymap: null, ...bb.deviceDocs, [field]: data },
  }));
  try {
    await api.putDeviceDoc(b.device.id, doc, data);
    return true;
  } catch (err) {
    if (!quiet) toast(t("Speichern fehlgeschlagen: {fehler}", { fehler: errorText(err) }), "error");
    return false;
  }
}

// ---------- Vorlagen und Themes ----------
// Speichert die vollständige Liste (mitgelieferte und eigene); der Server merkt sich nur Abweichungen.
export async function saveLayouts(templates: LayoutTemplate[]): Promise<boolean> {
  try {
    await api.putLayouts(templates);
    const fresh = await api.state(state.deviceId);
    updateBundle((b) => ({ ...b, layouts: fresh.layouts }));
    return true;
  } catch (err) {
    toast(t("Vorlagen nicht gespeichert: {fehler}", { fehler: errorText(err) }), "error");
    return false;
  }
}

export async function saveLayoutDefaults(defs: { desktop?: string; mobile?: string }): Promise<void> {
  try {
    await api.putLayoutDefaults(defs);
    updateBundle((b) => ({ ...b, layoutDefaults: defs }));
  } catch (err) {
    toast(t("Nicht gespeichert: {fehler}", { fehler: errorText(err) }), "error");
  }
}

export async function saveThemes(themes: Theme[]): Promise<boolean> {
  try {
    await api.putThemes(themes.filter((th) => !th.builtin));
    updateBundle((b) => ({ ...b, themes: [...b.themes.filter((th) => th.builtin), ...themes.filter((th) => !th.builtin)] }));
    return true;
  } catch (err) {
    toast(t("Theme nicht gespeichert: {fehler}", { fehler: errorText(err) }), "error");
    return false;
  }
}

// ---------- Wirksame Werte mit Standardvorgaben ----------
const DEFAULT_ACTIVITY = ActivityBar.parse(defaults.activityBar);
const DEFAULT_HEADER = HeaderBar.parse(defaults.header);

// Gespeicherte Leiste + neue Panels (ausgeblendet), ohne Verweise auf Gelöschtes.
// Panels mit festem Knopf in der Kopfzeile (stehen nicht in der Bereichsleiste)
export const HEADER_PANELS = new Set(["search"]);

export function effectiveActivityBar(b: StateBundle | null): ActivityItem[] {
  const saved = b?.deviceDocs?.activityBar?.items ?? DEFAULT_ACTIVITY.items;
  const layoutIds = new Set((b?.layouts ?? []).map((l) => l.id));
  const groupIds = new Set(saved.filter((i) => i.kind === "group").map((i) => i.ref));
  const items: ActivityItem[] = saved
    .filter(
      (i) =>
        (i.kind === "panel" && PANELS_BY_ID.has(i.ref) && !HEADER_PANELS.has(i.ref)) ||
        (i.kind === "layout" && layoutIds.has(i.ref)) ||
        i.kind === "action" ||
        i.kind === "group",
    )
    // Untermenüs sind nicht verschachtelt; Verweise auf gelöschte Untermenüs fallen weg
    .map((i) => {
      if (i.group && (i.kind === "group" || !groupIds.has(i.group))) {
        const { group: _g, ...rest } = i;
        return rest;
      }
      return i;
    });
  // Einträge aus der Standardleiste, die in der gespeicherten fehlen (z. B. nach einem Update),
  // mit ihrer Standard-Sichtbarkeit an passender Stelle ergänzen
  // (Standard-Untermenüs selbst nicht: eigene Leisten behalten ihre eigene Ordnung). Gehört der Eintrag im
  // Standard zu einem Untermenü, das es in der gespeicherten Leiste gibt, kommt er dorthin, sonst nach oben.
  DEFAULT_ACTIVITY.items.forEach((d, idx) => {
    if (d.kind === "panel" && HEADER_PANELS.has(d.ref)) return;
    if (d.kind === "group") return;
    if (items.some((i) => i.kind === d.kind && i.ref === d.ref)) return;
    const { group, ...plain } = d;
    if (group && groupIds.has(group)) {
      const members = items.filter((i) => i.group === group || (i.kind === "group" && i.ref === group));
      items.splice(items.indexOf(members[members.length - 1]!) + 1, 0, { ...plain, group });
      return;
    }
    items.splice(Math.min(idx, items.length), 0, { ...plain });
  });
  for (const p of PANELS) {
    if (HEADER_PANELS.has(p.id)) continue;
    if (!items.some((i) => i.kind === "panel" && i.ref === p.id)) items.push({ kind: "panel", ref: p.id, visible: false });
  }
  // Eigene Vorlagen erscheinen automatisch als Schnellknopf (vor der Befehlspalette),
  // sofern sie zum Gerätetyp passen. Mitgelieferte, noch nicht aufgeführte bleiben ausgeblendet.
  const kind = deviceKind(b);
  for (const l of b?.layouts ?? []) {
    if (items.some((i) => i.kind === "layout" && i.ref === l.id)) continue;
    const item: ActivityItem = { kind: "layout", ref: l.id, visible: !l.builtin && l.validity === kind };
    const lastLayout = items.map((i) => i.kind).lastIndexOf("layout");
    if (item.visible && lastLayout >= 0) items.splice(lastLayout + 1, 0, item);
    else items.push(item);
  }
  return items;
}

// ---------- Basic / Expert ----------
export function isExpert(s: AppState = state): boolean {
  return resolveSetting("ui.mode", settingLayers(s)).value === "expert";
}

export function useExpert(): boolean {
  return useAppState((s) => isExpert(s));
}

export function setUiMode(mode: "basic" | "expert"): void {
  void updateSettings("device", { "ui.mode": mode });
}

// Nur im Modus „Expert“ sichtbare Einträge der Bereichsleiste: Expert-Panels, Layout-Vorlagen, Befehlspalette
export function activityItemExpert(i: ActivityItem): boolean {
  if (i.kind === "panel") return PANELS_BY_ID.get(i.ref)?.expert === true;
  if (i.kind === "layout") return true;
  if (i.kind === "action") return i.ref === "palette.open";
  return false;
}

// Was die Leiste tatsächlich zeigt: sichtbare Einträge, in Basic ohne Expert-Einträge, ohne leere Untermenüs.
// Einstellungen bleiben immer erreichbar.
export function shownActivityBar(items: ActivityItem[], expert: boolean): ActivityItem[] {
  const keep = (i: ActivityItem) =>
    i.visible && (expert || !activityItemExpert(i) || (i.kind === "panel" && i.ref === "settings"));
  const kept = items.filter((i) => i.kind === "group" || keep(i));
  const groups = new Set(kept.filter((i) => i.kind === "group" && i.visible).map((i) => i.ref));
  const filled = new Set(kept.filter((i) => i.group && groups.has(i.group)).map((i) => i.group));
  const out = kept.filter((i) => (i.kind === "group" ? i.visible && filled.has(i.ref) : !i.group || groups.has(i.group)));
  // Einstellungen in einem ausgeblendeten Untermenü oder ganz ausgeblendet → oben anhängen
  if (!out.some((i) => i.kind === "panel" && i.ref === "settings")) out.push({ kind: "panel", ref: "settings", visible: true });
  return out;
}

export function effectiveHeader(b: StateBundle | null) {
  const saved = b?.deviceDocs?.header?.items;
  if (!saved) return DEFAULT_HEADER.items;
  // Anzeigen, die nach dem Speichern dazugekommen sind (Update), mit ihrer Standard-Sichtbarkeit ergänzen
  return [...saved, ...DEFAULT_HEADER.items.filter((d) => !saved.some((i) => i.id === d.id))];
}

export function keymapOverrides(b: StateBundle | null): Record<string, string[]> {
  const parsed = Keymap.safeParse(b?.deviceDocs?.keymap);
  return parsed.success ? parsed.data.bindings : {};
}

export function deviceKind(b: StateBundle | null): "desktop" | "mobile" {
  return b?.device?.kind ?? guessDeviceKind();
}

export function defaultTemplateId(b: StateBundle | null): string {
  const kind = deviceKind(b);
  return b?.layoutDefaults[kind] ?? (defaults.layoutDefaults as Record<string, string>)[kind] ?? "arbeitsbereich";
}

export function currentTheme(b: StateBundle | null, themeId: string): Theme | undefined {
  const themes = b?.themes ?? [];
  return themes.find((th) => th.id === themeId) ?? themes.find((th) => th.id === "dark") ?? themes[0];
}
