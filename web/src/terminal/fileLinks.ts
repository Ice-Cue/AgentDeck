// Dateipfade im Terminal anklickbar machen (z. B. erzeugte Bilder und Videos der KI).
// Erkannt werden absolute Pfade in einem Stammordner (auch mit Leerzeichen, z. B.
// „/home/deck/projekte/ComfyUI Bilder/ausgabe/bild.png“) und relative Pfade mit
// mindestens einem „/“ (relativ zum Startordner der Sitzung). Als Link gilt nur,
// was es wirklich gibt; Klick öffnet die Datei im Vorschau-Popup.
// Dazu Windows-Pfade auf den Samba-Laufwerken (z. B. „P:\Mein-Projekt\vorschau\bild.png“
// von einer Sitzung auf dem PC), übersetzt über die Einstellungen
// files.windowsDriveWiki / files.windowsDriveProjects.
import type { IBufferLine, ILink, Terminal } from "@xterm/xterm";
import type { FileRoot } from "../../../shared/src/api.ts";
import { getSetting } from "../state/store.ts";
import { ensureRoots, type FileRef, filesApi, isViewOnly, parentPath, refFromAbs, baseName } from "../files/fileApi.ts";
import { openFilePopup } from "../files/FilePopup.tsx";
import { openInEditor } from "../files/open.ts";
import { terminalInfo } from "./useTerminals.ts";

const SEG = "[\\p{L}\\p{N}_.@+~-]";
const END = "(?::(\\d+)(?::\\d+)?)?(?=$|[\\s\"'`)\\]}>,;:!?]|\\.(?:\\s|$))";
// Absolut: darf einzelne Leerzeichen enthalten (Ordnernamen wie „ComfyUI Bilder“), endet an der ersten Dateiendung
const ABS = new RegExp(`(?<![\\p{L}\\p{N}_/.~:@-])(\\/(?:${SEG}|\\/|[ ](?=[^\\s/]))+?\\.[\\p{L}\\p{N}]{1,10})${END}`, "gu");
// Relativ: ohne Leerzeichen, mindestens ein Unterordner
const REL = new RegExp(`(?<![\\p{L}\\p{N}_/.~:@-])((?:\\.{1,2}\\/)?${SEG}+(?:\\/${SEG}+)+\\.[\\p{L}\\p{N}]{1,10})${END}`, "gu");
// Windows: Laufwerksbuchstabe, „\“ oder „/“ als Trenner, einzelne Leerzeichen erlaubt
const WIN = new RegExp(`(?<![\\p{L}\\p{N}_])([A-Za-z]:[\\\\/](?:${SEG}|[\\\\/]|[ ](?=[^\\s\\\\/]))+?\\.[\\p{L}\\p{N}]{1,10})${END}`, "gu");

// „P:\a\b.png“ → Datei im passenden Stammordner (nur lokale Wiki-/Projekt-Wurzel)
function refFromWindows(path: string, roots: FileRoot[]): FileRef | null {
  const drive = path.slice(0, 2).toUpperCase();
  const norm = (d: string | undefined) => (d ?? "").trim().toUpperCase();
  const kind =
    norm(getSetting<string>("files.windowsDriveWiki")) === drive ? "wiki" : norm(getSetting<string>("files.windowsDriveProjects")) === drive ? "projects" : null;
  if (!kind) return null;
  const root = roots.find((r) => r.kind === kind && !r.host);
  if (!root) return null;
  const rel = normalize(path.slice(3).replaceAll("\\", "/")).slice(1);
  return rel ? { root: root.id, path: rel } : null;
}

// Gibt es die Datei? Ordnerlisten werden kurz zwischengespeichert.
const dirCache = new Map<string, { at: number; names: Promise<Set<string> | null> }>();
async function exists(ref: FileRef, maxAge = 15_000): Promise<boolean> {
  const dir: FileRef = { root: ref.root, path: parentPath(ref.path) };
  const key = `${dir.root}\0${dir.path}`;
  let c = dirCache.get(key);
  if (!c || Date.now() - c.at > maxAge) {
    c = {
      at: Date.now(),
      names: filesApi.list(dir).then(
        (r) => (r.truncated ? null : new Set(r.entries.filter((e) => e.type !== "dir").map((e) => e.name))),
        () => new Set<string>(),
      ),
    };
    dirCache.set(key, c);
  }
  const names = await c.names;
  if (names === null || names.has(baseName(ref.path))) return true;
  // Gerade erst erzeugt (z. B. fertig gerendertes Video)? Dann ist die gemerkte Liste zu alt.
  return maxAge > 2_000 && Date.now() - c.at > 2_000 ? exists(ref, 2_000) : false;
}

function normalize(abs: string): string {
  const out: string[] = [];
  for (const part of abs.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return `/${out.join("/")}`;
}

// Logische Zeile (umbrochene Zeilen zusammengesetzt) mit Zuordnung Zeichen → Zelle
function logicalLine(term: Terminal, y0: number): { text: string; cells: { x: number; y: number }[] } {
  const buf = term.buffer.active;
  let start = y0;
  while (start > 0 && buf.getLine(start)?.isWrapped) start--;
  let text = "";
  const cells: { x: number; y: number }[] = [];
  for (let y = start; ; y++) {
    const line: IBufferLine | undefined = buf.getLine(y);
    if (!line || (y > start && !line.isWrapped)) break;
    for (let x = 0; x < line.length; x++) {
      const cell = line.getCell(x);
      if (!cell || cell.getWidth() === 0) continue;
      const ch = cell.getChars() || " ";
      for (const c of ch) {
        text += c;
        cells.push({ x: x + 1, y: y + 1 });
      }
    }
    if (y - start > 50) break;
  }
  return { text, cells };
}

// Ordnerpfade (enden auf „\“ oder „/“), z. B. „Bilder liegen in P:\Mein-Projekt\vorschau\: a.png, b.png“
const WINDIR = new RegExp(`(?<![\\p{L}\\p{N}_])([A-Za-z]:[\\\\/](?:(?:${SEG}|[ ](?=[^\\s\\\\/]))+[\\\\/])*)(?=$|[\\s"'\`)\\]}>,;:!?])`, "gu");
const ABSDIR = new RegExp(`(?<![\\p{L}\\p{N}_/.~:@-])(\\/(?:(?:${SEG}|[ ](?=[^\\s/]))+\\/)+)(?=$|[\\s"'\`)\\]}>,;:!?])`, "gu");
// Bloßer Dateiname („spiel_v27_tisch.png“); gilt nur mit einem Ordnerpfad davor
const BARE = new RegExp(`(?<![\\p{L}\\p{N}_/\\\\.~:@-])(${SEG}*\\p{L}${SEG}*\\.[\\p{L}\\p{N}]{1,10})${END}`, "gu");
const DIR_LOOKBACK = 12; // so viele Zeilen darüber wird nach dem Ordner gesucht

function dirsIn(text: string, roots: FileRoot[], host: string | null): { at: number; ref: FileRef }[] {
  const out: { at: number; ref: FileRef }[] = [];
  WINDIR.lastIndex = 0;
  for (const m of text.matchAll(WINDIR)) {
    const ref = refFromWindows(`${m[1]!}x`, roots); // „x“: Platzhalter-Dateiname, damit der Ordner selbst zählt
    if (ref) out.push({ at: m.index! + m[0].length, ref: { root: ref.root, path: parentPath(ref.path) } });
  }
  ABSDIR.lastIndex = 0;
  for (const m of text.matchAll(ABSDIR)) {
    const ref = refFromAbs(normalize(m[1]!), host);
    if (ref) out.push({ at: m.index! + m[0].length, ref });
  }
  return out.sort((a, b) => a.at - b.at);
}

// Letzter Ordnerpfad vor Position „pos“ dieser Zeile, sonst in den Zeilen darüber
function dirBefore(term: Terminal, firstRow: number, text: string, pos: number, roots: FileRoot[], host: string | null): FileRef | null {
  const here = dirsIn(text.slice(0, pos), roots, host);
  if (here.length) return here[here.length - 1]!.ref;
  const buf = term.buffer.active;
  let row = firstRow - 1;
  for (let n = 0; n < DIR_LOOKBACK && row >= 0; n++) {
    let start = row;
    while (start > 0 && buf.getLine(start)?.isWrapped) start--;
    const prev = dirsIn(logicalLine(term, start).text, roots, host);
    if (prev.length) return prev[prev.length - 1]!.ref;
    row = start - 1;
  }
  return null;
}

export function registerFileLinks(term: Terminal, sessionId: string): { dispose(): void } {
  void ensureRoots().catch(() => {});
  return term.registerLinkProvider({
    provideLinks(y, callback) {
      void (async () => {
        try {
          const roots = await ensureRoots();
          const { text, cells } = logicalLine(term, y - 1);
          if (!text.includes(".")) return callback(undefined);
          const info = terminalInfo(sessionId);
          const cwd = info?.cwd ?? "";
          const host = info?.host ?? null;
          const found: { start: number; end: number; ref: FileRef; line?: number }[] = [];
          const overlaps = (s: number, e: number) => found.some((f) => s < f.end && e > f.start);
          WIN.lastIndex = 0;
          for (const m of text.matchAll(WIN)) {
            const ref = refFromWindows(m[1]!, roots);
            if (!ref) continue;
            found.push({ start: m.index!, end: m.index! + m[0].length, ref, ...(m[2] ? { line: Number(m[2]) } : {}) });
          }
          for (const [re, absolute] of [[ABS, true], [REL, false]] as const) {
            re.lastIndex = 0;
            for (const m of text.matchAll(re)) {
              const path = m[1]!;
              const start = m.index!;
              const end = start + m[0].length;
              if (overlaps(start, end)) continue;
              if (!absolute && !cwd) continue;
              const ref = refFromAbs(normalize(absolute ? path : `${cwd}/${path}`), host);
              if (!ref || !ref.path) continue;
              found.push({ start, end, ref, ...(m[2] ? { line: Number(m[2]) } : {}) });
            }
          }
          BARE.lastIndex = 0;
          const firstRow = (cells[0]?.y ?? y) - 1;
          for (const m of text.matchAll(BARE)) {
            const start = m.index!;
            const end = start + m[0].length;
            if (overlaps(start, end)) continue;
            const dir = dirBefore(term, firstRow, text, start, roots, host);
            if (!dir) continue;
            found.push({ start, end, ref: { root: dir.root, path: dir.path ? `${dir.path}/${m[1]!}` : m[1]! }, ...(m[2] ? { line: Number(m[2]) } : {}) });
          }
          const checked = await Promise.all(found.map(async (f) => ((await exists(f.ref)) ? f : null)));
          const links: ILink[] = [];
          for (const f of checked) {
            if (!f) continue;
            const a = cells[f.start];
            const b = cells[f.end - 1];
            if (!a || !b || b.y < y || a.y > y) continue; // nur Links, die diese Zeile berühren
            links.push({
              range: { start: a, end: b },
              text: text.slice(f.start, f.end),
              decorations: { underline: true, pointerCursor: true },
              activate: (e) => {
                e.preventDefault();
                if (f.line && !isViewOnly(f.ref.path)) openInEditor(f.ref, { line: f.line });
                else openFilePopup(f.ref);
              },
            });
          }
          callback(links.length ? links : undefined);
        } catch {
          callback(undefined);
        }
      })();
    },
  });
}
