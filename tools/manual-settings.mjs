// Erzeugt docs/manual/{de,en}/14-settings-reference.md aus shared/src/settings.ts und den englischen Wörterbüchern.
// Aufruf: node tools/manual-settings.mjs  (nach Änderungen an Einstellungen; Handänderungen an Kapitel 14 gehen dabei verloren)
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../", import.meta.url)).replace(/[\\/]$/, "");
const { SETTINGS, SETTING_GROUPS, SETTING_SECTIONS } = await import(new URL("../shared/src/settings.ts", import.meta.url).href);
const { EN } = await import(new URL("../shared/src/i18n/en/index.ts", import.meta.url).href);

const tr = (lang, s) => (lang === "de" ? s : EN[s] ?? s);
const esc = (s) => s.replace(/\\/g, "\\\\").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\*/g, "\\*").replace(/_/g, "\\_").replace(/\|/g, "\\|");
const num = (lang, n) => n.toLocaleString(lang === "de" ? "de-DE" : "en-US", { maximumFractionDigits: 2 });
const THEME = { dark: { de: "Dunkel", en: "Dark" }, light: { de: "Hell", en: "Light" } };

function fmtDefault(lang, d) {
  const empty = lang === "de" ? "(leer)" : "(empty)";
  const v = d.default;
  switch (d.type) {
    case "bool":
      return v ? (lang === "de" ? "An" : "On") : lang === "de" ? "Aus" : "Off";
    case "select": {
      if (d.optionsFrom === "themes") return THEME[v]?.[lang] ?? `\`${v}\``;
      const o = (d.options ?? []).find((x) => x.value === v);
      return o ? esc(tr(lang, o.label)) : `\`${v}\``;
    }
    case "number":
      return `${num(lang, v)}${d.unit ? " " + tr(lang, d.unit) : ""}`;
    case "list":
      if (!v.length) return empty;
      if (v.length > 8) return lang === "de" ? `${v.length} Einträge` : `${v.length} entries`;
      return v.map((x) => `\`${x}\``).join(", ");
    default:
      return v === "" ? empty : `\`${v}\``;
  }
}

function range(lang, d) {
  if (d.type !== "number" || d.min === undefined) return "";
  const u = d.unit ? " " + tr(lang, d.unit) : "";
  const unl = d.unlimited
    ? lang === "de"
      ? `, oder ${esc(tr(lang, d.unlimited.label))} = ${num(lang, d.unlimited.value)}`
      : `, or ${esc(tr(lang, d.unlimited.label))} = ${num(lang, d.unlimited.value)}`
    : "";
  return lang === "de" ? ` *(Bereich ${num(lang, d.min)}–${num(lang, d.max)}${u}${unl})*` : ` *(range ${num(lang, d.min)}–${num(lang, d.max)}${u}${unl})*`;
}

function options(lang, d) {
  if (d.type !== "select" || !d.options || d.options.length < 2) return "";
  const list = d.options.map((o) => esc(tr(lang, o.label))).join(" / ");
  return lang === "de" ? ` *Auswahl: ${list}.*` : ` *Choices: ${list}.*`;
}

const LEVEL = { de: { global: "global", device: "Gerät", project: "Projekt" }, en: { global: "global", device: "device", project: "project" } };

function bySection(defs) {
  const map = new Map();
  for (const d of defs) {
    const k = d.section ?? "";
    map.set(k, [...(map.get(k) ?? []), d]);
  }
  const rank = (k) => (k === "" ? -1 : SETTING_SECTIONS.indexOf(k) === -1 ? 999 : SETTING_SECTIONS.indexOf(k));
  return [...map.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
}

function table(lang, defs) {
  const head = lang === "de" ? "| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |" : "| Setting | Key | Default | Level | Description |";
  const rows = defs.map((d) => {
    const desc = d.description ? esc(tr(lang, d.description)) : "–";
    return `| ${esc(tr(lang, d.label))} | \`${d.key}\` | ${fmtDefault(lang, d)} | ${LEVEL[lang][d.scope]} | ${desc}${options(lang, d)}${range(lang, d)} |`;
  });
  return [head, "|---|---|---|---|---|", ...rows].join("\n");
}

// Eingebettete Ansichten je Gruppe (wie GROUP_VIEWS in web/src/panels/settings/SettingsPanel.tsx)
const VIEWS = {
  darstellung: {
    de: "Unter den Einstellungen folgen **Leisten bearbeiten (Bereichsleiste, Zusatztasten, Kopfzeile)** – Reihenfolge, Sichtbarkeit und Untermenüs der Bereichsleiste, die Zusatz-Tastenleiste unter dem Terminal und die Statusanzeigen der Kopfzeile, sortiert per Ziehen oder mit den Pfeilen – und **Themes bearbeiten**: ein mitgeliefertes Theme mit **Duplizieren** kopieren und dann Farben, Schriften (Oberfläche, Editor, Terminal), Zeilenhöhe, **Dichte** und **Eckenradius** anpassen; Themes lassen sich auch exportieren und importieren.",
    en: "Below the settings you find **Edit bars (activity bar, extra keys, header)** – order, visibility and submenus of the activity bar, the extra keys below the terminal and the status indicators in the header, sorted by dragging or with the arrows – and **Edit themes**: copy a built-in theme with **Duplicate**, then adjust colors, fonts (interface, editor, terminal), line height, **Density** and **Corner radius**; themes can also be exported and imported.",
  },
  layout: {
    de: "Darunter: **Layout-Vorlagen** – Vorlagen anwenden, **Aktuelles Layout speichern …**, umbenennen, überschreiben, löschen, mit dem Stern **Als Standard setzen** (getrennt für Desktop und Handy), exportieren und importieren. Mehr dazu in [Oberfläche](03-interface.md).",
    en: "Below: **Layout templates** – apply templates, **Save current layout …**, rename, overwrite, delete, use the star to **Set as default** (separately for desktop and phone), export and import. More in [Interface](03-interface.md).",
  },
  ki: {
    de: "Am Ende der Gruppe steht **Freigaben (Auto-Modus)**: Zeilen, die AgentDeck in die Claude-Profile schreibt, damit die Sicherheitsprüfung des Auto-Modus genannte Server, Domains und Abläufe durchlässt. Speichern verlangt dein AgentDeck-Passwort. Siehe [KI-Sitzungen](04-ai-sessions.md).",
    en: "At the end of the group is **Approvals (auto mode)**: lines that AgentDeck writes into the Claude profiles so that the auto mode safety check lets the servers, domains and workflows named there through. Saving requires your AgentDeck password. See [AI sessions](04-ai-sessions.md).",
  },
  dateien: {
    de: "Nach „Windows-Laufwerksbuchstaben“ folgt **Netzlaufwerke**: Befehle zum Verbinden unter Windows und das Samba-Passwort. Siehe [Netzlaufwerke und SSH](09-network-drives-and-ssh.md).",
    en: "After “Windows drive letters” comes **Network drives**: commands for connecting on Windows and the Samba password. See [Network drives and SSH](09-network-drives-and-ssh.md).",
  },
  benachrichtigungen: {
    de: "Darunter: **Push auf diesem Gerät** – Push einrichten, testen und abschalten. Siehe [Benachrichtigungen](12-notifications.md).",
    en: "Below: **Push on this device** – set up, test and turn off push. See [Notifications](12-notifications.md).",
  },
  firewall: {
    de: "Darunter: **Zustand** der Firewall und **Server von AgentDeck** mit Port, Programm, Zustand, Link und **Beenden**. Siehe [Sicherheit und Zugang](15-security-and-access.md).",
    en: "Below: the firewall **Status** and **Servers from AgentDeck** with port, program, state, link and **Stop**. See [Security and access](15-security-and-access.md).",
  },
  system: {
    de: "Darunter: **AgentDeck-Updates** (Zweig, Version, Jetzt prüfen), **Neustart der VM** und **Systempakete (apt)**. Siehe [Updates und System](13-updates-and-system.md).",
    en: "Below: **AgentDeck updates** (branch, version, check now), **VM restart** and **System packages (apt)**. See [Updates and system](13-updates-and-system.md).",
  },
  tastenkuerzel: {
    de: "Diese Gruppe hat keine Einstellungen aus dem Schema, nur den Kürzel-Editor: Aktion suchen, **+ Kürzel** anklicken und die Tasten drücken; **Kürzel entfernen**, **Auf Standard zurücksetzen** oder **Alle auf Standard**. Mit **Nur belegte anzeigen** blendest du Aktionen ohne Kürzel aus. Konflikte werden oben aufgelistet. Kürzel gelten für dieses Gerät.",
    en: "This group has no schema settings, only the shortcut editor: search for an action, click **+ Shortcut** and press the keys; **Remove shortcut**, **Reset to default** or **Reset all to default**. **Show assigned only** hides actions without a shortcut. Conflicts are listed at the top. Shortcuts apply to this device.",
  },
  konto: {
    de: "Vor der Einstellung steht **Konto** mit **Passwort ändern** und **Geräte abmelden**, danach die Liste **Geräte**. Siehe [Sicherheit und Zugang](15-security-and-access.md).",
    en: "Before the setting comes **Account** with **Change password** and **Sign out devices**, followed by the **Devices** list. See [Security and access](15-security-and-access.md).",
  },
  daten: {
    de: "Diese Gruppe hat keine Einstellungen aus dem Schema, sondern **Export / Import** und **JSON (alle Einstellungen als Text)** – beschrieben [oben](#export-import-und-json).",
    en: "This group has no schema settings, but **Export / import** and **JSON (all settings as text)** – described [above](#export-import-and-json).",
  },
};

const T = {
  de: {
    file: "14-settings-reference.md",
    title: "# Einstellungen – Referenz",
    nav: "[English](../en/14-settings-reference.md) | [Deutsch](../de/14-settings-reference.md) · [← Übersicht](README.md)",
    intro: `Hier findest du jede Einstellung von AgentDeck: wie die Einstellungsseite aufgebaut ist, wie die Ebenen zusammenspielen und – je Gruppe – alle Einstellungen mit Schlüssel, Standardwert und Wirkung. Die Tabellen entsprechen dem Einstellungs-Schema der Oberfläche; Texte und Reihenfolge sind dieselben wie auf der Seite.

## Einstellungen öffnen

1. Klicke in der Bereichsleiste auf **Einstellungen** – oder öffne die Befehlspalette (Strg+Umschalt+P oder F1) und wähle das Panel **Einstellungen**. Die Einstellungen öffnen sich als Fenster über der Arbeitsfläche in voller Höhe; schließen mit X oder Esc. Als Tab in einen Bereich legst du sie über das Plus des Bereichs (**In diesem Bereich öffnen**).
2. Links stehen die Gruppen (z. B. **Darstellung**, **KI-Sitzungen**, **System & Updates**). Ein Klick zeigt die Einstellungen der Gruppe, geordnet nach Zwischenüberschriften, und darunter die eingebetteten Ansichten der Gruppe (z. B. Themes oder Geräte).
3. Jede Zeile zeigt Name, Beschreibung, den Schlüssel (z. B. \`ui.language\`) und, auf welchen Ebenen sie gilt: „gilt für alle Geräte“, „gilt global oder je Gerät“ oder „gilt global, je Gerät oder je Projekt“.

Geänderte Werte sind markiert; ein Schild neben dem Namen sagt, woher der Wert stammt (**Alle Geräte** oder **Dieses Gerät**).

## Ebenen: dieses Gerät, alle Geräte, Projekt

Jeder Browser ist in AgentDeck einem **Gerät** zugeordnet (z. B. „Büro-PC“ oder „Handy“, siehe [Sicherheit und Zugang](15-security-and-access.md#geräte-verwalten)). Ein Wert kann auf drei Ebenen gesetzt sein. Es gilt der genaueste:

**Projekt > Gerät > alle Geräte (global) > Standard**

- **Dieses Gerät:** gilt nur für den Browser, der diesem Gerät zugeordnet ist – praktisch z. B. für eine kleinere Terminal-Schrift am Handy.
- **Alle Geräte:** gilt überall, wo kein Gerätewert gesetzt ist.
- **Projekt:** einige Einstellungen lassen sich zusätzlich je Projekt setzen (Spalte „Ebene“ = Projekt). Das geht nicht auf der Einstellungsseite, sondern im Panel **Projekte** über **Projekt-Einstellungen …**. Werte dort gelten nur für dieses Projekt und haben Vorrang vor Gerät und global (siehe [Projekte](08-projects.md)).

Oben auf der Seite wählst du bei **Änderungen gelten für** zwischen **Dieses Gerät** und **Alle Geräte**. Darf eine Einstellung nur global gesetzt werden (Ebene „global“), steht bei „Dieses Gerät“ der Hinweis „wird global gespeichert“ – sie gilt dann trotzdem für alle Geräte.

Die Spalte **Ebene** in den Tabellen unten nennt die genaueste Ebene, auf der eine Einstellung gesetzt werden darf:

| Ebene | Bedeutung |
|---|---|
| global | nur für alle Geräte gemeinsam |
| Gerät | für alle Geräte oder je Gerät |
| Projekt | für alle Geräte, je Gerät oder je Projekt |

## Suchen

Das Feld **Einstellungen suchen …** oben links durchsucht Namen, Beschreibungen und Schlüssel aller Gruppen – auf Deutsch und Englisch gleichzeitig. Die Treffer erscheinen als Liste und lassen sich direkt ändern. Ein Klick auf eine Gruppe beendet die Suche. Findet sich nichts, steht dort „Keine Einstellung gefunden.“

## Werte ändern

- **Schalter** zeigen **An** oder **Aus** und wirken sofort.
- **Zahlen** übernimmst du mit der Eingabetaste oder wenn du das Feld verlässt. Liegt ein Wert außerhalb des erlaubten Bereichs, erscheint eine Warnung (z. B. „höchstens 80“) und der alte Wert bleibt.
- **Listen** haben einen Eintrag pro Zeile.
- **Pfade** müssen absolut sein (mit \`/\` beginnen); leer heißt meist „Vorgabe des Programms“.

## Zurücksetzen

1. **Eine Einstellung:** Klicke rechts neben dem Wert auf den runden Pfeil („Auf dieser Ebene zurücksetzen“). Er entfernt nur den Wert der gewählten Ebene (**Dieses Gerät** oder **Alle Geräte**); danach gilt die nächste Ebene. Ist der Knopf ausgegraut, gibt es auf dieser Ebene keinen eigenen Wert.
2. **Eine ganze Gruppe:** **Gruppe zurücksetzen** oben rechts entfernt alle Werte der Gruppe auf der gewählten Ebene.

## Export, Import und JSON

Die Gruppe **Sichern & JSON** hat zwei Ansichten.

**Export / Import** – eine Datei mit allen Einstellungen, Layout-Vorlagen, Themes, Geräten samt Layout, Bereichsleiste und Tastenkürzeln, etwa für ein Backup oder den Umzug auf ein neues System. Passwörter, API-Schlüssel und SSH-Schlüssel sind nie enthalten.

1. **Exportieren** lädt die Datei herunter (auch über die Befehlspalette: „Alle Einstellungen exportieren“).
2. **Importieren …** wählt eine Datei aus. Nach der Rückfrage „Einstellungen importieren?“ werden alle Einstellungen, Layout-Vorlagen, Themes und Geräte durch den Inhalt der Datei **ersetzt**.
3. Beim Import wird nur geprüft und gespeichert, nichts ausgeführt. Ungültige Teile meldet AgentDeck unter „Hinweise zum Import:“.

> **Tipp:** Exportiere vor einem Import, damit du zurück kannst.

**JSON (alle Einstellungen als Text)** – alle gesetzten Werte beider Ebenen in einem Editor, in der Form \`{ "global": {…}, "device": {…} }\`. „global“ gilt für alle Geräte, „device“ nur für dieses Gerät.

1. Werte bearbeiten. Ein fehlender Schlüssel bedeutet: kein eigener Wert (dann gilt der Standard).
2. **Speichern** prüft alles gegen das Schema. Unbekannte oder ungültige Werte werden abgelehnt und nichts gespeichert.
3. **Neu laden** verwirft deine Änderungen im Editor und zeigt den gespeicherten Stand.

> **Hinweis:** Werte, die beim Laden ungültig sind (z. B. von Hand in einer Datei geändert), ersetzt AgentDeck durch den Standard und zeigt oben einen Hinweis zur Konfiguration an.

## Alle Gruppen und Einstellungen

Die Spalte **Standard** zeigt den Wert, der gilt, solange nichts gesetzt ist. Bei Zahlen steht der erlaubte Bereich am Ende der Beschreibung.
`,
    langNote: "> **Hinweis:** Bei einer Neuinstallation fragt die Einrichtung nach der Sprache und setzt sie als globale Startsprache; ohne Eintrag gilt Deutsch. Mehr in [Updates und System](13-updates-and-system.md#sprache).",
    also: "Außerdem in dieser Gruppe",
    only: "In dieser Gruppe",
  },
  en: {
    file: "14-settings-reference.md",
    title: "# Settings reference",
    nav: "[English](../en/14-settings-reference.md) | [Deutsch](../de/14-settings-reference.md) · [← Overview](README.md)",
    intro: `This chapter lists every AgentDeck setting: how the settings page is organized, how the levels work together and – for each group – all settings with key, default value and effect. The tables match the settings schema of the interface; texts and order are the same as on the page.

## Opening the settings

1. Click **Settings** in the activity bar – or open the command palette (Ctrl+Shift+P or F1) and choose the **Settings** panel. Settings open as a window over the workspace at full height; close it with X or Esc. To put them into an area as a tab, use the area's plus button (**Open in this area**).
2. The groups are listed on the left (e.g. **Appearance**, **AI sessions**, **System & updates**). A click shows the group's settings, ordered by subheadings, followed by the group's embedded views (e.g. themes or devices).
3. Each row shows name, description, the key (e.g. \`ui.language\`) and which levels it applies to: “applies to all devices”, “global or per device” or “global, per device or per project”.

Changed values are highlighted; a badge next to the name tells you where the value comes from (**All devices** or **This device**).

## Levels: this device, all devices, project

Every browser is assigned to a **device** in AgentDeck (e.g. “Office PC” or “Phone”, see [Security and access](15-security-and-access.md#managing-devices)). A value can be set on three levels. The most specific one wins:

**Project > device > all devices (global) > default**

- **This device:** applies only to the browser assigned to this device – handy e.g. for a smaller terminal font on your phone.
- **All devices:** applies everywhere no device value is set.
- **Project:** some settings can also be set per project (column “Level” = project). This is not done on the settings page but in the **Projects** panel via **Project settings …**. Values there apply only to that project and take precedence over device and global (see [Projects](08-projects.md)).

At the top of the page, **Changes apply to** lets you choose between **This device** and **All devices**. If a setting may only be set globally (level “global”), “This device” shows the note “saved globally” – it then still applies to all devices.

The **Level** column in the tables below names the most specific level on which a setting may be set:

| Level | Meaning |
|---|---|
| global | only for all devices together |
| device | for all devices or per device |
| project | for all devices, per device or per project |

## Searching

The **Search settings …** field at the top left searches names, descriptions and keys of all groups – in English and German at the same time. Matches appear as a list and can be changed right there. Clicking a group ends the search. If nothing matches, you see “No setting found.”

## Changing values

- **Switches** show **On** or **Off** and take effect immediately.
- **Numbers** are applied with Enter or when you leave the field. If a value is outside the allowed range, a warning appears (e.g. “at most 80”) and the old value stays.
- **Lists** have one entry per line.
- **Paths** must be absolute (start with \`/\`); empty usually means “program default”.

## Resetting

1. **One setting:** Click the round arrow to the right of the value (“Reset on this level”). It only removes the value of the selected level (**This device** or **All devices**); the next level then applies. If the button is grayed out, there is no value of its own on this level.
2. **A whole group:** **Reset group** at the top right removes all of the group's values on the selected level.

## Export, import and JSON

The **Backup & JSON** group has two views.

**Export / import** – one file with all settings, layout templates, themes, devices including layout, activity bar and keyboard shortcuts, e.g. for a backup or moving to a new system. Passwords, API keys and SSH keys are never included.

1. **Export** downloads the file (also available in the command palette: “Export all settings”).
2. **Import …** lets you pick a file. After the prompt “Import settings?”, all settings, layout templates, themes and devices are **replaced** by the contents of the file.
3. Importing only checks and saves, nothing is executed. AgentDeck lists invalid parts under “Import notices:”.

> **Tip:** Export first so you can go back.

**JSON (all settings as text)** – all set values of both levels in an editor, in the form \`{ "global": {…}, "device": {…} }\`. “global” applies to all devices, “device” only to this device.

1. Edit the values. A missing key means: no value of its own (the default then applies).
2. **Save** checks everything against the schema. Unknown or invalid values are rejected and nothing is saved.
3. **Reload** discards your changes in the editor and shows the saved state.

> **Note:** Values that are invalid when loading (e.g. changed by hand in a file) are replaced by AgentDeck with the default, and a configuration notice appears at the top.

## All groups and settings

The **Default** column shows the value that applies as long as nothing is set. For numbers, the allowed range is at the end of the description.
`,
    langNote: "> **Note:** On a fresh installation, setup asks for the language and sets it as the global start language; without an entry, German applies. More in [Updates and system](13-updates-and-system.md#language).",
    also: "Also in this group",
    only: "In this group",
  },
};

for (const lang of ["de", "en"]) {
  const L = T[lang];
  const slug = (x) => x.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, "").replace(/ /g, "-");
  const out = [L.nav, "", L.title, "", L.intro, "@@TOC@@", ""];
  for (const g of SETTING_GROUPS) {
    out.push(`### ${tr(lang, g.label)} @@G@@`, "");
    const defs = SETTINGS.filter((s) => s.group === g.id);
    for (const [section, list] of bySection(defs)) {
      if (section) out.push(`#### ${tr(lang, section)}`, "");
      out.push(table(lang, list), "");
      if (list.some((d) => d.key === "ui.language")) out.push(L.langNote, "");
    }
    if (VIEWS[g.id]) out.push(`**${defs.length ? L.also : L.only}:** ${VIEWS[g.id][lang]}`, "");
  }
  // GitHub-Anker samt Zählern für doppelte Überschriften (z. B. „Terminal“ als Zwischenüberschrift und Gruppe)
  let text = out.join("\n").replace(/\n{3,}/g, "\n\n");
  const counts = new Map();
  const groupAnchors = [];
  let inCode = false;
  for (const line of text.split("\n")) {
    if (line.startsWith("```")) inCode = !inCode;
    const m = !inCode && /^(#{1,6}) (.*)$/.exec(line);
    if (!m) continue;
    const isGroup = m[2].endsWith(" @@G@@");
    const base = slug(m[2].replace(" @@G@@", ""));
    const n = counts.get(base) ?? 0;
    counts.set(base, n + 1);
    if (isGroup) groupAnchors.push(n ? `${base}-${n}` : base);
  }
  const toc = SETTING_GROUPS.map((g, i) => `[${tr(lang, g.label)}](#${groupAnchors[i]})`).join(" · ");
  text = text.replace("@@TOC@@", toc).replaceAll(" @@G@@", "");
  mkdirSync(`${ROOT}/docs/manual/${lang}`, { recursive: true });
  writeFileSync(`${ROOT}/docs/manual/${lang}/${L.file}`, text);
  console.log("written", lang, out.length);
}
