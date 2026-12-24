// Zugriff auf die Datei-API und gemeinsamer Zustand (Stammordner, Überwachung,
// aktive Datei). Explorer, Vorschau, Editor, Galerie und Änderungsansicht nutzen das.
import { useSyncExternalStore } from "react";
import type { FileContent, FileListResponse, FileRoot, GalleryImagesResponse, GitInfo, SaveFileResponse, ServerEvent } from "../../../shared/src/api.ts";
import { fmtDateTime } from "../../../shared/src/i18n.ts";
import { mediaMime } from "../../../shared/src/media.ts";
import { ApiRequestError } from "../api.ts";
import { sendLive } from "../live.ts";

export interface FileRef {
  root: string;
  path: string;
}

export const refKey = (r: FileRef) => `${r.root}\0${r.path}`;
export const sameRef = (a: FileRef | null | undefined, b: FileRef | null | undefined) => !!a && !!b && a.root === b.root && a.path === b.path;
export const parentPath = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
export const baseName = (p: string) => p.split("/").pop() ?? p;
export const joinPath = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);
export const extOf = (p: string) => {
  const b = baseName(p);
  const i = b.lastIndexOf(".");
  return i > 0 ? b.slice(i + 1).toLowerCase() : "";
};
export const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp", "ico"]);
export const isImage = (p: string) => IMAGE_EXTS.has(extOf(p));
export const isMedia = (p: string) => !!mediaMime(extOf(p));
export const isAudio = (p: string) => !!mediaMime(extOf(p))?.startsWith("audio/");
// Nur zum Ansehen (Bild, Video, Audio): öffnet in der Vorschau statt im Editor
export const isViewOnly = (p: string) => isImage(p) || isMedia(p);

const q = (r: Partial<FileRef> & Record<string, string | undefined>) =>
  Object.entries(r)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
    .join("&");

async function req<T>(method: string, url: string, body?: unknown, okStatuses: number[] = []): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok && !okStatuses.includes(res.status)) throw new ApiRequestError(res.status, data as { error?: string });
  return data as T;
}

export const rawUrl = (r: FileRef, download = false) => `/api/files/raw?${q({ root: r.root, path: r.path, ...(download ? { download: "1" } : {}) })}`;

export const filesApi = {
  roots: () => req<{ roots: FileRoot[]; warnings: string[] }>("GET", "/api/files/roots"),
  list: (r: FileRef) => req<FileListResponse>("GET", `/api/files/list?${q({ root: r.root, path: r.path })}`),
  git: (root: string, paths: string[]) => req<{ results: Record<string, GitInfo | null> }>("POST", "/api/files/git", { root, paths }),
  content: (r: FileRef, force = false) => req<FileContent>("GET", `/api/files/content?${q({ root: r.root, path: r.path, ...(force ? { force: "1" } : {}) })}`),
  save: (r: FileRef, content: string, baseHash: string | null, force = false) =>
    req<SaveFileResponse>("PUT", "/api/files/content", { root: r.root, path: r.path, content, baseHash, ...(force ? { force } : {}) }, [409]),
  mkdir: (dir: FileRef, name: string) => req<{ ok: true; path: string }>("POST", "/api/files/mkdir", { root: dir.root, path: dir.path, name }),
  rename: (r: FileRef, name: string) => req<{ ok: true; path: string }>("POST", "/api/files/rename", { root: r.root, path: r.path, name }),
  trash: (r: FileRef) => req<{ ok: true; trashPath: string }>("POST", "/api/files/trash", { root: r.root, path: r.path }),
  move: (r: FileRef, toDir: FileRef) =>
    req<{ ok: true; path: string; root: string }>("POST", "/api/files/move", { root: r.root, path: r.path, toRoot: toDir.root, toDir: toDir.path }),
  trashList: (root: string) => req<{ trash: string; items: TrashItem[] }>("GET", `/api/files/trash?root=${encodeURIComponent(root)}`),
  trashRestore: (root: string, id: string) => req<{ ok: true; path: string; renamed: boolean }>("POST", "/api/files/trash/restore", { root, id }),
  viewUrl: (r: FileRef, scripts: boolean) => req<{ url: string }>("POST", "/api/files/view-token", { root: r.root, path: r.path, scripts }),
  // Galerie: null = alle Bilder auf dem Server, sonst dieser Ordner (wahlweise mit Unterordnern)
  images: (folder: FileRef | null, recursive: boolean) =>
    req<GalleryImagesResponse>("GET", `/api/files/images${folder ? `?${q({ root: folder.root, path: folder.path, ...(recursive ? { recursive: "1" } : {}) })}` : ""}`),
  index: (root: string) => req<{ files: string[] }>("GET", `/api/files/index?${q({ root })}`),
  backlinks: (r: FileRef) => req<{ files: string[] }>("GET", `/api/files/backlinks?${q({ root: r.root, path: r.path })}`),
  gitdiff: (r: FileRef) => req<{ diff: string; repo: string | null; untracked: boolean }>("GET", `/api/files/gitdiff?${q({ root: r.root, path: r.path })}`),
  pngmeta: (r: FileRef) => req<{ meta: { width: number; height: number; text: Record<string, string> } | null }>("GET", `/api/files/pngmeta?${q({ root: r.root, path: r.path })}`),
  upload: async (dir: FileRef, file: File, overwrite: boolean): Promise<{ status: number; error?: string }> => {
    const res = await fetch(`/api/files/upload?${q({ root: dir.root, path: dir.path, name: file.name, ...(overwrite ? { overwrite: "1" } : {}) })}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/x-agentdeck-upload" },
      body: file,
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return { status: res.status, ...(data.error ? { error: data.error } : {}) };
  },
};

// Eintrag im Papierkorb (id = <Zeitstempel>/<ursprünglicher Pfad>)
export interface TrashItem {
  id: string;
  path: string;
  deletedAt: number;
  isDir: boolean;
}

// ---------- Stammordner (gemeinsam geladen) ----------
let roots: FileRoot[] = [];
let rootsLoaded = false;
let rootsLoading: Promise<void> | null = null;
const rootListeners = new Set<() => void>();

export function reloadRoots(): Promise<void> {
  rootsLoading ??= filesApi
    .roots()
    .then((r) => {
      roots = Array.isArray(r.roots) ? r.roots : [];
      rootsLoaded = true;
      for (const l of rootListeners) l();
    })
    .finally(() => {
      rootsLoading = null;
    });
  return rootsLoading;
}

export function useRoots(): { roots: FileRoot[]; loaded: boolean } {
  const list = useSyncExternalStore(
    (l) => {
      rootListeners.add(l);
      if (!rootsLoaded) void reloadRoots().catch(() => {});
      return () => rootListeners.delete(l);
    },
    () => roots,
  );
  return { roots: list, loaded: rootsLoaded };
}

export function rootById(id: string): FileRoot | undefined {
  return roots.find((r) => r.id === id);
}

export async function ensureRoots(): Promise<FileRoot[]> {
  if (!rootsLoaded) await reloadRoots();
  return roots;
}

export function absPath(r: FileRef): string | null {
  const root = rootById(r.root);
  if (!root) return null;
  return r.path ? `${root.path.replace(/\/$/, "")}/${r.path}` : root.path;
}

// Absoluter Pfad → Stammordner + relativer Pfad (der genaueste Stammordner gewinnt)
// host: nur Stammordner dieses SSH-Hosts; ohne host nur Ordner auf der VM
export function refFromAbs(abs: string, host?: string | null): FileRef | null {
  let best: FileRoot | undefined;
  for (const r of roots) {
    if ((r.host ?? null) !== (host ?? null)) continue;
    const base = r.path.replace(/\/$/, "");
    if ((abs === base || abs.startsWith(`${base}/`)) && (!best || base.length > best.path.length)) best = r;
  }
  if (!best) return null;
  const base = best.path.replace(/\/$/, "");
  return { root: best.id, path: abs === base ? "" : abs.slice(base.length + 1) };
}

// ---------- Überwachung von Ordnern (mit Zählung, mehrere Panels teilen sich eine) ----------
const watchCounts = new Map<string, number>();

export function watchDir(r: FileRef): () => void {
  const k = refKey(r);
  const n = watchCounts.get(k) ?? 0;
  watchCounts.set(k, n + 1);
  if (n === 0) sendLive({ type: "watch", root: r.root, path: r.path });
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const m = (watchCounts.get(k) ?? 1) - 1;
    if (m <= 0) {
      watchCounts.delete(k);
      sendLive({ type: "unwatch", root: r.root, path: r.path });
    } else watchCounts.set(k, m);
  };
}

// Geänderte SSH-Hosts bringen neue oder andere Stammordner mit
window.addEventListener("agentdeck:event", (e) => {
  if ((e as CustomEvent<ServerEvent>).detail.type === "ssh-changed" && rootsLoaded) void reloadRoots().catch(() => {});
});

// Nach dem Neuverbinden alle Überwachungen erneut anmelden
window.addEventListener("agentdeck:event", (e) => {
  const ev = (e as CustomEvent<ServerEvent>).detail;
  if (ev.type !== "hello") return;
  for (const k of watchCounts.keys()) {
    const [root, path] = k.split("\0");
    sendLive({ type: "watch", root: root!, path: path ?? "" });
  }
});

// Benachrichtigung bei Änderungen in einem Ordner
export function onDirChanged(fn: (r: FileRef) => void): () => void {
  const h = (e: Event) => {
    const ev = (e as CustomEvent<ServerEvent>).detail;
    if (ev.type === "files-changed") fn({ root: ev.root, path: ev.path });
    // Nach Neuverbinden könnte etwas verpasst worden sein
    if (ev.type === "hello") fn({ root: "*", path: "*" });
  };
  window.addEventListener("agentdeck:event", h);
  return () => window.removeEventListener("agentdeck:event", h);
}

// ---------- Aktive Datei (Kopplung Editor → Vorschau / Explorer) ----------
export function announceActiveFile(r: FileRef | null): void {
  lastActiveFile = r;
  window.dispatchEvent(new CustomEvent("agentdeck:active-file", { detail: r }));
}
let lastActiveFile: FileRef | null = null;
export function activeFile(): FileRef | null {
  return lastActiveFile;
}

// Zuletzt im Explorer gewählter Ordner (z. B. für die Galerie)
let lastFolder: FileRef | null = null;
export function announceFolder(r: FileRef): void {
  lastFolder = r;
  window.dispatchEvent(new CustomEvent("agentdeck:explorer-folder", { detail: r }));
}
export function activeFolder(): FileRef | null {
  return lastFolder;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

export function formatTime(ms: number): string {
  return fmtDateTime(ms);
}
