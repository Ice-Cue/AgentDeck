// Test für die Systemauslastung (server/src/system-load.ts).
// Aufruf: node tools/system-load-test.ts
import assert from "node:assert/strict";
import { cpuPercent, mergeDisks, SystemLoadMeter } from "../server/src/system-load.ts";

const GB = 1024 ** 3;
assert.equal(cpuPercent({ idle: 100, total: 200 }, { idle: 175, total: 300 }), 25);
assert.equal(cpuPercent({ idle: 100, total: 200 }, { idle: 100, total: 200 }), 0, "keine Zeit vergangen");
assert.equal(cpuPercent({ idle: 100, total: 200 }, { idle: 90, total: 210 }), 100, "Zähler rückwärts: begrenzt");

// VM: System + Daten auf einer Platte, Projekte + Wiki auf der zweiten
const vm = mergeDisks([
  { place: "system", dev: 1, total: 32 * GB, used: 11 * GB, avail: 20 * GB },
  { place: "daten", dev: 1, total: 32 * GB, used: 11 * GB, avail: 20 * GB },
  { place: "projekte", dev: 2, total: 49 * GB, used: 27 * GB, avail: 22 * GB },
  { place: "wiki", dev: 2, total: 49 * GB, used: 27 * GB, avail: 22 * GB },
]);
assert.deepEqual(vm.map((d) => d.places), [["system", "daten"], ["projekte", "wiki"]]);
assert.equal(Math.round(vm[1]!.percent), 55);

// Docker: overlay und Volume auf derselben Platte, aber verschiedene Gerätenummern
const docker = mergeDisks([
  { place: "system", dev: 50, total: 32 * GB, used: 23 * GB, avail: 7 * GB },
  { place: "projekte", dev: 9, total: 32 * GB, used: 23 * GB, avail: 7 * GB - 4096 },
]);
assert.equal(docker.length, 1);
// gleich große, verschieden volle Platten bleiben getrennt; leere Pseudo-Dateisysteme fallen weg
assert.equal(mergeDisks([
  { place: "system", dev: 1, total: 32 * GB, used: 5 * GB, avail: 27 * GB },
  { place: "wiki", dev: 2, total: 32 * GB, used: 20 * GB, avail: 12 * GB },
  { place: "daten", dev: 3, total: 0, used: 0, avail: 0 },
]).length, 2);

const meter = new SystemLoadMeter({ data: "/gibt-es-nicht", projects: process.cwd(), vault: "/gibt-es-nicht" });
const [a, b] = await Promise.all([meter.read(), meter.read()]);
assert.equal(a, b, "gleichzeitige Anfragen teilen sich eine Messung");
for (const p of [a.cpu.percent, a.memory.percent, ...a.disks.map((d) => d.percent)]) assert.ok(p >= 0 && p <= 100);
assert.ok(a.disks.length >= 1 && a.memory.used > 0);
console.log("Systemauslastung ok", JSON.stringify(a));
