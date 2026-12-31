// HTTP-Aufrufe für Wiki-Panel, Vorab-Sicherung, Änderungen je Sitzung und Suche.
import type { SearchResponse, WikiChange, WikiHistoryEntry, WikiOverview, WikiSessionInfo, WikiSnapshotChange, WikiSnapshotState, WikiStatus, WikiRemoteSnapshot, WikiTargetInput, WikiTargetState } from "../../../shared/src/wiki.ts";
import { ApiRequestError } from "../api.ts";
import { fmtDateTime, t } from "../../../shared/src/i18n.ts";

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) throw new ApiRequestError(res.status, data as { error?: string });
  return data as T;
}

const qs = (o: Record<string, string | undefined>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
    .join("&");

export const wikiApi = {
  overview: () => req<WikiOverview>("GET", "/api/wiki/overview"),
  status: () => req<WikiStatus>("GET", "/api/wiki/status"),
  backup: () => req<{ commit: string | null }>("POST", "/api/wiki/backup", {}),
  sessions: () => req<{ sessions: WikiSessionInfo[] }>("GET", "/api/wiki/sessions"),
  changes: (id: string) => req<{ base: string; files: WikiChange[] }>("GET", `/api/wiki/sessions/${encodeURIComponent(id)}/changes`),
  accept: (id: string, paths?: string[]) => req<{ committed: number }>("POST", `/api/wiki/sessions/${encodeURIComponent(id)}/accept`, paths ? { paths } : {}),
  revert: (id: string, paths?: string[]) => req<{ reverted: number }>("POST", `/api/wiki/sessions/${encodeURIComponent(id)}/revert`, paths ? { paths } : {}),
  diff: (o: { session?: string; commit?: string; path: string }) => req<{ diff: string }>("GET", `/api/wiki/diff?${qs(o)}`),
  history: (limit?: number) => req<{ commits: WikiHistoryEntry[] }>("GET", `/api/wiki/history?${qs({ limit: limit ? String(limit) : undefined })}`),
  snapshots: () => req<WikiSnapshotState>("GET", "/api/wiki/snapshots"),
  snapshotCreate: () => req<{ started: true }>("POST", "/api/wiki/snapshots", {}),
  snapshotDelete: (id: string) => req<{ ok: true }>("DELETE", `/api/wiki/snapshots/${encodeURIComponent(id)}`),
  snapshotChanges: (id: string) => req<{ files: WikiSnapshotChange[]; total: number }>("GET", `/api/wiki/snapshots/${encodeURIComponent(id)}/changes`),
  snapshotRestore: (id: string, path?: string) => req<unknown>("POST", `/api/wiki/snapshots/${encodeURIComponent(id)}/restore`, path ? { path } : {}),
  snapshotUrl: (id: string, path?: string) => `/api/wiki/snapshots/${encodeURIComponent(id)}/download${path ? `?${qs({ path })}` : ""}`,
  targets: () => req<WikiTargetState>("GET", "/api/wiki/targets"),
  targetScan: (host: string, port: number) => req<{ keys: { line: string; fingerprint: string; type: string }[] }>("POST", "/api/wiki/targets/scan", { host, port }),
  targetLogin: (o: { type: string; clientId?: string; clientSecret?: string; target?: string }) => req<{ url: string }>("POST", "/api/wiki/targets/login", o),
  targetLoginFinish: (address: string, target?: string) => req<{ ok: true }>("POST", "/api/wiki/targets/login/finish", { address, ...(target ? { target } : {}) }),
  targetAdd: (t: WikiTargetInput) => req<{ started: true }>("POST", "/api/wiki/targets", t),
  targetUpload: (id: string) => req<{ started: true }>("POST", `/api/wiki/targets/${id}/upload`, {}),
  targetFetch: (id: string, snapshot: string) => req<{ started: true }>("POST", `/api/wiki/targets/${id}/fetch`, { snapshot }),
  targetSnapshots: (id: string) => req<{ snapshots: WikiRemoteSnapshot[] }>("GET", `/api/wiki/targets/${id}/snapshots`),
  targetPassword: (id: string) => req<{ password: string }>("POST", `/api/wiki/targets/${id}/password`, {}),
  targetEnabled: (id: string, enabled: boolean) => req<{ ok: true }>("POST", `/api/wiki/targets/${id}/enabled`, { enabled }),
  targetDelete: (id: string) => req<{ ok: true }>("DELETE", `/api/wiki/targets/${id}`),
  commitFiles: (hash: string) => req<{ files: { path: string; status: string }[] }>("GET", `/api/wiki/commits/${encodeURIComponent(hash)}`),
  search: (o: { root: string; path?: string; q: string; regex?: boolean; caseSensitive?: boolean; word?: boolean; glob?: string }) =>
    req<SearchResponse>(
      "GET",
      `/api/files/search?${qs({
        root: o.root,
        path: o.path,
        q: o.q,
        regex: o.regex ? "1" : undefined,
        case: o.caseSensitive ? "1" : undefined,
        word: o.word ? "1" : undefined,
        glob: o.glob,
      })}`,
    ),
};

export const fmtTime = (ms: number) => (ms ? fmtDateTime(ms) : "–");

export const STATUS_TEXT: Record<string, string> = { A: t("neu"), M: t("geändert"), D: t("gelöscht") };
