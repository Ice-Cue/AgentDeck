// „Nur die neueste Antwort zählt“: Bei schnellem Wechsel (Datei, Sitzung) können Antworten in anderer
// Reihenfolge ankommen; eine ältere darf die neuere nicht überschreiben. Ohne React, damit testbar.
//   const begin = latestOnly();            // einmal je Komponente (useRef)
//   const isLatest = begin();              // je Anfrage
//   const r = await fetch…; if (!isLatest()) return;
export function latestOnly(): () => () => boolean {
  let n = 0;
  return () => {
    const mine = ++n;
    return () => mine === n;
  };
}
