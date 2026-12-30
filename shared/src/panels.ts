// Panel-Typen (Daten). Die React-Komponenten hängt web/src/registry/panels.tsx an.
// Layouts und Menüs verweisen nur auf diese IDs.

export interface PanelMeta {
  id: string;
  title: string;
  icon: string; // Name aus web/src/ui/icons.ts
  multiple: boolean; // darf mehrfach offen sein
  phase?: number; // Platzhalter bis zu dieser Phase
  expert?: true; // nur im Modus „Expert“ in Bereichsleiste und Befehlspalette
}

export const PANELS: PanelMeta[] = [
  { id: "terminal", title: "Terminal", icon: "terminal", multiple: true },
  { id: "editor", title: "Editor", icon: "file-code", multiple: true },
  { id: "preview", title: "Vorschau", icon: "eye", multiple: true },
  { id: "explorer", title: "Explorer", icon: "folder-tree", multiple: true },
  { id: "wiki", title: "Wiki", icon: "book", multiple: false },
  { id: "projects", title: "Projekte", icon: "folders", multiple: false },
  { id: "sessions", title: "Sitzungen", icon: "list", multiple: false },
  { id: "gpu", title: "GPU-Aufträge", icon: "cpu", multiple: false, expert: true },
  { id: "gallery", title: "Galerie", icon: "images", multiple: true },
  { id: "diff", title: "Änderungen", icon: "diff", multiple: true, expert: true },
  { id: "attachments", title: "Anhänge", icon: "paperclip", multiple: true, expert: true },
  { id: "profiles", title: "Profile", icon: "users", multiple: false },
  { id: "usage", title: "Kontingente", icon: "gauge", multiple: false },
  { id: "storage", title: "Speicherplatz", icon: "hard-drive", multiple: false },
  { id: "ssh-keys", title: "SSH-Schlüssel", icon: "key", multiple: false, expert: true },
  { id: "hosts", title: "SSH-Hosts", icon: "server", multiple: false, expert: true },
  { id: "settings", title: "Einstellungen", icon: "settings", multiple: false },
  { id: "search", title: "Suche", icon: "search", multiple: true },
];

export const PANEL_IDS: ReadonlySet<string> = new Set(PANELS.map((p) => p.id));
export const PANELS_BY_ID: ReadonlyMap<string, PanelMeta> = new Map(PANELS.map((p) => [p.id, p]));
