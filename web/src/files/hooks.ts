// Gemeinsame Hilfen für Vorschau, Editor und Galerie.
import { useEffect, useState } from "react";
import { useTerminals } from "../terminal/useTerminals.ts";
import { absPath, type FileRef, filesApi, onDirChanged, parentPath, refKey, rootById, watchDir } from "./fileApi.ts";

// Laufende KI-Sitzungen, deren Arbeitsordner (oder eingebundenes Wiki) diese Datei enthält
export function useAiWorkingOn(ref: FileRef | null): string[] {
  const { terminals } = useTerminals();
  if (!ref) return [];
  const abs = absPath(ref);
  if (!abs) return [];
  const vault = rootById("wiki")?.path;
  return terminals
    .filter((t) => t.kind === "ai" && t.endedAt === null)
    .filter((t) => {
      const cwd = t.cwd.replace(/\/$/, "");
      if (abs === cwd || abs.startsWith(`${cwd}/`)) return true;
      return t.includeWiki && !!vault && abs.startsWith(`${vault.replace(/\/$/, "")}/`);
    })
    .map((t) => t.title);
}

// Ordner der Datei überwachen und bei Änderungen onChange aufrufen
export function useWatchParent(ref: FileRef | null, onChange: () => void): void {
  const dirKey = ref ? refKey({ root: ref.root, path: parentPath(ref.path) }) : null;
  useEffect(() => {
    if (!dirKey) return;
    const [root, path] = dirKey.split("\0") as [string, string];
    const stop = watchDir({ root, path });
    let t: number | undefined;
    const off = onDirChanged((r) => {
      if (r.root === "*" || (r.root === root && r.path === path)) {
        window.clearTimeout(t);
        t = window.setTimeout(onChange, 120);
      }
    });
    return () => {
      window.clearTimeout(t);
      off();
      stop();
    };
    // onChange bewusst nicht als Abhängigkeit (wechselt bei jedem Rendern)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirKey]);
}

// Dateiliste eines Stammordners (für Wikilinks), kurz zwischengespeichert
const indexCache = new Map<string, { at: number; files: Promise<string[]> }>();
export function fileIndex(root: string): Promise<string[]> {
  const c = indexCache.get(root);
  if (c && Date.now() - c.at < 15_000) return c.files;
  const files = filesApi.index(root).then(
    (r) => r.files,
    () => [] as string[],
  );
  indexCache.set(root, { at: Date.now(), files });
  return files;
}

export function useFileIndex(root: string | null): string[] {
  const [files, setFiles] = useState<string[]>([]);
  useEffect(() => {
    if (!root) return;
    let alive = true;
    void fileIndex(root).then((f) => alive && setFiles(f));
    return () => {
      alive = false;
    };
  }, [root]);
  return files;
}
