// Bilder, PDFs und Archive ins Terminal: hochladen, Pfad im Format des Anbieters einfügen (ohne Enter),
// kurze Vorschau mit "Rückgängig". Dazu ein Verzeichnis der offenen Terminals,
// damit man auch aus dem Anhänge-Panel in eine Sitzung schreiben kann.
import type { AttachmentUploadResponse } from "../../../shared/src/api.ts";
import { archiveExt, isPdfName } from "../../../shared/src/attachments.ts";
import { api } from "../api.ts";
import { toast } from "../state/store.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { t, tn } from "../../../shared/src/i18n.ts";

type Writer = (text: string) => boolean;
const writers = new Map<string, Writer[]>();
let lastActive: string | undefined;

export function registerWriter(sessionId: string, w: Writer): () => void {
  writers.set(sessionId, [...(writers.get(sessionId) ?? []), w]);
  return () => writers.set(sessionId, (writers.get(sessionId) ?? []).filter((x) => x !== w));
}

export function setLastActiveSession(id: string | undefined): void {
  lastActive = id;
  window.dispatchEvent(new CustomEvent("agentdeck:active-session", { detail: id }));
}

export function lastActiveSession(): string | undefined {
  return lastActive;
}

// Schreibt Text in ein offenes Terminal dieser Sitzung (wie getippt, ohne Enter).
export function writeToSession(sessionId: string, text: string): boolean {
  for (const w of writers.get(sessionId) ?? []) if (w(text)) return true;
  return false;
}

// Einfügen wie aus der Zwischenablage (xterm klammert den Text, wenn das Programm das kennt;
// mehrzeiliger Text wird so nicht Zeile für Zeile abgeschickt).
const pasters = new Map<string, Writer[]>();

export function registerPaster(sessionId: string, w: Writer): () => void {
  pasters.set(sessionId, [...(pasters.get(sessionId) ?? []), w]);
  return () => pasters.set(sessionId, (pasters.get(sessionId) ?? []).filter((x) => x !== w));
}

export function pasteToSession(sessionId: string, text: string): boolean {
  for (const w of pasters.get(sessionId) ?? []) if (w(text)) return true;
  return false;
}

export interface AttachmentPreview {
  sessionId: string;
  result: AttachmentUploadResponse;
  url: string; // leer bei Archiven (keine Vorschau)
}

const gitignoreAsked = new Set<string>();

export async function uploadImages(sessionId: string, files: Blob[], kind: "bild" | "screenshot"): Promise<void> {
  const isArchive = (f: Blob) => f instanceof File && !!archiveExt(f.name);
  const isPdf = (f: Blob) => f.type === "application/pdf" || (f instanceof File && isPdfName(f.name));
  const isImg = (f: Blob) => f.type.startsWith("image/");
  const failText = (f: Blob, fehler: string) =>
    isArchive(f)
      ? t("Archiv nicht übernommen: {fehler}", { fehler })
      : isPdf(f)
        ? t("PDF nicht übernommen: {fehler}", { fehler })
        : isImg(f)
          ? t("Bild nicht übernommen: {fehler}", { fehler })
          : t("Datei nicht übernommen: {fehler}", { fehler });
  // Bilder, PDFs, Archive und beliebige andere Dateien; leere Dateien (z. B. abgelegte Ordner) nicht
  const accepted = files.filter((f) => f.size > 0);
  if (accepted.length < files.length)
    toast(tn(files.length - accepted.length, "1 leere Datei oder 1 Ordner übersprungen.", "{n} leere Dateien oder Ordner übersprungen."), "warn");
  for (const file of accepted) {
    try {
      const result = await api.uploadAttachment(sessionId, file, kind);
      if (result.insert) writeToSession(sessionId, result.insert);
      else if (result.hint) toast(result.hint, "warn");
      if (result.metadata) toast(result.metadata, result.metadataWarn ? "warn" : "info");
      const preview: AttachmentPreview = { sessionId, result, url: isImg(file) && !isArchive(file) && !isPdf(file) ? URL.createObjectURL(file) : "" };
      window.dispatchEvent(new CustomEvent("agentdeck:attachment", { detail: preview }));
      // Die Vorschau verschwindet nach 8 s; danach den Speicher des Bildes freigeben (sonst bis zum Neuladen belegt)
      if (preview.url) window.setTimeout(() => URL.revokeObjectURL(preview.url), 10_000);
      if (result.gitignore && !gitignoreAsked.has(result.gitignore.repoRoot)) {
        gitignoreAsked.add(result.gitignore.repoRoot);
        const ok = await confirmDialog({
          title: t("Anhang-Ordner in .gitignore eintragen?"),
          text: t("Das Projekt {repo} ist ein git-Repository. Damit Screenshots, PDFs und Archive nicht versehentlich eingecheckt werden, würde diese Zeile an {repo}/.gitignore angehängt: {zeile}", { repo: result.gitignore.repoRoot, zeile: result.gitignore.line }),
          confirmLabel: t("Eintragen"),
        });
        if (ok) {
          await api.attachmentsGitignore(sessionId);
          toast(t(".gitignore ergänzt"), "ok");
        }
      }
    } catch (err) {
      toast(failText(file, (err as Error).message), "error");
    }
  }
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
