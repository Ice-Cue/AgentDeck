// Statuszeile für Antigravity (agy) in AgentDeck: Projekt | Modell | Ctx | 5h | 7d als Balken (verbraucht).
// AgentDeck trägt sie beim Start einer Sitzung ein, wenn das Profil noch keine Statuszeile hat (server/src/ai/agy.ts).
// agy übergibt den Zustand als JSON auf stdin. Fehler dürfen die Anzeige nie stören: dann bleibt sie leer.
import { readFileSync } from "node:fs";

const DIM = "\x1b[2m";
const RST = "\x1b[0m";
const color = (p) => (p >= 90 ? "\x1b[31m" : p >= 70 ? "\x1b[33m" : "\x1b[32m");
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const english = (process.env.AGENTDECK_LANG ?? "").startsWith("en");
const DAYS = english ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const two = (n) => String(n).padStart(2, "0");
const clock = (d) => `${two(d.getHours())}:${two(d.getMinutes())}`;

function bar(value) {
  const v = num(value);
  if (v === null) return `${DIM}[${"░".repeat(10)}] n/a${RST}`;
  const p = Math.max(0, Math.min(100, Math.round(v)));
  const filled = Math.floor(p / 10);
  return `${color(p)}[${"▓".repeat(filled)}${"░".repeat(10 - filled)}] ${p}%${RST}`;
}

function resetAt(q) {
  const at = q.reset_time ? Date.parse(q.reset_time) : Number.NaN;
  if (!Number.isNaN(at)) return at;
  const sec = num(q.reset_in_seconds);
  return sec === null ? null : Date.now() + sec * 1000;
}

function main() {
  const data = JSON.parse(readFileSync(0, "utf8"));
  // Kontingente: Gemini vor anderen Modellen; kurzes Fenster bis 5,5 Stunden, alles darüber gilt als Woche
  const quota = Object.entries(data.quota ?? {})
    .filter(([, v]) => v && !v.disabled && num(v.remaining_fraction) !== null)
    .sort(([a], [b]) => Number(/gemini/i.test(b)) - Number(/gemini/i.test(a)));
  const weekly = ([k, v]) => /weekly|7d|week/i.test(k) || (num(v.reset_in_seconds) ?? 0) > 19_800;
  const week = quota.find(weekly)?.[1];
  const short = quota.find((e) => !weekly(e) && (/5h|five.?hour|hour/i.test(e[0]) || num(e[1].reset_in_seconds) !== null))?.[1];
  const used = (q) => (1 - num(q.remaining_fraction)) * 100;

  const dir = String(data.workspace?.current_dir ?? data.cwd ?? "").split(/[\\/]+/).filter(Boolean).pop() ?? "";
  const model = data.model?.display_name || data.model?.id || "";
  let out = `${DIM}${dir} | ${model}${RST} | Ctx ${bar(data.context_window?.used_percentage)}`;
  if (short) {
    out += `  5h ${bar(used(short))}`;
    const at = resetAt(short);
    if (at !== null) {
      const min = Math.max(0, Math.floor((at - Date.now()) / 60_000));
      out += `   ${DIM}↻ ${Math.floor(min / 60)}h${two(min % 60)}m (${clock(new Date(at))})${RST}`;
    }
  }
  if (week) {
    out += `   7d ${bar(used(week))}`;
    const at = resetAt(week);
    if (at !== null) out += `   ${DIM}↻ ${DAYS[new Date(at).getDay()]} ${clock(new Date(at))}${RST}`;
  }
  process.stdout.write(out);
}

try {
  main();
} catch {
  /* leere oder unbekannte Eingabe: nichts anzeigen */
}
