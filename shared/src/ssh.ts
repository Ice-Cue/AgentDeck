// SSH-Schlüssel und Hosts (Phase 13/14): Typen und Schemas für Server und Browser.
import { z } from "zod";
import { t } from "./i18n.ts";

// ---------- Schlüssel (~/.ssh des App-Benutzers) ----------
export const KEY_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export interface SshKeyInfo {
  name: string; // Dateiname ohne .pub
  type: string; // ED25519, RSA, …
  bits: number;
  fingerprint: string; // SHA256:…
  comment: string;
  publicKey: string; // Inhalt der .pub-Datei
  hasPrivate: boolean;
  encrypted: boolean | null; // null = unbekannt
  inAgent: boolean;
  usedBy: string[]; // Hosts mit IdentityFile auf diesen Schlüssel
  mtime: number;
}

export interface SshAgentInfo {
  socket: string;
  running: boolean;
  keys: { fingerprint: string; comment: string; type: string }[];
  error: string | null;
}

export interface SshKeysResponse {
  dir: string;
  keys: SshKeyInfo[];
  agent: SshAgentInfo;
}

export const NewKeyRequest = z.strictObject({
  name: z.string().regex(KEY_NAME_RE, { error: () => t("Name: Buchstaben, Ziffern, Punkt, Minus, Unterstrich") }),
  type: z.enum(["ed25519", "rsa", "ecdsa"]),
  comment: z.string().trim().max(200).regex(/^[^\n\r'"`$\\]*$/, { error: () => t("Kommentar ohne Anführungszeichen, $ und \\") }),
});
export type NewKeyRequest = z.infer<typeof NewKeyRequest>;

export const AgentAddRequest = z.strictObject({
  lifetimeMinutes: z.number().int().min(0).max(7 * 24 * 60).optional(), // 0/fehlt = unbegrenzt
});

// ---------- Hosts ----------
export const HOST_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;

const remotePath = z
  .string()
  .trim()
  .max(500)
  .regex(/^(\/|~)[^\0\n\r]*$/, { error: () => t("Pfad muss mit / oder ~ beginnen") })
  .refine((p) => !p.split("/").includes(".."), { error: () => t("ohne ..") });

export const SshHost = z.strictObject({
  id: z.string().regex(HOST_ID_RE, { error: () => t("Name: Buchstaben, Ziffern, Punkt, Minus, Unterstrich") }),
  label: z.string().trim().max(80).default(""),
  // managed: AgentDeck schreibt die Verbindung in ~/.ssh/agentdeck_hosts;
  // sonst kommt sie aus ~/.ssh/config (nur Name, Ordner und Notiz gehören AgentDeck)
  managed: z.boolean(),
  hostName: z.string().trim().max(253).regex(/^[A-Za-z0-9.:_\-[\]]*$/, { error: () => t("Ungültiger Hostname") }).default(""),
  user: z.string().trim().max(64).regex(/^([a-z_][a-z0-9_.-]*)?$/i, { error: () => t("Ungültiger Benutzername") }).default(""),
  port: z.number().int().min(1).max(65535).optional(),
  identityFile: z.string().regex(KEY_NAME_RE).optional(), // Name eines Schlüssels in ~/.ssh
  proxyJump: z.string().trim().max(200).regex(/^[A-Za-z0-9@._:,\-[\]]*$/, { error: () => t("Ungültiger Sprung-Host") }).optional(),
  folders: z.array(remotePath).max(20).default([]), // Stammordner für den Explorer (Phase 14)
  defaultCwd: remotePath.optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  note: z.string().max(1000).default(""),
});
export type SshHost = z.infer<typeof SshHost>;
export const SshHostList = z.array(SshHost).max(200);

export interface SshEffective {
  hostName: string;
  user: string;
  port: number;
  identityFiles: string[];
  proxyJump: string | null;
}

export interface SshHostInfo extends SshHost {
  effective: SshEffective | null; // aus „ssh -G“
  configError: string | null;
}

export interface SshDiscoveredHost {
  id: string;
  aliases: string[];
  hostName: string;
  user: string;
}

export interface SshHostsResponse {
  hosts: SshHostInfo[];
  discovered: SshDiscoveredHost[]; // in ~/.ssh/config, aber noch nicht übernommen
  includeFile: string;
  includeActive: boolean; // Include-Zeile steht in ~/.ssh/config
}

export type SshTestResult =
  | { ok: true; ms: number; output: string }
  | { ok: false; reason: "unknown-host"; message: string; scan: { line: string; fingerprint: string; type: string }[] }
  | { ok: false; reason: "changed-host" | "auth" | "network" | "other"; message: string; output: string };

export const TrustHostRequest = z.strictObject({
  fingerprints: z.array(z.string().max(200)).min(1).max(10), // bestätigte Fingerabdrücke aus dem Scan
});

export const CopyIdRequest = z.strictObject({ key: z.string().regex(KEY_NAME_RE) });
