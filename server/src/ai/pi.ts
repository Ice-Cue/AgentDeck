// pi (Coding-Agent, npm-Paket @earendil-works/pi-coding-agent): Einstellungen je Profil und die
// Modell-Datei (models.json) mit eigenen Endpunkten. Der Config-Ordner des Profils wird pi als
// PI_CODING_AGENT_DIR übergeben; dort liegen settings.json, models.json, auth.json und sessions/.
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import piModelsTemplate from "../../../shared/defaults/pi-models.json" with { type: "json" };
import { t } from "../../../shared/src/i18n.ts";

export class ModelsFileError extends Error {}

const MAX_MODELS_BYTES = 200_000;

function writeAtomic(file: string, content: string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, content, { mode: 0o600 });
  renameSync(tmp, file);
}

// Vorlage für eine noch nicht vorhandene Modell-Datei (je Anbieter)
export function modelsTemplate(providerId: string): string {
  if (providerId === "pi") return JSON.stringify(piModelsTemplate, null, 2) + "\n";
  return "{}\n";
}

export function readModelsFile(configDir: string, file: string, providerId: string): { path: string; content: string; exists: boolean } {
  const path = join(configDir, file);
  if (!existsSync(path)) return { path, content: modelsTemplate(providerId), exists: false };
  return { path, content: readFileSync(path, "utf8"), exists: true };
}

// Speichert nur gültiges JSON mit einem Objekt als Wurzel; Fehlermeldung mit Stelle für die Oberfläche
export function writeModelsFile(configDir: string, file: string, content: string): string {
  if (Buffer.byteLength(content, "utf8") > MAX_MODELS_BYTES) throw new ModelsFileError(t("Die Datei ist zu groß (höchstens 200 KB)."));
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch (err) {
    throw new ModelsFileError(t("Kein gültiges JSON: {fehler}", { fehler: (err as Error).message }));
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new ModelsFileError(t("Die Datei muss ein JSON-Objekt sein, z. B. {beispiel}.", { beispiel: '{ "providers": { … } }' }));
  const path = join(configDir, file);
  writeAtomic(path, content.endsWith("\n") ? content : `${content}\n`);
  return path;
}

// Vor jedem Sitzungsstart: pi im normalen Terminalmodus statt Vollbild starten. Im Vollbild fängt pi
// die Maus ab; Markieren, Kopieren und der Verlauf in tmux gingen dann nicht (wie bei Claude Code ohne
// CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN). Nur setzen, wenn der Nutzer nichts Eigenes eingetragen hat.
// Mitgelieferte Erweiterungen von pi, die AgentDeck in jedem Profil bereitstellt (Verknüpfung in
// <Profil>/extensions/, folgt Updates über ~/.local/share/pi/current). plan-mode: /plan schaltet einen
// Nur-Lesen-Modus ein, in dem pi erst einen Plan schreibt und vor dem Ausführen nachfragt.
const BUNDLED_EXTENSIONS = ["plan-mode"];
const piExamples = () => join(homedir(), ".local", "share", "pi", "current", "node_modules", "@earendil-works", "pi-coding-agent", "examples", "extensions");

// Eigene Erweiterungen von AgentDeck (shared/defaults/pi-extensions): agentdeck-tasten (Benachrichtigungen),
// agentdeck-freigabe (Rückfrage vor Befehlen und Dateiänderungen, Modus aus der Einstellung ai.piApproval über
// AGENTDECK_PI_APPROVAL; Umschalt+Tab schaltet reihum Fragen → Änderungen frei → Plan → Aus). Fehlende Verknüpfungen kommen beim nächsten
// Sitzungsstart dazu, also auch in Profilen, die vor dem Update angelegt wurden.
const OWN_EXTENSIONS = ["agentdeck-tasten", "agentdeck-freigabe"];
const ownExtensions = () => fileURLToPath(new URL("../../../shared/defaults/pi-extensions/", import.meta.url));

function linkBundledExtensions(configDir: string): void {
  const dir = join(configDir, "extensions");
  const all = [...BUNDLED_EXTENSIONS.map((n) => ({ name: n, target: join(piExamples(), n) })), ...OWN_EXTENSIONS.map((n) => ({ name: n, target: join(ownExtensions(), n) }))];
  for (const { name, target } of all) {
    const link = join(dir, name);
    if (!existsSync(target)) continue;
    try {
      lstatSync(link);
      continue; // vorhanden (auch eigene Fassung des Nutzers): nicht anfassen
    } catch {
      // fehlt
    }
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    symlinkSync(target, link);
  }
}

export function applyPiSettings(configDir: string): string | null {
  try {
    linkBundledExtensions(configDir);
  } catch (err) {
    return t("pi: Erweiterungen nicht eingerichtet: {fehler}", { fehler: (err as Error).message });
  }
  const file = join(configDir, "settings.json");
  let settings: Record<string, unknown> = {};
  if (existsSync(file)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return t("pi: settings.json ist kein JSON-Objekt und wurde nicht angepasst.");
      settings = parsed as Record<string, unknown>;
    } catch {
      return t("pi: settings.json ist kein gültiges JSON und wurde nicht angepasst.");
    }
  }
  // Vorgaben nur ergänzen, nie überschreiben: normaler Terminalmodus statt Vollbild und Start-Denkstufe
  // "high" (pi-Standard wäre "medium"; Modelle ohne Denkmodus ignorieren sie). Eigene Werte, z. B. per
  // Strg+S in der Sitzung gespeichert, bleiben.
  const defaults: Record<string, unknown> = { tuiMode: "regular", defaultThinkingLevel: "high" };
  const missing = Object.keys(defaults).filter((k) => settings[k] === undefined);
  if (missing.length) {
    for (const k of missing) settings[k] = defaults[k];
    writeAtomic(file, JSON.stringify(settings, null, 2) + "\n");
  }
  return applyPiKeybindings(configDir);
}

// Umschalt+Tab gehört dem Modus reihum (Erweiterung agentdeck-freigabe); die Denkstufe wandert auf Alt+T.
// Nur ergänzen, wenn der Nutzer für die Denkstufe nichts Eigenes eingetragen hat.
function applyPiKeybindings(configDir: string): string | null {
  const file = join(configDir, "keybindings.json");
  let keys: Record<string, unknown> = {};
  if (existsSync(file)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return t("pi: keybindings.json ist kein JSON-Objekt und wurde nicht angepasst.");
      keys = parsed as Record<string, unknown>;
    } catch {
      return t("pi: keybindings.json ist kein gültiges JSON und wurde nicht angepasst.");
    }
  }
  if (keys["app.thinking.cycle"] !== undefined) return null;
  keys["app.thinking.cycle"] = "alt+t";
  writeAtomic(file, JSON.stringify(keys, null, 2) + "\n");
  return null;
}

// ---------- Modelle eines Servers abfragen (Assistent in der Oberfläche) ----------
// OpenAI-kompatibel: GET <baseUrl>/models. Zusatzangaben je nach Server: OpenRouter context_length +
// architecture.input_modalities + supported_parameters, llama.cpp/Basalt meta.n_ctx(_train),
// LM Studio max_context_length. Alles optional; Unbekanntes wird ignoriert.
// Adresse vergleichbar machen (Groß/klein, Schrägstrich am Ende)
export const normBaseUrl = (u: string) => u.trim().replace(/\/+$/, "").toLowerCase();

// Alle baseUrl-Angaben einer Modell-Datei (JSON, beliebig verschachtelt)
export function baseUrlsIn(content: string): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (k === "baseUrl" && typeof x === "string") out.add(normBaseUrl(x));
        else walk(x);
      }
    }
  };
  try {
    walk(JSON.parse(content));
  } catch {
    // keine gültige Datei: keine Adressen
  }
  return out;
}

export interface ProbedModel {
  id: string;
  name?: string;
  contextWindow?: number;
  images?: boolean;
  reasoning?: boolean;
}

const MAX_PROBED = 3000;

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && v > 0 && v < 100_000_000 ? Math.floor(v) : undefined;
}
function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export function parseModelList(data: unknown): ProbedModel[] {
  const d = obj(data);
  const list = Array.isArray(d.data) ? d.data : Array.isArray(d.models) ? d.models : Array.isArray(data) ? data : [];
  const out = new Map<string, ProbedModel>();
  for (const raw of list as unknown[]) {
    const m = obj(raw);
    const id = typeof m.id === "string" ? m.id : typeof m.model === "string" ? m.model : typeof m.name === "string" ? m.name : "";
    if (!id || id.length > 300 || out.has(id)) continue;
    const meta = obj(m.meta);
    const arch = obj(m.architecture);
    const inputs = Array.isArray(arch.input_modalities) ? arch.input_modalities : Array.isArray(m.input_modalities) ? m.input_modalities : null;
    const params = Array.isArray(m.supported_parameters) ? m.supported_parameters : null;
    const p: ProbedModel = { id };
    if (typeof m.name === "string" && m.name !== id && m.name.length <= 200) p.name = m.name;
    const ctx = num(m.context_length) ?? num(meta.n_ctx) ?? num(m.max_context_length) ?? num(m.context_window) ?? num(meta.n_ctx_train);
    if (ctx) p.contextWindow = ctx;
    if (inputs) p.images = inputs.includes("image");
    if (params) p.reasoning = params.includes("reasoning") || params.includes("reasoning_effort");
    out.set(id, p);
    if (out.size >= MAX_PROBED) break;
  }
  return [...out.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export async function probeModels(baseUrl: string, key: string | null): Promise<{ url: string; models: ProbedModel[] }> {
  if (baseUrl.length > 500 || !/^https?:\/\/[^\s/]+/i.test(baseUrl)) throw new ModelsFileError(t("Die Adresse muss mit http:// oder https:// beginnen, z. B. {beispiel}", { beispiel: "http://192.168.1.50:8080/v1" }));
  const url = `${baseUrl.replace(/\/+$/, "")}/models`;
  let res: Response;
  try {
    res = await fetch(url, { headers: key ? { Authorization: `Bearer ${key}` } : {}, redirect: "follow", signal: AbortSignal.timeout(10_000) });
  } catch (err) {
    const cause = (err as { cause?: { code?: string; message?: string } }).cause;
    const why = (err as Error).name === "TimeoutError" ? t("keine Antwort in 10 Sekunden") : cause?.code ?? cause?.message ?? (err as Error).message;
    throw new ModelsFileError(t("Server nicht erreichbar ({url}): {grund}. Läuft der Server, und ist er von der AgentDeck-VM aus erreichbar (Firewall)?", { url, grund: why }));
  }
  if (!res.ok) {
    const hint = res.status === 401 || res.status === 403 ? ` ${t("Der Schlüssel fehlt oder ist falsch.")}` : res.status === 404 ? ` ${t("Stimmt die Adresse? Meist endet sie auf /v1.")}` : "";
    throw new ModelsFileError(t("Der Server antwortet mit Fehler {status} ({url}).", { status: res.status, url }) + hint);
  }
  const text = await res.text();
  if (text.length > 20_000_000) throw new ModelsFileError(t("Die Modellliste ist zu groß."));
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ModelsFileError(t("Die Antwort von {url} ist kein JSON. Stimmt die Adresse (meist mit /v1 am Ende)?", { url }));
  }
  const models = parseModelList(data);
  if (!models.length) throw new ModelsFileError(t("Der Server meldet keine Modelle ({url}).", { url }));
  return { url, models };
}
