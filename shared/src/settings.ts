// Zentrales Einstellungs-Schema. Das Einstellungs-Panel wird vollständig
// daraus erzeugt. Neue Einstellung = ein Eintrag hier + die Stelle im Code,
// die sie liest (über getSetting / useSetting).

import { t } from "./i18n.ts";

// Rangfolge beim Auflösen: Projekt > Gerät > global > Standard.
// "scope" ist die genaueste Ebene, auf der ein Wert gesetzt werden darf:
//   global  → nur global
//   device  → global oder pro Gerät
//   project → global, pro Gerät oder pro Projekt
export type SettingScope = "global" | "device" | "project";
export type SettingLevel = SettingScope;
export const LEVEL_ORDER: SettingLevel[] = ["global", "device", "project"];

export type SettingType = "text" | "number" | "bool" | "select" | "color" | "list" | "path" | "shortcut";

export interface SettingOption {
  value: string;
  label: string;
}

export interface SettingDef {
  key: string;
  type: SettingType;
  default: string | number | boolean | string[];
  group: string;
  label: string;
  description: string;
  scope: SettingScope;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: SettingOption[];
  // Text: verlangte Form (leer ist immer erlaubt)
  format?: "mac" | "ipv4";
  // Zwischenüberschrift innerhalb der Gruppe (z. B. in „Darstellung“)
  section?: string;
  // Optionen werden zur Laufzeit ergänzt (Liste der Themes bzw. der KI-Profile)
  optionsFrom?: "themes" | "profiles" | "layouts";
  restartRequired?: boolean;
  // Zahl: Haken „unbegrenzt“ neben dem Feld; gesetzt = dieser Wert (außerhalb von min/max), Feld gesperrt
  unlimited?: { value: number; label: string };
  // Im Modus „Basic“ sichtbar (alles ohne diese Marke erscheint nur im Modus „Expert“)
  basic?: true;
  // Nur zeigen, wenn eine andere Einstellung einen bestimmten Wert hat (gilt in beiden Modi)
  showIf?: SettingCondition;
  // Nur auf Handys zeigen (im Modus „Expert“ immer)
  onlyOn?: "mobile";
  // Nur zeigen, wenn die Firewall installiert ist (install.sh --with-firewall)
  needs?: "firewall";
  // Nicht im Formular (wird anderswo geschaltet, z. B. die Glocke in der Kopfzeile)
  hidden?: true;
}

export interface SettingCondition {
  key: string;
  equals?: string | number | boolean;
  notEquals?: string | number | boolean;
}

export const SETTING_GROUPS: { id: string; label: string }[] = [
  { id: "darstellung", label: "Darstellung & Layout" },
  { id: "terminal", label: "Terminal" },
  { id: "ki", label: "KI-Sitzungen" },
  { id: "dateien", label: "Dateien, Editor & Vorschau" },
  { id: "projekte", label: "Projekte & Wiki" },
  { id: "gpu", label: "GPU-Aufträge" },
  { id: "benachrichtigungen", label: "Benachrichtigungen" },
  { id: "system", label: "System, Updates & Firewall" },
  { id: "tastenkuerzel", label: "Tastenkürzel" },
  { id: "konto", label: "Konto, Geräte & Sicherung" },
];

// Frühere Gruppen (vor 0.3.6-beta.12) → heutige Gruppe, z. B. für openSettingsTab("firewall")
export const SETTING_GROUP_ALIASES: Record<string, string> = {
  layout: "darstellung",
  editor: "dateien",
  wiki: "projekte",
  firewall: "system",
  daten: "konto",
};

// Reihenfolge der Zwischenüberschriften innerhalb einer Gruppe
export const SETTING_SECTIONS = [
  "Sprache",
  "Farben und Theme",
  "Bereichsleiste",
  "Trennbalken",
  "Layout",
  "Handy",
  "Darstellung",
  "Bedienung",
  "Shell und tmux",
  "Sitzungen",
  "Gedächtnis und Regeln",
  "Anhänge (Bilder, PDFs, Archive)",
  "Explorer",
  "Editor",
  "Vorschau",
  "Papierkorb",
  "Windows-Laufwerksbuchstaben",
  "Projekte",
  "Wiki",
  "Wiki-Sicherungen",
  "Fehler melden",
  "Firewall",
  "Anmeldung",
  "PC ein- und ausschalten",
];

export const SETTINGS: SettingDef[] = [
  {
    key: "ui.language",
    type: "select",
    default: "de",
    group: "darstellung",
    basic: true,
    section: "Sprache",
    label: "Sprache",
    description: "Sprache der Oberfläche. Global gesetzt gilt sie auch für Meldungen des Servers ohne Gerät (z. B. Benachrichtigungen). Nach dem Wechsel lädt die Seite neu.",
    scope: "device",
    options: [
      { value: "de", label: "Deutsch" },
      { value: "en", label: "English" },
    ],
  },
  {
    key: "ui.mode",
    type: "select",
    default: "basic",
    group: "darstellung",
    basic: true,
    // eigener Schalter oben links im Einstellungs-Panel und Befehl in der Palette
    hidden: true,
    section: "Modus",
    label: "Basic oder Expert",
    description: "„Basic“ zeigt nur die wichtigsten Einstellungen, Bereiche und Einträge der Bereichsleiste. „Expert“ zeigt alles. Gilt je Gerät.",
    scope: "device",
    options: [
      { value: "basic", label: "Basic" },
      { value: "expert", label: "Expert" },
    ],
  },
  {
    key: "ui.colorMode",
    type: "select",
    default: "dark",
    group: "darstellung",
    basic: true,
    section: "Farben und Theme",
    label: "Hell- oder Dunkelmodus",
    description: "„System“ folgt der Einstellung des Betriebssystems und wechselt automatisch mit.",
    scope: "device",
    options: [
      { value: "dark", label: "Dunkel" },
      { value: "light", label: "Hell" },
      { value: "auto", label: "System" },
    ],
  },
  {
    key: "ui.theme.dark",
    type: "select",
    default: "dark",
    group: "darstellung",
    basic: true,
    section: "Farben und Theme",
    label: "Theme im Dunkelmodus",
    description: "Farben, Schriften und Abstände im Dunkelmodus. Eigene Themes unter „Darstellung“.",
    scope: "device",
    optionsFrom: "themes",
  },
  {
    key: "ui.theme.light",
    type: "select",
    default: "light",
    group: "darstellung",
    basic: true,
    section: "Farben und Theme",
    label: "Theme im Hellmodus",
    description: "Farben, Schriften und Abstände im Hellmodus.",
    scope: "device",
    optionsFrom: "themes",
  },
  {
    key: "ui.activityBar.position",
    type: "select",
    default: "left",
    group: "darstellung",
    basic: true,
    section: "Bereichsleiste",
    label: "Position der Bereichsleiste",
    description: "Wo die Leiste mit den Bereichen und Layouts sitzt.",
    scope: "device",
    options: [
      { value: "left", label: "Links" },
      { value: "right", label: "Rechts" },
      { value: "top", label: "Oben" },
      { value: "bottom", label: "Unten" },
    ],
  },
  {
    key: "ui.activityBar.labels",
    type: "select",
    default: "icons",
    group: "darstellung",
    basic: true,
    section: "Bereichsleiste",
    label: "Beschriftung der Bereichsleiste",
    description: "Nur Symbole oder Symbol mit Text.",
    scope: "device",
    options: [
      { value: "icons", label: "Nur Symbole" },
      { value: "icons+text", label: "Symbol und Text" },
    ],
  },
  {
    key: "ui.sash.color",
    type: "select",
    default: "grau",
    group: "darstellung",
    section: "Trennbalken",
    label: "Farbe der Trennbalken",
    description: "Balken zwischen den Bereichen (zum Ziehen der Größe). Beim Darüberfahren und Ziehen erscheinen sie immer in der Akzentfarbe.",
    scope: "device",
    options: [
      { value: "grau", label: "Dezent grau" },
      { value: "akzent", label: "Akzentfarbe des Themes" },
      { value: "eigene", label: "Eigene Farbe" },
    ],
  },
  {
    key: "ui.sash.customColor",
    type: "color",
    default: "#7f8794",
    group: "darstellung",
    showIf: { key: "ui.sash.color", equals: "eigene" },
    section: "Trennbalken",
    label: "Eigene Farbe der Trennbalken",
    description: "Gilt, wenn bei „Farbe der Trennbalken“ „Eigene Farbe“ gewählt ist.",
    scope: "device",
  },
  {
    key: "ui.sash.width",
    type: "number",
    default: 2,
    group: "darstellung",
    section: "Trennbalken",
    label: "Dicke der Trennbalken",
    description: "Sichtbare Dicke der Linie. Die Fläche zum Greifen bleibt gleich groß.",
    scope: "device",
    min: 1,
    max: 8,
    unit: "px",
  },
  {
    key: "ui.topInsetExtra",
    type: "number",
    default: 0,
    group: "darstellung",
    onlyOn: "mobile",
    section: "Handy",
    label: "Zusätzlicher Abstand oben (iPhone)",
    description: "Pixel zwischen Statusleiste und Kopfzeile. Hilft, wenn iOS seinen Unschärfe-Effekt noch über die Kopfzeile legt.",
    scope: "device",
    min: 0,
    max: 80,
    step: 2,
    unit: "px",
  },
  {
    key: "ui.mobileLayout",
    type: "select",
    default: "auto",
    group: "darstellung",
    basic: true,
    onlyOn: "mobile",
    section: "Handy",
    label: "Handy-Ansicht",
    description: "Ein Panel im Vollbild mit Navigation unten (die ersten 5 Einträge der Bereichsleiste und „Mehr“). „Automatisch“: bei Geräten vom Typ Handy.",
    scope: "device",
    options: [
      { value: "auto", label: "Automatisch (Gerätetyp)" },
      { value: "on", label: "Immer" },
      { value: "off", label: "Nie" },
    ],
  },
  {
    key: "ui.coupling.previewFollowsEditor",
    type: "bool",
    default: true,
    group: "darstellung",
    section: "Layout",
    label: "Vorschau folgt Editor",
    description: "Die Vorschau zeigt automatisch die Datei, die im Editor aktiv ist.",
    scope: "device",
  },
  {
    key: "ui.coupling.explorerFollowsFile",
    type: "bool",
    default: true,
    group: "darstellung",
    section: "Layout",
    label: "Explorer folgt aktiver Datei",
    description: "Der Explorer klappt den Ordner der aktiven Datei auf und markiert sie.",
    scope: "device",
  },
  {
    key: "layout.restoreLast",
    type: "bool",
    default: true,
    group: "darstellung",
    section: "Layout",
    label: "Letztes Layout wiederherstellen",
    description: "Beim Öffnen den zuletzt benutzten Zustand dieses Geräts laden statt der Standardvorlage.",
    scope: "device",
  },
  {
    key: "layout.headerTemplate",
    type: "select",
    default: "",
    group: "darstellung",
    section: "Layout",
    label: "Layout-Knopf in der Kopfzeile",
    description:
      "Diese Vorlage wendet der Layout-Knopf oben rechts mit einem Klick an; ein Rechtsklick öffnet die Auswahl aller Vorlagen. Festlegen geht auch dort über die Stecknadel. Ohne Vorlage öffnet der Klick die Auswahl.",
    scope: "device",
    options: [{ value: "", label: "Auswahl öffnen" }],
    optionsFrom: "layouts",
  },
  {
    key: "layout.locked",
    type: "bool",
    default: false,
    group: "darstellung",
    section: "Layout",
    label: "Layout sperren",
    description: "Bereiche behalten ihre Größe und lassen sich nicht schließen, einklappen oder lösen. Tabs darin lassen sich weiter öffnen und schließen. Schalter auch oben rechts neben der Suche (Schloss).",
    scope: "device",
  },
  {
    key: "terminal.fontFamily",
    type: "text",
    default: "",
    group: "terminal",
    section: "Darstellung",
    label: "Schrift",
    description: "Schriftliste für Terminals, z. B. \"JetBrains Mono\", monospace. Leer = Schrift aus dem Theme.",
    scope: "device",
  },
  {
    key: "terminal.fontSize",
    type: "number",
    default: 0,
    group: "terminal",
    basic: true,
    section: "Darstellung",
    label: "Schriftgröße",
    description: "0 = Größe aus dem Theme. Gilt nur für dieses Gerät, z. B. am Handy kleiner als am PC.",
    scope: "device",
    min: 0,
    max: 32,
    unit: "px",
  },
  {
    key: "terminal.lineHeight",
    type: "number",
    default: 0,
    group: "terminal",
    section: "Darstellung",
    label: "Zeilenhöhe",
    description: "0 = Zeilenhöhe aus dem Theme, sonst 1 bis 2 (z. B. 1.2). Unter 1 geht im Terminal nicht; für kleinere Schrift am Handy die Schriftgröße verringern.",
    scope: "device",
    min: 0,
    max: 2,
    step: 0.05,
  },
  {
    key: "terminal.cursorStyle",
    type: "select",
    default: "block",
    group: "terminal",
    basic: true,
    section: "Darstellung",
    label: "Cursorform",
    description: "Form des Cursors im Terminal.",
    scope: "device",
    options: [
      { value: "block", label: "Block" },
      { value: "underline", label: "Unterstrich" },
      { value: "bar", label: "Strich" },
    ],
  },
  {
    key: "terminal.cursorBlink",
    type: "bool",
    default: true,
    group: "terminal",
    section: "Darstellung",
    label: "Cursor blinkt",
    description: "",
    scope: "device",
  },
  {
    key: "terminal.scrollback",
    type: "number",
    default: 5000,
    group: "terminal",
    section: "Bedienung",
    label: "Scrollback im Browser",
    description: "Zeilen, die das Terminal-Panel selbst puffert. Den Verlauf der Sitzung hält tmux (siehe „Verlauf in tmux“).",
    scope: "device",
    min: 500,
    max: 100000,
    step: 500,
    unit: "Zeilen",
  },
  {
    key: "terminal.copyOnSelect",
    type: "bool",
    default: false,
    group: "terminal",
    basic: true,
    section: "Bedienung",
    label: "Kopieren bei Markierung",
    description: "Markierter Text wird sofort in die Zwischenablage kopiert.",
    scope: "device",
  },
  {
    key: "terminal.ctrlVPaste",
    type: "bool",
    default: true,
    group: "terminal",
    basic: true,
    section: "Bedienung",
    label: "Strg+V fügt ein",
    description: "Aus: Strg+V geht an das Programm im Terminal (dann Strg+Umschalt+V zum Einfügen).",
    scope: "device",
  },
  {
    key: "terminal.extraKeysOrder",
    type: "list",
    default: [],
    group: "darstellung",
    onlyOn: "mobile",
    section: "Handy",
    label: "Belegung der Zusatz-Tastenleiste",
    description: "Reihenfolge der Tasten (Beschriftung je Zeile); mit „-“ davor ausgeblendet. Leer = Standard. Bequemer unter „Leisten bearbeiten“ (weiter unten) per Ziehen.",
    scope: "device",
  },
  {
    key: "terminal.autoAttach",
    type: "select",
    default: "mobile",
    group: "terminal",
    basic: true,
    section: "Bedienung",
    label: "Leeres Terminal verbindet sich selbst",
    description: "Ein neu geöffnetes, leeres Terminal-Panel hängt sich an die zuletzt auf diesem Gerät benutzte Sitzung, wenn sie noch läuft. Nach „Trennen“ bleibt die Auswahl stehen.",
    scope: "device",
    options: [
      { value: "mobile", label: "In der Handy-Ansicht" },
      { value: "always", label: "Immer" },
      { value: "never", label: "Nie" },
    ],
  },
  {
    key: "terminal.extraKeys",
    type: "select",
    default: "auto",
    group: "darstellung",
    basic: true,
    onlyOn: "mobile",
    section: "Handy",
    label: "Zusatz-Tastenleiste",
    description: "Leiste mit Esc, Tab, Umschalt+Tab, Strg+C, Pfeilen, Enter und Bild unter dem Terminal. „Automatisch“ zeigt sie auf Handys und Touch-Geräten.",
    scope: "device",
    options: [
      { value: "auto", label: "Automatisch" },
      { value: "always", label: "Immer" },
      { value: "never", label: "Nie" },
    ],
  },
  {
    key: "terminal.shell",
    type: "path",
    default: "/bin/bash",
    group: "terminal",
    section: "Shell und tmux",
    label: "Shell",
    description: "Shell für „Neue Shell“. Sie wird als Login-Shell gestartet.",
    scope: "global",
  },
  {
    key: "terminal.defaultCwd",
    type: "path",
    default: "",
    group: "terminal",
    section: "Shell und tmux",
    label: "Startordner",
    description: "Ordner für neue Shells. Leer = Projektordner.",
    scope: "global",
  },
  {
    key: "tmux.historyLimit",
    type: "number",
    default: 50000,
    group: "terminal",
    section: "Shell und tmux",
    label: "Verlauf in tmux",
    description: "Zeilen, die jede Terminal-Sitzung auf dem Server aufbewahrt. Gilt für neue Fenster/Sitzungen.",
    scope: "global",
    min: 1000,
    max: 1000000,
    step: 1000,
    unit: "Zeilen",
  },
  {
    key: "terminal.renameInClaude",
    type: "bool",
    default: true,
    group: "terminal",
    section: "Bedienung",
    label: "Umbenennen auch in Claude",
    description:
      "Benennst du eine Claude-Sitzung um (Rechtsklick auf den Reiter oder unter Sitzungen), bekommt auch die Unterhaltung in Claude den Namen (erscheint in /resume). Ist Claudes Eingabezeile leer, per /rename (dann auch sofort in Claudes Anzeige), sonst direkt im Sitzungsverlauf.",
    scope: "global",
  },
  {
    key: "bugs.repo",
    type: "text",
    default: "Ice-Cue/AgentDeck",
    group: "system",
    section: "Fehler melden",
    label: "Ziel für Fehlermeldungen (GitHub-Repo)",
    description:
      "Wohin „Fehler melden“ führt, als besitzer/repo. AgentDeck öffnet dort die GitHub-Seite für ein neues Issue, vorausgefüllt; abgeschickt wird auf GitHub. Das Repo braucht die Issue-Formulare fehler.yml und idee.yml (wie im AgentDeck-Repo), sonst erscheint ein leeres Formular. Standard ist das AgentDeck-Repo selbst.",
    scope: "global",
  },
  {
    key: "tmux.mouse",
    type: "bool",
    default: true,
    group: "terminal",
    section: "Shell und tmux",
    label: "Maus in tmux",
    description: "An: Mausrad blättert im Verlauf der Sitzung. Text markieren dann mit gedrückter Umschalttaste.",
    scope: "global",
  },
  {
    key: "tmux.selectionBg",
    type: "color",
    default: "#b9d4f7",
    group: "terminal",
    section: "Shell und tmux",
    label: "Markierfarbe",
    description: "Hintergrund der Markierung beim Markieren mit der Maus. Gilt für alle Geräte und sofort auch in laufenden Sitzungen.",
    scope: "global",
  },
  {
    key: "tmux.selectionFg",
    type: "color",
    default: "#1d2129",
    group: "terminal",
    section: "Shell und tmux",
    label: "Schriftfarbe in der Markierung",
    description: "Textfarbe innerhalb der Markierung. Auf einen guten Kontrast zur Markierfarbe achten.",
    scope: "global",
  },
  {
    key: "ai.warnGitDirty",
    type: "bool",
    default: true,
    group: "ki",
    basic: true,
    section: "Sitzungen",
    label: "Warnung bei offenen git-Änderungen",
    description: "Vor einer KI-Sitzung in einem git-Projekt anzeigen, wenn es nicht eingecheckte Änderungen gibt (es wird nichts automatisch committet).",
    scope: "project",
  },
  {
    key: "ai.worktreeDefault",
    type: "bool",
    default: false,
    group: "ki",
    basic: true,
    section: "Sitzungen",
    label: "Neue KI-Sitzungen in eigener Arbeitskopie",
    description:
      "Im Dialog „Neue KI-Sitzung“ ist „Eigene Arbeitskopie“ dann in git-Projekten vorausgewählt: Die Sitzung arbeitet in einem eigenen Ordner mit eigenem Branch und kommt anderen Sitzungen im selben Projekt nicht in die Quere. Das Ergebnis holst du unter Projekte → Arbeitskopien zurück.",
    scope: "project",
  },
  {
    key: "ai.piApproval",
    type: "select",
    default: "ask",
    group: "ki",
    section: "Sitzungen",
    label: "pi: Rückfrage vor Befehlen und Dateiänderungen",
    description:
      "pi fragt von sich aus nie nach, bevor es Befehle ausführt oder Dateien ändert, auch nicht bei ssh zu anderen Servern. AgentDeck legt dafür in jedes pi-Profil die Erweiterung „agentdeck-freigabe“: Lesen und reine Lesebefehle (ls, cat, git status …) bleiben frei, alles andere zeigt eine Auswahl mit „Ja“, „Ja, für diese Sitzung“ und „Nein“. In der Sitzung lässt sich der Modus mit /freigabe umschalten. Gilt ab dem nächsten Start einer pi-Sitzung.",
    scope: "global",
    options: [
      { value: "ask", label: "Befehle und Dateiänderungen fragen" },
      { value: "edits", label: "Dateiänderungen frei, Befehle fragen" },
      { value: "off", label: "Aus (pi fragt nie)" },
    ],
  },
  {
    key: "ai.defaultCwd",
    type: "select",
    default: "vault",
    group: "ki",
    basic: true,
    section: "Sitzungen",
    label: "Startordner für KI-Sitzungen",
    description: "Wo neue KI-Sitzungen standardmäßig starten. Ein Standard-Ordner im Profil hat Vorrang; im Dialog lässt sich der Ordner jederzeit ändern.",
    scope: "global",
    options: [
      { value: "vault", label: "Wiki (Obsidian-Vault)" },
      { value: "projects", label: "Projektordner" },
    ],
  },
  {
    key: "ai.quickProfile",
    type: "select",
    default: "",
    group: "ki",
    basic: true,
    section: "Sitzungen",
    label: "Lieblings-KI für den Schnellstart",
    description:
      "Dieses Profil startet der Blitz-Knopf rechts in der Tab-Leiste sofort, ohne Dialog, im Standard-Ordner des Profils bzw. im Startordner für KI-Sitzungen. Ein Rechtsklick auf den Knopf wechselt das Profil. Ohne Auswahl fragt der Knopf beim ersten Klick.",
    scope: "device",
    options: [{ value: "", label: "Nicht gewählt" }],
    optionsFrom: "profiles",
  },
  {
    key: "ai.claudeChannel",
    type: "select",
    default: "stable",
    group: "ki",
    section: "Sitzungen",
    label: "Update-Kanal von Claude Code",
    description: "„stable“ ist rund eine Woche alt und lässt Versionen mit großen Fehlern aus; „latest“ bringt jede Version sofort.",
    scope: "global",
    options: [
      { value: "stable", label: "stable" },
      { value: "latest", label: "latest" },
    ],
  },
  {
    key: "ai.sharedMemory",
    type: "bool",
    default: true,
    group: "ki",
    basic: true,
    section: "Gedächtnis und Regeln",
    label: "Gemeinsames Gedächtnis aller KI-Werkzeuge",
    description:
      "Alle Profile und Werkzeuge (Claude Code, Codex, pi, Antigravity) teilen ein Gedächtnis. Claude Code bekommt den Ordner als autoMemoryDirectory, die anderen lesen laut gemeinsamen Regeln MEMORY.md und dürfen dort schreiben. Aus = jedes Werkzeug behält sein eigenes Gedächtnis.",
    scope: "global",
  },
  {
    key: "ai.claudeMemoryDir",
    type: "path",
    default: "",
    group: "ki",
    showIf: { key: "ai.sharedMemory", equals: true },
    section: "Gedächtnis und Regeln",
    label: "Ordner des gemeinsamen Gedächtnisses",
    description:
      "Leer = <Vault>/.claude-gedaechtnis (liegt so im Wiki und wird mitgesichert). Wird beim Start einer Sitzung angelegt, samt MEMORY.md.",
    scope: "global",
  },
  {
    key: "ai.sharedSessions",
    type: "bool",
    default: true,
    group: "ki",
    section: "Gedächtnis und Regeln",
    label: "Gemeinsamer Sitzungsverlauf aller Profile eines Anbieters (Claude, Codex, Antigravity)",
    description:
      "Alle Profile (Konten) eines Anbieters legen ihre Gespräche in einem gemeinsamen Ordner ab (<Profil-Stammordner>/claude-sitzungen, codex-sitzungen bzw. antigravity-sitzungen). So zeigt /resume in jedem Profil alle Sitzungen, und ein Gespräch lässt sich mit einem anderen Konto fortsetzen (Voraussetzung für den automatischen Profilwechsel). Eingerichtet wird das beim nächsten Start einer Sitzung, sobald im Profil keine Sitzung mehr läuft. Vorhandene Verläufe werden übernommen, der alte Ordner bleibt als projects.vor-teilung-<Datum> (Claude) bzw. sessions.vor-teilung-<Datum> (Codex) liegen. Aus = neue Profile behalten ihren eigenen Verlauf; bereits verknüpfte bleiben verknüpft.",
    scope: "global",
  },
  {
    key: "ai.claudeSkipAccountDialog",
    type: "bool",
    default: true,
    group: "ki",
    section: "Gedächtnis und Regeln",
    label: "Gespräche anderer Claude-Konten ohne Rückfrage übernehmen",
    description:
      "Setzt ein Claude-Profil ein Gespräch fort, das mit einem anderen Konto begonnen wurde (Profilwechsel, /resume im gemeinsamen Verlauf), fragt Claude Code sonst „This session belongs to another account“. An = das Gespräch geht ohne diese Frage mit dem Konto des Profils weiter, wie bei „Copy to … and continue“ (Sitzungs-ID und Verlauf bleiben gleich). Gilt ab dem nächsten Start einer Sitzung.",
    scope: "global",
  },
  {
    key: "ai.linkInstructionFiles",
    type: "bool",
    default: true,
    group: "ki",
    section: "Gedächtnis und Regeln",
    label: "Projektregeln für alle Werkzeuge (CLAUDE.md / AGENTS.md / GEMINI.md)",
    description:
      "Startet eine KI-Sitzung in Wiki oder Projekt und fehlt dort die Anweisungsdatei des Werkzeugs, findet es trotzdem die vorhandene: Codex liest CLAUDE.md über einen Eintrag in seiner config.toml, pi liest CLAUDE.md von sich aus. Für die übrigen (z. B. Antigravity) legt AgentDeck eine kleine Datei mit einem Verweis an (bei Claude Code als Import @AGENTS.md); sie landet in git-Projekten nicht in Commits. Keine Verknüpfungen, damit Windows die Dateien über die Samba-Freigabe normal kopieren kann.",
    scope: "global",
  },
  {
    key: "notify.enabled",
    type: "bool",
    default: true,
    group: "benachrichtigungen",
    basic: true,
    label: "Benachrichtigen, wenn eine KI fertig ist oder wartet",
    description:
      "Claude Code, Codex und pi melden sich über Hooks, die AgentDeck in die Profile einträgt (beim nächsten Start einer Sitzung). Antigravity erkennt AgentDeck an der Stille im Terminal. Die Meldung erscheint als Popup in AgentDeck und als Push auf Geräten, auf denen Push eingerichtet ist und AgentDeck gerade nicht offen ist. Wer die Sitzung gerade vor sich hat und dort tippt, bekommt keine Meldung.",
    scope: "global",
  },
  {
    key: "notify.muted",
    type: "bool",
    default: false,
    group: "benachrichtigungen",
    hidden: true,
    label: "Benachrichtigungen stummschalten",
    description: "Schaltet alle Meldungen „fertig“ und „wartet“ vorübergehend ab (Popup und Push auf allen Geräten), ohne die Hooks auszutragen. Schalter auch oben rechts neben dem Schloss (Glocke).",
    scope: "global",
  },
  {
    key: "notify.onDone",
    type: "bool",
    default: true,
    group: "benachrichtigungen",
    basic: true,
    showIf: { key: "notify.enabled", equals: true },
    label: "Bei „fertig“",
    description: "Meldung, wenn die KI eine Antwort abgeschlossen hat.",
    scope: "global",
  },
  {
    key: "notify.onWaiting",
    type: "bool",
    default: true,
    group: "benachrichtigungen",
    basic: true,
    showIf: { key: "notify.enabled", equals: true },
    label: "Bei „wartet auf dich“",
    description: "Meldung, wenn die KI eine Freigabe, Auswahl oder Antwort von dir braucht.",
    scope: "global",
  },
  {
    key: "notify.silenceSeconds",
    type: "number",
    default: 20,
    group: "benachrichtigungen",
    showIf: { key: "notify.enabled", equals: true },
    label: "Stille-Erkennung (Antigravity)",
    description: "Antigravity hat keinen Hook: AgentDeck meldet „wartet“, wenn die Sitzung nach deiner letzten Eingabe noch gearbeitet hat und dann so lange still ist.",
    scope: "global",
    min: 5,
    max: 600,
    step: 5,
    unit: "s",
  },
  {
    key: "notify.popup",
    type: "bool",
    default: true,
    group: "benachrichtigungen",
    basic: true,
    showIf: { key: "notify.enabled", equals: true },
    label: "Popup in AgentDeck (dieses Gerät)",
    description: "Meldung unten rechts mit Knopf „Zur Sitzung“. Ist die Seite im Hintergrund und kein Push eingerichtet, zeigt der Browser eine Systemmeldung (nach Erlaubnis).",
    scope: "device",
  },
  {
    key: "usage.claudeStatusline",
    type: "bool",
    default: true,
    group: "ki",
    section: "Kontingente",
    label: "Kontingente von Claude erfassen (Statuszeile)",
    description:
      "Claude Code meldet seine Kontingente (5 Stunden, 7 Tage) nur an die Statuszeile. AgentDeck trägt dafür in den Claude-Profilen ein eigenes Statuszeilen-Skript ein, das die Werte für das Panel „Kontingente“ merkt und die bisherige Statuszeile des Profils unverändert weiter anzeigt. Aus = die bisherige Statuszeile wird beim nächsten Sitzungsstart wiederhergestellt.",
    scope: "global",
  },
  {
    key: "ai.autoSwitch",
    type: "select",
    default: "off",
    group: "ki",
    basic: true,
    section: "Kontingente",
    label: "Profil wechseln, wenn ein Kontingent knapp wird",
    description:
      "Hat das Konto einer laufenden Sitzung ein Kontingent fast verbraucht (5 Stunden, Woche oder Monat), setzt AgentDeck das Gespräch mit einem anderen Profil desselben Anbieters fort, dessen Kontingente noch frei sind (z. B. claude1 → claude2). Der Verlauf bleibt vollständig erhalten. Gewechselt wird nur, wenn die KI gerade fertig ist und seitdem nichts eingegeben wurde, nie mitten in einer Antwort. Geht für Claude, Codex und Antigravity (jedes Antigravity-Profil hat sein eigenes Google-Konto); pi hat kein Abo-Kontingent. Voraussetzung: gemeinsamer Sitzungsverlauf (KI-Sitzungen → Gedächtnis und Regeln); die nötigen Hooks trägt AgentDeck beim nächsten Sitzungsstart ein. „Nachfragen“ zeigt in der Sitzung eine Leiste mit Knopf. Hinweis: Die Anbieter erlauben nur die übliche Nutzung durch eine Person. Weitere Konten zu nutzen, um Kontingentgrenzen zu umgehen, kann gegen ihre Nutzungsbedingungen verstoßen und zur Sperre der Konten führen. Nur mit eigenen Konten und auf eigene Verantwortung.",
    scope: "global",
    options: [
      { value: "off", label: "Aus" },
      { value: "ask", label: "Nachfragen" },
      { value: "auto", label: "Automatisch" },
    ],
  },
  {
    key: "ai.autoSwitchThreshold",
    type: "number",
    default: 90,
    group: "ki",
    basic: true,
    showIf: { key: "ai.autoSwitch", notEquals: "off" },
    section: "Kontingente",
    label: "Schwelle für kurze Fenster (5 Stunden, Tag)",
    description: "Ab diesem Verbrauch eines kurzen Kontingentfensters wird das Profil gewechselt.",
    scope: "global",
    min: 50,
    max: 99,
    step: 1,
    unit: "%",
  },
  {
    key: "ai.autoSwitchThresholdLong",
    type: "number",
    default: 90,
    group: "ki",
    basic: true,
    showIf: { key: "ai.autoSwitch", notEquals: "off" },
    section: "Kontingente",
    label: "Schwelle für lange Fenster (Woche, Monat)",
    description:
      "Ab diesem Verbrauch eines Wochen- oder Monatskontingents wird das Profil gewechselt. Das Konto bleibt dann bis zum Zurücksetzen dieses Fensters außen vor.",
    scope: "global",
    min: 50,
    max: 99,
    step: 1,
    unit: "%",
  },
  {
    key: "ai.wikiReminder",
    type: "bool",
    default: true,
    group: "ki",
    basic: true,
    section: "Gedächtnis und Regeln",
    label: "Wiki-Erinnerung nach Commits (Claude Code)",
    description:
      "Trägt in Claude-Profilen einen Stop-Hook ein (Skript .claude/scripts/wiki-reminder.mjs im Vault): Wurde in einer Projekt-Sitzung committet, die Wiki-Seite des Projekts seitdem aber nicht geändert, erinnert er Claude einmal je Commit-Stand daran, das Wiki nachzuziehen. Aus = Eintrag wird beim nächsten Start entfernt.",
    scope: "global",
  },
  {
    key: "ai.profilesRoot",
    type: "path",
    default: "",
    group: "ki",
    section: "Sitzungen",
    label: "Ordner für Profil-Konfigurationen",
    description: "Hier entstehen die Config-Ordner der Profile (je Anbieter und Profil). Leer = ~/.ai-profiles.",
    scope: "global",
  },
  {
    key: "attachments.folderName",
    type: "text",
    default: ".deck-anhaenge",
    group: "ki",
    section: "Anhänge (Bilder, PDFs, Archive)",
    label: "Name des Anhang-Ordners",
    description: "Versteckter Unterordner im Arbeitsordner der Sitzung, in dem eingefügte Bilder, PDFs und Archive landen.",
    scope: "global",
  },
  {
    key: "attachments.maxMB",
    type: "number",
    default: 20,
    group: "ki",
    basic: true,
    section: "Anhänge (Bilder, PDFs, Archive)",
    label: "Größtes Bild",
    description: "Größere Bilder werden abgelehnt.",
    scope: "global",
    min: 1,
    max: 50,
    unit: "MB",
  },
  {
    key: "attachments.archiveMaxMB",
    type: "number",
    default: 200,
    group: "ki",
    section: "Anhänge (Bilder, PDFs, Archive)",
    label: "Größte Datei (Archiv, PDF, sonstige)",
    description: "Archive (zip, rar, 7z, tar, gz, bz2, xz, zst, zim), PDF-Dokumente und sonstige Dateien, die man ins Terminal zieht oder per Büroklammer anhängt. Größere bitte über den Explorer hochladen.",
    scope: "global",
    min: 1,
    max: 500,
    unit: "MB",
  },
  {
    key: "attachments.stripMetadata",
    type: "bool",
    default: true,
    group: "ki",
    section: "Anhänge (Bilder, PDFs, Archive)",
    label: "Bildinfos entfernen",
    description: "Beim Hochladen Exif (u. a. Aufnahmeort/GPS, Gerät, Zeit), XMP, IPTC und Kommentare aus JPEG, PNG und WebP entfernen. Das Bild selbst bleibt unverändert, die Drehung bleibt erhalten; Prompt/Seed von ComfyUI in PNG bleiben.",
    scope: "global",
  },
  {
    key: "attachments.retentionDays",
    type: "number",
    default: 14,
    group: "ki",
    section: "Anhänge (Bilder, PDFs, Archive)",
    label: "Anhänge aufbewahren",
    description: "Ältere Anhänge löscht ein täglicher Timer. 0 = nie löschen.",
    scope: "global",
    min: 0,
    max: 3650,
    unit: "Tage",
  },
  {
    key: "files.extraRoots",
    type: "list",
    default: [],
    group: "dateien",
    section: "Explorer",
    label: "Weitere Stammordner",
    description: "Zusätzliche Ordner im Explorer (absolute Pfade unter dem Home-Ordner des App-Benutzers). Wiki und Projektordner sind immer da.",
    scope: "global",
  },
  {
    key: "files.hiddenPatterns",
    type: "list",
    default: ["node_modules", ".git", ".obsidian", ".venv", ".deck-anhaenge", ".deck-papierkorb"],
    group: "dateien",
    section: "Explorer",
    label: "Ausgeblendete Namen",
    description: "Dateien und Ordner mit diesen Namen blendet der Explorer aus (Platzhalter * und ? erlaubt). Im Explorer lassen sie sich einblenden.",
    scope: "global",
  },
  {
    key: "files.showHidden",
    type: "bool",
    default: false,
    group: "dateien",
    basic: true,
    section: "Explorer",
    label: "Ausgeblendete anzeigen",
    description: "Zeigt auch Einträge, die auf ein Ausblende-Muster passen (abgeschwächt).",
    scope: "device",
  },
  {
    key: "files.uploadMaxMB",
    type: "number",
    default: 50,
    group: "dateien",
    basic: true,
    section: "Explorer",
    label: "Größter Upload",
    description: "Größere Dateien werden beim Hochladen abgelehnt.",
    scope: "global",
    min: 1,
    max: 2048,
    unit: "MB",
  },
  {
    key: "files.listMaxEntries",
    type: "number",
    default: 5000,
    group: "dateien",
    section: "Explorer",
    label: "Höchstens angezeigte Einträge pro Ordner",
    description: "Sehr große Ordner werden abgeschnitten (mit Hinweis).",
    scope: "global",
    min: 100,
    max: 100000,
    step: 100,
  },
  {
    key: "files.gitRefreshSeconds",
    type: "number",
    default: 30,
    group: "dateien",
    section: "Explorer",
    label: "git-Stand aktualisieren alle",
    description: "Branch und Änderungen der Projekte werden in diesem Abstand neu gelesen, solange der Explorer sichtbar ist. 0 = nur bei Änderungen.",
    scope: "device",
    min: 0,
    max: 3600,
    unit: "s",
  },
  {
    key: "stats.excludeFromTotals",
    type: "bool",
    default: false,
    group: "projekte",
    section: "Projekte",
    label: "Nicht in die Gesamtstatistik",
    description: "Dieses Projekt zählt in der Statistik aller Projekte nicht mit (z. B. Tests, Kopien, fremde Projekte). Wird im Datenordner von AgentDeck gespeichert, nicht im Projekt.",
    scope: "project",
  },
  {
    key: "projects.archiveFolder",
    type: "text",
    default: "_archiv",
    group: "projekte",
    section: "Projekte",
    label: "Archiv-Ordner",
    description: "Unterordner im Projektordner, in den „Archivieren“ ein Projekt verschiebt. Gibt es schon einen Ordner mit anderer Groß-/Kleinschreibung (z. B. _Archiv), wird dieser benutzt.",
    scope: "global",
  },
  {
    key: "projects.rulesFile",
    type: "select",
    default: "CLAUDE.md",
    group: "projekte",
    section: "Projekte",
    label: "Name der Regeldatei",
    description: "Dateiname der optionalen Regeldatei für neue Projekte (Vorlage: shared/defaults/project-rules.md).",
    scope: "global",
    options: [
      { value: "CLAUDE.md", label: "CLAUDE.md (Claude Code)" },
      { value: "AGENTS.md", label: "AGENTS.md (Codex u. a.)" },
    ],
  },
  {
    key: "projects.rulesByDefault",
    type: "bool",
    default: true,
    group: "projekte",
    basic: true,
    section: "Projekte",
    label: "Regeldatei standardmäßig anlegen",
    description: "Im Dialog „Neues Projekt“ ist „Regeldatei anlegen“ vorausgewählt.",
    scope: "global",
  },
  {
    key: "projects.refreshSeconds",
    type: "number",
    default: 30,
    group: "projekte",
    section: "Projekte",
    label: "Projektliste aktualisieren alle",
    description: "Branch, Änderungen und letzte Änderung werden in diesem Abstand neu gelesen, solange das Panel sichtbar ist. 0 = nur von Hand.",
    scope: "device",
    min: 0,
    max: 3600,
    unit: "s",
  },
  {
    key: "files.windowsDriveWiki",
    type: "text",
    default: "W:",
    group: "dateien",
    section: "Windows-Laufwerksbuchstaben",
    label: "Windows-Laufwerk für das Wiki",
    description: "Für „Windows-Pfad kopieren“ und anklickbare Windows-Pfade im Terminal (Samba-Freigabe „wiki“).",
    scope: "device",
  },
  {
    key: "files.windowsDriveProjects",
    type: "text",
    default: "P:",
    group: "dateien",
    section: "Windows-Laufwerksbuchstaben",
    label: "Windows-Laufwerk für die Projekte",
    description: "Für „Windows-Pfad kopieren“ und anklickbare Windows-Pfade im Terminal (Samba-Freigabe „projekte“).",
    scope: "device",
  },
  {
    key: "files.contextMenu",
    type: "list",
    default: [
      "file.projectInfo",
      "file.projectStats",
      "file.projectPublish",
      "-",
      "file.openEditor",
      "file.openPreview",
      "-",
      "file.aiHere",
      "file.shellHere",
      "-",
      "file.newFile",
      "file.newFolder",
      "file.rename",
      "file.move",
      "file.trash",
      "file.trashOpen",
      "-",
      "file.copyPath",
      "file.copyWindowsPath",
      "-",
      "file.download",
      "file.upload",
      "file.insertIntoSession",
      "file.gpuBlender",
      "file.gpuComfy",
      "file.gallery",
      "file.gitDiff",
      "-",
      "file.refresh",
    ],
    group: "dateien",
    section: "Explorer",
    label: "Kontextmenü",
    description: "Einträge und Reihenfolge des Kontextmenüs im Explorer (Aktions-IDs, „-“ = Trennlinie). Unpassende Einträge werden je Datei automatisch ausgelassen.",
    scope: "device",
  },
  {
    key: "files.longPressMs",
    type: "number",
    default: 500,
    group: "dateien",
    section: "Explorer",
    label: "Langdruck für das Kontextmenü",
    description: "Wie lange man am Handy auf einen Eintrag drücken muss.",
    scope: "device",
    min: 250,
    max: 2000,
    step: 50,
    unit: "ms",
  },
  {
    key: "preview.maxMB",
    type: "number",
    default: 2,
    group: "dateien",
    section: "Vorschau",
    label: "Größte Textdatei",
    description: "Größere Dateien zeigen Vorschau und Editor nur mit Hinweis (auf Wunsch trotzdem öffnen).",
    scope: "global",
    min: 0.1,
    max: 20,
    step: 0.1,
    unit: "MB",
  },
  {
    key: "preview.imageMaxMB",
    type: "number",
    default: 20,
    group: "dateien",
    section: "Vorschau",
    label: "Größtes Bild in der Vorschau",
    description: "",
    scope: "global",
    min: 1,
    max: 200,
    unit: "MB",
  },
  {
    key: "preview.embedDepth",
    type: "number",
    default: 2,
    group: "dateien",
    section: "Vorschau",
    label: "Tiefe eingebetteter Notizen",
    description: "Wie tief ![[Notiz]]-Einbettungen ineinander aufgelöst werden.",
    scope: "global",
    min: 0,
    max: 5,
  },
  {
    key: "preview.htmlScripts",
    type: "bool",
    default: true,
    group: "dateien",
    section: "Vorschau",
    label: "Skripte in HTML-Ansichten",
    description: "HTML-Dateien laufen abgeschottet (eigene Herkunft, kein Zugriff auf AgentDeck oder die Anmeldung). Aus: nur Darstellung, keine Skripte.",
    scope: "device",
  },
  {
    key: "preview.codeTheme",
    type: "select",
    default: "auto",
    group: "darstellung",
    section: "Farben und Theme",
    label: "Farben für Code in der Vorschau",
    description: "„Automatisch“ folgt Hell/Dunkel.",
    scope: "device",
    options: [
      { value: "auto", label: "Automatisch" },
      { value: "github-dark", label: "GitHub dunkel" },
      { value: "github-light", label: "GitHub hell" },
      { value: "one-dark-pro", label: "One Dark Pro" },
      { value: "nord", label: "Nord" },
    ],
  },
  {
    key: "editor.lineWrap",
    type: "bool",
    default: false,
    group: "dateien",
    basic: true,
    section: "Editor",
    label: "Zeilenumbruch",
    description: "Lange Zeilen im Editor umbrechen. Für Markdown gilt „Zeilenumbruch in Markdown“.",
    scope: "device",
  },
  {
    key: "editor.lineWrapMarkdown",
    type: "bool",
    default: true,
    group: "dateien",
    section: "Editor",
    label: "Zeilenumbruch in Markdown",
    description: "",
    scope: "device",
  },
  {
    key: "editor.autoReload",
    type: "bool",
    default: true,
    group: "dateien",
    basic: true,
    section: "Editor",
    label: "Von außen geänderte Dateien neu laden",
    description: "Ohne eigene ungespeicherte Änderungen wird die Datei automatisch neu geladen, sonst erscheint ein Hinweis.",
    scope: "device",
  },
  {
    key: "editor.markdownPreview",
    type: "bool",
    default: false,
    group: "dateien",
    basic: true,
    section: "Editor",
    label: "Markdown-Vorschau neben dem Editor",
    description: "Startwert; im Editor jederzeit umschaltbar.",
    scope: "device",
  },
  {
    key: "editor.trashFolder",
    type: "text",
    default: ".deck-papierkorb",
    group: "dateien",
    section: "Papierkorb",
    label: "Name des Papierkorbs",
    description: "Gelöschte Dateien landen in diesem Ordner im Stammordner (Unterordner mit Datum und Uhrzeit).",
    scope: "global",
  },
  {
    key: "editor.trashRetentionDays",
    type: "number",
    default: 30,
    group: "dateien",
    basic: true,
    section: "Papierkorb",
    label: "Papierkorb aufbewahren",
    description: "Ältere Einträge im Papierkorb löscht der tägliche Aufräum-Timer endgültig. 0 = nie automatisch löschen.",
    scope: "global",
    min: 0,
    max: 3650,
    unit: "Tage",
  },
  {
    key: "wiki.createTemplate",
    type: "bool",
    default: true,
    group: "projekte",
    section: "Wiki",
    label: "Leeres Wiki aus der Vorlage anlegen",
    description:
      "Nur bei einer Neuinstallation: Ist der Vault-Ordner beim ersten Start leer, legt AgentDeck einmalig ein fertiges Wiki an (Schema CLAUDE.md, index.md, log.md, Todo.md, sessions.md, Ordner, Hooks, gemeinsames Gedächtnis, git). Updates legen im Wiki nie etwas an, ein vorhandenes Wiki wird nie verändert.",
    scope: "global",
  },
  {
    key: "wiki.backupBeforeSession",
    type: "bool",
    default: true,
    group: "projekte",
    basic: true,
    section: "Wiki",
    label: "Vorab-Sicherung vor Sitzungen mit Wiki-Zugriff",
    description:
      "Vor jeder KI-Sitzung im Wiki oder mit „Wiki einbinden“ werden ungesicherte Änderungen im Vault angezeigt und als Commit „Manuelle Änderung – <Datum>“ gesichert. Danach zeigt das Wiki-Panel genau die Änderungen der Sitzung.",
    scope: "global",
  },
  {
    key: "wiki.snapshots",
    type: "select",
    default: "daily",
    group: "projekte",
    basic: true,
    section: "Wiki-Sicherungen",
    label: "Wiki automatisch sichern",
    description:
      "Sichert das ganze Wiki samt git-Verlauf in einen eigenen Ordner. Unveränderte Dateien brauchen dabei keinen zusätzlichen Platz; ohne Änderung entsteht keine neue Sicherung. Ansehen und Zurückholen gleich darunter oder im Wiki-Panel unter „Sicherungen“.",
    scope: "global",
    options: [
      { value: "daily", label: "Täglich" },
      { value: "weekly", label: "Wöchentlich" },
      { value: "off", label: "Aus" },
    ],
  },
  {
    key: "wiki.snapshotKeep",
    type: "number",
    default: 14,
    group: "projekte",
    basic: true,
    section: "Wiki-Sicherungen",
    label: "Automatische Wiki-Sicherungen behalten",
    description: "So viele automatische Sicherungen bleiben, ältere werden gelöscht. Von Hand angelegte bleiben, bis du sie löschst.",
    scope: "global",
    min: 1,
    max: 365,
  },
  {
    key: "wiki.snapshotDir",
    type: "text",
    default: "",
    group: "projekte",
    basic: true,
    section: "Wiki-Sicherungen",
    label: "Ordner für Wiki-Sicherungen",
    description:
      "Vollständiger Pfad auf dem Server, nicht im Wiki. Leer = im Datenordner von AgentDeck. Schreiben darf AgentDeck nur dort und unter dem Home-Ordner; für ein anderes Laufwerk dieses z. B. unter dem Home-Ordner einhängen. Vorhandene Sicherungen ziehen beim Ändern nicht mit um.",
    scope: "global",
  },
  {
    key: "wiki.autoFiles",
    type: "list",
    default: ["sessions.md"],
    group: "projekte",
    section: "Wiki",
    label: "Automatisch gepflegte Dateien",
    description:
      "Dateien im Wiki, die Werkzeuge selbst schreiben (z. B. sessions.md per Hook). Ihre Änderungen werden vor einer Sitzung still mitgesichert („Automatisch aktualisiert – …“) und lösen keine Rückfrage aus. Pfade relativ zum Wiki, eine Zeile je Datei.",
    scope: "global",
  },
  {
    key: "wiki.recentCount",
    type: "number",
    default: 25,
    group: "projekte",
    section: "Wiki",
    label: "Zuletzt geänderte Notizen",
    description: "So viele Notizen zeigt das Wiki-Panel unter „Zuletzt geändert“.",
    scope: "device",
    min: 5,
    max: 200,
  },
  {
    key: "wiki.historyCount",
    type: "number",
    default: 50,
    group: "projekte",
    section: "Wiki",
    label: "Einträge im Verlauf",
    description: "So viele Commits zeigt der Verlauf im Wiki-Panel.",
    scope: "device",
    min: 10,
    max: 1000,
  },
  {
    key: "wiki.quickLinks",
    type: "list",
    default: ["index.md", "log.md", "Todo.md", "sessions.md", "CLAUDE.md"],
    group: "projekte",
    basic: true,
    section: "Wiki",
    label: "Schnellzugriff",
    description: "Dateien im Vault (Pfad relativ zum Vault), die das Wiki-Panel oben als Knöpfe zeigt.",
    scope: "global",
  },
  {
    key: "files.searchMaxResults",
    type: "number",
    default: 500,
    group: "dateien",
    section: "Explorer",
    label: "Suche: höchstens Treffer",
    description: "Die Suche (rg) bricht nach so vielen Trefferzeilen ab; je Datei höchstens 50.",
    scope: "device",
    min: 50,
    max: 10000,
    step: 50,
  },
  {
    key: "gpu.pollSeconds",
    type: "number",
    default: 10,
    group: "gpu",
    label: "Abfrageintervall des Workers",
    description: "So oft fragt der GPU-Worker auf dem Windows-PC nach neuen Aufträgen und meldet sich (Herzschlag). Der Worker übernimmt den Wert beim nächsten Herzschlag.",
    scope: "global",
    min: 3,
    max: 300,
    unit: "s",
  },
  {
    key: "gpu.workerNetworks",
    type: "list",
    default: [],
    group: "gpu",
    label: "Erlaubte Netze für den Worker",
    description:
      "IPv4-Netze (z. B. 192.168.1.0/24), aus denen der Worker die Worker-Schnittstelle erreichen darf. Leer = LAN- und VPN-Netze aus /etc/agentdeck/config.json. Zugriffe über den Proxy zählen mit der echten Adresse (trustProxy).",
    scope: "global",
  },
  {
    key: "gpu.keepFinished",
    type: "number",
    default: 30,
    group: "gpu",
    label: "Beendete Aufträge in der Liste",
    description: "So viele beendete Aufträge (fertig, Fehler, abgebrochen, abgelehnt) zeigt das GPU-Panel, die neuesten zuerst. Ältere bleiben gespeichert, bis man sie entfernt.",
    scope: "global",
    min: 0,
    max: 500,
  },
  {
    key: "gpu.blenderDevice",
    type: "select",
    default: "AUTO",
    group: "gpu",
    label: "Render-Gerät für Blender (Cycles)",
    description:
      "Wird als --cycles-device übergeben, wenn der Auftrag selbst keins nennt. „Automatisch“ nimmt die schnellste Grafikkarte, die Blender auf dem PC des Workers findet (die Liste steht im GPU-Panel): OPTIX vor CUDA (NVIDIA; OPTIX ab GTX 900, am schnellsten mit RTX), HIP (AMD), oneAPI (Intel Arc), Metal (Mac). Ohne Grafikkarte oder mit einem Worker vor 0.14 gilt die Einstellung in Blender. Sind mehrere Karten desselben Verfahrens eingebaut, rendert Blender mit allen.",
    scope: "global",
    options: [
      { value: "AUTO", label: "Automatisch (beste erkannte Grafikkarte)" },
      { value: "", label: "wie in Blender eingestellt" },
      { value: "HIP", label: "HIP (AMD)" },
      { value: "OPTIX", label: "OPTIX (NVIDIA)" },
      { value: "CUDA", label: "CUDA (NVIDIA)" },
      { value: "ONEAPI", label: "oneAPI (Intel)" },
      { value: "METAL", label: "Metal (Mac)" },
      { value: "CPU", label: "CPU" },
    ],
  },
  {
    key: "gpu.approvalPopup",
    type: "bool",
    default: true,
    group: "gpu",
    label: "Popup bei neuen Freigaben",
    description: "Wartet ein GPU-Auftrag auf Freigabe, erscheint unten rechts ein Hinweis mit Prüfen, Freigeben, Ablehnen und „Alle dieser Sitzung freigeben“. Die Anzeige „Freigaben“ oben blinkt in jedem Fall.",
    scope: "device",
  },
  {
    key: "gpu.freeComfyBeforeBlender",
    type: "bool",
    default: true,
    group: "gpu",
    label: "Vor Blender den Grafikspeicher von ComfyUI freigeben",
    description: "Läuft ComfyUI, bittet der Worker es vor jedem Blender-Auftrag, Modelle aus dem Grafikspeicher zu entladen (/free). ComfyUI lädt sie beim nächsten eigenen Auftrag wieder.",
    scope: "global",
  },
  {
    key: "gpu.autoApprove.blender",
    type: "bool",
    default: false,
    group: "gpu",
    label: "Blender-Aufträge automatisch freigeben",
    description:
      "Achtung: Blender-Aufträge können Python-Skripte auf dem Windows-PC ausführen. Nur für einzelne, vertrauenswürdige Projekte einschalten (Projekt-Einstellungen). Standard: aus, jeder Auftrag wartet auf Freigabe.",
    scope: "project",
  },
  {
    key: "gpu.autoApprove.comfy",
    type: "bool",
    default: false,
    group: "gpu",
    label: "ComfyUI-Aufträge automatisch freigeben",
    description: "Achtung: Aufträge laufen dann ohne Blick auf den Workflow. Nur für einzelne Projekte einschalten (Projekt-Einstellungen). Standard: aus.",
    scope: "project",
  },
  {
    key: "gpu.wol.mac",
    type: "text",
    format: "mac",
    default: "",
    group: "gpu",
    section: "PC ein- und ausschalten",
    label: "MAC-Adresse des PCs",
    description: "Ziel für das Einschalten per Wake on LAN, z. B. 00:11:22:aa:bb:cc. Leer = die Adresse, die der Worker (ab 0.16) zuletzt gemeldet hat; sie steht im GPU-Panel.",
    scope: "global",
  },
  {
    key: "gpu.wol.broadcast",
    type: "text",
    format: "ipv4",
    default: "",
    group: "gpu",
    section: "PC ein- und ausschalten",
    label: "Broadcast-Adresse für Wake on LAN",
    description: "Dorthin schickt AgentDeck das Startsignal, z. B. 192.168.1.255. Leer = alle Netze, in denen AgentDeck selbst hängt. AgentDeck und der PC müssen im selben Netz sein.",
    scope: "global",
  },
  {
    key: "gpu.wol.port",
    type: "number",
    default: 9,
    group: "gpu",
    section: "PC ein- und ausschalten",
    label: "UDP-Port für Wake on LAN",
    description: "Üblich sind 9 und 7.",
    scope: "global",
    min: 1,
    max: 65535,
  },
  {
    key: "gpu.shutdownDelaySeconds",
    type: "number",
    default: 60,
    group: "gpu",
    section: "PC ein- und ausschalten",
    label: "Vorwarnzeit beim Herunterfahren",
    description: "So lange zeigt Windows die Warnung, bevor der PC herunterfährt. In dieser Zeit lässt es sich im GPU-Panel oder am PC (shutdown /a) abbrechen. Danach schließt Windows alle Programme, Ungespeichertes geht verloren.",
    scope: "global",
    min: 30,
    max: 600,
    unit: "s",
  },
  {
    key: "auth.sessionHours",
    type: "number",
    default: 12,
    group: "konto",
    basic: true,
    section: "Anmeldung",
    label: "Gültigkeit einer Anmeldung",
    description:
      "Nach dieser Zeit muss man sich neu anmelden. Gilt für neue Anmeldungen. Mit „unbegrenzt“ bleiben Geräte angemeldet, bis man sich abmeldet oder sie unter „Geräte“ abmeldet: Browser lassen eine Anmeldung höchstens 400 Tage gelten, AgentDeck verlängert sie darum bei jeder Nutzung (höchstens einmal am Tag). Achtung: Wer ein entsperrtes Gerät in die Hand bekommt, hat dann dauerhaft Zugriff auf Terminals und Dateien.",
    scope: "global",
    min: 0.25,
    max: 720,
    step: 0.25,
    unit: "h",
    unlimited: { value: 0, label: "unbegrenzt" },
  },
  {
    key: "firewall.autoOpen",
    type: "bool",
    default: true,
    group: "system",
    needs: "firewall",
    section: "Firewall",
    label: "Ports von Test-Servern automatisch öffnen",
    description:
      "Startet ein Programm von AgentDeck (Terminal, KI-Sitzung) einen Server, öffnet die Firewall der VM dessen Port für LAN und WireGuard; endet der Server, wird der Port wieder geschlossen. Braucht install.sh --with-firewall. Der Server muss auf allen Adressen lauschen (z. B. --host 0.0.0.0), nicht nur auf 127.0.0.1.",
    scope: "global",
  },
  {
    key: "firewall.portMin",
    type: "number",
    default: 3000,
    group: "system",
    showIf: { key: "firewall.autoOpen", equals: true },
    needs: "firewall",
    section: "Firewall",
    label: "Kleinster Port",
    description: "Nur Ports in diesem Bereich werden automatisch geöffnet. Liegt vor der VM eine weitere Firewall (z. B. Proxmox), muss sie diesen Bereich aus LAN und WireGuard durchlassen.",
    scope: "global",
    min: 1024,
    max: 65535,
    step: 1,
  },
  {
    key: "firewall.portMax",
    type: "number",
    default: 9999,
    group: "system",
    showIf: { key: "firewall.autoOpen", equals: true },
    needs: "firewall",
    section: "Firewall",
    label: "Größter Port",
    description: "Ab 32768 vergibt Linux zufällige Ports (z. B. interne Ports der KI-Programme); die sollten außerhalb des Bereichs bleiben.",
    scope: "global",
    min: 1024,
    max: 65535,
    step: 1,
  },
  {
    key: "firewall.excludePorts",
    type: "list",
    default: [],
    group: "system",
    showIf: { key: "firewall.autoOpen", equals: true },
    needs: "firewall",
    section: "Firewall",
    label: "Nie automatisch öffnen",
    description: "Ports oder Bereiche, je Zeile einer (z. B. 5432 oder 6000-6100). Der Port von AgentDeck, SSH und SMB sind ohnehin ausgenommen.",
    scope: "global",
  },
  {
    key: "firewall.alwaysOpen",
    type: "list",
    default: [],
    group: "system",
    showIf: { key: "firewall.autoOpen", equals: true },
    needs: "firewall",
    section: "Firewall",
    label: "Immer offen",
    description: "Diese Ports sind für LAN und WireGuard offen, auch wenn gerade kein Server darauf läuft (je Zeile ein Port oder Bereich, ab 1024).",
    scope: "global",
  },
  {
    key: "firewall.closeDelay",
    type: "number",
    default: 20,
    group: "system",
    showIf: { key: "firewall.autoOpen", equals: true },
    needs: "firewall",
    section: "Firewall",
    label: "Schließen nach",
    description: "So lange bleibt ein Port nach dem Ende des Servers noch offen, damit ein Neustart (z. B. nach einer Code-Änderung) ohne Lücke durchgeht.",
    scope: "global",
    min: 0,
    max: 3600,
    step: 5,
    unit: "s",
  },
  {
    key: "firewall.serverPopup",
    type: "bool",
    default: true,
    group: "system",
    needs: "firewall",
    section: "Firewall",
    label: "Laufende Server als Popup anzeigen",
    description:
      "Solange ein Server im Portbereich läuft, zeigt ein Fenster unten rechts Port, Programm, Zustand, Link und „Beenden“. Schließen blendet es aus, bis ein weiterer Server startet.",
    scope: "device",
  },
  {
    key: "firewall.notify",
    type: "bool",
    default: true,
    group: "system",
    showIf: { key: "firewall.autoOpen", equals: true },
    needs: "firewall",
    section: "Firewall",
    label: "Meldung beim Öffnen und Schließen",
    description: "Zeigt eine kurze Meldung mit Port und Programm, wenn AgentDeck einen Port öffnet oder schließt.",
    scope: "device",
  },
];

export const SETTINGS_BY_KEY: ReadonlyMap<string, SettingDef> = new Map(SETTINGS.map((s) => [s.key, s]));

// Früher vorhandene Einstellungen: stehen sie noch in einer Datei, werden sie still übergangen (keine Warnung)
export const REMOVED_SETTINGS: ReadonlySet<string> = new Set([
  "layout.saveDelayMs",
  "files.watchMaxEntries",
  "terminal.reconnectMaxSeconds",
  "gpu.offlineSeconds",
]);

// Feste Werte anstelle der entfernten Einstellungen
export const FIXED = {
  layoutSaveDelayMs: 1500,
  watchMaxEntries: 2000,
  reconnectMaxSeconds: 30,
} as const;

// Worker gilt als offline nach rund viereinhalb Abfrage-Abständen (bei 10 s: 45 s)
export function gpuOfflineSeconds(pollSeconds: number): number {
  return Math.max(15, Math.round(pollSeconds * 4.5));
}

export type SettingValue = SettingDef["default"];
export type SettingValues = Record<string, SettingValue>;

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SHORTCUT_RE = /^((Ctrl|Alt|Shift|Meta)\+)*[A-Za-z0-9]+$/;
const TEXT_FORMATS = {
  mac: /^[0-9a-fA-F]{2}([:-][0-9a-fA-F]{2}){5}$/,
  ipv4: /^((25[0-5]|2[0-4]\d|1?\d?\d)(\.(?!$)|$)){4}$/,
} as const;
// leer = Vorgabe des Programms (z. B. Projektordner)
const PATH_RE = /^(\/[A-Za-z0-9._\-/ ]*)?$/;

// Prüft einen einzelnen Wert gegen seine Definition. Gibt eine Fehlermeldung oder null zurück.
export function checkSettingValue(def: SettingDef, value: unknown, extraOptions: string[] = []): string | null {
  switch (def.type) {
    case "bool":
      return typeof value === "boolean" ? null : t("muss ja/nein sein");
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) return t("muss eine Zahl sein");
      if (def.unlimited && value === def.unlimited.value) return null;
      if (def.min !== undefined && value < def.min) return t("mindestens {min}", { min: def.min });
      if (def.max !== undefined && value > def.max) return t("höchstens {max}", { max: def.max });
      return null;
    }
    case "text":
      if (def.format && typeof value === "string" && value !== "" && !TEXT_FORMATS[def.format].test(value))
        return def.format === "mac" ? t("muss eine MAC-Adresse wie 00:11:22:aa:bb:cc sein") : t("muss eine IPv4-Adresse sein");
      return typeof value === "string" && value.length <= 500 ? null : t("muss Text sein (max. 500 Zeichen)");
    case "path":
      return typeof value === "string" && PATH_RE.test(value) && !value.includes("..")
        ? null
        : t("muss ein absoluter Pfad sein");
    case "color":
      return typeof value === "string" && COLOR_RE.test(value) ? null : t("muss eine Farbe wie #1a2b3c sein");
    case "shortcut":
      return typeof value === "string" && SHORTCUT_RE.test(value) ? null : t("muss ein Tastenkürzel wie Ctrl+Shift+P sein");
    case "list":
      return Array.isArray(value) && value.every((v) => typeof v === "string" && v.length <= 200) && value.length <= 200
        ? null
        : t("muss eine Liste von Texten sein");
    case "select": {
      if (typeof value !== "string") return t("ungültige Auswahl");
      const allowed = [...(def.options ?? []).map((o) => o.value), ...extraOptions];
      if (def.optionsFrom && extraOptions.length === 0) return null; // Optionen erst zur Laufzeit bekannt
      return allowed.includes(value) ? null : t("ungültige Auswahl");
    }
  }
}

export function levelAllowed(def: SettingDef, level: SettingLevel): boolean {
  return LEVEL_ORDER.indexOf(level) <= LEVEL_ORDER.indexOf(def.scope);
}

// Bereinigt gespeicherte Werte einer Ebene: unbekannte Schlüssel, falsche
// Ebene oder ungültige Werte werden verworfen (dann gilt die nächste Ebene) und gemeldet.
export function sanitizeSettings(
  raw: unknown,
  level: SettingLevel,
  label: string,
): { values: SettingValues; warnings: string[] } {
  const values: SettingValues = {};
  const warnings: string[] = [];
  if (raw === undefined || raw === null) return { values, warnings };
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return { values, warnings: [t("{label}: keine gültigen Einstellungen, Standardwerte werden verwendet", { label })] };
  }
  for (const [key, value] of Object.entries(raw)) {
    const def = SETTINGS_BY_KEY.get(key);
    if (!def && REMOVED_SETTINGS.has(key)) continue;
    if (!def) {
      warnings.push(t("{label}: unbekannte Einstellung „{key}\" wird ignoriert", { label, key }));
      continue;
    }
    if (!levelAllowed(def, level)) {
      warnings.push(t("{label}: „{key}\" darf auf dieser Ebene nicht gesetzt werden", { label, key }));
      continue;
    }
    const problem = checkSettingValue(def, value);
    if (problem) {
      warnings.push(t("{label}: „{key}\" ist ungültig ({problem}), Standardwert wird verwendet", { label, key, problem }));
      continue;
    }
    values[key] = value as SettingValue;
  }
  return { values, warnings };
}

export interface ResolvedSetting {
  value: SettingValue;
  origin: "standard" | SettingLevel;
}

export function resolveSetting(
  key: string,
  layers: Partial<Record<SettingLevel, SettingValues>>,
): ResolvedSetting {
  const def = SETTINGS_BY_KEY.get(key);
  if (!def) throw new Error(t("Unbekannte Einstellung {key}", { key }));
  for (const level of ["project", "device", "global"] as const) {
    const v = layers[level]?.[key];
    if (v !== undefined && levelAllowed(def, level)) return { value: v, origin: level };
  }
  return { value: def.default, origin: "standard" };
}

// Sichtbarkeit einer Einstellung im Formular. values = wirksame Werte (zum Prüfen von showIf).
export interface SettingViewContext {
  expert: boolean;
  mobile: boolean;
  firewall: boolean;
  value: (key: string) => SettingValue | undefined;
}

export function conditionMet(c: SettingCondition | undefined, value: (key: string) => SettingValue | undefined): boolean {
  if (!c) return true;
  const v = value(c.key);
  if (c.equals !== undefined && v !== c.equals) return false;
  if (c.notEquals !== undefined && v === c.notEquals) return false;
  return true;
}

// Alles außer dem Modus: Bedingung, Gerätetyp, Firewall, versteckt
export function settingApplies(def: SettingDef, ctx: SettingViewContext): boolean {
  if (def.hidden) return false;
  if (def.needs === "firewall" && !ctx.firewall) return false;
  if (def.onlyOn === "mobile" && !ctx.mobile && !ctx.expert) return false;
  return conditionMet(def.showIf, ctx.value);
}

export function settingVisible(def: SettingDef, ctx: SettingViewContext): boolean {
  return (ctx.expert || def.basic === true) && settingApplies(def, ctx);
}
