// HTTP-Routen für GPU-Aufträge:
//  /api/gpu/*    Oberfläche (Login-Cookie wie überall)
//  /api/worker/* nur für den GPU-Worker auf dem Windows-PC: eigenes Token (Bearer), nur aus erlaubten Netzen,
//                ohne Login-Cookie und ohne Origin-Prüfung (siehe preHandler in app.ts)
import { t } from "../../shared/src/i18n.ts";
import { createHash } from "node:crypto";
import { readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { extname } from "node:path";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  BlenderParams,
  type BlenderPlan,
  GPU_JOB_KINDS,
  type ComfyModels,
  ComfyParams,
  type ComfyPlan,
  type GpuJob,
  type GpuJobKind,
  type GpuJobInputsResponse,
  type GpuStateResponse,
  NewGpuJobRequest,
  VideoParams,
  type VideoPlan,
  WorkerFinish,
  WorkerHeartbeat,
  type WorkerJob,
  WorkerLog,
  WorkerModels,
  WorkerPowerAck,
} from "../../shared/src/gpu.ts";
import { gpuOfflineSeconds, resolveSetting } from "../../shared/src/settings.ts";
import type { Config } from "./config.ts";
import { checksumsOf, resolveInput, sha256File, verifyChecksums } from "./gpu/inputs.ts";
import { blenderPlan, checkBlenderParams, comfyPlan, modelWarnings, parseWorkflow, resolveBlenderDevice, showArgs } from "./gpu/plan.ts";
import { GpuPower } from "./gpu/power.ts";
import { GpuError, type GpuQueue } from "./gpu/queue.ts";
import { cutInputs, parseCut, videoPlan } from "./gpu/video.ts";
import { ProjectError, type ProjectStore } from "./projects/store.ts";

// Dateien des Windows-Workers, die die Oberfläche zum Herunterladen anbietet
const WORKER_FILES = new Set(["AgentDeck-Worker.ps1"]); // Worker, Einrichten (-Install) und Entfernen (-Uninstall) in einer Datei
const WORKER_DIR = new URL("../../worker/", import.meta.url);

// ---------- Netzprüfung ----------
function ipv4ToInt(ip: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return ((parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!) >>> 0;
}

export function ipInNets(rawIp: string, nets: string[]): boolean {
  const ip = rawIp.startsWith("::ffff:") ? rawIp.slice(7) : rawIp;
  if (ip === "127.0.0.1" || ip === "::1") return true; // auf der VM selbst (Tests, Tunnel)
  const n = ipv4ToInt(ip);
  if (n === null) return false;
  for (const net of nets) {
    const [base, bitsStr] = net.split("/");
    const b = ipv4ToInt(base ?? "");
    const bits = Number(bitsStr);
    if (b === null || !Number.isInteger(bits) || bits < 0 || bits > 32) continue;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    if ((n & mask) === (b & mask)) return true;
  }
  return false;
}

// Ältester Worker, der Blender und ComfyUI kann (bei Änderungen am Worker-Protokoll anheben)
const MIN_WORKER_VERSION = "0.12.0";
// Ab hier meldet der Worker seine MAC-Adresse und kann den PC herunterfahren
const POWER_WORKER_VERSION = "0.16.0";
// Ab hier kann der Worker Videoschnitt
const VIDEO_WORKER_VERSION = "0.17.0";
const olderThan = (a: string, b: string): boolean => {
  const pa = a.split(".").map((x) => parseInt(x, 10) || 0);
  const pb = b.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0);
  return false;
};

const langOf = (p: string) => ({ ".py": "python", ".json": "json", ".txt": "text", ".md": "markdown" })[extname(p).toLowerCase()] ?? null;

export function registerGpuRoutes(
  app: FastifyInstance,
  deps: { gpu: GpuQueue; projects: ProjectStore; config: Config; setting: <T>(key: string) => T },
): void {
  const { gpu, projects, config, setting } = deps;

  const fail = (reply: FastifyReply, err: unknown) => {
    if (err instanceof GpuError || err instanceof ProjectError) return reply.code(400).send({ error: err.message });
    throw err;
  };

  const workerNets = () => {
    const own = setting<string[]>("gpu.workerNetworks").filter(Boolean);
    return own.length ? own : [...config.network.lanSubnets, ...config.network.vpnSubnets];
  };

  const power = new GpuPower(join(config.paths.data, "worker-power.json"), () => gpu.notify(), {
    mac: () => setting<string>("gpu.wol.mac"),
    broadcast: () => setting<string>("gpu.wol.broadcast"),
    port: () => setting<number>("gpu.wol.port"),
    delaySeconds: () => setting<number>("gpu.shutdownDelaySeconds"),
  });

  // ---------- Modellliste von ComfyUI (vom Worker gemeldet, auf der Platte gemerkt) ----------
  const modelsFile = join(config.paths.data, "comfy-models.json");
  let models: ComfyModels | null = null;
  let modelsRequested = false;
  void readFile(modelsFile, "utf8").then(
    (t) => {
      try {
        models = JSON.parse(t) as ComfyModels;
      } catch {
        /* unlesbar: neu anfordern */
      }
    },
    () => {},
  );
  const saveModels = async (m: ComfyModels) => {
    models = m;
    const tmp = `${modelsFile}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(m), { mode: 0o600 });
    await rename(tmp, modelsFile);
  };

  // Ablaufplan je Auftrag (Blender-Argumente bzw. ComfyUI-Workflow); wirft bei ungültigen Angaben
  // Gerät „AUTO“: beste Grafikkarte, die der Worker zuletzt gemeldet hat (OptiX vor CUDA vor HIP …)
  const blenderOpts = () => ({
    device: resolveBlenderDevice(setting<string>("gpu.blenderDevice"), gpu.workerState(gpuOfflineSeconds(setting<number>("gpu.pollSeconds"))).blenderDevices),
    freeComfy: setting<boolean>("gpu.freeComfyBeforeBlender"),
  });
  // expected: freigegebene Prüfsumme. Geprüft wird derselbe Puffer, der danach gelesen wird – sonst ließe sich die
  // Datei zwischen Prüfung (claim) und Plan austauschen und die Freigabe umgehen.
  const readApproved = async (project: string | null, rel: string, expected: string | undefined, changed: string) => {
    const buf = await readFile(await resolveInput(await projectDir(project), rel));
    if (expected !== undefined && createHash("sha256").update(buf).digest("hex") !== expected) throw new Error(changed);
    return buf.toString("utf8");
  };
  const planFor = async (job: { id: string; kind: GpuJobKind; project: string | null; params: Record<string, unknown>; inputs: string[]; checksums?: Record<string, string> | null }) => {
    if (job.kind === "blender") {
      const p = BlenderParams.parse(job.params);
      return { blender: blenderPlan(job.id, p, blenderOpts()) };
    }
    if (job.kind === "comfy") {
      const p = ComfyParams.parse(job.params);
      const wf = parseWorkflow(await readApproved(job.project, p.workflow, job.checksums?.[p.workflow], t("Der Workflow wurde nach der Freigabe geändert.")));
      return { comfy: comfyPlan(job.id, wf, p), warnings: modelWarnings(wf, models) };
    }
    if (job.kind === "video") {
      const p = VideoParams.parse(job.params);
      const cut = parseCut(await readApproved(job.project, p.plan, job.checksums?.[p.plan], t("Der Schnittplan wurde nach der Freigabe geändert.")));
      // Nach dem Anlegen geänderter Plan mit anderen Dateien: Für die gäbe es keine Prüfsummen
      const known = new Set(job.inputs);
      if (cutInputs(cut).some((rel) => !known.has(rel))) throw new GpuError(t("Der Schnittplan verwendet inzwischen andere Dateien. Bitte den Auftrag neu anlegen."));
      return { video: videoPlan(cut) };
    }
    return {};
  };

  const projectDir = (name: string | null) => {
    if (!name) throw new GpuError(t("Für diesen Auftrag fehlt das Projekt."));
    return projects.projectPath(name);
  };

  const inputsOf = async (req: NewGpuJobRequest): Promise<string[]> => {
    if (req.kind === "blender") return [req.params.blend, ...(req.params.script ? [req.params.script] : [])];
    if (req.kind === "comfy") return [req.params.workflow, ...req.params.images];
    if (req.kind === "video") return [req.params.plan, ...cutInputs(parseCut(await readApproved(req.project, req.params.plan, undefined, "")))];
    return [];
  };

  const defaultTitle = (req: NewGpuJobRequest) => {
    if (req.kind === "blender") return `Blender: ${req.params.blend}`;
    if (req.kind === "comfy") return `ComfyUI: ${req.params.workflow}`;
    if (req.kind === "video") return t("Videoschnitt: {plan}", { plan: req.params.plan });
    return t("Testauftrag (Worker prüfen)");
  };

  // „Für diese Sitzung alle freigeben“: KI-Sitzungen, deren Aufträge sofort freigegeben werden.
  // Nur über die Oberfläche einschaltbar (die Kommandozeile darf diese Route nicht, siehe CLI_ROUTES).
  const sessionAutoFile = join(config.paths.data, "gpu-session-auto.json");
  const sessionAuto = new Set<string>();
  void readFile(sessionAutoFile, "utf8").then(
    (t) => {
      try {
        for (const id of JSON.parse(t) as unknown[]) if (typeof id === "string" && /^[0-9a-f]{6,40}$/.test(id)) sessionAuto.add(id);
      } catch {
        /* unlesbar: leer */
      }
    },
    () => {},
  );
  const saveSessionAuto = async () => {
    const tmp = `${sessionAutoFile}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify([...sessionAuto]), { mode: 0o600 });
    await rename(tmp, sessionAutoFile);
  };
  const sessionOf = (job: GpuJob) => (job.source.startsWith("cli:") ? job.source.slice(4) : null);

  // Freigeben: Eingaben prüfen und Prüfsummen festhalten
  // known: schon berechnete Prüfsummen (Freigabe-Dialog) – dann genau diese festhalten, nicht neu lesen
  const approve = async (job: GpuJob, by: "ui" | "auto", known?: Record<string, string>) => {
    const sums = known ?? (job.inputs.length ? await checksumsOf(await projectDir(job.project), job.inputs) : {});
    return gpu.approve(job.id, sums, by);
  };

  const state = (): GpuStateResponse => {
    const worker = gpu.workerState(gpuOfflineSeconds(setting<number>("gpu.pollSeconds")));
    const jobs = gpu.list(setting<number>("gpu.keepFinished"));
    const waiting = jobs.filter((j) => j.status === "freigegeben").length;
    let hint: string | null = null;
    if (waiting && !worker.online) hint = worker.lastSeen ? t("Der GPU-Worker ist offline (PC aus oder Worker beendet). Freigegebene Aufträge warten.") : t("Es hat sich noch kein GPU-Worker gemeldet. Freigegebene Aufträge warten.");
    else if (worker.online) {
      const waitingKinds = new Set(jobs.filter((j) => j.status === "freigegeben").map((j) => j.kind));
      const running = jobs.some((j) => j.status === "laeuft");
      if (worker.workerVersion && olderThan(worker.workerVersion, MIN_WORKER_VERSION))
        hint = t("Der Worker auf dem PC ist veraltet ({version}) und nimmt nur Testaufträge an. Für Blender und ComfyUI den Einrichtungs-Einzeiler unten erneut ausführen.", { version: worker.workerVersion });
      else if (!running && waitingKinds.has("comfy") && worker.comfyReachable === false && !worker.comfyAutostart) hint = t("ComfyUI ist auf dem PC nicht erreichbar. ComfyUI-Aufträge warten, bis es gestartet ist.");
      else if (!running && waitingKinds.has("blender") && !worker.blenderVersion) hint = t("Der Worker hat kein Blender gefunden. Blender-Aufträge warten (Pfad mit -Install einrichten).");
      else if (!running && waitingKinds.has("video") && !worker.ffmpegVersion)
        hint =
          worker.workerVersion && olderThan(worker.workerVersion, VIDEO_WORKER_VERSION)
            ? t("Videoschnitt braucht Worker {version}: Einrichtungs-Einzeiler unten erneut ausführen. Die Aufträge warten so lange.", { version: VIDEO_WORKER_VERSION })
            : t("Der Worker hat kein ffmpeg. Videoschnitt-Aufträge warten (Pfad mit -Install einrichten).");
    }
    const canShutdown = worker.online && !!worker.workerVersion && !olderThan(worker.workerVersion, POWER_WORKER_VERSION);
    return { power: { ...power.state(), canShutdown }, jobs, worker, tokens: gpu.listTokens(), pending: gpu.pendingCount(), pollSeconds: setting<number>("gpu.pollSeconds"), hint, sessionAuto: [...sessionAuto] };
  };

  // Online/Offline-Wechsel des Workers melden, auch wenn sich sonst nichts tut
  let wasOnline = false;
  const timer = setInterval(() => {
    const online = gpu.workerState(gpuOfflineSeconds(setting<number>("gpu.pollSeconds"))).online;
    if (!online) power.workerOffline();
    if (online !== wasOnline) {
      wasOnline = online;
      gpu.notify();
    }
  }, 5000);
  timer.unref();
  app.addHook("onClose", async () => clearInterval(timer));

  // ---------- Oberfläche ----------
  // Kommandozeile (KI-Sitzungen): ohne Worker-Tokens und ohne die Liste der Sitzungen mit „alle freigeben“
  app.get("/api/gpu", async (req) => {
    const s = await state();
    return req.cliSession !== undefined ? { ...s, tokens: [], sessionAuto: [] } : s;
  });

  app.post("/api/gpu/jobs", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (req, reply) => {
    const body = NewGpuJobRequest.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? t("Ungültige Angaben.") });
    try {
      const r = body.data;
      const project = r.project ? r.project : null;
      const inputs = [...new Set(await inputsOf(r))];
      if (r.kind !== "ping" || project) {
        const dir = await projectDir(project);
        for (const rel of inputs) await resolveInput(dir, rel);
      }
      if (r.kind === "blender") checkBlenderParams(r.params);
      // Plan einmal probehalber bauen: Überschreibungen, Bildverweise und Workflow-Format früh prüfen
      await planFor({ id: "probe", kind: r.kind, project, params: r.params as Record<string, unknown>, inputs });
      const source = req.cliSession !== undefined ? `cli${req.cliSession ? `:${req.cliSession}` : ""}` : "ui";
      let job = gpu.create({ kind: r.kind, project, title: r.title || defaultTitle(r), params: r.params as Record<string, unknown>, inputs, source });
      // Videoschnitt kennt keine automatische Freigabe je Projekt.
      // Automatische Freigabe nur, wenn für Projekt und Art ausdrücklich eingeschaltet (Standard aus)
      if (r.kind !== "ping" && r.kind !== "video" && project) {
        const layer = await projects.layerFor(await projectDir(project));
        const key = `gpu.autoApprove.${r.kind}`;
        const auto = resolveSetting(key, { global: { [key]: setting<boolean>(key) }, project: layer }).value === true;
        if (auto) job = await approve(job, "auto");
      }
      // Für diese KI-Sitzung hat der Mensch alle Freigaben erlaubt
      const sid = sessionOf(job);
      if (job.status === "wartet-auf-freigabe" && sid && sessionAuto.has(sid)) {
        job = await approve(job, "auto");
      }
      return { job };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get<{ Params: { id: string } }>("/api/gpu/jobs/:id", async (req, reply) => {
    const job = gpu.get(req.params.id);
    if (!job) return reply.code(404).send({ error: t("Auftrag nicht gefunden.") });
    return { job, worker: gpu.workerState(gpuOfflineSeconds(setting<number>("gpu.pollSeconds"))) };
  });

  // PC des Workers ein- und ausschalten: nur in der Oberfläche (steht nicht in CLI_ROUTES)
  const powerAction = (path: string, fn: () => Promise<void> | void) =>
    app.post(path, { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (_req, reply) => {
      try {
        await fn();
        return { ok: true };
      } catch (err) {
        return fail(reply, err);
      }
    });
  powerAction("/api/gpu/power/wake", () => power.wake());
  powerAction("/api/gpu/power/shutdown", () => {
    if (!state().power.canShutdown) throw new GpuError(t("Der Worker ist offline oder zu alt, um den PC herunterzufahren."));
    power.requestShutdown();
  });
  powerAction("/api/gpu/power/cancel", () => power.cancelShutdown());

  // Modelle und Knoten aus ComfyUI (zuletzt vom Worker gemeldet); refresh fordert eine neue Liste an
  app.get("/api/gpu/models", async () => ({ models, requested: modelsRequested }));
  app.post("/api/gpu/models/refresh", async () => {
    modelsRequested = true;
    return { ok: true };
  });

  // Sitzung auf „alle freigeben“ setzen bzw. zurücknehmen; beim Einschalten werden ihre wartenden Aufträge sofort freigegeben
  app.post("/api/gpu/session-auto", async (req, reply) => {
    const b = req.body as { sessionId?: unknown; enabled?: unknown } | undefined;
    const sid = b?.sessionId;
    if (typeof sid !== "string" || !/^[0-9a-f]{6,40}$/.test(sid) || typeof b?.enabled !== "boolean") return reply.code(400).send({ error: t("Ungültige Angaben.") });
    try {
      let approved = 0;
      if (b.enabled) {
        // erst die wartenden freigeben, dann einschalten: Scheitert eine Freigabe (Fehler 400), bleibt die
        // Sitzung nicht still auf „alle freigeben“ stehen
        for (const j of gpu.list(1000)) {
          if (j.status !== "wartet-auf-freigabe" || sessionOf(j) !== sid) continue;
          await approve(j, "auto");
          approved++;
        }
        sessionAuto.add(sid);
      } else sessionAuto.delete(sid);
      await saveSessionAuto();
      return { ok: true, approved };
    } catch (err) {
      return fail(reply, err);
    }
  });

  const jobAction = (path: string, fn: (id: string, cliSession: string | undefined) => Promise<unknown> | unknown) =>
    app.post<{ Params: { id: string } }>(path, async (req, reply) => {
      try {
        return { ok: true, result: (await fn(req.params.id, req.cliSession)) ?? null };
      } catch (err) {
        return fail(reply, err);
      }
    });

  // Freigabe aus dem Prüfen-Dialog schickt die Prüfsummen der angezeigten Eingaben mit:
  // Weichen sie vom aktuellen Stand ab, wurde nach dem Anzeigen getauscht → nicht freigeben.
  app.post<{ Params: { id: string } }>("/api/gpu/jobs/:id/approve", async (req, reply) => {
    try {
      const job = gpu.get(req.params.id);
      if (!job) throw new GpuError(t("Auftrag nicht gefunden."));
      const shown = (req.body as { checksums?: unknown } | undefined)?.checksums;
      if (shown !== undefined) {
        if (typeof shown !== "object" || shown === null) return reply.code(400).send({ error: t("Ungültige Angaben.") });
        const now = job.inputs.length ? await checksumsOf(await projectDir(job.project), job.inputs) : {};
        const changed = job.inputs.filter((rel) => (shown as Record<string, unknown>)[rel] !== now[rel]);
        if (changed.length) throw new GpuError(t("Eingaben haben sich seit dem Prüfen geändert ({dateien}). Bitte neu prüfen.", { dateien: changed.join(", ") }));
        // genau die geprüften Prüfsummen festhalten (sonst könnte die Datei zwischen Vergleich und Freigabe wechseln)
        await approve(job, "ui", now);
        return { ok: true, result: null };
      }
      await approve(job, "ui");
      return { ok: true, result: null };
    } catch (err) {
      return fail(reply, err);
    }
  });
  jobAction("/api/gpu/jobs/:id/reject", (id) => gpu.reject(id));
  // KI-Sitzungen (Kommandozeile) dürfen nur ihre eigenen Aufträge abbrechen
  jobAction("/api/gpu/jobs/:id/cancel", (id, cli) => {
    if (cli !== undefined) {
      const job = gpu.get(id);
      if (!job || !cli || job.source !== `cli:${cli}`) throw new GpuError(t("Nur eigene Aufträge lassen sich abbrechen."));
    }
    return gpu.cancel(id);
  });
  jobAction("/api/gpu/jobs/:id/up", (id) => gpu.move(id, "up"));
  jobAction("/api/gpu/jobs/:id/down", (id) => gpu.move(id, "down"));

  app.delete<{ Params: { id: string } }>("/api/gpu/jobs/:id", async (req, reply) => {
    try {
      gpu.remove(req.params.id);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/gpu/clear-finished", async () => ({ ok: true, removed: gpu.clearFinished() }));

  // Inhalte der Eingaben für die Freigabe (Skript als Python, Workflow als JSON)
  app.get<{ Params: { id: string } }>("/api/gpu/jobs/:id/inputs", async (req, reply): Promise<GpuJobInputsResponse | undefined> => {
    try {
      const job = gpu.get(req.params.id);
      if (!job) throw new GpuError(t("Auftrag nicht gefunden."));
      let command: string | null = null;
      let prompt: string | null = null;
      let warnings: string[] = [];
      try {
        const plan = await planFor(job);
        if (plan.blender) command = showArgs("blender", plan.blender.args);
        if (plan.video) command = plan.video.steps.map((s) => showArgs("ffmpeg", s.args)).join("\n\n");
        if (plan.comfy) prompt = JSON.stringify(JSON.parse(plan.comfy.prompt), null, 2);
        warnings = plan.warnings ?? [];
        if (plan.blender?.freeComfy) warnings.push(t("Vor dem Rendern wird der Grafikspeicher von ComfyUI freigegeben (falls ComfyUI läuft)."));
      } catch (err) {
        warnings.push(t("Plan nicht baubar: {fehler}", { fehler: (err as Error).message }));
      }
      if (!job.inputs.length) return { files: [], command, prompt, warnings, checksums: {} };
      const dir = await projectDir(job.project);
      const files: GpuJobInputsResponse["files"] = [];
      const checksums: Record<string, string> = {};
      for (const rel of job.inputs) {
        try {
          const abs = await resolveInput(dir, rel);
          const lang = langOf(rel);
          if (!lang) {
            // Bilder, Videos, Szenen: nur Prüfsumme, nicht ganz in den Speicher lesen
            checksums[rel] = await sha256File(abs);
            files.push({ path: rel, size: (await stat(abs)).size, lang: "", text: null, note: t("Binärdatei, keine Textanzeige.") });
            continue;
          }
          const data = await readFile(abs);
          checksums[rel] = createHash("sha256").update(data).digest("hex");
          if (data.length <= 512 * 1024) files.push({ path: rel, size: data.length, lang, text: data.toString("utf8"), note: null });
          else files.push({ path: rel, size: data.length, lang, text: null, note: t("Zu groß für die Anzeige (über 512 KB).") });
        } catch (err) {
          files.push({ path: rel, size: 0, lang: "", text: null, note: (err as Error).message });
        }
      }
      return { files, command, prompt, warnings, checksums };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Worker-Token: Klartext nur in dieser Antwort, gespeichert wird der Hash
  app.post("/api/gpu/tokens", async (req, reply) => {
    const name = String((req.body as { name?: unknown } | undefined)?.name ?? "").trim();
    if (!name || name.length > 80 || /[\x00-\x1f]/.test(name)) return reply.code(400).send({ error: t("Bitte einen Namen (höchstens 80 Zeichen) angeben.") });
    return gpu.createToken(name);
  });

  app.post<{ Params: { id: string } }>("/api/gpu/tokens/:id/revoke", async (req, reply) => {
    try {
      gpu.revokeToken(req.params.id);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.delete<{ Params: { id: string } }>("/api/gpu/tokens/:id", async (req, reply) => {
    try {
      gpu.deleteToken(req.params.id);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Worker-Skripte zum Herunterladen (aus dem installierten App-Ordner)
  app.get<{ Params: { name: string } }>("/api/gpu/worker-files/:name", async (req, reply) => {
    if (!WORKER_FILES.has(req.params.name)) return reply.code(404).send({ error: t("Nicht gefunden.") });
    const data = await readFile(new URL(req.params.name, WORKER_DIR)).catch(() => null);
    if (!data) return reply.code(404).send({ error: t("Datei fehlt in der Installation.") });
    return reply
      .type("text/plain; charset=utf-8")
      .header("Content-Disposition", `attachment; filename="${req.params.name}"`)
      .send(data);
  });

  // ---------- Worker-API ----------
  // Prüft Netz und Token; schickt bei Fehler selbst die Antwort und gibt null zurück.
  const workerAuth = (req: FastifyRequest, reply: FastifyReply): { id: string; name: string } | null => {
    if (!ipInNets(req.ip, workerNets())) {
      req.log.warn({ ip: req.ip }, "Worker-Anfrage aus nicht erlaubtem Netz abgelehnt");
      void reply.code(403).send({ error: t("Worker-Zugriff nur aus dem LAN oder VPN.") });
      return null;
    }
    // Nginx Proxy Manager entfernt bei Hosts mit Zugriffsliste den Authorization-Header;
    // deshalb zuerst den eigenen Header X-AgentDeck-Token, dann Bearer
    const own = req.headers["x-agentdeck-token"];
    const auth = req.headers.authorization ?? "";
    const token = (typeof own === "string" && own.trim()) || (auth.startsWith("Bearer ") ? auth.slice(7).trim() : "");
    const tok = token ? gpu.verifyToken(token) : null;
    if (!tok) {
      req.log.warn({ ip: req.ip }, "Worker-Anfrage mit ungültigem Token abgelehnt");
      void reply.code(401).send({ error: t("Ungültiges oder widerrufenes Worker-Token.") });
      return null;
    }
    return tok;
  };

  const workerLimit = { config: { rateLimit: { max: 240, timeWindow: "1 minute" } } };

  // Worker-Skript für die Einrichtung per Einzeiler aus dem GPU-Panel: ohne Anmeldung und ohne Token,
  // aber nur aus den erlaubten Netzen. Enthält keine Geheimnisse (liegt so auch im Repo).
  app.get("/api/worker/script", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req, reply) => {
    if (!ipInNets(req.ip, workerNets())) return reply.code(403).send({ error: t("Worker-Zugriff nur aus dem LAN oder VPN.") });
    const data = await readFile(new URL("AgentDeck-Worker.ps1", WORKER_DIR)).catch(() => null);
    if (!data) return reply.code(404).send({ error: t("Datei fehlt in der Installation.") });
    return reply.type("text/plain; charset=utf-8").header("Content-Disposition", 'attachment; filename="AgentDeck-Worker.ps1"').send(data);
  });

  app.post("/api/worker/heartbeat", workerLimit, async (req, reply) => {
    const tok = workerAuth(req, reply);
    if (!tok) return reply;
    const hb = WorkerHeartbeat.safeParse(req.body ?? {});
    if (!hb.success) return reply.code(400).send({ error: t("Ungültiger Herzschlag.") });
    const r = gpu.heartbeat(tok, req.ip, {
      hostname: hb.data.hostname ?? null,
      workerVersion: hb.data.workerVersion ?? null,
      blenderVersion: hb.data.blenderVersion ?? null,
      blenderDevices: hb.data.blenderDevices ?? null,
      comfyReachable: hb.data.comfyReachable ?? null,
      comfyInfo: hb.data.comfyInfo ?? null,
      comfyAutostart: hb.data.comfyAutostart ?? null,
      comfyByWorker: hb.data.comfyByWorker ?? null,
      ffmpegVersion: hb.data.ffmpegVersion ?? null,
      currentJob: hb.data.currentJob ?? null,
    });
    // Modellliste anfordern: auf Wunsch, wenn keine da ist oder sie älter als eine Stunde ist (nur wenn ComfyUI erreichbar)
    const stale = !models || Date.now() - models.reportedAt > 3600_000;
    const wantModels = hb.data.comfyReachable === true && (modelsRequested || stale);
    const command = power.heartbeat(hb.data.mac ?? null);
    return { ok: true, pollSeconds: setting<number>("gpu.pollSeconds"), cancel: r.cancel, models: wantModels, power: command, serverTime: Date.now() };
  });

  app.post("/api/worker/power", workerLimit, async (req, reply) => {
    if (!workerAuth(req, reply)) return reply;
    const body = WorkerPowerAck.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: t("Ungültige Rückmeldung.") });
    power.ack(body.data.id, body.data.error ?? null);
    return { ok: true };
  });

  app.post("/api/worker/claim", workerLimit, async (req, reply) => {
    const tok = workerAuth(req, reply);
    if (!tok) return reply;
    if (power.blocksJobs) return { job: null };
    const wanted = (req.body as { kinds?: unknown } | undefined)?.kinds;
    // Worker vor 0.12 melden keine Auftragsarten und können nur „ping“
    const kinds = Array.isArray(wanted) ? GPU_JOB_KINDS.filter((k) => wanted.includes(k)) : GPU_JOB_KINDS.filter((k) => k === "ping");
    const job = await gpu.claim(tok.id, async (j) => {
      if (!j.inputs.length) return null;
      try {
        return await verifyChecksums(await projectDir(j.project), j.checksums ?? {});
      } catch (err) {
        return t("Eingaben nicht prüfbar: {fehler}", { fehler: (err as Error).message });
      }
    }, kinds);
    if (!job) return { job: null };
    let plan: { blender?: BlenderPlan; comfy?: ComfyPlan; video?: VideoPlan };
    try {
      plan = await planFor(job);
    } catch (err) {
      gpu.finish(job.id, tok.id, { status: "fehler", error: t("Plan nicht baubar: {fehler}", { fehler: (err as Error).message }) });
      return { job: null };
    }
    const out: WorkerJob = {
      id: job.id,
      kind: job.kind,
      project: job.project,
      title: job.title,
      params: job.params,
      inputs: job.inputs,
      checksums: job.checksums ?? {},
      ...(plan.blender ? { blender: plan.blender } : {}),
      ...(plan.comfy ? { comfy: plan.comfy } : {}),
      ...(plan.video ? { video: plan.video } : {}),
    };
    return { job: out };
  });

  app.post("/api/worker/models", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } }, bodyLimit: 4 * 1024 * 1024 }, async (req, reply) => {
    const tok = workerAuth(req, reply);
    if (!tok) return reply;
    const body = WorkerModels.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: t("Ungültige Modellliste.") });
    await saveModels({ reportedAt: Date.now(), ...body.data });
    modelsRequested = false;
    gpu.notify();
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/api/worker/jobs/:id/log", workerLimit, async (req, reply) => {
    const tok = workerAuth(req, reply);
    if (!tok) return reply;
    const body = WorkerLog.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: t("Ungültiges Log.") });
    try {
      return gpu.appendLog(req.params.id, tok.id, body.data.text);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post<{ Params: { id: string } }>("/api/worker/jobs/:id/finish", workerLimit, async (req, reply) => {
    const tok = workerAuth(req, reply);
    if (!tok) return reply;
    const body = WorkerFinish.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: t("Ungültige Rückmeldung.") });
    try {
      gpu.finish(req.params.id, tok.id, body.data);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });
}
