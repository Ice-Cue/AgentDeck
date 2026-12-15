// Ablaufpläne für den Worker: Der Server baut die Blender-Argumente bzw. den fertigen ComfyUI-Workflow,
// das GPU-Panel zeigt genau das vor der Freigabe. Der Worker setzt nur noch Windows-Pfade ein.
import { posix } from "node:path";
import type { BlenderGpu, BlenderParams, BlenderPlan, ComfyModels, ComfyParams, ComfyPlan, WorkerArg } from "../../../shared/src/gpu.ts";
import { t } from "../../../shared/src/i18n.ts";
import { GpuError } from "./queue.ts";

// {job} im Ausgabepfad durch die Auftrags-ID ersetzen
export const withJob = (p: string, id: string) => p.replaceAll("{job}", id);

// Blender-Ausgabe: Muster, Ordner (wird vorher angelegt)
function blenderOutput(output: string, id: string): { pattern: string; dir: string } {
  const pattern = withJob(output, id);
  // endet das Muster auf "/", nimmt Blender den Ordner und hängt die Bildnummer an
  const dir = pattern.endsWith("/") ? pattern.replace(/\/+$/, "") : posix.dirname(pattern);
  return { pattern, dir: dir === "." ? "" : dir };
}

export function checkBlenderParams(p: BlenderParams): void {
  const hasRange = p.frameStart !== undefined || p.frameEnd !== undefined;
  if (p.frame === undefined && !p.animation && !hasRange) throw new GpuError(t("Bitte ein Einzelbild (frame) oder eine Animation (animation bzw. frameStart/frameEnd) angeben."));
  if (p.frame !== undefined && (p.animation || hasRange)) throw new GpuError(t("Entweder ein Einzelbild oder eine Animation, nicht beides."));
  if (p.frameStart !== undefined && p.frameEnd !== undefined && p.frameEnd < p.frameStart) throw new GpuError(t("frameEnd liegt vor frameStart."));
  if (!p.blend.toLowerCase().endsWith(".blend")) throw new GpuError(t("Die Szene muss eine .blend-Datei sein."));
  if (p.script && !p.script.toLowerCase().endsWith(".py")) throw new GpuError(t("Das Skript muss eine .py-Datei sein."));
}

// Einstellung gpu.blenderDevice in ein Cycles-Gerät übersetzen. "AUTO" = schnellstes Verfahren, für das der
// Worker eine Grafikkarte gemeldet hat (OptiX nur NVIDIA ab GTX 900, am schnellsten mit RTX; CUDA NVIDIA;
// HIP AMD; oneAPI Intel Arc; Metal Apple). Ohne Meldung (älterer Worker) oder ohne Grafikkarte: "" = wie
// in der .blend-Datei bzw. den Blender-Einstellungen. Mit --cycles-device nutzt Blender alle Karten des Verfahrens.
export const BLENDER_DEVICE_ORDER = ["OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"] as const;
export function resolveBlenderDevice(setting: string, gpus: BlenderGpu[] | null): string {
  if (setting !== "AUTO") return setting;
  return BLENDER_DEVICE_ORDER.find((d) => gpus?.some((g) => g.type === d)) ?? "";
}

// Argumente in der Reihenfolge, in der Blender sie abarbeitet:
// Datei laden → Skripte aus der Datei aus (-Y) → Szene/Engine/Ausgabe/Format → eigenes Skript → rendern → Cycles-Gerät
export function blenderPlan(id: string, p: BlenderParams, opts: { device: string; freeComfy: boolean }): BlenderPlan {
  const out = blenderOutput(p.output, id);
  const args: WorkerArg[] = ["-b", { path: p.blend }, "-Y"];
  if (p.scene) args.push("-S", p.scene);
  if (p.engine) args.push("-E", p.engine);
  args.push("-o", { path: out.pattern });
  if (p.format) args.push("-F", p.format);
  // Fehler im Skript sollen den Auftrag scheitern lassen (sonst rendert Blender trotzdem)
  if (p.script) args.push("--python-exit-code", "1", "-P", { path: p.script });
  if (p.frame !== undefined) args.push("-f", String(p.frame));
  else {
    if (p.frameStart !== undefined) args.push("-s", String(p.frameStart));
    if (p.frameEnd !== undefined) args.push("-e", String(p.frameEnd));
    args.push("-a");
  }
  const device = p.device ?? opts.device;
  if (device) args.push("--", "--cycles-device", device);
  return { args, outputDir: out.dir, freeComfy: opts.freeComfy };
}

// Anzeige der Befehlszeile (Pfade relativ zum Projekt, zur Kontrolle vor der Freigabe)
export function showArgs(exe: string, args: WorkerArg[]): string {
  const q = (s: string) => (/^[A-Za-z0-9._\/:#{}=-]+$/.test(s) ? s : `"${s.replace(/"/g, '\\"')}"`);
  return [exe, ...args.map((a) => (typeof a === "string" ? q(a) : q(`<projekt>/${a.path}`)))].join(" ");
}

// ---------- ComfyUI ----------
type ApiNode = { class_type: string; inputs: Record<string, unknown>; _meta?: { title?: string } };
export type ApiWorkflow = Record<string, ApiNode>;

export function parseWorkflow(text: string): ApiWorkflow {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new GpuError(t("Der Workflow ist kein gültiges JSON."));
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) throw new GpuError(t("Der Workflow muss ein JSON-Objekt sein."));
  const obj = data as Record<string, unknown>;
  if (Array.isArray(obj.nodes) && Array.isArray(obj.links)) {
    throw new GpuError(t("Das ist ein Workflow im Format der Oberfläche. Bitte in ComfyUI im API-Format exportieren (Workflow → Export (API))."));
  }
  // Manche Exporte verpacken den Workflow unter "prompt"
  const wf = (typeof obj.prompt === "object" && obj.prompt !== null && !Array.isArray(obj.prompt) ? obj.prompt : obj) as Record<string, unknown>;
  const nodes = Object.entries(wf);
  if (!nodes.length) throw new GpuError(t("Der Workflow enthält keine Knoten."));
  for (const [k, n] of nodes) {
    const node = n as Partial<ApiNode> | null;
    if (!node || typeof node.class_type !== "string" || typeof node.inputs !== "object" || node.inputs === null) {
      throw new GpuError(t("Knoten „{knoten}“ hat kein class_type/inputs – ist das wirklich das API-Format?", { knoten: k }));
    }
  }
  return wf as ApiWorkflow;
}

// Knoten zu einer Überschreibung finden: ID oder eindeutiger Titel
function findNode(wf: ApiWorkflow, key: string): string {
  if (wf[key]) return key;
  const byTitle = Object.entries(wf).filter(([, n]) => n._meta?.title === key);
  if (byTitle.length === 1) return byTitle[0]![0];
  if (byTitle.length > 1) throw new GpuError(t("Mehrere Knoten heißen „{name}“; bitte die Knoten-ID nehmen.", { name: key }));
  throw new GpuError(t("Knoten „{knoten}“ gibt es im Workflow nicht.", { knoten: key }));
}

export function applyOverrides(wf: ApiWorkflow, overrides: Record<string, string | number | boolean>): ApiWorkflow {
  const out = structuredClone(wf);
  for (const [k, v] of Object.entries(overrides)) {
    const dot = k.lastIndexOf(".");
    const nodeKey = k.slice(0, dot);
    const input = k.slice(dot + 1);
    const id = findNode(out, nodeKey);
    const node = out[id]!;
    if (!(input in node.inputs)) throw new GpuError(t("Knoten „{knoten}“ ({typ}) hat keinen Eingang „{eingang}“.", { knoten: nodeKey, typ: node.class_type, eingang: input }));
    if (Array.isArray(node.inputs[input])) throw new GpuError(t("„{eingang}“ ist mit einem anderen Knoten verbunden und lässt sich nicht überschreiben.", { eingang: k }));
    node.inputs[input] = v;
  }
  return out;
}

// Verweise auf Eingabebilder (Dateiname oder Projektpfad) durch Platzhalter ersetzen
export function comfyPlan(id: string, wf: ApiWorkflow, p: ComfyParams): ComfyPlan {
  const withOverrides = applyOverrides(wf, p.overrides);
  const missing = new Set(p.images);
  p.images.forEach((rel, i) => {
    const names = new Set([rel, posix.basename(rel)]);
    for (const node of Object.values(withOverrides)) {
      for (const [k, v] of Object.entries(node.inputs)) {
        if (typeof v === "string" && names.has(v)) {
          node.inputs[k] = `@@AGENTDECK_IMAGE_${i}@@`;
          missing.delete(rel);
        }
      }
    }
  });
  if (missing.size) {
    throw new GpuError(
      t("Eingabebild ohne Verweis im Workflow: {bilder}. Im Workflow muss der Dateiname (z. B. im Knoten „Load Image“) oder per --set <Knoten>.image=<Datei> stehen.", {
        bilder: [...missing].join(", "),
      }),
    );
  }
  return { prompt: JSON.stringify(withOverrides), images: p.images, outputDir: withJob(p.output, id), overrides: p.overrides };
}

// Eingänge, die auf Modelldateien zeigen, und die passenden Ordner in ComfyUI
const MODEL_INPUTS: Record<string, string[]> = {
  ckpt_name: ["checkpoints"],
  lora_name: ["loras"],
  vae_name: ["vae"],
  unet_name: ["diffusion_models", "unet"],
  clip_name: ["text_encoders", "clip"],
  clip_name1: ["text_encoders", "clip"],
  clip_name2: ["text_encoders", "clip"],
  clip_name3: ["text_encoders", "clip"],
  control_net_name: ["controlnet"],
  model_name: ["upscale_models"],
  style_model_name: ["style_models"],
  clip_vision_name: ["clip_vision"],
};

export function modelWarnings(wf: ApiWorkflow, models: ComfyModels | null): string[] {
  const out: string[] = [];
  const used: { node: string; input: string; value: string; folders: string[] }[] = [];
  for (const [id, n] of Object.entries(wf)) {
    for (const [k, v] of Object.entries(n.inputs)) {
      const folders = MODEL_INPUTS[k];
      if (folders && typeof v === "string" && !v.startsWith("@@AGENTDECK_")) used.push({ node: id, input: k, value: v, folders });
    }
  }
  if (!used.length) return out;
  if (!models) return [t("Vom Worker liegt noch keine Modellliste vor; ob die Modelle vorhanden sind, ist ungeprüft.")];
  for (const u of used) {
    const known = u.folders.some((f) => models.folders[f]?.includes(u.value) || models.folders[f]?.includes(u.value.replace(/\//g, "\\")));
    const folderKnown = u.folders.some((f) => f in models.folders);
    if (!known && folderKnown) out.push(t("Modell „{modell}“ (Knoten {knoten}, {eingang}) fehlt in der zuletzt gemeldeten Liste.", { modell: u.value, knoten: u.node, eingang: u.input }));
  }
  if (models.nodes.length) {
    const nodes = new Set(models.nodes);
    for (const [id, n] of Object.entries(wf)) if (!nodes.has(n.class_type)) out.push(t("Knotentyp „{typ}“ (Knoten {knoten}) ist in ComfyUI nicht bekannt.", { typ: n.class_type, knoten: id }));
  }
  return out;
}
