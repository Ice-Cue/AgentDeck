// Hochladen in einen Ordner: Größenprüfung vorab, bei vorhandener Datei Rückfrage.
import { t, tn } from "../../../shared/src/i18n.ts";
import { getSetting, toast } from "../state/store.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { type FileRef, filesApi, formatBytes } from "./fileApi.ts";

export async function uploadFiles(dir: FileRef, files: File[], onDone?: () => void): Promise<void> {
  if (files.length === 0) return;
  const maxMB = getSetting<number>("files.uploadMaxMB");
  let ok = 0;
  if (files.length > 1) toast(t("Lade {n} Dateien hoch …", { n: files.length }));
  for (const file of files) {
    if (file.size > maxMB * 1024 * 1024) {
      toast(t("{name} ({groesse}) ist größer als {max} MB und wurde nicht hochgeladen.", { name: file.name, groesse: formatBytes(file.size), max: maxMB }), "warn");
      continue;
    }
    try {
      let res = await filesApi.upload(dir, file, false);
      if (res.status === 409) {
        const yes = await confirmDialog({
          title: t("„{name}“ existiert bereits", { name: file.name }),
          text: t("Soll die vorhandene Datei überschrieben werden?"),
          confirmLabel: t("Überschreiben"),
          danger: true,
        });
        if (!yes) continue;
        res = await filesApi.upload(dir, file, true);
      }
      if (res.status >= 400) toast(`${file.name}: ${res.error ?? t("Fehler {status}", { status: res.status })}`, "error");
      else ok++;
    } catch (err) {
      toast(`${file.name}: ${(err as Error).message}`, "error");
    }
  }
  if (ok) toast(tn(ok, "Datei hochgeladen", "{n} Dateien hochgeladen"), "ok");
  onDone?.();
}

export function pickAndUpload(dir: FileRef, onDone?: () => void): Promise<void> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.onchange = () => {
      void uploadFiles(dir, [...(input.files ?? [])], onDone).finally(resolve);
    };
    input.click();
  });
}
