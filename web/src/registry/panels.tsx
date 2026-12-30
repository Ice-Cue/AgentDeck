// Panel-Registry: verbindet die Panel-Typen (shared/src/panels.ts) mit Komponenten.
// Ein neues Panel = Eintrag in PANELS + Komponente hier.
import type { IDockviewPanelProps } from "dockview-react";
import type { FunctionComponent } from "react";
import { PANELS, type PanelMeta } from "../../../shared/src/panels.ts";
import { Placeholder } from "../panels/Placeholder.tsx";
import { SessionsPanel } from "../terminal/SessionsPanel.tsx";
import { TerminalPanel } from "../terminal/TerminalPanel.tsx";
import { lazyPart } from "../ui/lazyPart.tsx";
import { ExplorerPanel } from "../files/ExplorerPanel.tsx";

type Panel = FunctionComponent<IDockviewPanelProps>;

// Terminal, Sitzungen und Explorer gehören zum Start; alles andere lädt erst beim Öffnen (bzw. danach im Leerlauf)
const IMPLEMENTED: Record<string, Panel> = {
  storage: lazyPart(() => import("../storage/StoragePanel.tsx").then((m) => m.StoragePanel)),
  settings: lazyPart(() => import("../panels/settings/SettingsPanel.tsx").then((m) => m.SettingsPanel)),
  terminal: TerminalPanel as Panel,
  sessions: SessionsPanel,
  profiles: lazyPart(() => import("../ai/ProfilesPanel.tsx").then((m) => m.ProfilesPanel)),
  usage: lazyPart(() => import("../ai/UsagePanel.tsx").then((m) => m.UsagePanel)),
  attachments: lazyPart(() => import("../ai/AttachmentsPanel.tsx").then((m) => m.AttachmentsPanel)),
  explorer: ExplorerPanel as Panel,
  editor: lazyPart(() => import("../editor/EditorPanel.tsx").then((m) => m.EditorPanel as Panel)),
  preview: lazyPart(() => import("../preview/PreviewPanel.tsx").then((m) => m.PreviewPanel as Panel)),
  gallery: lazyPart(() => import("../preview/GalleryPanel.tsx").then((m) => m.GalleryPanel as Panel)),
  diff: lazyPart(() => import("../preview/DiffPanel.tsx").then((m) => m.DiffPanel as Panel)),
  projects: lazyPart(() => import("../projects/ProjectsPanel.tsx").then((m) => m.ProjectsPanel)),
  wiki: lazyPart(() => import("../wiki/WikiPanel.tsx").then((m) => m.WikiPanel)),
  search: lazyPart(() => import("../wiki/SearchPanel.tsx").then((m) => m.SearchPanel as Panel)),
  gpu: lazyPart(() => import("../gpu/GpuPanel.tsx").then((m) => m.GpuPanel)),
  "ssh-keys": lazyPart(() => import("../ssh/SshKeysPanel.tsx").then((m) => m.SshKeysPanel)),
  hosts: lazyPart(() => import("../ssh/HostsPanel.tsx").then((m) => m.HostsPanel)),
};

function placeholderFor(meta: PanelMeta): FunctionComponent<IDockviewPanelProps> {
  const C = () => <Placeholder meta={meta} />;
  C.displayName = `Placeholder(${meta.id})`;
  return C;
}

export const PANEL_COMPONENTS: Record<string, FunctionComponent<IDockviewPanelProps>> = Object.fromEntries(
  PANELS.map((p) => [p.id, IMPLEMENTED[p.id] ?? placeholderFor(p)]),
);
