// Kontingente der KI-Konten (Panel „Kontingente“, GET /api/ai/usage).

export interface UsageWindow {
  label: string; // z. B. "5h", "7d", "30 Tage", "Woche"
  usedPercent: number; // 0–100, verbraucht
  resetsAt: number | null; // ms
  minutes: number | null; // Länge des Fensters (300 = 5 Stunden, 10080 = Woche, ~43200 = Monat); null = unbekannt
}

// Stand einer laufenden KI-Sitzung für die feste Leiste unter dem Terminal (aus der Claude-Statuszeile)
export interface SessionStatus {
  updatedAt: number;
  model: string | null;
  contextPercent: number | null; // belegter Kontext 0–100
  contextSize: number | null; // Größe des Kontextfensters in Tokens
  windows: UsageWindow[]; // Kontingente (5h, 7d …)
}

// Eigener Modell-Server eines pi-Profils (z. B. Basalt oder llama.cpp)
export interface UsageServer {
  name: string;
  url: string;
  reachable: boolean;
  kind: string | null; // "Basalt", "OpenAI-kompatibel" …
  state: string | null; // z. B. "wartet", "schreibt"
  model: string | null;
  tokPerSec: number | null;
  gpuUtil: number | null; // %
  vramUsedGiB: number | null;
  vramTotalGiB: number | null;
  error: string | null;
}

export interface UsageEntry {
  profileId: string;
  profileName: string; // bei Antigravity alle Profilnamen (ein Konto)
  providerId: string;
  providerName: string;
  color: string;
  windows: UsageWindow[];
  plan: string | null;
  updatedAt: number | null; // ms; Stand der Angabe
  servers: UsageServer[];
  note: string | null;
  error: string | null;
}

export interface UsageResponse {
  entries: UsageEntry[];
  generatedAt: number;
}
