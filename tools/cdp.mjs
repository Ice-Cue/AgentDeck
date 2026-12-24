// Kleiner Headless-Chrome-Test über das DevTools-Protokoll.
// Aufruf: node tools/cdp.mjs <ausgabeordner> <schritte.json> [basis-url]
// {{vm}} in exec-Schritten = Umgebungsvariable AGENTDECK_VM (z. B. root@192.168.1.50), sonst root@agentdeck-vm
// Test-Instanz auf der VM (127.0.0.1:8421, eigenes Datenverzeichnis, cookieSecure=false)
// per SSH-Tunnel erreichbar machen; nie gegen die echte Instanz mit echtem Passwort testen.
import { execSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const [outDir, stepsFile, baseArg] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const steps = JSON.parse(readFileSync(stepsFile, "utf8"));
const base = baseArg ?? "http://127.0.0.1:8421";
const chrome = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const profile = join(tmpdir(), `adtest-chrome-${Date.now()}`);
const proc = spawn(chrome, ["--headless=new", "--remote-debugging-port=9333", `--user-data-dir=${profile}`, "--window-size=1400,900", "--no-first-run", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws;
for (let i = 0; i < 40; i++) {
  try {
    const list = await (await fetch("http://127.0.0.1:9333/json")).json();
    const page = list.find((t) => t.type === "page");
    if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
  } catch {}
  await sleep(250);
}
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
const logs = [];
ws.addEventListener("message", (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === "Runtime.exceptionThrown") logs.push(`EXCEPTION ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
  if (msg.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(msg.params.type))
    logs.push(`CONSOLE.${msg.params.type} ${msg.params.args.map((a) => a.value ?? a.description).join(" ")}`);
  if (msg.method === "Log.entryAdded" && ["error", "warning"].includes(msg.params.entry.level)) logs.push(`LOG ${msg.params.entry.level} ${msg.params.entry.text}`);
});
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) return `FEHLER: ${r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text}`;
  return r.result?.result?.value;
};
await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable");
// Optional: Skript, das vor jeder Seite läuft (z. B. um WebSocket-Daten mitzuschneiden)
const initScript = steps.find((x) => x.initScript)?.initScript;
if (initScript) await send("Page.addScriptToEvaluateOnNewDocument", { source: initScript });
await send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });

const results = [];
for (const s of steps) {
  if (s.goto) { await send("Page.navigate", { url: base + s.goto }); await sleep(s.wait ?? 1500); }
  if (s.eval) { const v = await evaluate(s.eval); results.push(`${s.label ?? "eval"}: ${JSON.stringify(v)}`); await sleep(s.wait ?? 400); }
  if (s.exec) {
    try {
      results.push(`${s.label ?? "exec"}: ${execSync(s.exec.replaceAll("{{vm}}", process.env.AGENTDECK_VM ?? "root@agentdeck-vm"), { encoding: "utf8", timeout: 60000 }).trim()}`);
    } catch (err) {
      results.push(`${s.label ?? "exec"}: FEHLER ${err.message}`);
    }
    await sleep(s.wait ?? 500);
  }
  if (s.text) {
    await send("Input.insertText", { text: s.text });
    await sleep(s.wait ?? 300);
  }
  if (s.key) {
    const [mods, key, code, vk, text] = s.key; // [modifiers, key, code, windowsVirtualKeyCode, text?]
    await send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: mods, key, code, windowsVirtualKeyCode: vk, ...(text ? { text } : {}) });
    await send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: mods, key, code, windowsVirtualKeyCode: vk });
    await sleep(s.wait ?? 500);
  }
  if (s.drag) {
    // Maus von links nach rechts über die gemerkte Zeile ziehen (window.__x / window.__y)
    const pos = await evaluate("[window.__x, window.__y]");
    const [x, y] = pos;
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: x + 2, y, button: "left", clickCount: 1 });
    for (let i = 1; i <= 10; i++) await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + 2 + i * 20, y, button: "left", buttons: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x + 202, y, button: "left", clickCount: 1 });
    await sleep(s.wait ?? 500);
  }
  if (s.click) {
    // Echter Mausklick auf die gemerkte Stelle (window.__x / window.__y); vorher kurz darüber stehen, damit xterm Links erkennt
    const [x, y] = await evaluate("[window.__x, window.__y]");
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x - 3, y });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await sleep(700);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    await sleep(s.wait ?? 500);
  }
  if (s.wheel) {
    // [x, y, deltaY, modifiers]
    const [x, y, dy, mods] = s.wheel;
    await send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: dy, modifiers: mods ?? 0 });
    await sleep(s.wait ?? 300);
  }
  if (s.viewport) await send("Emulation.setDeviceMetricsOverride", { width: s.viewport[0], height: s.viewport[1], deviceScaleFactor: s.viewport[3] ?? 1, mobile: !!s.viewport[2] });
  // Touch-Gerät nachbilden (für Wischen)
  if (s.touch) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  if (s.swipe) {
    // [x, yStart, yEnde, Schritte]
    const [x, y1, y2, n = 10] = s.swipe;
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y1 }] });
    for (let i = 1; i <= n; i++) await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y1 + ((y2 - y1) * i) / n }] });
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sleep(s.wait ?? 500);
  }
  if (s.shot) {
    const r = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(outDir, `${s.shot}.png`), Buffer.from(r.result.data, "base64"));
  }
}
console.log(results.join("\n"));
console.log("--- Konsole/Fehler:");
console.log(logs.length ? [...new Set(logs)].join("\n") : "(keine)");
ws.close();
proc.kill();
