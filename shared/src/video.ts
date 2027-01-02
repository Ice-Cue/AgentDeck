// Schnittplan für GPU-Aufträge der Art „video“: eine JSON-Datei im Projekt mit fest vorgegebenen Schritten.
// Bewusst keine freien ffmpeg-Argumente, Filter oder Skripte: Der Server baut aus diesen Angaben die Aufrufe
// (server/src/gpu/video.ts), der Worker auf dem PC prüft sie noch einmal und startet nur ffmpeg.exe.
import { z } from "zod";
import { ProjectRelPath } from "./gpu.ts";
import { t } from "./i18n.ts";

// Pfade landen auf Windows: dort verbotene Zeichen (auch ":" wegen Alternate Data Streams) und % (Bildfolgen) ablehnen
const safe = (p: string) => !/[:*?"<>|%]/.test(p) && p.split("/").every((s) => !/[. ]$/.test(s));
const CutPath = ProjectRelPath.refine(safe, { error: () => t("Pfad enthält Zeichen, die unter Windows nicht gehen (: * ? \" < > | %), oder endet auf Punkt bzw. Leerzeichen") });
const ImagePath = CutPath.refine((p) => /\.(png|jpe?g)$/i.test(p), { error: () => t("Bilder müssen .png oder .jpg sein") });
const VideoPath = CutPath.refine((p) => /\.mp4$/i.test(p), { error: () => t("Videos müssen .mp4 sein") });
// Bildfolge: genau ein Zähler %0Nd im Dateinamen, z. B. karte/%03d.jpg
const SequencePath = ProjectRelPath.refine((p) => /^[^%]*%0[1-6]d[^%/]*\.(png|jpe?g)$/i.test(p) && safe(p.replace(/%0[1-6]d/, "0")), {
  error: () => t("Bildfolge braucht einen Zähler im Dateinamen, z. B. karte/%03d.jpg"),
});

const Seconds = z.number().min(0).max(3600);
const Duration = z.number().min(0.1).max(3600);
const Size = z.number().int().min(64).max(3840).multipleOf(2);
const encode = {
  crf: z.number().int().min(0).max(40).optional(), // Qualität von libx264 (kleiner = besser)
  preset: z.enum(["ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow"]).optional(),
  maxrate: z.number().int().min(100).max(200_000).optional(), // Obergrenze in kbit/s
};

export const VIDEO_MOVES = ["in", "out", "left", "right", "up", "down", "none"] as const;
const Overlay = z.strictObject({ image: ImagePath, from: Seconds, to: Seconds.optional(), fade: z.number().min(0.01).max(10).default(0.2) });

// Clip aus einem Foto (Kamerafahrt) oder einer Bildfolge, mit Einblendungen
const ClipStep = z
  .strictObject({
    type: z.literal("clip"),
    output: VideoPath,
    duration: Duration,
    image: ImagePath.optional(),
    move: z.enum(VIDEO_MOVES).default("in"),
    position: z.number().min(0).max(1).default(0.5), // senkrechter Ausschnitt: 0 = oben, 1 = unten
    sequence: z.strictObject({ files: SequencePath, start: z.number().int().min(0).max(999_999).default(0), count: z.number().int().min(1).max(3000), fps: z.number().min(0.1).max(120), hold: Seconds.default(0) }).optional(),
    saturation: z.number().min(0).max(3).default(1),
    contrast: z.number().min(0).max(3).default(1),
    overlays: z.array(Overlay).max(40).default([]),
    ...encode,
  })
  .refine((s) => (s.image === undefined) !== (s.sequence === undefined), { error: () => t("Ein Clip braucht entweder „image“ oder „sequence“") });

// Clips mit Überblendung hintereinander; „at“ = Startzeit des Clips im Ergebnis
const JoinStep = z.strictObject({
  type: z.literal("join"),
  output: VideoPath,
  duration: Duration,
  clips: z.array(z.strictObject({ file: VideoPath, at: Seconds })).min(1).max(100),
  crossfade: z.number().min(0).max(10).default(0),
  fadeIn: z.number().min(0).max(30).default(0),
  fadeOut: z.number().min(0).max(30).default(0),
  ...encode,
});

// Video verkleinern (Ton bleibt erhalten)
const ScaleStep = z.strictObject({ type: z.literal("scale"), output: VideoPath, input: VideoPath, width: Size, ...encode });

export const VideoCutPlan = z.strictObject({
  width: Size.default(1920),
  height: Size.default(1080),
  fps: z.number().int().min(1).max(60).default(25),
  steps: z.array(z.discriminatedUnion("type", [ClipStep, JoinStep, ScaleStep])).min(1).max(500),
});
export type VideoCutPlan = z.infer<typeof VideoCutPlan>;
export type VideoCutStep = VideoCutPlan["steps"][number];
