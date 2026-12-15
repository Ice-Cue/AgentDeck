// Entscheidung nach erfolgreichem Speichern – ohne React/CodeMirror, damit testbar
// (node --test tools/editor-save-test.ts).
//
// raw:  Editor-Inhalt beim Start des Speicherns
// sent: gespeicherter Text (raw nach .editorconfig-Bereinigung)
// now:  Editor-Inhalt, wenn die Antwort des Servers ankommt
//
// Wurde in der Zwischenzeit weitergetippt (now ≠ raw), darf der Editor NICHT auf „sent“
// zurückgesetzt werden – sonst ist das Getippte weg und der Tab gilt trotzdem als gespeichert.
export interface AfterSave {
  replaceWith: string | null; // Editor-Inhalt ersetzen (nur die Bereinigung übernehmen), sonst null
  dirty: boolean; // weiter ungespeicherte Änderungen?
}

export function afterSave(raw: string, sent: string, now: string): AfterSave {
  if (now === raw) return { replaceWith: raw !== sent ? sent : null, dirty: false };
  return { replaceWith: null, dirty: now !== sent };
}
