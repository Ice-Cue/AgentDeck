// Unsaved-Schutz für alle Editor-Panels. Eigene Datei, damit die Arbeitsfläche nicht den ganzen Editor mitlädt.
export const dirtyPanels = new Set<string>();
window.addEventListener("beforeunload", (e) => {
  if (dirtyPanels.size) e.preventDefault();
});
// für „Bereich schließen“: hat dieses Panel ungesicherte Änderungen?
export function hasUnsavedChanges(panelId: string): boolean {
  return dirtyPanels.has(panelId);
}
