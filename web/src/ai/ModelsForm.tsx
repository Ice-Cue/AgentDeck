// Assistent für die Modell-Datei von pi (models.json): Server und Modelle per Formular pflegen, ohne
// JSON zu schreiben. Bearbeitet wird dasselbe Dokument wie im Reiter "JSON"; Felder, die das Formular
// nicht kennt, bleiben erhalten.
import { Download, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, type ProbedModel, type ProfileView } from "../api.ts";
import { toast } from "../state/store.ts";
import { t, tn } from "../../../shared/src/i18n.ts";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

const PROFILE_KEY = "$PI_API_KEY";
const NO_KEY = "lokal";
type KeyMode = "none" | "profile" | "custom";

// Vorlagen für "+ Server"
const PRESETS: { id: string; label: string; name: string; baseUrl: string; keyMode: KeyMode; thinking: boolean; hint: string }[] = [
  {
    id: "eigener-server",
    label: t("Eigener Rechner im Heimnetz (llama.cpp, Basalt, vLLM)"),
    name: t("Eigener Server"),
    baseUrl: "http://192.168.1.50:8080/v1",
    keyMode: "none",
    thinking: true,
    hint: t("IP-Adresse des Rechners und Port des Servers eintragen (llama.cpp und Basalt: 8080)."),
  },
  { id: "ollama", label: "Ollama", name: "Ollama", baseUrl: "http://192.168.1.50:11434/v1", keyMode: "none", thinking: false, hint: t("Ollama muss im Netz lauschen (OLLAMA_HOST=0.0.0.0).") },
  { id: "lmstudio", label: "LM Studio", name: "LM Studio", baseUrl: "http://192.168.1.50:1234/v1", keyMode: "none", thinking: false, hint: t("In LM Studio den Server starten und „Im Netzwerk bereitstellen“ einschalten.") },
  {
    id: "openrouter-api",
    label: t("OpenRouter (Internet, kostenpflichtig, mit Schlüssel)"),
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    keyMode: "profile",
    thinking: false,
    hint: t("Schlüssel von openrouter.ai beim Profil hinterlegen (Anmeldeart „API-Schlüssel“)."),
  },
  { id: "dienst", label: t("Anderer OpenAI-kompatibler Dienst"), name: t("Dienst"), baseUrl: "https://", keyMode: "profile", thinking: false, hint: t("Adresse laut Anleitung des Dienstes, meist mit /v1 am Ende.") },
];

function keyModeOf(p: Obj): KeyMode {
  const k = p.apiKey;
  if (k === PROFILE_KEY || k === "${PI_API_KEY}") return "profile";
  if (typeof k === "string" && k !== "" && !["lokal", "none", "ollama", "lm-studio", "lmstudio"].includes(k)) return "custom";
  return "none";
}

function parseDoc(content: string): Obj | null {
  try {
    const d: unknown = JSON.parse(content);
    return isObj(d) ? d : null;
  } catch {
    return null;
  }
}

// Prüfung vor dem Speichern (auch für den JSON-Reiter): nur Einträge mit Modellen sind eigene Server
export function modelsIssues(content: string): string[] {
  const doc = parseDoc(content);
  if (!doc) return [];
  const out: string[] = [];
  const providers = isObj(doc.providers) ? doc.providers : {};
  for (const [id, raw] of Object.entries(providers)) {
    if (!isObj(raw) || !Array.isArray(raw.models)) continue;
    const label = typeof raw.name === "string" && raw.name ? raw.name : id;
    if (typeof raw.baseUrl !== "string" || !/^https?:\/\/[^\s/]+/i.test(raw.baseUrl)) out.push(t("{name}: Adresse fehlt oder beginnt nicht mit http:// bzw. https://", { name: label }));
    if (raw.models.length === 0) out.push(t("{name}: noch kein Modell eingetragen", { name: label }));
    const seen = new Set<string>();
    for (const m of raw.models) {
      const mid = isObj(m) && typeof m.id === "string" ? m.id.trim() : "";
      if (!mid) out.push(t("{name}: ein Modell hat keine Modell-ID", { name: label }));
      else if (seen.has(mid)) out.push(t("{name}: Modell „{modell}“ steht doppelt drin", { name: label, modell: mid }));
      seen.add(mid);
    }
  }
  return out;
}

const numOrUndef = (v: string) => (v.trim() === "" ? undefined : Math.max(0, Math.floor(Number(v)) || 0));

export function ModelsForm({ content, onChange, profile }: { content: string; onChange: (c: string) => void; profile: ProfileView }) {
  const [preset, setPreset] = useState(PRESETS[0]!.id);
  const doc = parseDoc(content);
  if (!doc) {
    return (
      <div className="notice warn stack">
        <span>{t("Die Datei enthält gerade kein gültiges JSON, darum kann das Formular sie nicht anzeigen. Bitte im Reiter „JSON“ korrigieren oder neu beginnen.")}</span>
        <div className="row">
          <button className="ghost" onClick={() => onChange(`${JSON.stringify({ providers: {} }, null, 2)}\n`)}>
            {t("Leer neu beginnen")}
          </button>
        </div>
      </div>
    );
  }
  const providers: Record<string, unknown> = isObj(doc.providers) ? doc.providers : {};
  const entries = Object.entries(providers).filter(([, p]) => isObj(p)) as [string, Obj][];
  const write = (next: [string, unknown][]) => onChange(`${JSON.stringify({ ...doc, providers: Object.fromEntries(next) }, null, 2)}\n`);
  const all = Object.entries(providers);

  const addServer = () => {
    const pr = PRESETS.find((p) => p.id === preset) ?? PRESETS[0]!;
    let id = pr.id;
    for (let i = 2; id in providers; i++) id = `${pr.id}-${i}`;
    const entry: Obj = { name: pr.name, baseUrl: pr.baseUrl, api: "openai-completions", apiKey: pr.keyMode === "profile" ? PROFILE_KEY : NO_KEY, models: [] };
    if (pr.thinking) entry.compat = { thinkingFormat: "openai" };
    write([...all, [id, entry]]);
    toast(t("Server „{name}“ hinzugefügt. {hinweis}", { name: pr.name, hinweis: pr.hint }), "ok");
  };

  return (
    <div className="stack">
      <div className="notice small">
        <strong>{t("So geht's:")}</strong>{" "}
        {t(
          "1. Unten eine Vorlage wählen und „Server hinzufügen“. 2. Die Adresse des Servers eintragen. 3. „Modelle vom Server abrufen“, gewünschte Modelle anhaken und übernehmen (oder mit „+ Modell“ von Hand eintragen). 4. Speichern. In der Sitzung wählt man das Modell mit {befehl}.",
          { befehl: "/model" },
        )}
      </div>
      {entries.length === 0 && <p className="muted">{t("Noch kein Server eingetragen.")}</p>}
      {entries.map(([id, p], index) => (
        <ServerCard
          key={index}
          id={id}
          p={p}
          profile={profile}
          takenIds={entries.map(([x]) => x).filter((x) => x !== id)}
          onChange={(newId, np) => write(all.map(([k, v]) => (k === id ? [newId, np] : [k, v])))}
          onRemove={() => write(all.filter(([k]) => k !== id))}
        />
      ))}
      <div className="row">
        <select value={preset} onChange={(e) => setPreset(e.target.value)}>
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <button onClick={addServer}>
          <Plus size={14} /> {t("Server hinzufügen")}
        </button>
      </div>
    </div>
  );
}

function ServerCard({ id, p, profile, takenIds, onChange, onRemove }: { id: string; p: Obj; profile: ProfileView; takenIds: string[]; onChange: (id: string, p: Obj) => void; onRemove: () => void }) {
  const [idDraft, setIdDraft] = useState(id);
  const [probe, setProbe] = useState<ProbedModel[] | null>(null);
  const [probing, setProbing] = useState(false);
  const [filter, setFilter] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const models = (Array.isArray(p.models) ? p.models : []) as unknown[];
  const keyMode = keyModeOf(p);
  const compat = isObj(p.compat) ? p.compat : {};
  const thinking = compat.thinkingFormat === "openai";
  const set = (patch: Obj) => onChange(id, { ...p, ...patch });
  const setModel = (i: number, patch: Obj) => set({ models: models.map((m, j) => (j === i ? { ...(isObj(m) ? m : {}), ...patch } : m)) });
  const presentIds = new Set(models.map((m) => (isObj(m) && typeof m.id === "string" ? m.id : "")));

  const doProbe = async () => {
    setProbing(true);
    try {
      const r = await api.probeModels({
        profileId: profile.id,
        baseUrl: String(p.baseUrl ?? ""),
        ...(keyMode === "profile" ? { useProfileKey: true } : keyMode === "custom" ? { apiKey: String(p.apiKey) } : {}),
      });
      setProbe(r.models);
      setPicked(new Set());
      setFilter("");
      toast(tn(r.models.length, "1 Modell gefunden", "{n} Modelle gefunden"), "ok");
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setProbing(false);
    }
  };

  const takeOver = () => {
    if (!probe) return;
    const add = probe
      .filter((m) => picked.has(m.id) && !presentIds.has(m.id))
      .map((m) => {
        const ctx = m.contextWindow ?? 128000;
        const entry: Obj = { id: m.id, name: m.name ?? m.id, reasoning: m.reasoning ?? thinking, contextWindow: ctx, maxTokens: Math.min(32000, ctx), input: m.images ? ["text", "image"] : ["text"] };
        return entry;
      });
    set({ models: [...models, ...add] });
    setProbe(null);
    toast(tn(add.length, "1 Modell übernommen. Zum Schluss „Speichern“ nicht vergessen.", "{n} Modelle übernommen. Zum Schluss „Speichern“ nicht vergessen."), "ok");
  };

  const shown = probe ? probe.filter((m) => !filter || m.id.toLowerCase().includes(filter.toLowerCase()) || (m.name ?? "").toLowerCase().includes(filter.toLowerCase())) : [];

  return (
    <section className="stack notice">
      <div className="row">
        <h3 className="grow">{typeof p.name === "string" && p.name ? p.name : id}</h3>
        <button className="icon-btn danger-text" title={t("Server entfernen")} onClick={onRemove}>
          <Trash2 size={15} />
        </button>
      </div>
      <div className="row">
        <label className="grow">
          {t("Name (Anzeige)")}
          <input value={typeof p.name === "string" ? p.name : ""} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label>
          {t("Kurzname")} <span className="muted tiny">{t("(in /model: kurzname/modell)")}</span>
          <input
            value={idDraft}
            onChange={(e) => setIdDraft(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
            onBlur={() => {
              if (idDraft && idDraft !== id && !takenIds.includes(idDraft)) onChange(idDraft, p);
              else setIdDraft(id);
            }}
          />
        </label>
      </div>
      <label>
        {t("Adresse des Servers")} <span className="muted tiny">{t("(OpenAI-kompatibel, meist mit /v1 am Ende)")}</span>
        <input value={typeof p.baseUrl === "string" ? p.baseUrl : ""} onChange={(e) => set({ baseUrl: e.target.value.trim() })} placeholder="http://192.168.1.50:8080/v1" />
      </label>
      <div className="row">
        <label className="grow">
          {t("Schlüssel")}
          <select
            value={keyMode}
            onChange={(e) => {
              const m = e.target.value as KeyMode;
              set({ apiKey: m === "profile" ? PROFILE_KEY : m === "none" ? NO_KEY : "" });
            }}
          >
            <option value="none">{t("Kein Schlüssel nötig (eigener Server im Heimnetz)")}</option>
            <option value="profile">{t("Schlüssel aus dem Profil (empfohlen bei Diensten im Internet)")}</option>
            <option value="custom">{t("Schlüssel hier eintragen (steht im Klartext in der Datei)")}</option>
          </select>
        </label>
        {keyMode === "custom" && (
          <label className="grow">
            {t("Schlüssel")}
            <input type="password" autoComplete="off" value={String(p.apiKey ?? "")} onChange={(e) => set({ apiKey: e.target.value.trim() })} />
          </label>
        )}
      </div>
      {keyMode === "profile" && profile.auth !== "apikey" && (
        <p className="small danger-text">{t("Dieses Profil hat keinen API-Schlüssel. Profil bearbeiten → Anmeldeart „API-Schlüssel“ wählen und den Schlüssel dort eintragen.")}</p>
      )}
      <label className="switch">
        <input
          type="checkbox"
          checked={thinking}
          onChange={(e) => {
            const { thinkingFormat: _t, ...rest } = compat;
            const next = e.target.checked ? { ...rest, thinkingFormat: "openai" } : rest;
            const patch: Obj = { compat: Object.keys(next).length ? next : undefined };
            onChange(id, Object.fromEntries(Object.entries({ ...p, ...patch }).filter(([, v]) => v !== undefined)));
          }}
        />
        <span>
          {t("Denkstufe mitschicken")} <span className="muted tiny">{t("(reasoning_effort; für Basalt, llama.cpp und andere Modelle mit Denkmodus)")}</span>
        </span>
      </label>

      <h4>{t("Modelle")}</h4>
      {models.length === 0 && <p className="muted small">{t("Noch keine Modelle. Am einfachsten: „Modelle vom Server abrufen“.")}</p>}
      {models.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th>{t("Modell-ID")}</th>
              <th>{t("Anzeigename")}</th>
              <th title={t("Kontextfenster in Tokens")}>{t("Kontext")}</th>
              <th title={t("Maximale Länge einer Antwort in Tokens")}>{t("Max. Antwort")}</th>
              <th title={t("Modell kann „denken“ (Reasoning)")}>{t("Denken")}</th>
              <th title={t("Modell versteht Bilder")}>{t("Bilder")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {models.map((raw, i) => {
              const m = isObj(raw) ? raw : {};
              const input = Array.isArray(m.input) ? m.input : ["text"];
              return (
                <tr key={i}>
                  <td>
                    <input value={typeof m.id === "string" ? m.id : ""} onChange={(e) => setModel(i, { id: e.target.value.trim() })} placeholder={t("wie vom Server erwartet")} />
                  </td>
                  <td>
                    <input value={typeof m.name === "string" ? m.name : ""} onChange={(e) => setModel(i, { name: e.target.value || undefined })} />
                  </td>
                  <td>
                    <input type="number" min={1000} step={1024} value={typeof m.contextWindow === "number" ? m.contextWindow : ""} onChange={(e) => setModel(i, { contextWindow: numOrUndef(e.target.value) })} />
                  </td>
                  <td>
                    <input type="number" min={256} step={1024} value={typeof m.maxTokens === "number" ? m.maxTokens : ""} onChange={(e) => setModel(i, { maxTokens: numOrUndef(e.target.value) })} />
                  </td>
                  <td>
                    <input type="checkbox" checked={m.reasoning === true} onChange={(e) => setModel(i, { reasoning: e.target.checked })} />
                  </td>
                  <td>
                    <input type="checkbox" checked={input.includes("image")} onChange={(e) => setModel(i, { input: e.target.checked ? ["text", "image"] : ["text"] })} />
                  </td>
                  <td className="actions">
                    <button className="icon-btn danger-text" title={t("Modell entfernen")} onClick={() => set({ models: models.filter((_, j) => j !== i) })}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="row">
        <button className="ghost" disabled={probing} onClick={() => void doProbe()}>
          <Download size={14} /> {probing ? t("Frage den Server …") : t("Modelle vom Server abrufen")}
        </button>
        <button className="ghost" onClick={() => set({ models: [...models, { id: "", contextWindow: 128000, maxTokens: 16384, input: ["text"] }] })}>
          <Plus size={14} /> {t("Modell")}
        </button>
      </div>

      {probe && (
        <div className="stack">
          <div className="row">
            <strong className="grow">
              {tn(probe.length, "Gefunden: 1 Modell", "Gefunden: {n} Modelle")}
              {picked.size ? ` · ${t("ausgewählt: {n}", { n: picked.size })}` : ""}
            </strong>
            {probe.length > 12 && <input placeholder={t("Suchen …")} value={filter} onChange={(e) => setFilter(e.target.value)} />}
          </div>
          <div className="probe-list">
            {shown.slice(0, 300).map((m) => {
              const present = presentIds.has(m.id);
              return (
                <label key={m.id} className="switch">
                  <input
                    type="checkbox"
                    disabled={present}
                    checked={present || picked.has(m.id)}
                    onChange={(e) => {
                      const next = new Set(picked);
                      if (e.target.checked) next.add(m.id);
                      else next.delete(m.id);
                      setPicked(next);
                    }}
                  />
                  <span>
                    <code>{m.id}</code>
                    {m.name ? ` · ${m.name}` : ""}
                    <span className="muted tiny">
                      {m.contextWindow ? ` · ${t("{k}k Kontext", { k: Math.round(m.contextWindow / 1000) })}` : ""}
                      {m.images ? ` · ${t("Bilder")}` : ""}
                      {m.reasoning ? ` · ${t("denkt")}` : ""}
                      {present ? ` · ${t("schon eingetragen")}` : ""}
                    </span>
                  </span>
                </label>
              );
            })}
            {shown.length > 300 && <p className="muted tiny">{t("Nur die ersten 300 Treffer; bitte die Suche eingrenzen.")}</p>}
          </div>
          <div className="row end">
            <button type="button" className="ghost" onClick={() => setProbe(null)}>
              {t("Abbrechen")}
            </button>
            <button disabled={picked.size === 0} onClick={takeOver}>
              {t("Ausgewählte übernehmen")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
