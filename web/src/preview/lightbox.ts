// Großansicht der Galerie: Das offene Bild wird über seine ID gemerkt, nicht über die Position in der Liste.
// Kommt ein neues Bild dazu (Liste ist nach neuesten sortiert), verrutscht die Position – Herunterladen und
// „In den Papierkorb“ hätten dann ein anderes Bild getroffen. Ohne React, damit testbar (tools/lightbox-test.ts).

// Position des offenen Bildes in der aktuellen Liste (-1 = nicht mehr da)
export const openIndex = (ids: string[], openId: string | null): number => (openId === null ? -1 : ids.indexOf(openId));

// Nachbarbild (delta -1/+1), an den Enden bleibt es stehen
export function stepId(ids: string[], openId: string | null, delta: number): string | null {
  const i = openIndex(ids, openId);
  if (i < 0) return openId;
  return ids[Math.min(ids.length - 1, Math.max(0, i + delta))] ?? openId;
}
