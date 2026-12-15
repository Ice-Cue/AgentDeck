// Freigaben für den Auto-Modus (autoMode.environment) der Claude-Profile.
// Gespeichert in <data>/automode.json. Fehlt die Datei, ändert AgentDeck in den
// Profilen nichts. Geschrieben wird nur autoMode.environment; alle anderen
// Einträge der settings.json bleiben, eine unlesbare Datei wird nicht angefasst.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AutoModeConfig, effectiveLines } from "../../../shared/src/automode.ts";
import { t } from "../../../shared/src/i18n.ts";

export interface StoredAutoMode extends AutoModeConfig {
  updatedAt: number;
}

type Json = Record<string, unknown>;

function readJsonObject(file: string): { data: Json | null; error: string | null } {
  if (!existsSync(file)) return { data: {}, error: null };
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return { data: null, error: t("settings.json ist kein JSON-Objekt.") };
    return { data: parsed as Json, error: null };
  } catch (err) {
    return { data: null, error: t("settings.json nicht lesbar: {fehler}", { fehler: (err as Error).message }) };
  }
}

function writeAtomic(file: string, text: string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text, { mode: 0o600 });
  renameSync(tmp, file);
}

export class AutoModeStore {
  private readonly file: string;
  private readonly backupRoot: string;

  constructor(dataDir: string) {
    this.file = join(dataDir, "automode.json");
    this.backupRoot = join(dataDir, "backups", "automode");
  }

  get(): StoredAutoMode | null {
    if (!existsSync(this.file)) return null;
    try {
      const raw = JSON.parse(readFileSync(this.file, "utf8")) as { updatedAt?: unknown } & Json;
      const cfg = AutoModeConfig.parse({ shared: raw.shared, profiles: raw.profiles });
      return { ...cfg, updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : 0 };
    } catch {
      return null; // kaputt → wie nicht eingerichtet, Profile bleiben unberührt
    }
  }

  // Neuer Sicherungsordner je Speichervorgang
  newBackupDir(): string {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    const dir = join(this.backupRoot, `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    return dir;
  }

  save(cfg: AutoModeConfig, backupDir: string): void {
    if (existsSync(this.file)) copyFileSync(this.file, join(backupDir, "automode.json"));
    writeAtomic(this.file, JSON.stringify({ ...cfg, updatedAt: Date.now() }, null, 2) + "\n");
  }

  // Was heute im Profil steht
  static current(configDir: string): { lines: string[] | null; error: string | null } {
    const { data, error } = readJsonObject(join(configDir, "settings.json"));
    if (!data) return { lines: null, error };
    const env = (data.autoMode as Json | undefined)?.environment;
    return { lines: Array.isArray(env) ? env.filter((x): x is string => typeof x === "string") : null, error: null };
  }

  // Liste in die settings.json des Profils schreiben. Gibt zurück, ob sich etwas geändert hat.
  // backupDir: vorher eine Kopie der Datei dort ablegen (beim Speichern in der Oberfläche).
  apply(profileId: string, configDir: string, backupDir?: string): { changed: boolean; error: string | null } {
    const cfg = this.get();
    if (!cfg) return { changed: false, error: null };
    const file = join(configDir, "settings.json");
    const { data, error } = readJsonObject(file);
    if (!data) return { changed: false, error };
    const lines = effectiveLines(cfg.shared, cfg.profiles[profileId]);
    const autoMode = typeof data.autoMode === "object" && data.autoMode !== null && !Array.isArray(data.autoMode) ? { ...(data.autoMode as Json) } : {};
    const before = JSON.stringify(autoMode.environment ?? null);
    if (lines.length) autoMode.environment = lines;
    else delete autoMode.environment;
    if (JSON.stringify(autoMode.environment ?? null) === before) return { changed: false, error: null };
    if (Object.keys(autoMode).length) data.autoMode = autoMode;
    else delete data.autoMode;
    mkdirSync(configDir, { recursive: true, mode: 0o700 });
    if (backupDir && existsSync(file)) copyFileSync(file, join(backupDir, `${profileId}-settings.json`));
    writeAtomic(file, JSON.stringify(data, null, 2) + "\n");
    return { changed: true, error: null };
  }
}
