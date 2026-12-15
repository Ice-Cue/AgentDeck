// Datei herunterladen bzw. eine JSON-Datei auswählen und einlesen.
import { t } from "../../../shared/src/i18n.ts";

export function downloadJSON(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Liest eine vom Nutzer gewählte JSON-Datei (max. 5 MB). Nur Daten, nichts wird ausgeführt.
export function pickJSONFile(): Promise<unknown | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      if (file.size > 5 * 1024 * 1024) return reject(new Error(t("Datei größer als 5 MB")));
      try {
        resolve(JSON.parse(await file.text()));
      } catch {
        reject(new Error(t("Keine gültige JSON-Datei")));
      }
    };
    input.click();
  });
}

export function slugify(name: string, fallback: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || fallback
  );
}

export function uniqueId(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  let id = base;
  for (let n = 2; set.has(id); n++) id = `${base}-${n}`;
  return id;
}
