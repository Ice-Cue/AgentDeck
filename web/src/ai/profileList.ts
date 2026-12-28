// Profile und Anbieter als gemeinsamer Zustand für Knöpfe und Einstellungen (Schnellstart, Lieblings-KI).
import { useEffect, useSyncExternalStore } from "react";
import { api, type ProfileView, type ProviderView } from "../api.ts";

export interface ProfileList {
  profiles: ProfileView[];
  providers: ProviderView[];
  loaded: boolean;
}

let state: ProfileList = { profiles: [], providers: [], loaded: false };
let loading: Promise<ProfileList> | null = null;
const listeners = new Set<() => void>();

export function loadProfiles(): Promise<ProfileList> {
  loading ??= Promise.all([api.profiles(), api.providers()])
    .then(([p, prov]) => {
      state = { profiles: p.profiles, providers: prov.providers, loaded: true };
      for (const l of listeners) l();
      return state;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

// fresh: beim Einblenden neu laden (Einstellungen), sonst genügt der einmal geladene Stand
export function useProfiles(opts: { enabled?: boolean; fresh?: boolean } = {}): ProfileList {
  const { enabled = true, fresh = false } = opts;
  const s = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    if (enabled && (fresh || !state.loaded)) void loadProfiles().catch(() => {});
  }, [enabled, fresh]);
  return s;
}

export function profileLabel(p: ProfileView, providers: ProviderView[]): string {
  return `${providers.find((x) => x.id === p.providerId)?.name ?? p.providerId} · ${p.name}`;
}
