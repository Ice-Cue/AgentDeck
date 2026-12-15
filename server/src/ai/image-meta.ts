// Bildinfos (EXIF, XMP, IPTC, Kommentare) aus Bild-Anhängen entfernen, ohne das Bild neu zu
// kodieren. Grund: Handy-Fotos enthalten oft den Aufnahmeort (GPS) und Gerätedaten.
// - JPEG: APP1 (Exif, XMP), APP13 (IPTC/Photoshop) und Kommentare fallen weg. Die Drehung
//   (Orientation) bleibt als minimaler Exif-Block erhalten, sonst stünden Handy-Fotos quer.
//   JFIF, Farbprofil (ICC), Adobe- und MPF-Blöcke bleiben.
// - PNG: eXIf und XMP (iTXt „XML:com.adobe.xmp“) fallen weg; Text-Chunks (z. B. Prompt und
//   Seed von ComfyUI) bleiben.
// - WebP: EXIF- und XMP-Chunks fallen weg, die Kennzeichen in VP8X werden angepasst.
// - GIF enthält keine solchen Daten.
import { t } from "../../../shared/src/i18n.ts";

export interface StripResult {
  data: Buffer;
  removed: string[]; // was entfernt wurde, z. B. ["Exif", "XMP"]
  gps: boolean; // im Exif stand ein GPS-Eintrag
  error?: string; // Bild ließ sich nicht zerlegen; data ist dann das Original
}

export function stripImageMetadata(buf: Buffer, ext: string): StripResult {
  try {
    if (ext === "jpg") return stripJpeg(buf);
    if (ext === "png") return stripPng(buf);
    if (ext === "webp") return stripWebp(buf);
    return { data: buf, removed: [], gps: false };
  } catch (err) {
    return { data: buf, removed: [], gps: false, error: (err as Error).message };
  }
}

// ---------- JPEG ----------

const EXIF_ID = Buffer.from("Exif\0\0", "latin1");
const XMP_ID = Buffer.from("http://ns.adobe.com/xap/1.0/\0", "latin1");
const XMP_EXT_ID = Buffer.from("http://ns.adobe.com/xmp/extension/\0", "latin1");

function startsWith(b: Buffer, prefix: Buffer): boolean {
  return b.length >= prefix.length && b.subarray(0, prefix.length).equals(prefix);
}

function stripJpeg(buf: Buffer): StripResult {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error(t("kein JPEG"));
  const out: Buffer[] = [buf.subarray(0, 2)];
  const removed = new Set<string>();
  let gps = false;
  let pos = 2;
  for (;;) {
    if (pos + 4 > buf.length) throw new Error(t("JPEG endet vor den Bilddaten"));
    if (buf[pos] !== 0xff) throw new Error(t("JPEG-Marker erwartet"));
    const marker = buf[pos + 1]!;
    if (marker === 0xff) {
      pos++; // Füllbyte
      continue;
    }
    // Ab Start of Scan (oder Bildende) folgen nur noch Bilddaten: unverändert übernehmen
    if (marker === 0xda || marker === 0xd9) {
      out.push(buf.subarray(pos));
      break;
    }
    // Marker ohne Länge
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      out.push(buf.subarray(pos, pos + 2));
      pos += 2;
      continue;
    }
    const len = buf.readUInt16BE(pos + 2);
    if (len < 2 || pos + 2 + len > buf.length) throw new Error(t("JPEG-Block mit falscher Länge"));
    const seg = buf.subarray(pos, pos + 2 + len);
    const payload = buf.subarray(pos + 4, pos + 2 + len);
    pos += 2 + len;

    if (marker === 0xe1 && startsWith(payload, EXIF_ID)) {
      const info = readExif(payload.subarray(EXIF_ID.length));
      if (info.gps) gps = true;
      removed.add("Exif");
      if (info.orientation && info.orientation !== 1) out.push(minimalExif(info.orientation));
      continue;
    }
    if (marker === 0xe1 && (startsWith(payload, XMP_ID) || startsWith(payload, XMP_EXT_ID))) {
      removed.add("XMP");
      continue;
    }
    if (marker === 0xed) {
      removed.add("IPTC");
      continue;
    }
    if (marker === 0xfe) {
      removed.add(t("Kommentar"));
      continue;
    }
    out.push(seg);
  }
  return { data: removed.size ? Buffer.concat(out) : buf, removed: [...removed], gps };
}

// Liest aus dem TIFF-Teil des Exif-Blocks die Drehung und ob ein GPS-Verweis da ist.
function readExif(tiff: Buffer): { orientation: number | null; gps: boolean } {
  if (tiff.length < 8) return { orientation: null, gps: false };
  const order = tiff.subarray(0, 2).toString("latin1");
  if (order !== "II" && order !== "MM") return { orientation: null, gps: false };
  const le = order === "II";
  const u16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o: number) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return { orientation: null, gps: false };
  const count = u16(ifd);
  let orientation: number | null = null;
  let gps = false;
  for (let i = 0; i < count; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > tiff.length) break;
    const tag = u16(e);
    if (tag === 0x0112) orientation = u16(e + 8);
    if (tag === 0x8825) gps = true;
  }
  return { orientation: orientation && orientation >= 1 && orientation <= 8 ? orientation : null, gps };
}

// Exif-Block (APP1) nur mit der Drehung
function minimalExif(orientation: number): Buffer {
  const tiff = Buffer.alloc(8 + 2 + 12 + 4);
  tiff.write("MM", 0, "latin1");
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8); // ein Eintrag
  tiff.writeUInt16BE(0x0112, 10); // Orientation
  tiff.writeUInt16BE(3, 12); // SHORT
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt16BE(orientation, 18);
  tiff.writeUInt32BE(0, 22); // kein weiteres IFD
  const payload = Buffer.concat([EXIF_ID, tiff]);
  const head = Buffer.alloc(4);
  head[0] = 0xff;
  head[1] = 0xe1;
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

// ---------- PNG ----------

function stripPng(buf: Buffer): StripResult {
  const out: Buffer[] = [buf.subarray(0, 8)];
  const removed = new Set<string>();
  let pos = 8;
  while (pos < buf.length) {
    if (pos + 12 > buf.length) throw new Error(t("PNG-Chunk abgeschnitten"));
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString("latin1");
    const end = pos + 12 + len;
    if (end > buf.length) throw new Error(t("PNG-Chunk mit falscher Länge"));
    const chunk = buf.subarray(pos, end);
    pos = end;
    if (type === "eXIf") {
      removed.add("Exif");
      continue;
    }
    if (type === "iTXt" && chunk.subarray(8, 8 + 18).toString("latin1") === "XML:com.adobe.xmp\0") {
      removed.add("XMP");
      continue;
    }
    out.push(chunk);
    if (type === "IEND") break;
  }
  return { data: removed.size ? Buffer.concat(out) : buf, removed: [...removed], gps: false };
}

// ---------- WebP ----------

function stripWebp(buf: Buffer): StripResult {
  const removed = new Set<string>();
  const chunks: Buffer[] = [];
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const type = buf.subarray(pos, pos + 4).toString("latin1");
    const len = buf.readUInt32LE(pos + 4);
    const end = pos + 8 + len + (len & 1);
    if (pos + 8 + len > buf.length) throw new Error(t("WebP-Chunk mit falscher Länge"));
    const chunk = Buffer.from(buf.subarray(pos, Math.min(end, buf.length)));
    pos = end;
    if (type === "EXIF") {
      removed.add("Exif");
      continue;
    }
    if (type === "XMP ") {
      removed.add("XMP");
      continue;
    }
    chunks.push(chunk);
  }
  if (!removed.size) return { data: buf, removed: [], gps: false };
  for (const c of chunks) {
    if (c.subarray(0, 4).toString("latin1") === "VP8X" && c.length > 8) c[8] = c[8]! & ~0x0c; // Kennzeichen EXIF (0x08) und XMP (0x04)
  }
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(12);
  head.write("RIFF", 0, "latin1");
  head.writeUInt32LE(4 + body.length, 4);
  head.write("WEBP", 8, "latin1");
  return { data: Buffer.concat([head, body]), removed: [...removed], gps: false };
}
