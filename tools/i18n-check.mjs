// Prüft die Übersetzungen (läuft in „npm run check“):
// - jeder Text in t("…") / tn(n, "…", "…") im Code hat eine englische Fassung in shared/src/i18n/en/*.ts
// - ebenso alle Beschriftungen aus dem Einstellungs-Schema (shared/src/settings.ts)
// - erstes Argument ist ein fester Text in "…" (kein Template-String), Platzhalter {x} stimmen überein
// Aufruf: node tools/i18n-check.mjs [--list] [--unused]
//   --list    alle fehlenden Texte ausgeben (sonst die ersten 40)
//   --unused  zusätzlich englische Einträge melden, die im Code nicht (mehr) vorkommen
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const args = new Set(process.argv.slice(2));
const { EN } = await import(new URL("../shared/src/i18n/en/index.ts", import.meta.url).href);
const { SETTINGS, SETTING_GROUPS, SETTING_SECTIONS } = await import(new URL("../shared/src/settings.ts", import.meta.url).href);

const DIRS = ["web/src", "server/src", "shared/src"];
const SKIP = [join("shared", "src", "i18n")];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (SKIP.some((s) => relative(root, p).startsWith(s))) continue;
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

// JS-String-Literal in "…" auswerten (Escapes wie \n, \", ä)
const unquote = (s) => JSON.parse(`"${s}"`);
const STR = String.raw`"((?:[^"\\\n]|\\.)*)"`;
const T_CALL = new RegExp(String.raw`(?<![\w.$])t\(\s*` + STR, "g");
const TN_CALL = new RegExp(String.raw`(?<![\w.$])tn\(\s*[^,]+?,\s*` + STR + String.raw`\s*,\s*` + STR, "g");
const T_BAD = /(?<![\w.$])tn?\(\s*[`']/g;

const used = new Map(); // deutscher Text → erste Fundstelle
const errors = [];
const add = (text, where) => {
  if (!text.trim()) return;
  if (!used.has(text)) used.set(text, where);
};

for (const dir of DIRS) {
  for (const file of walk(join(root, dir))) {
    const src = readFileSync(file, "utf8");
    // nur Dateien prüfen, die t/tn aus i18n.ts benutzen
    if (!/from\s+"[^"]*i18n\.ts"/.test(src)) continue;
    const rel = relative(root, file).replaceAll("\\", "/");
    const lineOf = (i) => src.slice(0, i).split("\n").length;
    for (const m of src.matchAll(T_CALL)) add(unquote(m[1]), `${rel}:${lineOf(m.index)}`);
    for (const m of src.matchAll(TN_CALL)) {
      add(unquote(m[1]), `${rel}:${lineOf(m.index)}`);
      add(unquote(m[2]), `${rel}:${lineOf(m.index)}`);
    }
    for (const m of src.matchAll(T_BAD)) errors.push(`${rel}:${lineOf(m.index)}: t() braucht einen festen Text in "…" (kein Template-String).`);
  }
}

// Einstellungs-Schema: wird in der Oberfläche über t(def.label) usw. übersetzt
for (const g of SETTING_GROUPS) add(g.label, "settings.ts (Gruppe)");
for (const s of SETTING_SECTIONS) add(s, "settings.ts (Abschnitt)");
for (const d of SETTINGS) {
  add(d.label, `settings.ts ${d.key}`);
  add(d.description, `settings.ts ${d.key}`);
  if (d.unit) add(d.unit, `settings.ts ${d.key} (Einheit)`);
  for (const o of d.options ?? []) add(o.label, `settings.ts ${d.key} (Option)`);
}

const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
const missing = [];
for (const [text, where] of used) {
  const en = EN[text];
  if (en === undefined) missing.push(`${where}: ${JSON.stringify(text)}`);
  else if (placeholders(en) !== placeholders(text)) errors.push(`${where}: Platzhalter passen nicht: ${JSON.stringify(text)} → ${JSON.stringify(en)}`);
  else if (!en.trim()) errors.push(`${where}: leere englische Fassung für ${JSON.stringify(text)}`);
}

if (args.has("--unused")) {
  const unused = Object.keys(EN).filter((k) => !used.has(k));
  if (unused.length) console.log(`Nicht (mehr) benutzt (${unused.length}):\n  ${unused.join("\n  ")}`);
}

if (missing.length) {
  const show = args.has("--list") ? missing : missing.slice(0, 40);
  errors.push(`Englische Fassung fehlt für ${missing.length} Text(e):\n  ${show.join("\n  ")}${show.length < missing.length ? "\n  … (alle mit --list)" : ""}`);
}

if (errors.length) {
  console.error(`Übersetzungen: ${errors.length} Problem(e)\n${errors.join("\n")}`);
  process.exit(1);
}
console.log(`Übersetzungen ok (${used.size} Texte, ${Object.keys(EN).length} englische Einträge).`);
