// Schnittplan (shared/src/video.ts) → feste ffmpeg-Aufrufe für den Worker. Alle Werte sind geprüfte Zahlen,
// Auswahlwerte oder Pfade im Projekt; freier Text aus dem Plan gelangt nie in Argumente oder Filter.
import { posix } from "node:path";
import type { VideoPlan, WorkerArg } from "../../../shared/src/gpu.ts";
import { t } from "../../../shared/src/i18n.ts";
import { VideoCutPlan, type VideoCutStep } from "../../../shared/src/video.ts";
import { GpuError } from "./queue.ts";

const MAX_INPUTS = 5000;

export function parseCut(text: string): VideoCutPlan {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new GpuError(t("Der Schnittplan ist kein gültiges JSON."));
  }
  const r = VideoCutPlan.safeParse(data);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new GpuError(t("Schnittplan ungültig ({stelle}): {fehler}", { stelle: i?.path.join(".") || "–", fehler: i?.message ?? "?" }));
  }
  return r.data;
}

// Zahl für Filter: höchstens drei Nachkommastellen, nie Exponentenschreibweise
const n = (v: number) => String(Math.round(v * 1000) / 1000);
// Windows unterscheidet keine Groß-/Kleinschreibung
const key = (p: string) => p.toLowerCase();

function sequenceFiles(s: { files: string; start: number; count: number }): string[] {
  const digits = Number(/%0(\d)d/.exec(s.files)![1]);
  return Array.from({ length: s.count }, (_, i) => s.files.replace(/%0\dd/, String(s.start + i).padStart(digits, "0")));
}

// Dateien, die ein Schritt liest
function sources(s: VideoCutStep): string[] {
  if (s.type === "clip") return [...(s.image ? [s.image] : sequenceFiles(s.sequence!)), ...s.overlays.map((o) => o.image)];
  if (s.type === "join") return s.clips.map((c) => c.file);
  return [s.input];
}

// Reihenfolge und Eingaben: Ein Schritt darf Ergebnisse früherer Schritte verwenden (stage = Durchgang, in dem
// er laufen kann); alles andere muss schon im Projekt liegen und bekommt bei der Freigabe eine Prüfsumme.
function analyse(cut: VideoCutPlan): { stages: number[]; inputs: string[] } {
  const made = new Map<string, number>();
  const outputs = new Set<string>();
  for (const s of cut.steps) {
    if (outputs.has(key(s.output))) throw new GpuError(t("Zwei Schritte schreiben dieselbe Datei: {datei}", { datei: s.output }));
    outputs.add(key(s.output));
  }
  const inputs = new Map<string, string>();
  const stages = cut.steps.map((s) => {
    let stage = 0;
    for (const src of sources(s)) {
      const from = made.get(key(src));
      if (from !== undefined) stage = Math.max(stage, from + 1);
      else if (outputs.has(key(src))) throw new GpuError(t("{datei} wird erst in einem späteren Schritt erzeugt oder wäre Eingabe und Ausgabe zugleich.", { datei: src }));
      else inputs.set(src, src);
    }
    made.set(key(s.output), stage);
    return stage;
  });
  if (inputs.size > MAX_INPUTS) throw new GpuError(t("Zu viele Eingabedateien im Schnittplan (höchstens {n}).", { n: MAX_INPUTS }));
  return { stages, inputs: [...inputs.values()] };
}

export const cutInputs = (cut: VideoCutPlan): string[] => analyse(cut).inputs;

const image = (path: string): WorkerArg[] => ["-f", "image2", "-pattern_type", "none", "-i", { path }];
const mp4 = (path: string): WorkerArg[] => ["-f", "mov", "-i", { path }];

function encoder(s: VideoCutStep, crf: number, preset: string): WorkerArg[] {
  const out: WorkerArg[] = ["-c:v", "libx264", "-preset", s.preset ?? preset, "-crf", String(s.crf ?? crf)];
  if (s.maxrate) out.push("-maxrate", `${s.maxrate}k`, "-bufsize", `${s.maxrate * 2}k`);
  return out;
}

function stepArgs(s: VideoCutStep, cut: VideoCutPlan): WorkerArg[] {
  const { width: w, height: h, fps } = cut;
  const args: WorkerArg[] = [];
  if (s.type === "scale") {
    args.push(...mp4(s.input), "-map", "0:v:0", "-map", "0:a:0?", "-vf", `scale=${s.width}:-2,format=yuv420p`, ...encoder(s, 25, "veryfast"), "-c:a", "aac", "-b:a", "128k");
  } else if (s.type === "join") {
    const f = [`color=black:s=${w}x${h}:r=${fps}:d=${n(s.duration)}[x]`];
    let last = "x";
    s.clips.forEach((c, j) => {
      args.push(...mp4(c.file));
      const fade = j && s.crossfade ? `,fade=t=in:st=0:d=${n(s.crossfade)}:alpha=1` : "";
      f.push(`[${j}:v]format=yuva420p${fade},setpts=PTS+${n(c.at)}/TB[y${j}]`, `[${last}][y${j}]overlay=eof_action=pass[x${j}]`);
      last = `x${j}`;
    });
    const fades = [
      ...(s.fadeIn ? [`fade=t=in:d=${n(s.fadeIn)}`] : []),
      ...(s.fadeOut ? [`fade=t=out:st=${n(Math.max(0, s.duration - s.fadeOut))}:d=${n(s.fadeOut)}`] : []),
      "format=yuv420p",
    ];
    f.push(`[${last}]${fades.join(",")}[v]`);
    args.push("-filter_complex", f.join(";"), "-map", "[v]", "-frames:v", String(Math.max(1, Math.round(s.duration * fps))), ...encoder(s, 23, "medium"));
  } else {
    const frames = Math.max(1, Math.round(s.duration * fps));
    let v: string;
    if (s.sequence) {
      const q = s.sequence;
      args.push("-f", "image2", "-framerate", n(q.fps), "-start_number", String(q.start), "-t", n(q.count / q.fps), "-i", { path: q.files });
      v = `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},fps=${fps},tpad=start_mode=clone:start_duration=${n(q.hold)}:stop_mode=clone:stop_duration=${n(s.duration)},trim=end_frame=${frames}`;
    } else {
      args.push(...image(s.image!));
      const lin = `on/${frames}`;
      const zoom = s.move === "in" ? `1.02+0.10*${lin}` : s.move === "out" ? `1.12-0.10*${lin}` : s.move === "none" ? "1" : "1.11";
      const px = s.move === "right" ? lin : s.move === "left" ? `(1-${lin})` : "0.5";
      const py = s.move === "down" ? lin : s.move === "up" ? `(1-${lin})` : "0.5";
      // doppelt so groß rechnen, damit die Fahrt nicht ruckelt (zoompan rundet auf ganze Pixel)
      const even = (x: number) => 2 * Math.round(x / 2);
      v = `scale=${2 * w}:${2 * h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${2 * w}:${2 * h}:(iw-${2 * w})/2:(ih-${2 * h})*${n(s.position)},zoompan=z='${zoom}':x='(iw-iw/zoom)*${px}':y='(ih-ih/zoom)*${py}':d=${frames}:s=${even(1.5 * w)}x${even(1.5 * h)}:fps=${fps},scale=${w}:${h}:flags=lanczos`;
    }
    if (s.saturation !== 1 || s.contrast !== 1) v += `,eq=saturation=${n(s.saturation)}:contrast=${n(s.contrast)}`;
    let g = `[0:v]${v},setsar=1,format=yuv420p[a0]`;
    s.overlays.forEach((o, j) => {
      args.push("-loop", "1", "-framerate", String(fps), "-t", n(s.duration), ...image(o.image));
      const out = o.to !== undefined ? `,fade=t=out:st=${n(o.to)}:d=${n(o.fade)}:alpha=1` : "";
      g += `;[${j + 1}:v]format=rgba,fade=t=in:st=${n(o.from)}:d=${n(o.fade)}:alpha=1${out}[e${j}];[a${j}][e${j}]overlay[a${j + 1}]`;
    });
    g += `;[a${s.overlays.length}]format=yuv420p[v]`;
    args.push("-filter_complex", g, "-map", "[v]", "-frames:v", String(frames), ...encoder(s, 18, "veryfast"));
  }
  return ["-hide_banner", "-nostdin", "-v", "error", "-y", "-threads", "2", ...args, "-movflags", "+faststart", { path: s.output }];
}

export function videoPlan(cut: VideoCutPlan): VideoPlan {
  const { stages } = analyse(cut);
  return {
    steps: cut.steps.map((s, i) => ({ stage: stages[i]!, output: s.output, args: stepArgs(s, cut) })),
    outputDir: posix.dirname(cut.steps.at(-1)!.output).replace(/^\.$/, ""),
  };
}
