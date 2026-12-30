// HTTP-Aufrufe fürs Panel „Speicherplatz“
import type { CleanResult, StorageState } from "../../../shared/src/storage.ts";
import { ApiRequestError } from "../api.ts";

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

export const storageApi = {
  state: () => req<StorageState>("GET", "/api/storage"),
  scan: () => req<{ started: true }>("POST", "/api/storage/scan", {}),
  clean: (ids: string[]) => req<CleanResult>("POST", "/api/storage/clean", { ids }),
};
