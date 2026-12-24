// Video- und Audiodateien, die der Browser selbst abspielen kann (Endung → MIME-Typ).
// Gemeinsam für Server (Auslieferung) und Oberfläche (Player statt Text/Bild). Ob es wirklich
// läuft, hängt zusätzlich vom Codec ab; sonst zeigt der Player einen Hinweis.
export const MEDIA_MIME: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  ogv: "video/ogg",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  flac: "audio/flac",
};

// MIME-Typ nach Endung (mit oder ohne Punkt, Groß/Klein egal)
export function mediaMime(ext: string): string | undefined {
  const e = ext.replace(/^\./, "").toLowerCase();
  return Object.hasOwn(MEDIA_MIME, e) ? MEDIA_MIME[e] : undefined;
}
