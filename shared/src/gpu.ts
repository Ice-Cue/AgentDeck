// GPU-Aufträge (Phase 10): Typen und Schemas für Server, Browser und Worker-API.
// Ein Auftrag läuft durch: wartet-auf-freigabe → freigegeben → laeuft → fertig | fehler | abgebrochen
// (oder abgelehnt). Es läuft immer nur ein Auftrag gleichzeitig.
import { z } from "zod";
import { t } from "./i18n.ts";

export const GPU_JOB_KINDS = ["blender", "comfy", "video", "ping"] as const;
export type GpuJobKind = (typeof GPU_JOB_KINDS)[number];

export const GPU_JOB_STATUSES = ["wartet-auf-freigabe", "freigegeben", "laeuft", "fertig", "fehler", "abgebrochen", "abgelehnt"] as const;
export type GpuJobStatus = (typeof GPU_JOB_STATUSES)[number];
export const GPU_ACTIVE: ReadonlySet<GpuJobStatus> = new Set(["wartet-auf-freigabe", "freigegeben", "laeuft"]);

export const GPU_STATUS_LABEL: Record<GpuJobStatus, string> = {
  "wartet-auf-freigabe": "wartet auf Freigabe",
  freigegeben: "freigegeben",
  laeuft: "läuft",
  fertig: "fertig",
  fehler: "Fehler",
  abgebrochen: "abgebrochen",
  abgelehnt: "abgelehnt",
};

export const GPU_KIND_LABEL: Record<GpuJobKind, string> = { blender: "Blender", comfy: "ComfyUI", video: "Videoschnitt", ping: "Testauftrag" };

// Pfad relativ zum Projektordner: kein absoluter Pfad, kein "..", keine Steuerzeichen
export const ProjectRelPath = z
  .string()
  .min(1)
  .max(1000)
  .refine(
    (p) => !p.startsWith("/") && !p.includes("\\") && !/[\x00-\x1f]/.test(p) && p.split("/").every((s) => s !== ".." && s !== "." && s !== ""),
    { error: () => t("Pfad muss relativ zum Projekt sein (ohne .. und ohne führenden /)") },
  );

// Parameter je Auftragsart. In Ausgabepfaden wird {job} durch die Auftrags-ID ersetzt.
export const BLENDER_DEVICES = ["CPU", "CUDA", "OPTIX", "HIP", "ONEAPI", "METAL"] as const;
// Grafikkarte, die Blender auf dem PC des Workers gefunden hat (Verfahren + Name), z. B. OPTIX / NVIDIA GeForce RTX 5080
export const BlenderGpu = z.strictObject({ type: z.enum(BLENDER_DEVICES), name: z.string().max(200) });
export type BlenderGpu = z.infer<typeof BlenderGpu>;
export const BLENDER_FORMATS = ["PNG", "JPEG", "OPEN_EXR", "OPEN_EXR_MULTILAYER", "TIFF", "WEBP", "BMP"] as const;
const Frame = z.number().int().min(0).max(1_000_000);

export const BlenderParams = z.strictObject({
  blend: ProjectRelPath, // .blend-Datei
  script: ProjectRelPath.optional(), // optionales Python-Skript (-P), läuft vor dem Rendern
  output: ProjectRelPath.default("renders/{job}/frame_####"), // Ausgabe-Muster relativ zum Projekt (-o)
  frame: Frame.optional(), // ein Einzelbild (-f)
  frameStart: Frame.optional(), // Animation von … (-s)
  frameEnd: Frame.optional(), // … bis (-e)
  animation: z.boolean().default(false), // Animation rendern (-a), ohne Start/Ende mit dem Bereich der Szene
  scene: z.string().min(1).max(100).regex(/^[^\x00-\x1f]+$/).optional(), // Szene (-S)
  engine: z.string().regex(/^[A-Z_]{3,40}$/).optional(), // z. B. CYCLES, BLENDER_EEVEE, BLENDER_WORKBENCH (-E)
  format: z.enum(BLENDER_FORMATS).optional(), // Bildformat (-F)
  device: z.enum(BLENDER_DEVICES).optional(), // Cycles-Gerät (-- --cycles-device); leer = Einstellung gpu.blenderDevice
});
export type BlenderParams = z.infer<typeof BlenderParams>;

// Überschreibungen: "Knoten.Eingang" (Knoten = ID wie "3" oder der Titel im Workflow) → Wert
export const ComfyOverrideKey = z.string().min(3).max(200).regex(/^[^.]+\.[^.]+$/, { error: () => t("Überschreibung als Knoten.Eingang, z. B. 3.seed") });
export const ComfyParams = z.strictObject({
  workflow: ProjectRelPath, // Workflow im API-Format (JSON)
  images: z.array(ProjectRelPath).max(20).default([]), // Eingabebilder; Verweise im Workflow (Dateiname) werden ersetzt
  overrides: z.record(ComfyOverrideKey, z.union([z.string().max(10_000), z.number(), z.boolean()])).default({}),
  output: ProjectRelPath.default("ausgabe/{job}"), // Ordner für die Ergebnisse relativ zum Projekt
});
export type ComfyParams = z.infer<typeof ComfyParams>;

// Videoschnitt: nur ein Schnittplan aus dem Projekt (Format in video.ts), keine freien Befehle
export const VideoParams = z.strictObject({
  plan: ProjectRelPath.refine((p) => p.toLowerCase().endsWith(".json"), { error: () => t("Der Schnittplan muss eine .json-Datei sein.") }),
});
export type VideoParams = z.infer<typeof VideoParams>;

// ---------- Ablaufplan, den der Server für den Worker baut ----------
// Argument für ein Programm: Text oder Pfad im Projekt (der Worker setzt P:\<projekt>\… ein)
export type WorkerArg = string | { path: string };
export interface BlenderPlan {
  args: WorkerArg[];
  outputDir: string; // relativ zum Projekt, wird vorher angelegt
  freeComfy: boolean; // vorher Grafikspeicher von ComfyUI freigeben (/free)
}
export interface ComfyPlan {
  prompt: string; // Workflow (API-Format) als JSON-Text mit Platzhaltern @@AGENTDECK_IMAGE_<n>@@
  images: string[]; // Eingabebilder relativ zum Projekt, Reihenfolge = Platzhalter-Nummer
  outputDir: string; // relativ zum Projekt
  overrides: Record<string, string | number | boolean>;
}

export interface VideoPlan {
  // Ein Schritt = ein ffmpeg-Aufruf; Schritte mit gleichem stage laufen nebeneinander, die Ausgabe ist das letzte Argument
  steps: { stage: number; output: string; args: WorkerArg[] }[];
  outputDir: string; // Ordner des letzten Ergebnisses, relativ zum Projekt
}

// Modelle und Knoten, die der Worker von ComfyUI meldet
export interface ComfyModels {
  reportedAt: number;
  folders: Record<string, string[]>; // z. B. checkpoints, loras, vae, diffusion_models
  samplers: string[];
  schedulers: string[];
  nodes: string[];
}
export const WorkerModels = z.strictObject({
  folders: z.record(z.string().max(100), z.array(z.string().max(500)).max(5000)),
  samplers: z.array(z.string().max(200)).max(500).default([]),
  schedulers: z.array(z.string().max(200)).max(500).default([]),
  nodes: z.array(z.string().max(300)).max(20_000).default([]),
});

export const PingParams = z.strictObject({});

export const NewGpuJobRequest = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("blender"), project: z.string().min(1).max(255), title: z.string().trim().max(200).optional(), params: BlenderParams }),
  z.strictObject({ kind: z.literal("comfy"), project: z.string().min(1).max(255), title: z.string().trim().max(200).optional(), params: ComfyParams }),
  z.strictObject({ kind: z.literal("video"), project: z.string().min(1).max(255), title: z.string().trim().max(200).optional(), params: VideoParams }),
  z.strictObject({ kind: z.literal("ping"), project: z.string().max(255).optional(), title: z.string().trim().max(200).optional(), params: PingParams.default({}) }),
]);
export type NewGpuJobRequest = z.infer<typeof NewGpuJobRequest>;

export interface GpuJob {
  id: string;
  kind: GpuJobKind;
  project: string | null;
  title: string;
  params: Record<string, unknown>;
  inputs: string[]; // Eingabedateien relativ zum Projekt
  checksums: Record<string, string> | null; // sha256 je Eingabe, bei der Freigabe gespeichert
  status: GpuJobStatus;
  position: number | null; // Reihenfolge der freigegebenen Aufträge
  createdAt: number;
  approvedAt: number | null;
  approvedBy: "ui" | "auto" | null;
  startedAt: number | null;
  finishedAt: number | null;
  cancelRequested: boolean;
  error: string | null;
  log: string;
  result: Record<string, unknown> | null;
  source: string; // ui | cli | api
}

export interface GpuWorkerState {
  online: boolean;
  lastSeen: number | null;
  hostname: string | null;
  ip: string | null;
  workerVersion: string | null;
  blenderVersion: string | null;
  blenderDevices: BlenderGpu[] | null; // von Blender erkannte Grafikkarten (ab Worker 0.14), null = nicht gemeldet
  comfyReachable: boolean | null;
  comfyInfo: string | null;
  comfyAutostart: boolean | null; // Worker startet ComfyUI bei Bedarf selbst (ab Worker 0.13)
  comfyByWorker: boolean | null; // das laufende ComfyUI hat der Worker gestartet
  ffmpegVersion: string | null; // ffmpeg für Videoschnitt (ab Worker 0.17), null = nicht eingerichtet
  currentJob: string | null;
  tokenName: string | null;
}

export interface GpuTokenInfo {
  id: string;
  name: string;
  createdAt: number;
  lastUsed: number | null;
  revokedAt: number | null;
}

// PC des Workers ein- und ausschalten (server/src/gpu/power.ts)
export interface GpuPowerState {
  mac: string | null; // Ziel für Wake on LAN, null = unbekannt oder ungültig
  macSource: "setting" | "worker" | null;
  wakeSentAt: number | null;
  // requested: wartet auf den Worker · countdown: Windows zählt herunter · aborting: Abbruch ist unterwegs
  shutdown: { phase: "requested" | "countdown" | "aborting"; endsAt: number | null } | null;
  delaySeconds: number;
  error: string | null; // warum das letzte Herunterfahren nicht geklappt hat
}
// Befehl an den Worker in der Antwort auf den Herzschlag
export interface WorkerPowerCommand {
  id: string;
  action: "shutdown" | "abort";
  delaySeconds: number;
}
export const WorkerPowerAck = z.strictObject({ id: z.string().max(40), error: z.string().max(1000).nullable().optional() });

export interface GpuStateResponse {
  power: GpuPowerState & { canShutdown: boolean }; // canShutdown: Worker online und neu genug
  jobs: GpuJob[];
  worker: GpuWorkerState;
  tokens: GpuTokenInfo[];
  pending: number; // Aufträge, die auf Freigabe warten
  pollSeconds: number;
  hint: string | null; // warum gerade nichts läuft (Worker offline, …)
  sessionAuto: string[]; // KI-Sitzungen, deren Aufträge sofort freigegeben werden
}

export interface GpuJobInputsResponse {
  files: { path: string; size: number; lang: string; text: string | null; note: string | null }[];
  command: string | null; // Blender/Videoschnitt: Befehlszeilen, wie der Worker sie ausführt (Pfade relativ zum Projekt)
  prompt: string | null; // ComfyUI: Workflow mit eingesetzten Überschreibungen
  warnings: string[]; // z. B. Modell fehlt in der zuletzt gemeldeten Liste
  // SHA-256 der angezeigten Bytes je Eingabe; die Freigabe schickt sie zurück, damit nur genau
  // der geprüfte Stand freigegeben wird (nicht ein danach ausgetauschter)
  checksums: Record<string, string>;
}

// ---------- Worker-API ----------
export const WorkerHeartbeat = z.strictObject({
  workerVersion: z.string().max(40).optional(),
  hostname: z.string().max(100).optional(),
  blenderVersion: z.string().max(200).nullable().optional(),
  blenderDevices: z.array(BlenderGpu).max(32).nullable().optional(),
  comfyReachable: z.boolean().nullable().optional(),
  comfyInfo: z.string().max(500).nullable().optional(),
  comfyAutostart: z.boolean().nullable().optional(),
  comfyByWorker: z.boolean().nullable().optional(),
  ffmpegVersion: z.string().max(200).nullable().optional(),
  currentJob: z.string().max(40).nullable().optional(),
  mac: z.string().max(40).nullable().optional(), // Netzwerkkarte Richtung AgentDeck, für Wake on LAN (ab Worker 0.16)
  modelsAt: z.number().nullable().optional(), // Zeitpunkt der zuletzt gemeldeten Modellliste
});

export const WorkerLog = z.strictObject({ text: z.string().max(200_000) });

export const WorkerFinish = z.strictObject({
  status: z.enum(["fertig", "fehler", "abgebrochen"]),
  error: z.string().max(4000).optional(),
  result: z.record(z.string(), z.unknown()).optional(),
  log: z.string().max(200_000).optional(),
});

// Was der Worker beim Abholen bekommt
export interface WorkerJob {
  id: string;
  kind: GpuJobKind;
  project: string | null;
  title: string;
  params: Record<string, unknown>;
  inputs: string[];
  checksums: Record<string, string>;
  blender?: BlenderPlan;
  comfy?: ComfyPlan;
  video?: VideoPlan;
}
