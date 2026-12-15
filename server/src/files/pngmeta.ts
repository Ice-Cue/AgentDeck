// Textdaten aus PNG-Dateien (z. B. Prompt/Seed/Workflow von ComfyUI oder A1111).
// Liest tEXt-, zTXt- und iTXt-Blöcke; Bildpunkte werden nicht dekodiert.
import { inflateSync } from "node:zlib";

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_TEXT = 512 * 1024;

export interface PngMeta {
  width: number;
  height: number;
  text: Record<string, string>;
}

export function readPngMeta(buf: Buffer): PngMeta | null {
  if (buf.length < 33 || !buf.subarray(0, 8).equals(SIG)) return null;
  const meta: PngMeta = { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), text: {} };
  let pos = 8;
  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("latin1", pos + 4, pos + 8);
    const start = pos + 8;
    const end = start + len;
    if (end > buf.length) break;
    const data = buf.subarray(start, end);
    try {
      if (type === "tEXt") {
        const z = data.indexOf(0);
        if (z > 0) meta.text[data.toString("latin1", 0, z)] = data.toString("latin1", z + 1).slice(0, MAX_TEXT);
      } else if (type === "zTXt") {
        const z = data.indexOf(0);
        if (z > 0) meta.text[data.toString("latin1", 0, z)] = inflateSync(data.subarray(z + 2), { maxOutputLength: MAX_TEXT }).toString("latin1");
      } else if (type === "iTXt") {
        const z = data.indexOf(0);
        if (z > 0) {
          const key = data.toString("latin1", 0, z);
          const compressed = data[z + 1] === 1;
          let p = z + 3;
          const langEnd = data.indexOf(0, p);
          p = langEnd + 1;
          const transEnd = data.indexOf(0, p);
          p = transEnd + 1;
          const raw = data.subarray(p);
          meta.text[key] = (compressed ? inflateSync(raw, { maxOutputLength: MAX_TEXT }) : raw).toString("utf8").slice(0, MAX_TEXT);
        }
      } else if (type === "IEND") break;
    } catch {
      /* defekter Block: überspringen */
    }
    pos = end + 4;
  }
  return meta;
}
