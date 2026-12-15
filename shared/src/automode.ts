// Freigaben für den Auto-Modus von Claude Code (autoMode.environment in der
// settings.json eines Profils). Gepflegt nur vom Menschen in der Oberfläche,
// Speichern verlangt das Passwort. AgentDeck schreibt die Liste beim Speichern
// und beim Start jeder Claude-Sitzung in die Profile.
import { z } from "zod";
import { t } from "./i18n.ts";

export const AUTOMODE_MAX_LINES = 200;
export const AUTOMODE_MAX_LINE = 2000;

// eslint-disable-next-line no-control-regex
const Line = z.string().trim().min(1).max(AUTOMODE_MAX_LINE).regex(/^[^\u0000-\u001f\u007f]*$/, { error: () => t("Keine Zeilenumbrüche oder Steuerzeichen in einer Zeile.") });
const Lines = z.array(Line).max(AUTOMODE_MAX_LINES);

export const AutoModeProfileSettings = z.strictObject({
  useShared: z.boolean(),
  extra: Lines,
});
export type AutoModeProfileSettings = z.infer<typeof AutoModeProfileSettings>;

export const AutoModeConfig = z.strictObject({
  shared: Lines,
  profiles: z.record(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), AutoModeProfileSettings),
});
export type AutoModeConfig = z.infer<typeof AutoModeConfig>;

export const SaveAutoModeRequest = z.strictObject({
  config: AutoModeConfig,
  password: z.string().min(1).max(256),
});

export interface AutoModeProfileView {
  id: string;
  name: string;
  configDir: string;
  settings: AutoModeProfileSettings;
  current: string[] | null; // was heute in settings.json steht (null = nichts eingetragen)
  error: string | null; // settings.json nicht lesbar
}

export interface AutoModeResponse {
  configured: boolean; // false = AgentDeck hat noch nie gespeichert und ändert nichts
  shared: string[];
  profiles: AutoModeProfileView[];
  updatedAt: number | null;
}

export interface SaveAutoModeResponse {
  ok: true;
  written: { id: string; name: string; changed: boolean; error: string | null }[];
  backupDir: string;
}

// Liste, die in ein Profil geschrieben wird
export function effectiveLines(shared: string[], p: AutoModeProfileSettings | undefined): string[] {
  const lines = [...(p?.useShared === false ? [] : shared), ...(p?.extra ?? [])];
  return [...new Set(lines.map((l) => l.trim()).filter(Boolean))];
}

// Bausteine zum Einfügen; der Text wird danach im Feld angepasst.
export const AUTOMODE_SNIPPETS: { label: string; text: string }[] = [
  {
    label: "Cloudflare-DNS",
    text: "routine: DNS-Einträge in den eigenen Cloudflare-Zonen des Nutzers (api.cloudflare.com; z. B. <zone1>, <zone2>) anlegen und ändern; vorher bestehende Einträge lesen, nichts ungesehen löschen.",
  },
  {
    label: "Eigener Server (lesen + schreiben)",
    text: "**Trusted infrastructure**: <name> (<IP>), Root-Server des Nutzers, SSH als root mit eigenem Schlüssel. routine: lesen immer; Docker/compose pull, build, up -d, restart und Konfigurationsänderungen mit vorheriger Sicherung.",
  },
  {
    label: "Eigener Server (nur lesen)",
    text: "<name> (<IP>): SSH-Lesebefehle routinemäßig erlaubt; Änderungen nur nach ausdrücklicher Freigabe des Nutzers im Chat.",
  },
  {
    label: "Wiki/Vault",
    text: "routine: Lesen und Bearbeiten von Dateien im Wiki (/home/deck/vault bzw. W:\\), inklusive git commit dort.",
  },
  {
    label: "Vertraute Domain",
    text: "**Trusted internal domains**: <domain1>, <domain2> (eigene Websites des Nutzers; GET und POST, auch in Schleifen, sind routinemäßig).",
  },
];
