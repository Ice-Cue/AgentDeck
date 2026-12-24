// Dateien in Editor, Vorschau, Änderungsansicht oder Galerie öffnen.
import { dockApi, openPanel } from "../layout/workbench.ts";
import { type FileRef, isViewOnly } from "./fileApi.ts";

let lastEditorPanel: string | undefined;
let pendingReveal: FileRef | null = null;

// Explorer öffnen bzw. aktivieren und den Eintrag aufklappen, markieren und hinscrollen.
// Ein gerade erst entstehender Explorer holt sich das Ziel beim Start über takePendingReveal().
export function revealInExplorer(ref: FileRef): void {
  pendingReveal = ref;
  openPanel("explorer");
  window.dispatchEvent(new CustomEvent("agentdeck:reveal", { detail: ref }));
}

export function takePendingReveal(): FileRef | null {
  const r = pendingReveal;
  pendingReveal = null;
  return r;
}
let lastPreviewPanel: string | undefined;

export function noteEditorPanel(id: string): void {
  lastEditorPanel = id;
}
export function notePreviewPanel(id: string): void {
  lastPreviewPanel = id;
}

function findPanel(component: string, preferred: string | undefined) {
  const dock = dockApi();
  if (!dock) return undefined;
  const p = preferred ? dock.getPanel(preferred) : undefined;
  if (p && p.api.component === component) return p;
  return dock.panels.find((x) => x.api.component === component);
}

export function openInEditor(ref: FileRef, opts: { line?: number } = {}): void {
  if (isViewOnly(ref.path)) return openInPreview(ref);
  const panel = findPanel("editor", lastEditorPanel);
  if (panel) {
    panel.api.setActive();
    window.dispatchEvent(new CustomEvent("agentdeck:editor-open", { detail: { panelId: panel.id, ref, ...opts } }));
    return;
  }
  openPanel("editor", { files: [ref], active: 0 }, { newInstance: true });
}

export function openInPreview(ref: FileRef): void {
  const panel = findPanel("preview", lastPreviewPanel);
  if (panel) {
    panel.api.setActive();
    window.dispatchEvent(new CustomEvent("agentdeck:preview-open", { detail: { panelId: panel.id, ref } }));
    return;
  }
  openPanel("preview", { ref }, { newInstance: true });
}

// Text-Vergleiche liegen nur im Speicher (zu groß für die Panel-Parameter im Layout)
const texts = new Map<string, { title: string; leftLabel: string; rightLabel: string; left: string; right: string }>();
let textId = 0;
export function diffText(id: string) {
  return texts.get(id);
}

export function openGitDiff(ref: FileRef): void {
  openPanel("diff", { mode: "git", ref }, { newInstance: true });
}

export function openTextDiff(d: { title: string; leftLabel: string; rightLabel: string; left: string; right: string }): void {
  const id = `t${++textId}`;
  texts.set(id, d);
  openPanel("diff", { mode: "text", textId: id }, { newInstance: true });
}

export function openGallery(folder: FileRef): void {
  const dock = dockApi();
  const existing = dock?.panels.find((p) => p.api.component === "gallery");
  if (existing) {
    existing.api.setActive();
    window.dispatchEvent(new CustomEvent("agentdeck:gallery-open", { detail: { panelId: existing.id, folder } }));
    return;
  }
  openPanel("gallery", { folder }, { newInstance: true });
}
