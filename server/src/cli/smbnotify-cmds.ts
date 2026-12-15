// Befehlsliste für smbclient -c (agentdeck-smbnotify), ohne Seiteneffekte – damit testbar.
// smbclient trennt -c an JEDEM „;“, auch innerhalb von Anführungszeichen, und kennt kein
// Maskieren. Ein Dateiname wie `a;deltree *;b` würde sonst als eigener Befehl laufen
// (Konto deck-notify hat Schreibrechte). Solche Namen werden deshalb gar nicht gemeldet.

export const NOTIFY_DIR = ".agentdeck-notify"; // Hilfsordner für Meldungen in git-Ordnern (git übergeht ihn)

// Zeichen, die smbclient in -c nicht sicher übernehmen kann: Anführungszeichen, Befehlstrenner,
// Zeilenumbrüche und andere Steuerzeichen
const UNSAFE = /[";\x00-\x1f\x7f]/;
export const unsafeForSmbclient = (rel: string): boolean => UNSAFE.test(rel);

// Teil des Pfads ab dem ersten „.git“-Ordner (Wiki: oben, Projekte: <projekt>/.git), sonst undefined
export function gitPart(rel: string): string | undefined {
  if (rel === ".git" || rel.startsWith(".git/")) return rel;
  const i = rel.indexOf("/.git");
  if (i < 0) return undefined;
  const rest = rel.slice(i + 1);
  return rest === ".git" || rest.startsWith(".git/") ? rest : undefined;
}

const smbPath = (rel: string) => rel.split("/").join("\\");

// Baut die smbclient-Befehle für eine Liste relativer Pfade (POSIX).
// Rückgabe: Befehle und die tatsächlich gemeldeten Pfade (für die Echo-Sperre).
export function buildSmbCommands(batch: string[]): { cmds: string[]; reported: string[] } {
  const cmds: string[] = [];
  const reported: string[] = [];
  const gitDirs = new Set<string>();
  for (const rel of batch) {
    if (unsafeForSmbclient(rel)) continue;
    reported.push(rel);
    if (gitPart(rel) !== undefined) {
      // git-Dateien sind schreibgeschützt, setmode schlägt dort fehl (ACCESS_DENIED).
      // Stattdessen im Ordner kurz einen Hilfsordner anlegen und löschen: Samba meldet den Ordner.
      gitDirs.add(rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "");
      continue;
    }
    // Archiv-Attribut an und wieder aus: mindestens ein Schritt ändert es, Samba meldet
    cmds.push(`setmode "${smbPath(rel)}" +a`, `setmode "${smbPath(rel)}" -a`);
  }
  for (const dir of gitDirs) {
    const tmp = smbPath(dir ? `${dir}/${NOTIFY_DIR}` : NOTIFY_DIR);
    cmds.push(`mkdir "${tmp}"`, `rmdir "${tmp}"`);
  }
  return { cmds, reported };
}
