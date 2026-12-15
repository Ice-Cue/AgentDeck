// Prüft shared/defaults/changelog.json: aktuelle Version hat einen Eintrag (darüber höchstens einer für die
// nächste, noch nicht veröffentlichte Version), kein Eintrag ist leer,
// Versionen absteigend und eindeutig, englische Fassung items_en (ab 0.3.0 Pflicht) passt zu items.
// Läuft in „npm run check“.
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
// Vorabstände vom Zweig beta ("0.3.1-beta.3", bis 0.3.0 "-test.N") gehören zum Eintrag ihrer Version ("0.3.1")
const { version: fullVersion } = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
if (!/^\d+\.\d+\.\d+(-(beta|test)\.\d+)?$/.test(fullVersion)) {
  console.error(`Changelog: ungültige Version ${fullVersion} in package.json (erlaubt: 0.3.1 oder 0.3.1-beta.3).`);
  process.exit(1);
}
const version = fullVersion.replace(/-.*$/, "");
const testBuild = version !== fullVersion;
const log = JSON.parse(readFileSync(new URL("shared/defaults/changelog.json", root), "utf8"));
const errors = [];
const cmp = (a, b) => {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
};
if (!Array.isArray(log) || log.length === 0) errors.push("changelog.json ist leer.");
else {
  // Die laufende Version braucht einen Eintrag; darüber darf höchstens ein noch nicht veröffentlichter stehen
  // (Änderungen werden gesammelt, die Version erst beim Push erhöht)
  const at = log.findIndex((e) => e.version === version);
  // Ein Vorabstand braucht den Eintrag seiner kommenden Version ganz oben
  if (testBuild && at !== 0) errors.push(`Vorabstand ${fullVersion}: oberster Eintrag muss ${version} sein.`);
  if (at === -1) errors.push(`Eintrag für die aktuelle Version ${version} fehlt.`);
  else if (at > 1) errors.push(`Über ${version} stehen ${at} Einträge; erlaubt ist höchstens einer für die nächste Version.`);
  else if (at === 1 && cmp(log[0].version, version) <= 0) errors.push(`Der oberste Eintrag ${log[0].version} muss neuer als ${version} sein.`);
  log.forEach((e, i) => {
    if (!/^\d+\.\d+\.\d+$/.test(e.version ?? "")) errors.push(`Eintrag ${i}: ungültige Version.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date ?? "")) errors.push(`${e.version}: Datum fehlt (JJJJ-MM-TT).`);
    if (!Array.isArray(e.items) || e.items.length === 0 || e.items.some((t) => typeof t !== "string" || !t.trim()))
      errors.push(`${e.version}: keine oder leere Einträge.`);
    // Englische Fassung (items_en): ab 0.3.0 Pflicht; wo vorhanden, gleich viele nicht-leere Einträge wie items
    if (e.items_en === undefined) {
      if (/^\d+\.\d+\.\d+$/.test(e.version ?? "") && cmp(e.version, "0.3.0") >= 0) errors.push(`${e.version}: items_en (englische Fassung) fehlt.`);
    } else if (!Array.isArray(e.items_en) || e.items_en.some((t) => typeof t !== "string" || !t.trim()))
      errors.push(`${e.version}: items_en muss eine Liste nicht-leerer Texte sein.`);
    else if (Array.isArray(e.items) && e.items_en.length !== e.items.length)
      errors.push(`${e.version}: items_en hat ${e.items_en.length} Einträge, items ${e.items.length}.`);
    if (i > 0 && cmp(log[i - 1].version, e.version) <= 0) errors.push(`${e.version}: Reihenfolge (neueste zuerst) oder doppelt.`);
  });
}
if (errors.length) {
  console.error("Changelog:\n- " + errors.join("\n- "));
  process.exit(1);
}
const pending = log[0].version !== version ? `, vorgemerkt ${log[0].version}` : "";
console.log(`Changelog ok (${log.length} Versionen, aktuell ${fullVersion}${pending}).`);
