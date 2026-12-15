// Statistik eines Projekts auf der Kommandozeile (nur lesend).
// Werkzeug, kein Test (deshalb nicht *-test.ts, sonst liefe es bei node --test tools/*-test.ts mit).
// Aufruf auf der VM als deck: node tools/projectstats.ts /home/deck/projekte/<name> [profilordner …]
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { projectStats } from "../server/src/projects/history.ts";

const [dir, ...rest] = process.argv.slice(2);
if (!dir) throw new Error("Projektordner fehlt");
const base = "/home/deck/.ai-profiles";
const profiles = rest.length
  ? rest.map((p) => ({ name: p, configDir: p }))
  : ["claude", "codex", "pi", "antigravity"].flatMap((k) => {
      try {
        return readdirSync(join(base, k)).map((n) => ({ name: `${k}/${n}`, configDir: join(base, k, n), providerId: k }));
      } catch {
        return [];
      }
    });
const s = await projectStats({ dir, isGit: true, docCreated: null, profiles, tracked: [], trackingSince: null });
const h = (m: number) => `${Math.floor(m / 60)} h ${m % 60} min`;
console.log(JSON.stringify({ ...s, weeks: s.weeks.filter((w) => w.minutes || w.commits) }, null, 1));
console.log(`gesamt ${h(s.time.totalMin)} · KI ${h(s.time.aiMin)} · git ${h(s.time.gitMin)} · ${s.durationMs} ms`);
