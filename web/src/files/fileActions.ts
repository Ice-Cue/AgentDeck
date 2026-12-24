// Aktions-Registry für Dateien und Ordner (Kontextmenü im Explorer).
// Reihenfolge und Auswahl kommen aus der Einstellung files.contextMenu.
import { quotePath } from "../terminal/shellQuote.ts";
import {
  ArchiveRestore,
  BarChart3,
  FolderInput,
  ClipboardCopy,
  CloudUpload,
  Info,
  Download,
  Eye,
  FileCode,
  FileDiff,
  FilePlus,
  FolderPlus,
  Images,
  ImagePlus,
  type LucideIcon,
  Monitor,
  PenLine,
  RefreshCw,
  SquareTerminal,
  Trash2,
  Bot,
  Upload,
} from "lucide-react";
import type { FileEntry, FileRoot } from "../../../shared/src/api.ts";
import { t } from "../../../shared/src/i18n.ts";
import { newAiSession } from "../ai/NewAiSession.tsx";
import { api } from "../api.ts";
import { openTerminalSession } from "../layout/workbench.ts";
import { getSetting, toast } from "../state/store.ts";
import { lastActiveSession, writeToSession } from "../terminal/images.ts";
import { terminalInfo } from "../terminal/useTerminals.ts";
import { confirmDialog, promptDialog } from "../ui/dialogs.tsx";
import type { MenuEntry } from "./ContextMenu.tsx";
import { absPath, baseName, type FileRef, filesApi, isImage, isViewOnly, joinPath, parentPath, rawUrl } from "./fileApi.ts";
import { openGallery, openGitDiff, openInEditor, openInPreview } from "./open.ts";
import { pickAndUpload } from "./upload.ts";
import { openTrash } from "./TrashDialog.tsx";
import { newGpuJob } from "../gpu/NewGpuJob.tsx";
import { openProjectInfo, renameProject } from "../projects/ProjectInfo.tsx";
import { openPublish } from "../projects/Publish.tsx";

export interface FileCtx {
  ref: FileRef;
  root: FileRoot;
  entry: FileEntry | null; // null = Stammordner
  isDir: boolean;
  inGit: boolean; // liegt in einem git-Projekt (soweit bekannt)
  reload: (dir: FileRef) => void; // Ordnerinhalt neu laden
}

export interface FileAction {
  id: string;
  title: string;
  icon: LucideIcon;
  danger?: boolean;
  when: (c: FileCtx) => boolean;
  run: (c: FileCtx) => void | Promise<void>;
}

// Datei oder Ordner in eine Sitzung schreiben (ohne Enter): Bilder im Bildformat des Anbieters,
// sonst als Pfad, relativ zum Arbeitsordner der Sitzung, wenn möglich. Für Kontextmenü und Ziehen.
export async function insertFileIntoSession(id: string, ref: FileRef, isDir: boolean): Promise<boolean> {
  const ti = terminalInfo(id);
  if (!ti || ti.endedAt !== null) {
    toast(t("Diese Sitzung ist beendet."), "warn");
    return false;
  }
  const abs = absPath(ref);
  if (!abs) return false;
  const cwd = ti.cwd.replace(/\/$/, "");
  const path = abs === cwd ? "." : abs.startsWith(`${cwd}/`) ? abs.slice(cwd.length + 1) : abs;
  let format = "{pfad}";
  if (ti.kind === "ai" && !isDir && isImage(ref.path)) {
    format = (await api.attachments(id)).imageRefFormat;
    if (!format) {
      toast(ti.providerName ? t("{anbieter} nimmt keine Bilder per Pfad an.", { anbieter: ti.providerName }) : t("Dieser Anbieter nimmt keine Bilder per Pfad an."), "warn");
      return false;
    }
  }
  if (!writeToSession(id, `${format.replace("{pfad}", quote(path))} `)) {
    toast(t("Die Sitzung ist in keinem Terminal-Panel offen."), "warn");
    return false;
  }
  toast(t("Eingefügt in „{titel}“", { titel: ti.title }), "ok");
  return true;
}

// Ziehen von Dateien innerhalb von AgentDeck (Galerie → Terminal): eigener Datentyp,
// damit das Terminal die Datei nicht hochlädt, sondern direkt den Pfad einfügt.
export const FILE_DRAG_TYPE = "application/x-agentdeck-file";

export function startFileDrag(e: { dataTransfer: DataTransfer }, ref: FileRef, isDir = false): void {
  e.dataTransfer.effectAllowed = "copy";
  e.dataTransfer.setData(FILE_DRAG_TYPE, JSON.stringify({ root: ref.root, path: ref.path, isDir }));
  const abs = absPath(ref);
  if (abs) e.dataTransfer.setData("text/plain", abs);
}

export function readFileDrag(dt: DataTransfer): { ref: FileRef; isDir: boolean } | null {
  const raw = dt.getData(FILE_DRAG_TYPE);
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as { root?: unknown; path?: unknown; isDir?: unknown };
    if (typeof d.root !== "string" || typeof d.path !== "string") return null;
    return { ref: { root: d.root, path: d.path }, isDir: d.isDir === true };
  } catch {
    return null;
  }
}

const dirOf = (c: FileCtx): FileRef => (c.isDir ? c.ref : { root: c.ref.root, path: parentPath(c.ref.path) });

// siehe shellQuote.ts (auch Steuerzeichen im Namen)
const quote = quotePath;

export async function copyText(text: string, what: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Ohne sicheren Kontext: über ein unsichtbares Textfeld
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.className = "offscreen";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    if (!ok) return toast(t("Kopieren nicht möglich. {was}: {text}", { was: what, text }), "warn");
  }
  toast(t("{was} kopiert", { was: what }), "ok");
}

function windowsPath(c: FileCtx): string | null {
  const drive = c.root.kind === "wiki" ? getSetting<string>("files.windowsDriveWiki") : c.root.kind === "projects" ? getSetting<string>("files.windowsDriveProjects") : "";
  if (!/^[A-Za-z]:$/.test(drive.trim())) return null;
  return `${drive.trim().toUpperCase()}\\${c.ref.path.replaceAll("/", "\\")}`;
}

const usable = (c: FileCtx) => !c.entry?.outside && !c.entry?.broken;

// Ordner direkt im Projektordner (auf der VM) = ein Projekt
const isProject = (c: FileCtx) => c.isDir && c.root.kind === "projects" && !c.root.host && !!c.entry && !c.ref.path.includes("/") && !c.ref.path.startsWith(".");

export const FILE_ACTIONS: FileAction[] = [
  { id: "file.projectInfo", title: t("Projekt-Infos …"), icon: Info, when: (c) => isProject(c) && usable(c), run: (c) => openProjectInfo(c.ref.path) },
  { id: "file.projectStats", title: t("Projekt-Statistik …"), icon: BarChart3, when: (c) => isProject(c) && usable(c), run: (c) => openProjectInfo(c.ref.path, "stats") },
  { id: "file.projectPublish", title: t("Zu GitHub hochladen …"), icon: CloudUpload, when: (c) => isProject(c) && usable(c), run: (c) => openPublish(c.ref.path) },
  { id: "file.openEditor", title: t("Im Editor öffnen"), icon: FileCode, when: (c) => !c.isDir && usable(c) && !isViewOnly(c.ref.path), run: (c) => openInEditor(c.ref) },
  { id: "file.openPreview", title: t("In Vorschau öffnen"), icon: Eye, when: (c) => !c.isDir && usable(c), run: (c) => openInPreview(c.ref) },
  {
    id: "file.aiHere",
    title: t("KI hier starten …"),
    icon: Bot,
    // KI-Sitzungen nur auf der VM, nicht in Ordnern auf SSH-Hosts
    when: (c) => usable(c) && !c.root.host,
    run: (c) => {
      const abs = absPath(dirOf(c));
      if (abs) void newAiSession({ cwd: abs });
    },
  },
  {
    id: "file.shellHere",
    title: t("Shell hier öffnen"),
    icon: SquareTerminal,
    when: (c) => usable(c),
    run: async (c) => {
      const abs = absPath(dirOf(c));
      if (!abs) return;
      const r = await api.newShell({ cwd: abs, ...(c.root.host ? { host: c.root.host, title: `SSH · ${c.root.host} · ${baseName(abs)}` } : { title: `Shell · ${baseName(abs)}` }) });
      openTerminalSession(r.id);
    },
  },
  {
    id: "file.newFile",
    title: t("Neue Datei …"),
    icon: FilePlus,
    when: (c) => usable(c),
    run: async (c) => {
      const dir = dirOf(c);
      const name = await promptDialog({ title: t("Neue Datei"), label: t("Dateiname"), defaultValue: t("notiz.md"), confirmLabel: t("Anlegen"), maxLength: 255 });
      if (!name) return;
      const ref = { root: dir.root, path: joinPath(dir.path, name) };
      const res = await filesApi.save(ref, "", null);
      if (!res.ok) return toast(t("Die Datei existiert bereits."), "warn");
      c.reload(dir);
      openInEditor(ref);
    },
  },
  {
    id: "file.newFolder",
    title: t("Neuer Ordner …"),
    icon: FolderPlus,
    when: (c) => usable(c),
    run: async (c) => {
      const dir = dirOf(c);
      const name = await promptDialog({ title: t("Neuer Ordner"), label: t("Ordnername"), confirmLabel: t("Anlegen"), maxLength: 255 });
      if (!name) return;
      await filesApi.mkdir(dir, name);
      c.reload(dir);
    },
  },
  {
    id: "file.rename",
    title: t("Umbenennen …"),
    icon: PenLine,
    when: (c) => c.entry !== null,
    run: async (c) => {
      // Projekte über die Projekt-Funktion: zieht Einstellungen, Zeiterfassung und GPU-Aufträge mit
      if (isProject(c)) {
        if (await renameProject(c.ref.path)) c.reload({ root: c.ref.root, path: "" });
        return;
      }
      const name = await promptDialog({ title: t("Umbenennen"), label: t("Neuer Name"), defaultValue: baseName(c.ref.path), confirmLabel: t("Umbenennen"), maxLength: 255 });
      if (!name || name === baseName(c.ref.path)) return;
      await filesApi.rename(c.ref, name);
      c.reload({ root: c.ref.root, path: parentPath(c.ref.path) });
    },
  },
  {
    id: "file.trash",
    title: t("In den Papierkorb"),
    icon: Trash2,
    danger: true,
    when: (c) => c.entry !== null,
    run: async (c) => {
      const ok = await confirmDialog({
        title: t("„{name}“ in den Papierkorb verschieben?", { name: baseName(c.ref.path) }),
        text: t("Der Eintrag landet im Ordner {ordner} des Stammordners und lässt sich von dort zurückholen.", { ordner: getSetting<string>("editor.trashFolder") }),
        confirmLabel: t("Verschieben"),
        danger: true,
      });
      if (!ok) return;
      const r = await filesApi.trash(c.ref);
      toast(t("Verschoben nach {pfad}", { pfad: r.trashPath }), "ok");
      c.reload({ root: c.ref.root, path: parentPath(c.ref.path) });
    },
  },
  {
    id: "file.move",
    title: t("Verschieben nach …"),
    icon: FolderInput,
    when: (c) => c.entry !== null && usable(c) && !isProject(c),
    run: async (c) => {
      const from = parentPath(c.ref.path);
      const dest = await promptDialog({
        title: t("„{name}“ verschieben", { name: baseName(c.ref.path) }),
        label: t("Zielordner (Pfad im Stammordner „{stammordner}“, leer = oberste Ebene)", { stammordner: c.root.label }),
        defaultValue: from,
        text: t("Tipp: Im Explorer lässt sich ein Eintrag auch mit der Maus auf einen Ordner ziehen."),
        confirmLabel: t("Verschieben"),
        maxLength: 1000,
      });
      if (dest === null) return;
      const toDir = dest.trim().replace(/^\/+|\/+$/g, "");
      if (toDir === from) return;
      const r = await filesApi.move(c.ref, { root: c.ref.root, path: toDir });
      toast(t("Verschoben nach {pfad}", { pfad: r.path }), "ok");
      c.reload({ root: c.ref.root, path: from });
      c.reload({ root: c.ref.root, path: toDir });
    },
  },
  {
    id: "file.trashOpen",
    title: t("Papierkorb …"),
    icon: ArchiveRestore,
    when: (c) => c.entry === null || c.ref.path === getSetting<string>("editor.trashFolder"),
    run: (c) => openTrash(c.ref.root, c.root.label),
  },
  {
    id: "file.copyPath",
    title: t("Pfad kopieren"),
    icon: ClipboardCopy,
    when: () => true,
    run: (c) => {
      const abs = absPath(c.ref);
      if (abs) void copyText(abs, t("Pfad"));
    },
  },
  {
    id: "file.copyWindowsPath",
    title: t("Windows-Pfad kopieren"),
    icon: Monitor,
    when: (c) => c.root.kind !== "extra",
    run: (c) => {
      const p = windowsPath(c);
      if (!p) return toast(t("Für diesen Stammordner ist kein Windows-Laufwerk eingestellt."), "warn");
      void copyText(p, t("Windows-Pfad"));
    },
  },
  {
    id: "file.download",
    title: t("Herunterladen"),
    icon: Download,
    when: (c) => !c.isDir && usable(c),
    run: (c) => {
      const a = document.createElement("a");
      a.href = rawUrl(c.ref, true);
      a.download = baseName(c.ref.path);
      document.body.append(a); // im Dokument, damit die Desktop-App den Klick abfangen kann (ui/desktopDownload.ts)
      a.click();
      a.remove();
    },
  },
  { id: "file.upload", title: t("Hochladen …"), icon: Upload, when: (c) => c.isDir && usable(c), run: (c) => void pickAndUpload(c.ref, () => c.reload(c.ref)) },
  {
    id: "file.insertIntoSession",
    title: t("In aktive Sitzung einfügen"),
    icon: ImagePlus,
    // Bilder im Bildformat des Anbieters, andere Dateien und Ordner als Pfad
    when: (c) => usable(c),
    run: async (c) => {
      const id = lastActiveSession();
      if (!id) return toast(t("Keine aktive Sitzung. Erst in ein Terminal klicken."), "warn");
      await insertFileIntoSession(id, c.ref, c.isDir);
    },
  },
  // GPU-Aufträge (Phase 11/12): nur für Dateien in einem Projekt
  {
    id: "file.gpuBlender",
    title: t("Blender-Auftrag erstellen …"),
    icon: Monitor,
    when: (c) => !c.isDir && c.ref.root === "projekte" && c.ref.path.includes("/") && /\.blend$/i.test(c.ref.path),
    run: (c) => newGpuJob({ kind: "blender", project: c.ref.path.split("/")[0]!, file: c.ref.path.split("/").slice(1).join("/") }),
  },
  {
    id: "file.gpuComfy",
    title: t("ComfyUI-Auftrag erstellen …"),
    icon: Images,
    when: (c) => !c.isDir && c.ref.root === "projekte" && c.ref.path.includes("/") && /\.json$/i.test(c.ref.path),
    run: (c) => newGpuJob({ kind: "comfy", project: c.ref.path.split("/")[0]!, file: c.ref.path.split("/").slice(1).join("/") }),
  },
  { id: "file.gallery", title: t("Als Galerie zeigen"), icon: Images, when: (c) => c.isDir && usable(c), run: (c) => openGallery(c.ref) },
  { id: "file.gitDiff", title: t("Änderungen (git) anzeigen"), icon: FileDiff, when: (c) => c.inGit && usable(c), run: (c) => openGitDiff(c.ref) },
  { id: "file.refresh", title: t("Neu laden"), icon: RefreshCw, when: (c) => c.isDir, run: (c) => c.reload(c.ref) },
];

const BY_ID = new Map(FILE_ACTIONS.map((a) => [a.id, a]));

export function runFileAction(a: FileAction, c: FileCtx): void {
  void Promise.resolve(a.run(c)).catch((err: unknown) => toast((err as Error).message, "error"));
}

// Menüeinträge nach Einstellung; unbekannte IDs werden übergangen
export function menuFor(c: FileCtx): MenuEntry[] {
  const order = getSetting<string[]>("files.contextMenu");
  const out: MenuEntry[] = [];
  // Projekt-Einträge immer oben, auch wenn eine eigene Reihenfolge gespeichert ist, die sie noch nicht kennt
  if (!order.includes("file.projectInfo")) {
    for (const id of ["file.projectInfo", "file.projectStats", "file.projectPublish"]) {
      const a = BY_ID.get(id);
      if (a?.when(c)) out.push({ id: a.id, label: a.title, icon: a.icon, run: () => runFileAction(a, c) });
    }
    if (out.length) out.push("-");
  }
  // neue Einträge, die eine gespeicherte Reihenfolge noch nicht kennt, nach „In den Papierkorb“ einreihen
  const known = new Set(order);
  const extra = ["file.move", "file.trashOpen"].filter((id) => !known.has(id));
  const at = order.indexOf("file.trash");
  const effective = extra.length ? (at >= 0 ? [...order.slice(0, at + 1), ...extra, ...order.slice(at + 1)] : [...order, ...extra]) : order;
  for (const id of effective) {
    if (id === "-") {
      out.push("-");
      continue;
    }
    const a = BY_ID.get(id);
    if (!a || !a.when(c)) continue;
    out.push({ id: a.id, label: a.title, icon: a.icon, ...(a.danger ? { danger: true } : {}), run: () => runFileAction(a, c) });
  }
  return out;
}
