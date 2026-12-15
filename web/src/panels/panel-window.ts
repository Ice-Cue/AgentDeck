// Zustand des Bereichsfensters (ohne React-Abhängigkeiten, damit workbench.ts es ohne Zyklus nutzen kann).
// Einstellungen, Profile, SSH-Schlüssel, SSH-Hosts, Kontingente und GPU-Aufträge öffnen als Fenster über der
// Arbeitsfläche in voller Höhe statt als Tab im aktiven Bereich. Diese Panels brauchen keine dockview-Angaben.
type Listener = () => void;

// Panels, die standardmäßig als Fenster öffnen
export const WINDOW_PANELS = new Set(["settings", "profiles", "ssh-keys", "hosts", "usage", "gpu"]);

let current: string | null = null;
const listeners = new Set<Listener>();
const emit = () => {
  for (const l of listeners) l();
};

export const panelWindow = {
  current: () => current,
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  open(type: string) {
    if (current === type) return;
    current = type;
    emit();
  },
  close() {
    if (current === null) return;
    current = null;
    emit();
  },
};
