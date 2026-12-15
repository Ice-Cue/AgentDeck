// Zustand des Einstellungsfensters (ohne React-Abhängigkeiten, damit workbench.ts es ohne Zyklus nutzen kann).
// Die Einstellungen öffnen sich als Fenster über der Arbeitsfläche in voller Höhe statt als Tab im aktiven Bereich.
type Listener = () => void;
let open = false;
const listeners = new Set<Listener>();
const emit = () => {
  for (const l of listeners) l();
};

export const settingsWindow = {
  isOpen: () => open,
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  open() {
    if (open) return;
    open = true;
    emit();
  },
  close() {
    if (!open) return;
    open = false;
    emit();
  },
};
