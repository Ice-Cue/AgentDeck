// Zustand des Bereichsfensters (ohne React-Abhängigkeiten, damit workbench.ts es ohne Zyklus nutzen kann).
// Einstellungen, Profile, SSH-Schlüssel, SSH-Hosts, Kontingente und GPU-Aufträge öffnen als Fenster über der
// Arbeitsfläche in voller Höhe statt als Tab im aktiven Bereich. Diese Panels brauchen keine dockview-Angaben.
type Listener = () => void;

// Panels, die standardmäßig als Fenster öffnen
export const WINDOW_PANELS = new Set(["settings", "profiles", "ssh-keys", "hosts", "usage", "gpu"]);

let current: string | null = null;
// Wurde das Fenster aus einem Tab geholt, kommt es beim Schließen als Tab in diesen Bereich zurück
let returnGroup: string | null = null;
const listeners = new Set<Listener>();
const emit = () => {
  for (const l of listeners) l();
};

export const panelWindow = {
  current: () => current,
  // aus einem Tab geholt: X/Esc legt es dorthin zurück
  fromTab: () => returnGroup !== null,
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  // von workbench.ts gesetzt: Panel als Tab in den Bereich legen
  onReturn: null as ((type: string, groupId: string) => void) | null,
  open(type: string, fromGroup?: string) {
    current = type;
    returnGroup = fromGroup ?? null;
    emit();
  },
  // keepClosed: nicht zurück in den Tab (z. B. weil „Als Tab ins Layout“ das selbst erledigt)
  close(opts: { keepClosed?: boolean } = {}): { type: string; returnGroup: string | null } | null {
    if (current === null) return null;
    const closed = { type: current, returnGroup };
    current = null;
    returnGroup = null;
    emit();
    if (!opts.keepClosed && closed.returnGroup) panelWindow.onReturn?.(closed.type, closed.returnGroup);
    return closed;
  },
};
