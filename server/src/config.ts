// Server-Konfiguration aus /etc/agentdeck/config.json.
// Jeder Wert hat einen Standard; ungültige Werte führen zu einer Warnung.
import { t } from "../../shared/src/i18n.ts";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { parseWithFallback } from "../../shared/src/validate.ts";

const ipv4Cidr = z
  .string()
  .regex(/^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}\/([0-9]|[12]\d|3[0-2])$/, { error: () => t("kein IPv4-Netz wie 192.168.1.0/24") });

export const ConfigSchema = z.strictObject({
  server: z
    .strictObject({
      // 127.0.0.1 = nur lokal; im Betrieb hinter dem Proxy die VM-Adresse oder 0.0.0.0
      bind: z.string().min(1).default("127.0.0.1"),
      port: z.number().int().min(1).max(65535).default(8420),
      // Adressen der Reverse-Proxys, deren X-Forwarded-For übernommen wird
      trustProxy: z.array(z.string().min(1)).default([]),
      // Erlaubte Origins für Formular-/API-Anfragen und WebSockets
      publicOrigins: z.array(z.url()).default([]),
    })
    .prefault({}),
  paths: z
    .strictObject({
      data: z.string().startsWith("/").default("/var/lib/agentdeck"),
      vault: z.string().startsWith("/").default("/home/deck/vault"),
      projects: z.string().startsWith("/").default("/home/deck/projekte"),
    })
    .prefault({}),
  network: z
    .strictObject({
      lanSubnets: z.array(ipv4Cidr).default([]),
      vpnSubnets: z.array(ipv4Cidr).default([]),
    })
    .prefault({}),
  auth: z
    .strictObject({
      sessionHours: z.number().min(0.25).max(24 * 30).default(12),
      maxFailuresPerIp: z.number().int().min(1).max(100).default(5),
      maxFailuresGlobal: z.number().int().min(1).max(1000).default(20),
      lockMinutes: z.number().min(1).max(24 * 60).default(15),
      // nur für lokale Tests ohne HTTPS auf false setzen
      cookieSecure: z.boolean().default(true),
    })
    .prefault({}),
});

export type Config = z.output<typeof ConfigSchema>;

export interface LoadedConfig {
  config: Config;
  warnings: string[];
  path: string;
}

export function loadConfig(path: string): LoadedConfig {
  let raw: unknown = {};
  const warnings: string[] = [];
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    warnings.push(
      code === "ENOENT"
        ? t("Konfiguration {pfad} fehlt, es werden Standardwerte verwendet", { pfad: path })
        : t("Konfiguration {pfad} ist nicht lesbar ({fehler}), es werden Standardwerte verwendet", { pfad: path, fehler: (err as Error).message }),
    );
  }
  const result = parseWithFallback(ConfigSchema, raw, "config.json");
  return { config: result.value, warnings: [...warnings, ...result.warnings], path };
}

export function configPathFromEnv(): string {
  return process.env.AGENTDECK_CONFIG ?? "/etc/agentdeck/config.json";
}
