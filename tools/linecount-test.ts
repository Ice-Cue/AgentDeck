// Test für den Codezeilen-Zähler (server/src/projects/stats.ts).
// Aufruf: node tools/linecount-test.ts [ordner]  (mit Ordner zusätzlich dessen Statistik ausgeben)
import { countLines, langOf, projectLineStats } from "../server/src/projects/stats.ts";

let failed = 0;
function check(label: string, file: string, text: string, want: { code: number; comment: number; blank: number }) {
  const lang = langOf(file);
  if (!lang) {
    console.log(`FEHLER ${label}: keine Sprache für ${file}`);
    failed++;
    return;
  }
  const got = countLines(text, lang);
  const ok = got.code === want.code && got.comment === want.comment && got.blank === want.blank;
  if (!ok) failed++;
  console.log(`${ok ? "ok    " : "FEHLER"} ${label}: ${JSON.stringify(got)}${ok ? "" : ` erwartet ${JSON.stringify(want)}`}`);
}

check(
  "TypeScript",
  "a.ts",
  [
    "// Kopf",
    "import x from 'y';",
    "",
    "/* Block",
    "   über Zeilen */",
    'const url = "http://example.org"; // Rest',
    "const s = `mehr",
    "// in Vorlage`;",
    "/* a */ const b = 1;",
    "  ",
    "/** Doku */",
  ].join("\n") + "\n",
  { code: 5, comment: 4, blank: 2 },
);

check(
  "Python",
  "a.py",
  ['"""Modul-Doku', "zweite Zeile", '"""', "import os", "# Kommentar", 'x = "# kein Kommentar"', 'y = """mehrzeilig', 'noch"""', "", "def f():", '    """Doku."""', "    return 1"].join("\n"),
  { code: 6, comment: 5, blank: 1 },
);

check("Shell", "a.sh", "#!/bin/bash\n# Kommentar\n\necho \"# nein\"\nls # danach\n", { code: 2, comment: 2, blank: 1 });
check("HTML", "a.html", "<!-- a\nb -->\n<p>x</p>\n\n<!-- c --> <b>y</b>\n", { code: 2, comment: 2, blank: 1 });
check("CSS", "a.css", "/* x */\na { color: red; }\n\n", { code: 1, comment: 1, blank: 1 });
check("Lua", "a.lua", "--[[ block\nweiter ]]\n-- zeile\nprint(1)\n", { code: 1, comment: 3, blank: 0 });
check("PowerShell", "a.ps1", "<#\n Hilfe\n#>\n# x\nWrite-Host 'a'\r\n", { code: 1, comment: 4, blank: 0 });
check("Dockerfile", "Dockerfile", "FROM x\n# y\nRUN z\n", { code: 2, comment: 1, blank: 0 });

const dir = process.argv[2];
if (dir) {
  const s = await projectLineStats(dir, true);
  console.log(`\n${dir}: ${s.totals.code} Codezeilen, ${s.totals.comment} Kommentar, ${s.totals.blank} leer, ${s.files} Dateien, ${s.skipped} übersprungen, ${s.durationMs} ms, Quelle ${s.source}`);
  for (const l of s.languages) console.log(`  ${l.category.padEnd(6)} ${l.name.padEnd(14)} ${String(l.files).padStart(5)} ${String(l.code).padStart(8)} ${String(l.comment).padStart(7)} ${String(l.blank).padStart(7)}`);
}

if (failed) {
  console.log(`\n${failed} Test(s) fehlgeschlagen`);
  process.exit(1);
}
console.log("\nalle Tests ok");
