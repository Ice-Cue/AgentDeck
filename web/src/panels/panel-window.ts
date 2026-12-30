// Zustand des Bereichsfensters (ohne React-Abhängigkeiten, damit workbench.ts es ohne Zyklus nutzen kann).
// Einstellungen, Profile, SSH-Schlüssel, SSH-Hosts, Kontingente und GPU-Aufträge öffnen als Fenster über der
// Arbeitsfläche in voller Höhe statt als Tab im aktiven Bereich. Die Suche bekommt ihre Angaben über params.
type Listener = () => void;

// Panels, die standardmäßig als Fenster öffnen
export const WINDOW_PANELS = new Set(["settings", "profiles", "ssh-keys", "hosts", "usage", "gpu", "search", "storage"]);

let current: string | null = null;
// Angaben fürs Panel im Fenster (z. B. Stammordner und Suchbegriff der Suche); seq zählt jedes Öffnen,
// damit ein erneutes Öffnen mit anderen Angaben das Panel neu aufbaut
let params: Record<string, unknown> | undefined;
let seq = 0;
// zuletzt im Fenster benutzte Angaben je Panel: Öffnen ohne Angaben macht dort weiter
const lastParams = new Map<string, Record<string, unknown>>();
// Wurde das Fenster aus einem Tab geholt, kommt es beim Schließen als Tab in diesen Bereich zurück
let returnGroup: string | null = null;
const listeners = new Set<Listener>();
const emit = () => {
  for (const l of listeners) l();
};

export const panelWindow = {
  current: () => current,
  params: () => params,
  seq: () => seq,
  // vom Panel im Fenster gemeldet (statt dockview-updateParameters)
  remember(type: string, p: Record<string, unknown>) {
    lastParams.set(type, p);
    if (current === type) params = p;
  },
  lastParams: (type: string) => lastParams.get(type),
  // aus einem Tab geholt: X/Esc legt es dorthin zurück
  fromTab: () => returnGroup !== null,
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  // von workbench.ts gesetzt: Panel als Tab in den Bereich legen
  onReturn: null as ((type: string, groupId: string) => void) | null,
  open(type: string, fromGroup?: string, p?: Record<string, unknown>) {
    current = type;
    params = p ?? lastParams.get(type);
    seq++;
    returnGroup = fromGroup ?? null;
    emit();
  },
  // keepClosed: nicht zurück in den Tab (z. B. weil „Als Tab ins Layout“ das selbst erledigt)
  close(opts: { keepClosed?: boolean } = {}): { type: string; returnGroup: string | null } | null {
    if (current === null) return null;
    const closed = { type: current, returnGroup };
    current = null;
    returnGroup = null;
    params = undefined;
    emit();
    if (!opts.keepClosed && closed.returnGroup) panelWindow.onReturn?.(closed.type, closed.returnGroup);
    return closed;
  },
};
