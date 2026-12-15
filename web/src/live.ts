// Live-Verbindung zum Server mit automatischem Neuverbinden.
import { t } from "../../shared/src/i18n.ts";
import type { ClientEvent, ServerEvent } from "../../shared/src/api.ts";

export type LiveStatus = "verbinde" | "verbunden" | "getrennt" | "abgemeldet";

// Aktuelle Verbindung, damit Panels Nachrichten schicken können (z. B. Ordner überwachen)
let currentConn: LiveConnection | null = null;
export function sendLive(ev: ClientEvent): void {
  currentConn?.sendEvent(ev);
}

export class LiveConnection {
  private ws: WebSocket | null = null;
  private retry = 0;
  private timer: number | undefined;
  private pingTimer: number | undefined;
  private stopped = false;
  private readonly onStatus: (s: LiveStatus, detail?: string) => void;
  private readonly onEvent: (ev: ServerEvent) => void;

  constructor(onStatus: (s: LiveStatus, detail?: string) => void, onEvent: (ev: ServerEvent) => void) {
    this.onStatus = onStatus;
    this.onEvent = onEvent;
  }

  start(): void {
    currentConn = this;
    this.stopped = false;
    this.connect();
    window.addEventListener("online", this.reconnectNow);
    document.addEventListener("visibilitychange", this.onVisible);
  }

  stop(): void {
    this.stopped = true;
    window.clearTimeout(this.timer);
    window.clearInterval(this.pingTimer);
    window.removeEventListener("online", this.reconnectNow);
    document.removeEventListener("visibilitychange", this.onVisible);
    this.ws?.close(1000);
    this.ws = null;
  }

  sendEvent(ev: ClientEvent): void {
    this.send(ev);
  }

  private send(ev: ClientEvent): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(ev));
  }

  private readonly reconnectNow = () => {
    // auch nicht, während eine Verbindung gerade aufgebaut wird: „online“ und „sichtbar“ kommen oft kurz
    // nacheinander, sonst entstünden zwei Verbindungen (Ereignisse doppelt, alte bliebe offen)
    if (this.stopped || this.ws?.readyState === WebSocket.OPEN || this.ws?.readyState === WebSocket.CONNECTING) return;
    window.clearTimeout(this.timer);
    this.retry = 0;
    this.connect();
  };

  private readonly onVisible = () => {
    if (document.visibilityState === "visible") this.reconnectNow();
  };

  private connect(): void {
    this.onStatus("verbinde");
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    // vorige Verbindung (z. B. hängend) vollständig lösen, bevor eine neue entsteht
    const old = this.ws;
    if (old) {
      old.onopen = old.onmessage = old.onclose = null;
      if (old.readyState === WebSocket.OPEN || old.readyState === WebSocket.CONNECTING) old.close(1000);
    }
    const ws = new WebSocket(`${proto}//${location.host}/ws`);
    this.ws = ws;

    ws.onopen = () => {
      this.retry = 0;
      this.onStatus("verbunden");
      window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => this.send({ type: "ping", t: Date.now() }), 25_000);
    };
    ws.onmessage = (msg) => {
      try {
        this.onEvent(JSON.parse(String(msg.data)) as ServerEvent);
      } catch {
        /* ungültige Nachricht ignorieren */
      }
    };
    ws.onclose = (ev) => {
      window.clearInterval(this.pingTimer);
      if (this.ws !== ws || this.stopped) return;
      if (ev.code === 4001) {
        this.onStatus("abgemeldet", ev.reason);
        return;
      }
      // 1 s, 2 s, 4 s … höchstens 30 s
      const delay = Math.min(30_000, 1000 * 2 ** this.retry++);
      this.onStatus("getrennt", t("Neuer Versuch in {s} s", { s: Math.round(delay / 1000) }));
      this.timer = window.setTimeout(() => this.connect(), delay);
    };
  }
}
