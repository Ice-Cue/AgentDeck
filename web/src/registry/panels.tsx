// Panel-Registry: verbindet die Panel-Typen (shared/src/panels.ts) mit Komponenten.
// Ein neues Panel = Eintrag in PANELS + Komponente hier.
import type { IDockviewPanelProps } from "dockview-react";
import type { FunctionComponent } from "react";
import { PANELS, type PanelMeta } from "../../../shared/src/panels.ts";
import { Placeholder } from "../panels/Placeholder.tsx";
import { SettingsPanel } from "../panels/settings/SettingsPanel.tsx";
import { AttachmentsPanel } from "../ai/AttachmentsPanel.tsx";
import { ProfilesPanel } from "../ai/ProfilesPanel.tsx";
import { SessionsPanel } from "../terminal/SessionsPanel.tsx";
import { TerminalPanel } from "../terminal/TerminalPanel.tsx";
import { ExplorerPanel } from "../files/ExplorerPanel.tsx";
import { EditorPanel } from "../editor/EditorPanel.tsx";
import { PreviewPanel } from "../preview/PreviewPanel.tsx";
import { GalleryPanel } from "../preview/GalleryPanel.tsx";
import { DiffPanel } from "../preview/DiffPanel.tsx";
import { ProjectsPanel } from "../projects/ProjectsPanel.tsx";
import { SearchPanel } from "../wiki/SearchPanel.tsx";
import { WikiPanel } from "../wiki/WikiPanel.tsx";
import { GpuPanel } from "../gpu/GpuPanel.tsx";
import { HostsPanel } from "../ssh/HostsPanel.tsx";
import { SshKeysPanel } from "../ssh/SshKeysPanel.tsx";
import { UsagePanel } from "../ai/UsagePanel.tsx";

const IMPLEMENTED: Record<string, FunctionComponent<IDockviewPanelProps>> = {
  settings: SettingsPanel,
  terminal: TerminalPanel as FunctionComponent<IDockviewPanelProps>,
  sessions: SessionsPanel,
  profiles: ProfilesPanel,
  usage: UsagePanel,
  attachments: AttachmentsPanel,
  explorer: ExplorerPanel as FunctionComponent<IDockviewPanelProps>,
  editor: EditorPanel as FunctionComponent<IDockviewPanelProps>,
  preview: PreviewPanel as FunctionComponent<IDockviewPanelProps>,
  gallery: GalleryPanel as FunctionComponent<IDockviewPanelProps>,
  diff: DiffPanel as FunctionComponent<IDockviewPanelProps>,
  projects: ProjectsPanel,
  wiki: WikiPanel,
  search: SearchPanel as FunctionComponent<IDockviewPanelProps>,
  gpu: GpuPanel,
  "ssh-keys": SshKeysPanel,
  hosts: HostsPanel,
};

function placeholderFor(meta: PanelMeta): FunctionComponent<IDockviewPanelProps> {
  const C = () => <Placeholder meta={meta} />;
  C.displayName = `Placeholder(${meta.id})`;
  return C;
}

export const PANEL_COMPONENTS: Record<string, FunctionComponent<IDockviewPanelProps>> = Object.fromEntries(
  PANELS.map((p) => [p.id, IMPLEMENTED[p.id] ?? placeholderFor(p)]),
);
