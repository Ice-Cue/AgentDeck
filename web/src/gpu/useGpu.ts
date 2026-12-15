// Zustand der GPU-Warteschlange als gemeinsamer Speicher (GPU-Panel, Kopfzeile),
// neu geladen bei Live-Ereignissen ("gpu-changed") und beim (Wieder-)Verbinden.
import { useSyncExternalStore } from "react";
import type { ServerEvent } from "../../../shared/src/api.ts";
import type { GpuStateResponse } from "../../../shared/src/gpu.ts";
import { api } from "../api.ts";

interface GpuStore {
  data: GpuStateResponse | null;
  error: string | null;
}

let state: GpuStore = { data: null, error: null };
const listeners = new Set<() => void>();
let started = false;
let loading: Promise<void> | null = null;
let again = false;

function set(next: GpuStore): void {
  state = next;
  for (const l of listeners) l();
}

export function reloadGpu(): Promise<void> {
  if (loading) {
    again = true; // während des Ladens kam eine Änderung: danach noch einmal
    return loading;
  }
  loading = api
    .gpu()
    .then(
      (data) => set({ data, error: null }),
      (err: Error) => set({ ...state, error: err.message }),
    )
    .finally(() => {
      loading = null;
      if (again) {
        again = false;
        void reloadGpu();
      }
    });
  return loading;
}

function start(): void {
  if (started) return;
  started = true;
  void reloadGpu();
  window.addEventListener("agentdeck:event", (e) => {
    const ev = (e as CustomEvent<ServerEvent>).detail;
    if (ev.type === "gpu-changed" || ev.type === "hello") void reloadGpu();
  });
}

export function useGpu(): GpuStore & { reload: () => Promise<void> } {
  start();
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
  return { ...s, reload: reloadGpu };
}
