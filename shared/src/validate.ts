// Prüft Konfigurationsdaten gegen ein zod-Schema. Ungültige oder unbekannte
// Werte werden entfernt, damit der Standardwert greift, und als Warnung
// gemeldet. Ein kaputter Eintrag führt nie zum Absturz.
import type { z } from "zod";
import { t } from "./i18n.ts";

export interface ValidationResult<T> {
  value: T;
  warnings: string[];
}

type Container = Record<string, unknown> | unknown[];

function isContainer(v: unknown): v is Container {
  return typeof v === "object" && v !== null;
}

function getAt(root: unknown, path: readonly PropertyKey[]): unknown {
  let cur: unknown = root;
  for (const key of path) {
    if (!isContainer(cur)) return undefined;
    cur = (cur as Record<PropertyKey, unknown>)[key];
  }
  return cur;
}

// Entfernt den Wert an `path`. Bei Array-Elementen wird das Element
// herausgeschnitten, damit keine Lücke entsteht.
function removeAt(root: unknown, path: readonly PropertyKey[]): boolean {
  if (path.length === 0) return false;
  const parent = getAt(root, path.slice(0, -1));
  const key = path[path.length - 1];
  if (Array.isArray(parent) && typeof key === "number") {
    if (key >= parent.length) return false;
    parent.splice(key, 1);
    return true;
  }
  if (isContainer(parent) && key !== undefined && key in parent) {
    delete (parent as Record<PropertyKey, unknown>)[key];
    return true;
  }
  return false;
}

function pathText(path: readonly PropertyKey[]): string {
  return path.length ? path.map(String).join(".") : t("(gesamt)");
}

export function parseWithFallback<S extends z.ZodType>(
  schema: S,
  raw: unknown,
  label: string,
): ValidationResult<z.output<S>> {
  const warnings: string[] = [];
  // Arbeitskopie, das Original bleibt unverändert.
  let data: unknown = raw === undefined ? {} : structuredClone(raw);

  for (let round = 0; round < 200; round++) {
    const result = schema.safeParse(data);
    if (result.success) return { value: result.data, warnings };

    let removed = false;
    for (const issue of result.error.issues) {
      if (issue.code === "unrecognized_keys") {
        for (const key of issue.keys) {
          if (removeAt(data, [...issue.path, key])) {
            warnings.push(t("{label}: unbekannter Eintrag „{pfad}\" wird ignoriert", { label, pfad: pathText([...issue.path, key]) }));
            removed = true;
          }
        }
      } else if (removeAt(data, issue.path)) {
        warnings.push(
          t("{label}: „{pfad}\" ist ungültig ({fehler}), Standardwert wird verwendet", { label, pfad: pathText(issue.path), fehler: issue.message }),
        );
        removed = true;
      }
      if (removed) break; // neu prüfen, Pfade können sich verschoben haben
    }

    if (!removed) {
      // Nichts mehr zu entfernen: komplett auf Standardwerte zurückfallen.
      warnings.push(t("{label}: nicht lesbar, es werden nur Standardwerte verwendet", { label }));
      data = {};
      const fallback = schema.safeParse(data);
      if (fallback.success) return { value: fallback.data, warnings };
      throw new Error(t("{label}: Schema hat keine vollständigen Standardwerte", { label }));
    }
  }
  throw new Error(t("{label}: Prüfung abgebrochen (zu viele Fehler)", { label }));
}
