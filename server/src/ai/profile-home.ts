// Eigenes Home je Profil für Werkzeuge ohne Config-Variable (Anbieterfeld profileHome, z. B. Antigravity):
// agy legt Anmeldung, Verlauf und Einstellungen in ~/.gemini ab. Damit jedes Profil ein eigenes Google-Konto
// haben kann, startet die Sitzung mit HOME=<Profil>/home. Dort liegt ein eigener .gemini-Ordner; alles andere
// aus dem echten Home (.ssh, .gitconfig, .local, .config, Projekte …) ist nur verknüpft, damit SSH, git und
// Programme in der Sitzung wie gewohnt funktionieren. Die Verknüpfungen werden bei jedem Start aufgefrischt.
//
// Das erste Profil, das so eingerichtet wird, übernimmt das bisherige ~/.gemini (Verknüpfung), also die schon
// vorhandene Anmeldung. Weitere Profile bekommen einen leeren .gemini-Ordner und melden sich selbst an.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { t } from "../../../shared/src/i18n.ts";

// Eigene Ordner je Profil (nicht verknüpft)
const OWN = new Set([".gemini"]);

export const profileHomeDir = (configDir: string): string => join(resolve(configDir), "home");

// Welches Profil hat das bisherige ~/.gemini übernommen? (eine Datei je Anbieter im Profil-Stammordner)
function claimFile(profilesRoot: string, providerId: string): string {
  return join(profilesRoot, `${providerId}-standardkonto`);
}

export function ensureProfileHome(opts: {
  realHome: string;
  configDir: string;
  profileId: string;
  providerId: string;
  profilesRoot: string;
  profileExists: (id: string) => boolean;
}): { home: string; warnings: string[] } {
  const warnings: string[] = [];
  const real = resolve(opts.realHome);
  const home = profileHomeDir(opts.configDir);
  mkdirSync(home, { recursive: true, mode: 0o700 });

  // Verknüpfungen auf das echte Home auffrischen
  let names: string[] = [];
  try {
    names = readdirSync(real);
  } catch (err) {
    warnings.push(t("Home {pfad} nicht lesbar: {fehler}", { pfad: real, fehler: (err as Error).message }));
  }
  const wanted = new Set(names.filter((n) => !OWN.has(n)));
  for (const n of wanted) {
    const link = join(home, n);
    const target = join(real, n);
    try {
      const st = lstatSync(link);
      if (!st.isSymbolicLink()) continue; // eigene Datei im Profil-Home bleibt
      if (readlinkSync(link) === target) continue;
      rmSync(link);
    } catch {
      /* fehlt */
    }
    try {
      symlinkSync(target, link);
    } catch (err) {
      warnings.push(`${link}: ${(err as Error).message}`);
    }
  }
  // Verknüpfungen auf inzwischen verschwundene Einträge entfernen
  for (const n of readdirSync(home)) {
    if (wanted.has(n) || OWN.has(n)) continue;
    const link = join(home, n);
    try {
      if (lstatSync(link).isSymbolicLink() && readlinkSync(link).startsWith(`${real}/`) && !existsSync(link)) rmSync(link);
    } catch {
      /* egal */
    }
  }

  // Eigener .gemini-Ordner: das erste Profil übernimmt das bisherige ~/.gemini
  const gem = join(home, ".gemini");
  let present = true;
  try {
    lstatSync(gem);
  } catch {
    present = false;
  }
  if (!present) {
    const file = claimFile(opts.profilesRoot, opts.providerId);
    let owner: string | null = null;
    try {
      owner = readFileSync(file, "utf8").trim() || null;
    } catch {
      owner = null;
    }
    const realGemini = join(real, ".gemini");
    if ((!owner || owner === opts.profileId || !opts.profileExists(owner)) && existsSync(realGemini)) {
      symlinkSync(realGemini, gem);
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, `${opts.profileId}\n`, { mode: 0o600 });
      renameSync(tmp, file);
    } else {
      mkdirSync(gem, { recursive: true, mode: 0o700 });
    }
  }
  return { home, warnings };
}
