// Schemas aller gespeicherten Konfigurations-Dokumente (Layouts, Bereichsleiste,
// Kopfzeile, Keymap, Themes, Geräte). Alles reine Daten: Pfade, URLs oder Befehle
// darin werden nie ausgeführt.
import { z } from "zod";
import { t } from "./i18n.ts";
import { PANEL_IDS } from "./panels.ts";

const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, { error: () => t("nur a-z, 0-9 und -") });
const name = z.string().trim().min(1).max(60);
export const shortcut = z.string().regex(/^((Ctrl|Alt|Shift|Meta)\+)*[A-Za-z0-9]+$/, { error: () => t("Tastenkürzel wie Ctrl+Shift+P") });
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, { error: () => t("Farbe wie #1a2b3c") });
// Schriftliste ohne Zeichen, mit denen man aus einer CSS-Eigenschaft ausbrechen könnte
const fontList = z.string().max(300).regex(/^[A-Za-z0-9 ,"'_-]+$/, { error: () => t("Schriftliste wie \"Inter\", sans-serif") });

// ---------- Geräte ----------
export const DeviceKind = z.enum(["desktop", "mobile"]);
export const Device = z.strictObject({
  id,
  name,
  kind: DeviceKind,
  createdAt: z.number(),
  lastSeen: z.number(),
});
export type Device = z.infer<typeof Device>;
export const DeviceList = z.array(Device).max(100);

// ---------- Layouts ----------
// Serialisiertes Dockview-Layout. Die Struktur gehört Dockview; geprüft wird,
// dass nur bekannte Panel-Typen vorkommen und Parameter reine Daten sind.
const jsonValue: z.ZodType<unknown> = z.lazy(() =>
  z.union([z.string().max(2000), z.number(), z.boolean(), z.null(), z.array(jsonValue).max(200), z.record(z.string().max(100), jsonValue)]),
);
const dockPanel = z.looseObject({
  id: z.string().max(100),
  contentComponent: z.string().refine((c) => PANEL_IDS.has(c), { error: () => t("unbekannter Panel-Typ") }),
  title: z.string().max(200).optional(),
  params: z.record(z.string().max(100), jsonValue).optional(),
});
export const DockLayout = z.looseObject({
  grid: z.looseObject({}),
  panels: z.record(z.string().max(100), dockPanel),
});
export type DockLayout = z.infer<typeof DockLayout>;

// Einfaches Rezept für mitgelieferte Vorlagen: Panels nacheinander andocken.
export const LayoutRecipe = z.strictObject({
  recipe: z
    .array(
      z.strictObject({
        id: z.string().max(100),
        component: z.string().refine((c) => PANEL_IDS.has(c), { error: () => t("unbekannter Panel-Typ") }),
        title: z.string().max(200).optional(),
        params: z.record(z.string().max(100), jsonValue).optional(),
        ref: z.string().max(100).optional(),
        direction: z.enum(["left", "right", "above", "below", "within"]).optional(),
        width: z.number().int().min(80).max(4000).optional(),
        height: z.number().int().min(60).max(4000).optional(),
      }),
    )
    .min(1)
    .max(30),
  maximize: z.string().max(100).optional(),
});
export type LayoutRecipe = z.infer<typeof LayoutRecipe>;

export const LayoutTemplate = z.strictObject({
  id,
  name,
  validity: DeviceKind,
  builtin: z.boolean().optional(),
  // vom Server gesetzt: mitgelieferte Vorlage wurde vom Nutzer angepasst
  modified: z.boolean().optional(),
  layout: z.union([LayoutRecipe, DockLayout]),
});
export type LayoutTemplate = z.infer<typeof LayoutTemplate>;
export const LayoutTemplateList = z.array(LayoutTemplate).max(100);

export const LayoutDefaults = z.strictObject({
  desktop: id.optional(),
  mobile: id.optional(),
});

// ---------- Bereichsleiste ----------
export const ACTIVITY_GROUP_RE = /^g-[a-z0-9]{1,16}$/;
export const ActivityItem = z.strictObject({
  // "group" = Untermenü; ref ist dann seine ID (g-…), label und icon sind sein Name und Symbol
  kind: z.enum(["panel", "layout", "action", "group"]),
  ref: z.string().max(100),
  visible: z.boolean(),
  group: z.string().regex(ACTIVITY_GROUP_RE).optional(), // gehört zu diesem Untermenü
  label: z.string().trim().max(40).optional(),
  icon: z.string().max(40).optional(),
});
export type ActivityItem = z.infer<typeof ActivityItem>;
export const ActivityBar = z.strictObject({
  items: z.array(ActivityItem).max(60),
});
export type ActivityBar = z.infer<typeof ActivityBar>;

// ---------- Kopfzeile ----------
export const HEADER_STATUS_IDS = ["verbindung", "ki-aktiv", "worker", "freigaben", "neustart", "auslastung"] as const;
export const HeaderBar = z.strictObject({
  items: z.array(z.strictObject({ id: z.enum(HEADER_STATUS_IDS), visible: z.boolean() })).max(20),
});
export type HeaderBar = z.infer<typeof HeaderBar>;

// ---------- Tastenkürzel ----------
// Nur Abweichungen vom Standard; leere Liste = Aktion ohne Kürzel.
export const Keymap = z.strictObject({
  bindings: z.record(z.string().max(120), z.array(shortcut).max(4)),
});
export type Keymap = z.infer<typeof Keymap>;

// ---------- Themes ----------
export const ThemeTokens = z.strictObject({
  colors: z.strictObject({
    bg: color,
    surface: color,
    surface2: color,
    border: color,
    text: color,
    muted: color,
    accent: color,
    accentText: color,
    ok: color,
    warn: color,
    error: color,
    selection: color,
  }),
  fonts: z.strictObject({ ui: fontList, editor: fontList, terminal: fontList }),
  sizes: z.strictObject({
    ui: z.number().min(8).max(24),
    editor: z.number().min(6).max(32),
    terminal: z.number().min(6).max(32),
  }),
  // Terminal mindestens 1: xterm.js lehnt kleinere Zeilenhöhen ab
  lineHeight: z.strictObject({
    ui: z.number().min(0.8).max(2.2),
    editor: z.number().min(0.8).max(2.2),
    terminal: z.number().min(1).max(2),
  }),
  density: z.enum(["kompakt", "normal", "luftig"]),
  radius: z.number().min(0).max(16),
});
export type ThemeTokens = z.infer<typeof ThemeTokens>;

export const Theme = z.strictObject({
  id,
  name,
  base: z.enum(["dark", "light"]),
  builtin: z.boolean().optional(),
  tokens: ThemeTokens,
});
export type Theme = z.infer<typeof Theme>;
export const ThemeList = z.array(Theme).max(50);

// ---------- Gesamtexport ----------
export const ExportBundle = z.strictObject({
  format: z.literal("agentdeck-export"),
  version: z.literal(1),
  exportedAt: z.number(),
  settings: z.record(z.string(), z.unknown()),
  layouts: z.unknown(),
  layoutDefaults: z.unknown(),
  themes: z.unknown(),
  devices: z.array(
    z.strictObject({
      device: z.unknown(),
      settings: z.unknown(),
      layout: z.unknown(),
      activityBar: z.unknown(),
      header: z.unknown(),
      keymap: z.unknown(),
    }),
  ),
});
export type ExportBundle = z.infer<typeof ExportBundle>;

// ---------- KI-Anbieter (Vorlagen, Daten statt Code) ----------
const command = z.string().regex(/^[A-Za-z0-9._+-]{1,64}$/, { error: () => t("Befehlsname ohne Pfad und Leerzeichen") });
const envName = z.string().regex(/^[A-Z_][A-Z0-9_]{0,63}$/, { error: () => t("Variablenname wie CLAUDE_CONFIG_DIR") });
export const Provider = z.strictObject({
  id,
  name,
  command,
  args: z.array(z.string().max(200)).max(20).optional(),
  configDirEnv: envName.optional(),
  apiKeyEnv: envName.optional(),
  addDirArg: z.string().regex(/^--?[A-Za-z0-9-]{1,40}$/, { error: () => t("Option wie --add-dir") }).optional(),
  // Werkzeuge ohne Zusatzordner (z. B. pi): Option für zusätzliche Anweisungen (Text oder Datei),
  // darüber bindet "Wiki einbinden" einen Hinweis auf den Wiki-Ordner und dessen Regeldatei ein
  contextArg: z.string().regex(/^--?[A-Za-z0-9-]{1,40}$/, { error: () => t("Option wie --append-system-prompt") }).optional(),
  instructionsFile: z.string().regex(/^[A-Za-z0-9._-]{1,64}$/).optional(),
  // Bildverweis im Terminal, z. B. "{pfad}" oder "@{pfad}"; leer = Bilder nicht unterstützt
  imageRefFormat: z.string().max(40).refine((v) => v === "" || v.includes("{pfad}"), { error: () => t("muss {pfad} enthalten") }).optional(),
  // Zusätzliche Startargumente nur im Docker-Container (AGENTDECK_CONTAINER=1), z. B. eigene Sandbox aus
  containerArgs: z.array(z.string().max(200)).max(20).optional(),
  // Eigener Anmeldebefehl (z. B. codex login --device-auth); fehlt er, meldet man sich in der Sitzung an
  loginArgs: z.array(z.string().max(100)).min(1).max(10).optional(),
  // Modell-Datei im Config-Ordner des Profils (z. B. models.json bei pi): eigene Endpunkte und Modelle,
  // in der Oberfläche je Profil bearbeitbar (Profil-Ordner sind im Explorer gesperrt)
  modelsFile: z.string().regex(/^[A-Za-z0-9._-]{1,64}\.json$/, { error: () => t("Dateiname wie models.json") }).optional(),
  // Gespräch mit einem anderen Profil fortsetzen (Profilwechsel bei knappem Kontingent): Argumente vor allen
  // anderen, {id} = Sitzungs-ID, z. B. ["--resume","{id}"] oder ["resume","{id}"]
  resumeArgs: z.array(z.string().max(100)).min(1).max(10).refine((a) => a.some((x) => x.includes("{id}")), { error: () => t("muss {id} enthalten") }).optional(),
  // Gespräch abzweigen: neue Sitzung mit dem bisherigen Verlauf, das Original bleibt unverändert. Wie resumeArgs
  forkArgs: z.array(z.string().max(100)).min(1).max(10).refine((a) => a.some((x) => x.includes("{id}")), { error: () => t("muss {id} enthalten") }).optional(),
  // Fortsetzen und Abzweigen nur ohne Zusatzordner (Codex ab 0.180 bricht mit --add-dir ab; die Rechte stehen im Gespräch)
  resumeWithoutDirs: z.boolean().optional(),
  // Abzweigen nur im Ordner des Gesprächs (Codex prüft die gespeicherten Rechte), nicht in eine Arbeitskopie
  forkSameFolder: z.boolean().optional(),
  // Erste Nachricht beim Start (Übergabe): Argumente am Ende, danach folgt der Text, z. B. ["--"]
  promptArgs: z.array(z.string().max(100)).min(1).max(5).optional(),
  // Ordner im Profil (bei profileHome: im Home des Profils) mit den Gesprächsverläufen; wird für alle Profile des
  // Anbieters gemeinsam (ai.sharedSessions)
  sessionsDir: z
    .string()
    .regex(/^[A-Za-z0-9._-]{1,64}(\/[A-Za-z0-9._-]{1,64}){0,4}$/)
    .refine((p) => !p.split("/").some((x) => x === ".." || x === "."), { error: () => t("ohne . und ..") })
    .optional(),
  // Werkzeug ohne Config-Variable, das alles im Home ablegt (Antigravity): jedes Profil startet mit eigenem Home
  // (<Profil>/home, Rest des echten Home verknüpft) und hat so ein eigenes Konto
  profileHome: z.boolean().optional(),
  installHint: z.string().max(500).optional(),
  loginHint: z.string().max(400).optional(),
  // Tastenkürzel des Werkzeugs, angezeigt in der Kopfzeile seiner Sitzungen. keys: Alternativen, je eine
  // Folge aus Tastenkombinationen mit Leerzeichen getrennt, Tasten wie im Keymap ("Ctrl+X Ctrl+K", "Escape Escape")
  shortcuts: z
    .array(
      z.strictObject({
        group: z.string().min(1).max(60),
        keys: z.array(z.string().min(1).max(60)).min(1).max(4),
        label: z.string().min(1).max(160),
      }),
    )
    .max(120)
    .optional(),
  // Wo das Werkzeug selbst seine Kürzel zeigt, z. B. "? im leeren Eingabefeld"
  shortcutsHelp: z.string().max(200).optional(),
  color: color,
  enabled: z.boolean(),
  // Nur mit Warnhinweis: HOME pro Profil umbiegen, wenn das Tool keine Config-Variable kennt
  homeFallback: z.boolean().optional(),
  verified: z.boolean().optional(),
  builtin: z.boolean().optional(),
  modified: z.boolean().optional(),
});
export type Provider = z.infer<typeof Provider>;
export const ProviderList = z.array(Provider).max(50);

// ---------- Kontoprofile ----------
export const Profile = z.strictObject({
  id,
  name,
  providerId: id,
  color: color,
  target: z.literal("local"), // SSH-Hosts folgen in Phase 14
  auth: z.enum(["login", "apikey"]),
  configDir: z.string().regex(/^\/[A-Za-z0-9._\-/]+$/).refine((p) => !p.includes(".."), { error: () => t("ohne ..") }),
  defaultCwd: z.string().regex(/^(\/[A-Za-z0-9._\-/ ]*)?$/).optional(),
  includeWiki: z.boolean(),
  layoutTemplate: id.optional(),
});
export type Profile = z.infer<typeof Profile>;
export const ProfileList = z.array(Profile).max(100);
