// Typen fürs Panel „Speicherplatz“ (Server und Web)
export type CleanKind = "node_modules" | "venv" | "cache" | "trash";
export interface CleanItem {
  id: string;
  kind: CleanKind;
  path: string;
  label: string; // Projekt bzw. Name des Zwischenspeichers
  size: number;
  usedAt: number | null; // letzte Änderung im Projekt
  hint: string; // wie es zurückkommt
}
export interface StorageEntry {
  path: string;
  size: number;
  mtime: number | null; // nur Dateien
  root: string | null; // Stammordner-ID (wiki/projects): dort geht „In den Papierkorb“
  rel: string | null;
}
export interface StorageState {
  busy: "scan" | "clean" | null;
  scannedAt: number | null;
  error: string | null;
  bases: string[];
  items: CleanItem[];
  folders: StorageEntry[]; // ab 10 MB
  files: StorageEntry[]; // ab 50 MB, größte zuerst
}
export interface CleanResult {
  freed: number;
  failed: { path: string; error: string }[];
}
