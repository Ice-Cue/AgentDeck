// Firewall der VM: Ports von Entwicklungs-Servern automatisch öffnen.
// Typen für Server und Browser.

export interface FirewallListener {
  port: number;
  // erreichbar = lauscht auf allen Adressen oder einer Netzadresse; sonst nur 127.0.0.1/::1
  reachable: boolean;
  addresses: string[];
  // Prozess (nur Prozesse des App-Benutzers sind sichtbar)
  pid: number | null;
  command: string;
  cwd: string;
  // Zustand aus Sicht der Einstellungen
  state: "offen" | "wird-geoeffnet" | "nur-lokal" | "ausserhalb" | "ausgenommen" | "aus" | "eigener-dienst";
}

export interface FirewallHelperStatus {
  ok: boolean;
  // Tabelle inet agentdeck geladen?
  active: boolean;
  ports: number[];
  message: string;
  time: number;
}

export interface FirewallInfo {
  // Root-Helfer installiert (install.sh --with-firewall)
  installed: boolean;
  autoOpen: boolean;
  range: [number, number];
  // Ports, die AgentDeck gerade geöffnet haben möchte
  wanted: number[];
  // Ports, die laut Helfer wirklich offen sind
  helper: FirewallHelperStatus | null;
  listeners: FirewallListener[];
  // „immer offen“ aus den Einstellungen
  alwaysOpen: number[];
  ownPort: number;
  // IPv4-Adressen der VM (für Links)
  addresses?: string[];
}

// Port-Listen aus den Einstellungen („8000“, „5173-5175“) in Zahlen umwandeln; Ungültiges fällt weg.
export function parsePortList(items: string[], max = 256): number[] {
  const out = new Set<number>();
  for (const raw of items) {
    for (const part of raw.split(/[,\s]+/)) {
      const m = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(part.trim());
      if (!m) continue;
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      if (a < 1 || b > 65535 || b < a || b - a > max) continue;
      for (let p = a; p <= b && out.size < max; p++) out.add(p);
    }
  }
  return [...out].sort((x, y) => x - y);
}
