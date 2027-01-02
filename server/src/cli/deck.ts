// deck-blender / deck-comfy / deck-video: GPU-Aufträge aus einer Sitzung auf der VM anlegen und verfolgen.
// Aufträge warten immer auf Freigabe im GPU-Panel (oder automatische Freigabe, falls im Projekt eingeschaltet);
// freigeben kann die Kommandozeile nicht. Aufruf über /usr/local/bin/deck-blender bzw. deck-comfy.
// deck-project: neues Projekt genau wie „Projekt erstellen“ in AgentDeck anlegen (Vorlage, CLAUDE.md,
// .agentdeck.json, git), damit KI-Sitzungen Projekte nicht von Hand mit mkdir anlegen.
import { readFileSync, realpathSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fmtDateTime, fmtTime, LANG_COOKIE, lang, t, tn } from "../../../shared/src/i18n.ts";
import { WORKTREES_DIR } from "../../../shared/src/projects.ts";
import { configPathFromEnv, loadConfig } from "../config.ts";
import { installCliLang } from "./cli-lang.ts";

type Job = {
  id: string;
  kind: string;
  project: string | null;
  title: string;
  status: string;
  error: string | null;
  log: string;
  result: Record<string, unknown> | null;
  params: Record<string, unknown>;
  createdAt: number;
};

// Konfiguration zuerst: die Sprache der Ausgaben hängt ggf. an der globalen Einstellung
const { config } = loadConfig(configPathFromEnv());
installCliLang(() => config.paths.data);

const tool = process.argv[2] === "comfy" ? "comfy" : process.argv[2] === "project" ? "project" : process.argv[2] === "video" ? "video" : "blender";
const NAME = `deck-${tool}`;
const argv = process.argv.slice(3);

function die(msg: string, code = 2): never {
  console.error(`${NAME}: ${msg}`);
  process.exit(code);
}

// ---------- Argumente ----------
const flags = new Map<string, string[]>();
const positional: string[] = [];
const BOOL = new Set(["json", "wait", "anim", "help", "refresh", "blender", "comfyui", "no-rules", "no-git"]);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (a === "-h") flags.set("help", ["1"]);
  else if (a.startsWith("--")) {
    const eq = a.indexOf("=");
    const key = (eq > 0 ? a.slice(2, eq) : a.slice(2)).toLowerCase();
    if (BOOL.has(key)) flags.set(key, ["1"]);
    else {
      const val = eq > 0 ? a.slice(eq + 1) : argv[++i];
      if (val === undefined) die(t("--{option} braucht einen Wert.", { option: key }));
      flags.set(key, [...(flags.get(key) ?? []), val]);
    }
  } else positional.push(a);
}
const flag = (k: string) => flags.get(k)?.at(-1);
const json = flags.has("json");

function helpBlender(): string {
  return t(
    "deck-blender – Blender-Aufträge für den GPU-Worker (Windows-PC)\n\n  deck-blender render <datei.blend> (--frame N | --anim | --start A --end B) [Optionen]\n      --script <datei.py>   Python-Skript, läuft nach dem Laden der Szene und vor dem Rendern\n      --output <muster>     Ausgabe, Standard renders/{job}/frame_#### ({job} = Auftrags-ID, #### = Bildnummer)\n      --engine <name>       z. B. CYCLES, BLENDER_EEVEE, BLENDER_WORKBENCH\n      --format <name>       PNG, JPEG, OPEN_EXR, OPEN_EXR_MULTILAYER, TIFF, WEBP, BMP\n      --device <name>       Cycles-Gerät: HIP, OPTIX, CUDA, ONEAPI, METAL, CPU (Standard: Einstellung in AgentDeck)\n      --scene <name>        Szene in der Datei\n      --title <text>        Titel in der Warteschlange\n      --wait                warten, bis der Auftrag fertig ist (Freigabe im GPU-Panel nötig)\n  deck-blender status <id> | wait <id> | cancel <id> | list\n  Alle Befehle: --json für maschinenlesbare Ausgabe.\n\nPfade gelten relativ zum aktuellen Ordner und müssen im Projekt liegen (unter dem Projektordner).\nJeder Auftrag wartet auf Freigabe durch den Menschen im GPU-Panel von AgentDeck.",
  );
}

function helpProject(): string {
  return t(
    "deck-project – neues Projekt anlegen, genau wie „Projekt erstellen“ in AgentDeck\n\n  deck-project new <name> [Optionen]\n      --template <id>        Vorlage: leer (Standard), webseite, node, python, wordpress-plugin (Liste: deck-project templates)\n      --description <text>  kurze Beschreibung (steht in .agentdeck.json und der README)\n      --blender              Abschnitt und Ordner für Blender-Aufträge (deck-blender)\n      --comfyui              Abschnitt und Ordner für ComfyUI-Aufträge (deck-comfy)\n      --no-rules             keine Projektregeln (CLAUDE.md) anlegen\n      --no-git               kein git-Repository anlegen\n  deck-project templates     verfügbare Vorlagen und Optionen\n  Alle Befehle: --json für maschinenlesbare Ausgabe.\n\nDer Name darf Buchstaben, Ziffern, - und _ enthalten (keine Leerzeichen). Das Projekt entsteht im Projektordner von AgentDeck; ein vorhandener Ordner wird nie überschrieben.",
  );
}

function helpComfy(): string {
  return t(
    "deck-comfy – ComfyUI-Aufträge für den GPU-Worker (Windows-PC)\n\n  deck-comfy models [--refresh]        Modelle, Sampler und Knoten, die ComfyUI zuletzt gemeldet hat\n  deck-comfy run <workflow.json> [Optionen]\n      --image <datei>       Eingabebild; im Workflow muss sein Dateiname stehen (z. B. Knoten „Load Image“)\n      --set <Knoten.Eingang=Wert>   Überschreibung, mehrfach möglich; Knoten = ID (\"3\") oder Titel.\n                            Wert @<datei> setzt ein Eingabebild ein, z. B. --set 10.image=@eingabe/foto.png\n      --output <ordner>     Ergebnisse, Standard ausgabe/{job}\n      --title <text>        Titel in der Warteschlange\n      --wait                warten, bis der Auftrag fertig ist (Freigabe im GPU-Panel nötig)\n  deck-comfy status <id> | wait <id> | cancel <id> | list\n  Alle Befehle: --json für maschinenlesbare Ausgabe.\n\nWorkflows bitte im API-Format speichern (in ComfyUI: Workflow → Export (API)). Vorher mit\n„deck-comfy models“ prüfen, welche Modelle es gibt. Pfade relativ zum aktuellen Ordner, nur im Projekt.\nJeder Auftrag wartet auf Freigabe durch den Menschen im GPU-Panel von AgentDeck.",
  );
}

function helpVideo(): string {
  return t(
    "deck-video – Videoschnitt mit ffmpeg über den GPU-Worker (Windows-PC)\n\n  deck-video cut <schnittplan.json> [--title <text>] [--wait]\n  deck-video status <id> | wait <id> | cancel <id> | list\n  Alle Befehle: --json für maschinenlesbare Ausgabe.\n\nDer Schnittplan ist eine JSON-Datei im Projekt mit festen Schritten; eigene ffmpeg-Argumente oder Skripte gehen nicht.\n  {\"width\":1920, \"height\":1080, \"fps\":25, \"steps\":[ … ]}\nSchritte (Zeiten in Sekunden):\n  clip   Foto mit Kamerafahrt: output, duration, image, move (in|out|left|right|up|down|none), position (0 oben … 1 unten)\n         oder Bildfolge statt image: sequence {files: \"karte/%03d.jpg\", start, count, fps, hold}\n         dazu: saturation, contrast, overlays [{image, from, to, fade}]\n  join   Clips überblenden: output, duration, clips [{file, at}], crossfade, fadeIn, fadeOut\n  scale  Video verkleinern: output, input, width\n  Alle Schritte: crf, preset (ultrafast … slow), maxrate (kbit/s)\nAlle Pfade im Plan gelten ab dem Projektordner. Ergebnisse früherer Schritte dürfen weiterverwendet werden;\nunabhängige Schritte rechnet der PC gleichzeitig. Vorhandene Ausgabedateien werden ersetzt.\nJeder Auftrag wartet auf Freigabe durch den Menschen im GPU-Panel von AgentDeck.",
  );
}

// ---------- Verbindung ----------
let key: string;
try {
  key = readFileSync(join(config.paths.data, "secrets", "cli-token"), "utf8").trim();
} catch {
  die(t("Schlüssel der Kommandozeile nicht lesbar. Läuft AgentDeck, und wird das als Benutzer deck aufgerufen?"));
}
const base = `http://127.0.0.1:${config.server.port}`;

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(base + path, {
      method,
      headers: {
        "X-AgentDeck-CLI": key,
        // Fehlermeldungen des Servers in derselben Sprache wie die Ausgaben hier
        Cookie: `${LANG_COOKIE}=${lang()}`,
        ...(process.env.AGENTDECK_SESSION ? { "X-AgentDeck-Session": process.env.AGENTDECK_SESSION } : {}),
        ...(process.env.AGENTDECK_SESSION_KEY ? { "X-AgentDeck-Session-Key": process.env.AGENTDECK_SESSION_KEY } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? null : JSON.stringify(body),
    });
  } catch (err) {
    die(t("AgentDeck nicht erreichbar ({adresse}): {fehler}", { adresse: base, fehler: (err as Error).message }), 1);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) die(data.error ?? t("Fehler {status}", { status: res.status }), 1);
  return data as T;
}

// ---------- Projekt und Pfade ----------
function projectContext(): { project: string; dir: string } {
  const root = realpathSync(config.paths.projects);
  const cwd = realpathSync(process.cwd());
  const rel = relative(root, cwd);
  if (!rel || rel.startsWith("..") || rel.startsWith(sep)) die(t("Bitte im Ordner eines Projekts aufrufen (unter {pfad}).", { pfad: root }));
  const project = rel.split(sep)[0]!;
  // Der Worker liest Dateien aus dem Projektordner, nicht aus einer Arbeitskopie
  if (project === WORKTREES_DIR) die(t("GPU-Aufträge gehen nur aus dem Projektordner, nicht aus einer Arbeitskopie. Bitte die Arbeitskopie zuerst übernehmen."));
  return { project, dir: join(root, project) };
}

function projectPath(ctx: { dir: string }, p: string, mustExist = true): string {
  const abs = resolve(process.cwd(), p);
  let real = abs;
  if (mustExist) {
    try {
      real = realpathSync(abs);
    } catch {
      die(t("Datei nicht gefunden: {pfad}", { pfad: p }));
    }
  }
  const rel = relative(realpathSync(ctx.dir), real);
  if (!rel || rel.startsWith("..") || rel.startsWith(sep)) die(t("{pfad} liegt nicht im Projekt.", { pfad: p }));
  return rel.split(sep).join("/");
}

const num = (k: string): number | undefined => {
  const v = flag(k);
  if (v === undefined) return undefined;
  if (!/^\d+$/.test(v)) die(t("--{option} erwartet eine Zahl.", { option: k }));
  return Number(v);
};

// ---------- Ausgabe ----------
const ACTIVE = new Set(["wartet-auf-freigabe", "freigegeben", "laeuft"]);
// Anzeige der internen Zustände (unbekannte unverändert)
function statusText(status: string): string {
  switch (status) {
    case "wartet-auf-freigabe":
      return t("wartet auf Freigabe im GPU-Panel");
    case "freigegeben":
      return t("freigegeben, wartet auf den Worker");
    case "laeuft":
      return t("läuft");
    case "fertig":
      return t("fertig");
    case "fehler":
      return t("Fehler");
    case "abgebrochen":
      return t("abgebrochen");
    case "abgelehnt":
      return t("abgelehnt");
    default:
      return status;
  }
}

function printJob(j: Job, withLog = false): void {
  if (json) return void console.log(JSON.stringify(j, null, 2));
  console.log(`${j.id}  ${statusText(j.status)}  ${j.title}${j.project ? `  ${t("(Projekt {name})", { name: j.project })}` : ""}`);
  if (j.error) console.log(`  ${t("Fehler: {fehler}", { fehler: j.error })}`);
  const files = (j.result?.files as string[] | undefined) ?? [];
  if (files.length) {
    console.log(`  ${t("Ergebnisse ({n}), relativ zum Projekt:", { n: files.length })}`);
    for (const f of files.slice(0, 50)) console.log(`    ${f}`);
    if (files.length > 50) console.log(`    ${t("… und {n} weitere", { n: files.length - 50 })}`);
  }
  if (withLog && j.log) console.log(`  ${t("Log (Ende):")}\n${j.log.split("\n").slice(-15).map((l) => `    ${l}`).join("\n")}`);
}

async function wait(id: string): Promise<never> {
  let last = "";
  for (;;) {
    const { job } = await call<{ job: Job; worker: { online: boolean } }>("GET", `/api/gpu/jobs/${id}`);
    if (!json && job.status !== last) {
      console.error(`[${fmtTime(new Date())}] ${statusText(job.status)}`);
      last = job.status;
    }
    if (!ACTIVE.has(job.status)) {
      printJob(job, job.status !== "fertig");
      process.exit(job.status === "fertig" ? 0 : 1);
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
}

async function create(body: Record<string, unknown>): Promise<void> {
  const { job } = await call<{ job: Job }>("POST", "/api/gpu/jobs", body);
  if (flags.has("wait")) {
    if (!json) console.error(t("Auftrag {id} angelegt; {status}.", { id: job.id, status: statusText(job.status) }));
    await wait(job.id);
  }
  if (json) return printJob(job);
  console.log(t("Auftrag {id} angelegt: {status}.", { id: job.id, status: statusText(job.status) }));
  if (job.status === "wartet-auf-freigabe") console.log(t("Ein Mensch muss ihn im GPU-Panel von AgentDeck prüfen und freigeben."));
  console.log(t("Stand abfragen: {status}   Warten: {warten}", { status: `${NAME} status ${job.id}`, warten: `${NAME} wait ${job.id}` }));
}

// ---------- Befehle ----------
// ---------- deck-project ----------
type Template = { id: string; name: string; description: string };
async function projectMain(cmd: string | undefined): Promise<void> {
  if (!cmd || flags.has("help") || cmd === "help") return void console.log(helpProject());
  if (cmd === "templates") {
    const r = await call<{ templates: Template[]; options: Template[] }>("GET", "/api/projects/templates");
    if (json) return void console.log(JSON.stringify(r, null, 2));
    console.log(t("Vorlagen (--template):"));
    for (const x of r.templates) console.log(`  ${x.id.padEnd(18)} ${x.name} – ${x.description}`);
    console.log(t("Optionen:"));
    for (const x of r.options) console.log(`  --${x.id.padEnd(16)} ${x.name} – ${x.description}`);
    return;
  }
  if (cmd === "new") {
    const name = positional[1];
    if (!name || positional.length > 2) die(t("Aufruf: {befehl} <name> (ohne Leerzeichen, z. B. mein-projekt)", { befehl: `${NAME} new` }));
    const body = {
      name,
      template: flag("template") ?? "leer",
      description: flag("description") ?? "",
      rules: !flags.has("no-rules"),
      blender: flags.has("blender"),
      comfyui: flags.has("comfyui"),
      git: !flags.has("no-git"),
    };
    const r = await call<{ name: string; path: string; warnings: string[] }>("POST", "/api/projects", body);
    if (json) return void console.log(JSON.stringify(r, null, 2));
    console.log(t("Projekt „{name}“ angelegt: {pfad}", { name: r.name, pfad: r.path }));
    for (const w of r.warnings ?? []) console.log(t("Hinweis: {text}", { text: w }));
    return;
  }
  die(t("Unbekannter Befehl „{befehl}“. Hilfe: {hilfe}", { befehl: cmd, hilfe: `${NAME} --help` }));
}

async function main(): Promise<void> {
  const cmd = positional[0];
  if (tool === "project") return projectMain(cmd);
  if (!cmd || flags.has("help") || cmd === "help") return void console.log(tool === "blender" ? helpBlender() : tool === "video" ? helpVideo() : helpComfy());

  if (cmd === "list") {
    const { jobs } = await call<{ jobs: Job[] }>("GET", "/api/gpu");
    const mine = jobs.filter((j) => j.kind === tool || j.kind === "ping");
    if (json) return void console.log(JSON.stringify(mine, null, 2));
    if (!mine.length) return void console.log(t("Keine Aufträge."));
    for (const j of mine) printJob(j);
    return;
  }
  if (cmd === "status" || cmd === "wait" || cmd === "cancel") {
    const id = positional[1];
    if (!id || !/^[0-9a-f]{6,40}$/.test(id)) die(t("Aufruf: {befehl} <auftrags-id>", { befehl: `${NAME} ${cmd}` }));
    if (cmd === "wait") await wait(id);
    if (cmd === "cancel") {
      const r = await call<{ result: string }>("POST", `/api/gpu/jobs/${id}/cancel`, {});
      return void console.log(json ? JSON.stringify(r) : r.result === "angefordert" ? t("Abbruch angefordert; der Worker beendet den Auftrag gleich.") : t("Auftrag abgebrochen."));
    }
    const { job } = await call<{ job: Job }>("GET", `/api/gpu/jobs/${id}`);
    return printJob(job, true);
  }

  if (tool === "blender" && cmd === "render") {
    const ctx = projectContext();
    const blend = positional[1] ?? die(t("Welche .blend-Datei? Aufruf: {beispiel}", { beispiel: "deck-blender render <datei.blend> --frame 1" }));
    const params: Record<string, unknown> = { blend: projectPath(ctx, blend) };
    if (flag("script")) params.script = projectPath(ctx, flag("script")!);
    if (flag("output")) params.output = projectPath(ctx, flag("output")!, false);
    const frame = num("frame");
    const start = num("start");
    const end = num("end");
    if (frame !== undefined) params.frame = frame;
    if (start !== undefined) params.frameStart = start;
    if (end !== undefined) params.frameEnd = end;
    if (flags.has("anim")) params.animation = true;
    if (start !== undefined || end !== undefined) params.animation = true;
    for (const k of ["engine", "format", "device", "scene"]) if (flag(k)) params[k] = k === "scene" ? flag(k) : flag(k)!.toUpperCase();
    return create({ kind: "blender", project: ctx.project, ...(flag("title") ? { title: flag("title") } : {}), params });
  }

  if (tool === "video" && cmd === "cut") {
    const ctx = projectContext();
    const plan = positional[1] ?? die(t("Welcher Schnittplan? Aufruf: {beispiel}", { beispiel: "deck-video cut <schnittplan.json>" }));
    return create({ kind: "video", project: ctx.project, ...(flag("title") ? { title: flag("title") } : {}), params: { plan: projectPath(ctx, plan) } });
  }

  if (tool === "comfy" && cmd === "models") {
    if (flags.has("refresh")) {
      const before = (await call<{ models: { reportedAt: number } | null }>("GET", "/api/gpu/models")).models?.reportedAt ?? 0;
      await call("POST", "/api/gpu/models/refresh", {});
      if (!json) console.error(t("Neue Liste angefordert; der Worker meldet sie mit dem nächsten Herzschlag (ComfyUI muss laufen) …"));
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const m = (await call<{ models: { reportedAt: number } | null }>("GET", "/api/gpu/models")).models;
        if (m && m.reportedAt > before) break;
        if (i === 19 && !json) console.error(t("Noch keine neue Liste; es folgt die zuletzt gemeldete."));
      }
    }
    const { models } = await call<{ models: { reportedAt: number; folders: Record<string, string[]>; samplers: string[]; schedulers: string[]; nodes: string[] } | null }>(
      "GET",
      "/api/gpu/models",
    );
    if (json) return void console.log(JSON.stringify(models, null, 2));
    if (!models) return void console.log(t("Noch keine Modellliste. ComfyUI auf dem PC starten; der Worker meldet sie dann (oder: deck-comfy models --refresh)."));
    console.log(t("Stand: {zeit}", { zeit: fmtDateTime(models.reportedAt) }));
    for (const [folder, files] of Object.entries(models.folders)) if (files.length) console.log(`\n${folder} (${files.length}):\n${files.map((f) => `  ${f}`).join("\n")}`);
    if (models.samplers.length) console.log(`\nSampler: ${models.samplers.join(", ")}`);
    if (models.schedulers.length) console.log(`Scheduler: ${models.schedulers.join(", ")}`);
    console.log(`\n${tn(models.nodes.length, "1 Knotentyp (Liste mit --json)", "{n} Knotentypen (Liste mit --json)")}`);
    return;
  }

  if (tool === "comfy" && cmd === "run") {
    const ctx = projectContext();
    const wf = positional[1] ?? die(t("Welcher Workflow? Aufruf: {beispiel}", { beispiel: "deck-comfy run <workflow.json>" }));
    const images = new Set((flags.get("image") ?? []).map((p) => projectPath(ctx, p)));
    const overrides: Record<string, string | number | boolean> = {};
    for (const s of flags.get("set") ?? []) {
      const eq = s.indexOf("=");
      if (eq < 1) die(t("--set erwartet Knoten.Eingang=Wert, nicht „{wert}“.", { wert: s }));
      const k = s.slice(0, eq);
      const raw = s.slice(eq + 1);
      if (raw.startsWith("@")) {
        const rel = projectPath(ctx, raw.slice(1));
        images.add(rel);
        overrides[k] = rel;
      } else overrides[k] = /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw === "true" ? true : raw === "false" ? false : raw;
    }
    const params: Record<string, unknown> = { workflow: projectPath(ctx, wf), images: [...images], overrides };
    if (flag("output")) params.output = projectPath(ctx, flag("output")!, false);
    return create({ kind: "comfy", project: ctx.project, ...(flag("title") ? { title: flag("title") } : {}), params });
  }

  die(t("Unbekannter Befehl „{befehl}“. Hilfe: {hilfe}", { befehl: cmd, hilfe: `${NAME} --help` }));
}

void main();
