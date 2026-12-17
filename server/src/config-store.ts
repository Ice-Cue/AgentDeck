// Speicher für Einstellungen, Layouts, Themes, Keymaps und Geräte in
// <daten>/config/. Alles wird beim Lesen gegen das Schema geprüft; ungültige
// Teile fallen auf Standardwerte zurück und werden als Warnung gemeldet.
import { isLang, type Lang, t } from "../../shared/src/i18n.ts";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { z } from "zod";
import builtinLayouts from "../../shared/defaults/layouts.json" with { type: "json" };
import builtinThemes from "../../shared/defaults/themes.json" with { type: "json" };
import {
  ActivityBar,
  type Device,
  DeviceKind,
  DeviceList,
  DockLayout,
  ExportBundle,
  HeaderBar,
  Keymap,
  LayoutDefaults,
  LayoutTemplate,
  LayoutTemplateList,
  Theme,
  ThemeList,
} from "../../shared/src/docs.ts";
import { sanitizeSettings, type SettingValues } from "../../shared/src/settings.ts";
import { parseWithFallback } from "../../shared/src/validate.ts";

export const DEVICE_DOCS = {
  layout: { file: "layout.json", schema: DockLayout },
  "activity-bar": { file: "activity-bar.json", schema: ActivityBar },
  header: { file: "header.json", schema: HeaderBar },
  keymap: { file: "keymap.json", schema: Keymap },
} as const;
export type DeviceDocKind = keyof typeof DEVICE_DOCS;

const BUILTIN_LAYOUTS = LayoutTemplateList.parse(builtinLayouts);
const BUILTIN_THEMES = ThemeList.parse(builtinThemes);

export class ValidationError extends Error {}

// Beim Speichern wird nichts ersetzt, sondern abgelehnt: Hinweis anpassen.
// (Die Warnungen kommen übersetzt aus shared/src/settings.ts; die englischen Endungen sind mit abgedeckt.)
const rejected = (warnings: string[]) =>
  t("Nicht gespeichert: {liste}", {
    liste: warnings
      .map((w) => w.replace(/, (Standardwert wird verwendet|[^,]*default[^,]*)$/i, "").replace(/ (wird ignoriert|(is|will be) ignored)$/, ""))
      .join("; "),
  });

function describe(err: z.ZodError): string {
  return err.issues
    .slice(0, 5)
    .map((i) => `${i.path.join(".") || t("(gesamt)")}: ${i.message}`)
    .join("; ");
}

export class ConfigStore {
  private readonly dir: string;

  constructor(dataDir: string) {
    this.dir = join(dataDir, "config");
    mkdirSync(join(this.dir, "devices"), { recursive: true, mode: 0o700 });
  }

  // Globale Sprache für t() ohne Anfrage. Liest den Rohwert OHNE sanitizeSettings: dessen Warnungen rufen
  // selbst t() auf, über getGlobalSettings() entstünde sonst eine endlose Rekursion. Zwischengespeichert
  // nach Änderungszeit der Datei, weil t() oft aufgerufen wird.
  private langCache: { mtime: number; lang: Lang } | null = null;
  getGlobalLanguage(): Lang {
    let mtime = -1;
    try {
      mtime = statSync(join(this.dir, "settings.json")).mtimeMs;
    } catch {
      return "de";
    }
    if (this.langCache?.mtime === mtime) return this.langCache.lang;
    const raw = this.readRaw("settings.json");
    const v = raw && typeof raw === "object" ? (raw as Record<string, unknown>)["ui.language"] : undefined;
    const lang: Lang = isLang(v) ? v : "de";
    this.langCache = { mtime, lang };
    return lang;
  }

  // ---------- Dateizugriff ----------
  private readRaw(rel: string): unknown {
    try {
      return JSON.parse(readFileSync(join(this.dir, rel), "utf8"));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      return { __unreadable: (err as Error).message };
    }
  }

  private writeRaw(rel: string, data: unknown): void {
    const file = join(this.dir, rel);
    mkdirSync(join(file, ".."), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
    renameSync(tmp, file);
  }

  private readDoc<S extends z.ZodType>(rel: string, schema: S, fallback: z.output<S>, warnings: string[]): z.output<S> {
    const raw = this.readRaw(rel);
    if (raw === undefined) return fallback;
    if (typeof raw === "object" && raw !== null && "__unreadable" in raw) {
      warnings.push(t("{datei}: nicht lesbar, Standardwerte werden verwendet", { datei: rel }));
      return fallback;
    }
    const strict = schema.safeParse(raw);
    if (strict.success) return strict.data;
    try {
      const r = parseWithFallback(schema, raw, rel);
      warnings.push(...r.warnings);
      return r.value;
    } catch {
      warnings.push(t("{datei}: ungültig ({fehler}), Standardwerte werden verwendet", { datei: rel, fehler: describe(strict.error) }));
      return fallback;
    }
  }

  private static deviceDir(id: string): string {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) throw new ValidationError(t("Ungültige Geräte-ID"));
    return `devices/${id}`;
  }

  // ---------- Geräte ----------
  listDevices(warnings: string[] = []): Device[] {
    return this.readDoc("devices.json", DeviceList, [], warnings);
  }

  getDevice(id: string): Device | undefined {
    return this.listDevices().find((d) => d.id === id);
  }

  createDevice(name: string, kind: string): Device {
    const k = DeviceKind.safeParse(kind);
    if (!k.success) throw new ValidationError(t("Gerätetyp muss desktop oder mobile sein"));
    const now = Date.now();
    const device: Device = { id: `geraet-${randomBytes(5).toString("hex")}`, name: name.trim(), kind: k.data, createdAt: now, lastSeen: now };
    const list = [...this.listDevices(), device];
    const parsed = DeviceList.safeParse(list);
    if (!parsed.success) throw new ValidationError(describe(parsed.error));
    this.writeRaw("devices.json", parsed.data);
    return device;
  }

  updateDevice(id: string, patch: { name?: string; kind?: string }): Device {
    const list = this.listDevices();
    const device = list.find((d) => d.id === id);
    if (!device) throw new ValidationError(t("Gerät nicht gefunden"));
    if (patch.name !== undefined) device.name = patch.name.trim();
    if (patch.kind !== undefined) device.kind = DeviceKind.parse(patch.kind);
    const parsed = DeviceList.safeParse(list);
    if (!parsed.success) throw new ValidationError(describe(parsed.error));
    this.writeRaw("devices.json", parsed.data);
    return device;
  }

  touchDevice(id: string): void {
    const list = this.listDevices();
    const device = list.find((d) => d.id === id);
    if (!device || Date.now() - device.lastSeen < 10 * 60_000) return;
    device.lastSeen = Date.now();
    this.writeRaw("devices.json", list);
  }

  deleteDevice(id: string): void {
    const dir = ConfigStore.deviceDir(id);
    this.writeRaw(
      "devices.json",
      this.listDevices().filter((d) => d.id !== id),
    );
    rmSync(join(this.dir, dir), { recursive: true, force: true });
  }

  // ---------- Einstellungen ----------
  // Einmalig (0.3.6-beta.12): Geräte, die es vor dem Schalter Basic/Expert schon gab, bleiben im Modus
  // „Expert“ (so sehen sie alles wie bisher). Neue Geräte starten mit dem Standard „Basic“.
  // Merkdatei ui-mode.migrated, damit ein später auf Basic gestelltes Gerät nicht wieder umspringt.
  migrateUiMode(): number {
    const marker = join(this.dir, "ui-mode.migrated");
    if (existsSync(marker)) return 0;
    let changed = 0;
    for (const d of this.listDevices()) {
      const rel = `${ConfigStore.deviceDir(d.id)}/settings.json`;
      const raw = this.readRaw(rel);
      if (raw !== undefined && (typeof raw !== "object" || raw === null || Array.isArray(raw) || "__unreadable" in raw)) continue;
      const values = (raw ?? {}) as Record<string, unknown>;
      if (values["ui.mode"] !== undefined) continue;
      this.writeRaw(rel, { ...values, "ui.mode": "expert" });
      changed++;
    }
    writeFileSync(marker, `${new Date().toISOString()}\n`, { mode: 0o600 });
    return changed;
  }

  getGlobalSettings(warnings: string[] = []): SettingValues {
    const r = sanitizeSettings(this.readRaw("settings.json"), "global", "settings.json");
    warnings.push(...r.warnings);
    return r.values;
  }

  setGlobalSettings(values: unknown): SettingValues {
    const r = sanitizeSettings(values, "global", t("Einstellungen"));
    if (r.warnings.length) throw new ValidationError(rejected(r.warnings));
    this.writeRaw("settings.json", r.values);
    return r.values;
  }

  getDeviceSettings(id: string, warnings: string[] = []): SettingValues {
    const rel = `${ConfigStore.deviceDir(id)}/settings.json`;
    const r = sanitizeSettings(this.readRaw(rel), "device", rel);
    warnings.push(...r.warnings);
    return r.values;
  }

  setDeviceSettings(id: string, values: unknown): SettingValues {
    this.requireDevice(id);
    const r = sanitizeSettings(values, "device", t("Geräte-Einstellungen"));
    if (r.warnings.length) throw new ValidationError(rejected(r.warnings));
    this.writeRaw(`${ConfigStore.deviceDir(id)}/settings.json`, r.values);
    return r.values;
  }

  // ---------- Dokumente pro Gerät ----------
  getDeviceDoc(id: string, kind: DeviceDocKind, warnings: string[] = []): unknown {
    const doc = DEVICE_DOCS[kind];
    return this.readDoc(`${ConfigStore.deviceDir(id)}/${doc.file}`, doc.schema as z.ZodType, null, warnings);
  }

  setDeviceDoc(id: string, kind: DeviceDocKind, data: unknown): void {
    this.requireDevice(id);
    const rel = `${ConfigStore.deviceDir(id)}/${DEVICE_DOCS[kind].file}`;
    if (data === null) {
      rmSync(join(this.dir, rel), { force: true });
      return;
    }
    const parsed = (DEVICE_DOCS[kind].schema as z.ZodType).safeParse(data);
    if (!parsed.success) throw new ValidationError(describe(parsed.error));
    this.writeRaw(rel, parsed.data);
  }

  private requireDevice(id: string): void {
    if (!this.getDevice(id)) throw new ValidationError(t("Gerät nicht gefunden"));
  }

  // ---------- Layout-Vorlagen ----------
  // Mitgelieferte Vorlagen lassen sich anpassen: die Anpassung wird unter derselben ID
  // gespeichert und ersetzt die Vorlage, bis man sie wieder entfernt ("Original wiederherstellen").
  getLayouts(warnings: string[] = []): LayoutTemplate[] {
    const stored = this.readDoc("layouts.json", LayoutTemplateList, [], warnings);
    const byId = new Map(stored.map((t) => [t.id, t]));
    const builtins = BUILTIN_LAYOUTS.map((b) => {
      const o = byId.get(b.id);
      return o ? { ...o, builtin: true, modified: true } : b;
    });
    const own = stored.filter((t) => !BUILTIN_LAYOUTS.some((b) => b.id === t.id)).map((t) => ({ ...t, builtin: false, modified: false }));
    return [...builtins, ...own];
  }

  setLayouts(templates: unknown): void {
    const parsed = LayoutTemplateList.safeParse(templates);
    if (!parsed.success) throw new ValidationError(describe(parsed.error));
    const strip = ({ builtin: _b, modified: _m, ...t }: LayoutTemplate) => t;
    const toStore = parsed.data
      .filter((t) => {
        const original = BUILTIN_LAYOUTS.find((b) => b.id === t.id);
        if (!original) return true;
        // Nur speichern, wenn sich die mitgelieferte Vorlage wirklich unterscheidet
        return JSON.stringify(strip(t)) !== JSON.stringify(strip(original));
      })
      .map(strip);
    this.writeRaw("layouts.json", toStore);
  }

  getLayoutDefaults(warnings: string[] = []): z.infer<typeof LayoutDefaults> {
    return this.readDoc("layout-defaults.json", LayoutDefaults, {}, warnings);
  }

  setLayoutDefaults(data: unknown): void {
    const parsed = LayoutDefaults.safeParse(data);
    if (!parsed.success) throw new ValidationError(describe(parsed.error));
    this.writeRaw("layout-defaults.json", parsed.data);
  }

  // ---------- Themes ----------
  getThemes(warnings: string[] = []): Theme[] {
    const user = this.readDoc("themes.json", ThemeList, [], warnings).filter(
      (t) => !BUILTIN_THEMES.some((b) => b.id === t.id),
    );
    return [...BUILTIN_THEMES, ...user.map((t) => ({ ...t, builtin: false }))];
  }

  setThemes(themes: unknown): void {
    const parsed = ThemeList.safeParse(themes);
    if (!parsed.success) throw new ValidationError(describe(parsed.error));
    const user = parsed.data.filter((t) => !t.builtin);
    for (const theme of user) {
      if (BUILTIN_THEMES.some((b) => b.id === theme.id)) throw new ValidationError(t("Theme {id} ist mitgeliefert", { id: theme.id }));
    }
    this.writeRaw("themes.json", user.map((t) => ({ ...t, builtin: false })));
  }

  // ---------- Gesamtzustand für den Browser ----------
  bundle(deviceId: string | undefined) {
    const warnings: string[] = [];
    const devices = this.listDevices(warnings);
    const device = deviceId ? devices.find((d) => d.id === deviceId) ?? null : null;
    if (device) this.touchDevice(device.id);
    return {
      devices,
      device,
      settings: {
        global: this.getGlobalSettings(warnings),
        device: device ? this.getDeviceSettings(device.id, warnings) : {},
      },
      layouts: this.getLayouts(warnings),
      layoutDefaults: this.getLayoutDefaults(warnings),
      themes: this.getThemes(warnings),
      deviceDocs: device
        ? {
            layout: this.getDeviceDoc(device.id, "layout", warnings),
            activityBar: this.getDeviceDoc(device.id, "activity-bar", warnings),
            header: this.getDeviceDoc(device.id, "header", warnings),
            keymap: this.getDeviceDoc(device.id, "keymap", warnings),
          }
        : null,
      warnings,
    };
  }

  // ---------- Export / Import (ohne Geheimnisse) ----------
  exportAll(): ExportBundle {
    return {
      format: "agentdeck-export",
      version: 1,
      exportedAt: Date.now(),
      settings: this.getGlobalSettings(),
      layouts: this.getLayouts().filter((t) => !t.builtin || t.modified),
      layoutDefaults: this.getLayoutDefaults(),
      themes: this.getThemes().filter((t) => !t.builtin),
      devices: this.listDevices().map((device) => ({
        device,
        settings: this.getDeviceSettings(device.id),
        layout: this.getDeviceDoc(device.id, "layout"),
        activityBar: this.getDeviceDoc(device.id, "activity-bar"),
        header: this.getDeviceDoc(device.id, "header"),
        keymap: this.getDeviceDoc(device.id, "keymap"),
      })),
    };
  }

  // Ersetzt alle Konfigurationsdaten. Ungültige Teile werden übersprungen und gemeldet.
  importAll(raw: unknown): string[] {
    const parsed = ExportBundle.safeParse(raw);
    if (!parsed.success) throw new ValidationError(t("Keine gültige AgentDeck-Exportdatei: {fehler}", { fehler: describe(parsed.error) }));
    const b = parsed.data;
    // Geräteliste vorab prüfen, bevor irgendetwas überschrieben wird: devices.json erlaubt höchstens 100
    // und keine doppelten IDs – sonst ließe sich die Datei danach nicht mehr lesen und alle Geräte wären weg
    const ids = b.devices.map((e) => (e.device as { id?: unknown } | null)?.id);
    if (b.devices.length > 100) throw new ValidationError(t("Die Exportdatei enthält mehr als 100 Geräte."));
    if (new Set(ids).size !== ids.length) throw new ValidationError(t("Die Exportdatei enthält ein Gerät doppelt."));
    const warnings: string[] = [];
    const tryDo = (label: string, fn: () => void) => {
      try {
        fn();
      } catch (err) {
        warnings.push(t("{bereich}: {fehler} (übersprungen)", { bereich: label, fehler: (err as Error).message }));
      }
    };

    const s = sanitizeSettings(b.settings, "global", t("Einstellungen"));
    warnings.push(...s.warnings);
    this.writeRaw("settings.json", s.values);
    tryDo(t("Layout-Vorlagen"), () => this.setLayouts(b.layouts));
    tryDo(t("Standard-Vorlagen"), () => this.setLayoutDefaults(b.layoutDefaults));
    tryDo(t("Themes"), () => this.setThemes(b.themes));

    const devices: Device[] = [];
    for (const entry of b.devices) {
      const d = DeviceList.element.safeParse(entry.device);
      if (!d.success) {
        warnings.push(t("Ein Gerät ist ungültig und wurde übersprungen"));
        continue;
      }
      devices.push(d.data);
    }
    // Alte Gerätedaten entfernen, dann neu schreiben
    for (const old of this.listDevices()) rmSync(join(this.dir, ConfigStore.deviceDir(old.id)), { recursive: true, force: true });
    this.writeRaw("devices.json", devices);
    for (const entry of b.devices) {
      const d = DeviceList.element.safeParse(entry.device);
      if (!d.success) continue;
      const id = d.data.id;
      const ds = sanitizeSettings(entry.settings, "device", t("{geraet}: Einstellungen", { geraet: d.data.name }));
      warnings.push(...ds.warnings);
      this.writeRaw(`${ConfigStore.deviceDir(id)}/settings.json`, ds.values);
      const docs: [DeviceDocKind, unknown][] = [
        ["layout", entry.layout],
        ["activity-bar", entry.activityBar],
        ["header", entry.header],
        ["keymap", entry.keymap],
      ];
      for (const [kind, data] of docs) {
        if (data === null || data === undefined) continue;
        tryDo(`${d.data.name}: ${kind}`, () => this.setDeviceDoc(id, kind, data));
      }
    }
    return warnings;
  }
}
