// HTTP-Teilbereiche (Range) für Videos und Audio: ohne sie kann der Browser nicht spulen,
// und Safari spielt gar nicht ab. Unterstützt wird genau ein Bereich; alles andere
// (mehrere Bereiche, andere Einheiten, Unsinn) beantwortet der Server wie ohne Range.
export type ByteRange = { start: number; length: number };

export function parseRange(header: string | undefined, size: number): ByteRange | "invalid" | null {
  const m = /^bytes=(\d*)-(\d*)$/i.exec((header ?? "").trim());
  if (!m || (!m[1] && !m[2])) return null;
  let start: number;
  let end = size - 1;
  if (!m[1]) {
    // „bytes=-500“: die letzten 500 Bytes
    const last = Number(m[2]);
    if (last === 0) return "invalid";
    start = Math.max(0, size - last);
  } else {
    start = Number(m[1]);
    if (m[2]) {
      if (Number(m[2]) < start) return null;
      end = Math.min(end, Number(m[2]));
    }
  }
  if (start >= size) return "invalid";
  return { start, length: end - start + 1 };
}
