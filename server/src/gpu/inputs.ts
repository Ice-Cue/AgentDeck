// Eingabedateien von GPU-Aufträgen: nur innerhalb des Projektordners (realpath), nur echte Dateien.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, realpath, stat } from "node:fs/promises";
import { join, sep } from "node:path";
import { t } from "../../../shared/src/i18n.ts";
import { GpuError } from "./queue.ts";

// Absoluter Pfad einer Eingabe; wirft bei Pfaden außerhalb des Projekts oder fehlenden Dateien
export async function resolveInput(projectDir: string, rel: string): Promise<string> {
  if (rel.startsWith("/") || rel.includes("\\") || rel.split("/").some((s) => s === ".." || s === "." || s === "")) {
    throw new GpuError(t("Ungültiger Pfad „{pfad}“.", { pfad: rel }));
  }
  const base = await realpath(projectDir);
  const abs = join(base, rel);
  const st = await lstat(abs).catch(() => null);
  if (!st) throw new GpuError(t("Datei „{pfad}“ gibt es im Projekt nicht.", { pfad: rel }));
  const real = await realpath(abs);
  if (!real.startsWith(base + sep)) throw new GpuError(t("„{pfad}“ zeigt aus dem Projekt hinaus.", { pfad: rel }));
  const rs = await stat(real);
  if (!rs.isFile()) throw new GpuError(t("„{pfad}“ ist keine Datei.", { pfad: rel }));
  return real;
}

export function sha256File(abs: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(abs)
      .on("data", (d) => h.update(d))
      .on("error", reject)
      .on("end", () => resolve(h.digest("hex")));
  });
}

// Prüfsummen aller Eingaben (relativer Pfad → sha256)
export async function checksumsOf(projectDir: string, inputs: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const rel of inputs) out[rel] = await sha256File(await resolveInput(projectDir, rel));
  return out;
}

// Vergleich mit den bei der Freigabe gespeicherten Prüfsummen; null = alles unverändert
export async function verifyChecksums(projectDir: string, stored: Record<string, string>): Promise<string | null> {
  for (const [rel, sum] of Object.entries(stored)) {
    let now: string;
    try {
      now = await sha256File(await resolveInput(projectDir, rel));
    } catch (err) {
      return t("Eingabe nach Freigabe geändert: {grund}", { grund: (err as Error).message });
    }
    if (now !== sum) return t("Eingabe nach Freigabe geändert: {grund}", { grund: rel });
  }
  return null;
}
