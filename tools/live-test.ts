// Test der Live-Verbindung (web/src/live.ts): node --test tools/live-test.ts
// Mit nachgebildetem Browser (window, document, WebSocket). „online“ und „sichtbar“ kurz nacheinander dürfen
// keine zweite Verbindung öffnen; eine neue Verbindung schließt die alte.
import assert from "node:assert/strict";
import { test } from "node:test";

class FakeWS {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static all: FakeWS[] = [];
  readyState = FakeWS.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  closed = false;
  url: string;
  constructor(url: string) {
    this.url = url;
    FakeWS.all.push(this);
  }
  send() {}
  close() {
    this.closed = true;
    this.readyState = FakeWS.CLOSED;
  }
}
const listeners = new Map<string, () => void>();
const g = globalThis as Record<string, unknown>;
g.WebSocket = FakeWS;
g.location = { protocol: "https:", host: "deck.example.invalid" };
g.window = {
  addEventListener: (n: string, f: () => void) => listeners.set(n, f),
  removeEventListener: () => {},
  setTimeout: () => 0,
  clearTimeout: () => {},
  setInterval: () => 0,
  clearInterval: () => {},
};
g.document = { visibilityState: "visible", addEventListener: (n: string, f: () => void) => listeners.set(n, f), removeEventListener: () => {} };

const { LiveConnection } = await import("../web/src/live.ts");

test("online + sichtbar während des Verbindens: nur eine Verbindung", () => {
  FakeWS.all = [];
  const events: string[] = [];
  const c = new LiveConnection(() => {}, (e) => events.push(e.type));
  c.start();
  listeners.get("online")!();
  listeners.get("visibilitychange")!();
  assert.equal(FakeWS.all.length, 1);
  c.stop();
});

test("neue Verbindung löst die alte: deren Nachrichten kommen nicht mehr an", () => {
  FakeWS.all = [];
  const events: string[] = [];
  const c = new LiveConnection(() => {}, (e) => events.push(e.type));
  c.start();
  const first = FakeWS.all[0]!;
  first.readyState = FakeWS.CLOSING; // hängt beim Schließen
  listeners.get("online")!();
  assert.equal(FakeWS.all.length, 2);
  assert.equal(first.onmessage, null);
  first.onmessage?.({ data: JSON.stringify({ type: "hello" }) });
  FakeWS.all[1]!.onmessage?.({ data: JSON.stringify({ type: "hello" }) });
  assert.deepEqual(events, ["hello"]);
  c.stop();
});
