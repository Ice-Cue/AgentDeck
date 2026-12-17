// AgentDeck Desktop (App für Windows und Linux, Ordner desktop/): neuestes veröffentlichtes Release für die Einstellungen
// (Download, Update-Hinweis in der App). Quelle sind die GitHub-Releases mit Tag desktop-v<version> im
// AgentDeck-Repo. Zwischengespeichert (6 h, nach einem Fehler 10 min), damit nicht jeder Aufruf GitHub fragt.
import type { FastifyInstance } from "fastify";
import type { DesktopRelease, DesktopReleaseInfo } from "../../shared/src/api.ts";
import { t } from "../../shared/src/i18n.ts";
import { compareVersions, VERSION_RE } from "../../shared/src/version.ts";

export const DESKTOP_REPO = "Ice-Cue/AgentDeck";
const API = `https://api.github.com/repos/${DESKTOP_REPO}/releases?per_page=50`;
const DOWNLOAD_PREFIX = `https://github.com/${DESKTOP_REPO}/releases/download/`;
const OK_MS = 6 * 3600_000;
const FAIL_MS = 10 * 60_000;

interface GhRelease {
  tag_name?: string;
  draft?: boolean;
  prerelease?: boolean;
  html_url?: string;
  published_at?: string | null;
  assets?: { name?: string; browser_download_url?: string }[];
}

// Neuestes passendes Release aus der Antwort von GitHub (GitHub sortiert nach Datum; wir nach Version)
export function pickDesktopRelease(list: unknown): DesktopRelease | null {
  if (!Array.isArray(list)) return null;
  let best: DesktopRelease | null = null;
  for (const r of list as GhRelease[]) {
    const tag = typeof r?.tag_name === "string" ? r.tag_name : "";
    if (!tag.startsWith("desktop-v") || r.draft || r.prerelease) continue;
    const version = tag.slice("desktop-v".length);
    if (!VERSION_RE.test(version)) continue;
    const asset = (re: RegExp) => {
      const a = (r.assets ?? []).find((x) => typeof x?.name === "string" && re.test(x.name));
      const url = a?.browser_download_url;
      return typeof url === "string" && url.startsWith(DOWNLOAD_PREFIX) ? url : null;
    };
    const setupUrl = asset(/_x64-setup\.exe$/i);
    const appImageUrl = asset(/_amd64\.AppImage$/i);
    const debUrl = asset(/_amd64\.deb$/i);
    // ohne Installationsdatei für irgendein System kein brauchbares Release
    if (!setupUrl && !appImageUrl && !debUrl) continue;
    const rel: DesktopRelease = {
      version,
      setupUrl,
      portableUrl: asset(/portab(le|el)\.exe$/i),
      appImageUrl,
      debUrl,
      releaseUrl: typeof r.html_url === "string" && r.html_url.startsWith(`https://github.com/${DESKTOP_REPO}/`) ? r.html_url : null,
      publishedAt: r.published_at ? Date.parse(r.published_at) || null : null,
    };
    if (!best || compareVersions(rel.version, best.version) > 0) best = rel;
  }
  return best;
}

export function registerDesktopRoutes(app: FastifyInstance): void {
  let cache: { at: number; info: DesktopReleaseInfo } | null = null;

  const load = async (): Promise<DesktopReleaseInfo> => {
    try {
      const res = await fetch(API, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "AgentDeck" },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { release: pickDesktopRelease(await res.json()), checkedAt: Date.now(), error: null };
    } catch (err) {
      return { release: cache?.info.release ?? null, checkedAt: Date.now(), error: t("GitHub nicht erreichbar: {fehler}", { fehler: (err as Error).message }) };
    }
  };

  app.get("/api/desktop/latest", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req) => {
    const refresh = (req.query as { refresh?: string }).refresh === "1";
    const age = cache ? Date.now() - cache.at : Infinity;
    if (!cache || age > (cache.info.error ? FAIL_MS : OK_MS) || (refresh && age > 30_000)) cache = { at: Date.now(), info: await load() };
    return cache.info;
  });
}
