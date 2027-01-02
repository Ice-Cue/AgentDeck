// Videoschnitt über den GPU-Worker: node --test tools/video-test.ts
// Teil 1 (überall): Schnittplan prüfen und ffmpeg-Aufrufe bauen. Teil 2 (nur Windows mit ffmpeg im Suchpfad): echte
// Routen, echter Worker (Windows PowerShell), echtes ffmpeg; das Projektlaufwerk ist ein zeitweiliges subst-Laufwerk.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { GpuJob, WorkerArg } from "../shared/src/gpu.ts";
import { openDatabase } from "../server/src/db.ts";
import { GpuQueue } from "../server/src/gpu/queue.ts";
import { cutInputs, parseCut, videoPlan } from "../server/src/gpu/video.ts";
import { registerGpuRoutes } from "../server/src/routes-gpu.ts";

const Fastify = createRequire(new URL("../server/package.json", import.meta.url))("fastify") as typeof import("fastify").default;
const clip = (o: Record<string, unknown> = {}) => ({ type: "clip", output: "aus/a.mp4", duration: 1, image: "b/foto.jpg", ...o });
const cut = (...steps: unknown[]) => parseCut(JSON.stringify({ width: 320, height: 180, steps }));

test("Schnittplan: nur feste Schritte und Pfade im Projekt", () => {
  assert.throws(() => parseCut("{"), /kein gültiges JSON/);
  for (const bad of [
    clip({ image: "../geheim.jpg" }),
    clip({ image: "/etc/x.jpg" }),
    clip({ image: "C:/x.jpg" }),
    clip({ image: "b/%03d.jpg" }),
    clip({ image: "b/liste.txt" }),
    clip({ output: "aus/a.exe" }),
    clip({ output: "a.mp4:x.mp4" }),
    clip({ move: "in':x='0" }),
    clip({ args: ["-i", "x"] }),
    clip({ crf: "18 -f null" }),
    clip({ sequence: { files: "k/%03d.jpg", count: 3, fps: 5 } }), // Bild und Folge zugleich
    clip({ image: undefined }),
    { type: "shell", output: "a.mp4" },
  ])
    assert.throws(() => cut(bad), /Schnittplan ungültig/, JSON.stringify(bad));
});

test("Reihenfolge, Eingaben, doppelte Ausgaben", () => {
  const c = cut(
    clip({ overlays: [{ image: "b/t.png", from: 0.1, to: 0.8 }] }),
    clip({ output: "aus/k.mp4", image: undefined, sequence: { files: "k/%03d.jpg", start: 9, count: 2, fps: 5 } }),
    { type: "join", output: "aus/j.mp4", duration: 1.5, crossfade: 0.5, clips: [{ file: "aus/a.mp4", at: 0 }, { file: "alt/fertig.mp4", at: 0.5 }] },
    { type: "scale", output: "aus/s.mp4", input: "aus/j.mp4", width: 160 },
  );
  assert.deepEqual(cutInputs(c), ["b/foto.jpg", "b/t.png", "k/009.jpg", "k/010.jpg", "alt/fertig.mp4"]);
  const plan = videoPlan(c);
  assert.deepEqual(plan.steps.map((s) => s.stage), [0, 0, 1, 2]);
  assert.equal(plan.outputDir, "aus");
  for (const s of plan.steps) {
    assert.deepEqual(s.args.at(-1), { path: s.output });
    s.args.forEach((a: WorkerArg, i) => a === "-i" && assert.equal(typeof s.args[i + 1], "object"));
  }
  assert.throws(() => videoPlan(cut(clip(), clip({ output: "AUS/A.mp4" }))), /dieselbe Datei/);
  assert.throws(() => videoPlan(cut({ type: "scale", output: "x.mp4", input: "x.mp4", width: 160 })), /Eingabe und Ausgabe/);
  assert.throws(() => videoPlan(cut({ type: "scale", output: "y.mp4", input: "aus/a.mp4", width: 160 }, clip())), /späteren Schritt/);
});

// ---------- Teil 2: echter Worker ----------
const find = (exe: string) => {
  try {
    return execFileSync("where.exe", [exe], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split(/\r?\n/)[0]!.trim();
  } catch {
    return null;
  }
};
const ffmpeg = process.platform === "win32" ? find("ffmpeg.exe") : null;

test("Worker: schneiden, ablehnen, abbrechen", { skip: ffmpeg ? false : "nur unter Windows mit ffmpeg", timeout: 300_000 }, async (ctx) => {
  const tmp = realpathSync.native(mkdtempSync(join(tmpdir(), "video-test-")));
  const projects = join(tmp, "projekte");
  const proj = join(projects, "film");
  const conf = join(tmp, "worker");
  for (const d of [join(proj, "b"), join(proj, "k"), conf]) mkdirSync(d, { recursive: true });
  const ff = (...a: string[]) => execFileSync(ffmpeg!, ["-v", "error", "-y", ...a]);
  ff("-f", "lavfi", "-i", "testsrc2=s=640x480", "-frames:v", "1", join(proj, "b/Küste 1.jpg"));
  ff("-f", "lavfi", "-i", "color=red@0.5:s=320x180,format=rgba", "-frames:v", "1", join(proj, "b/t.png"));
  ff("-f", "lavfi", "-i", "testsrc2=s=320x180:r=5", "-frames:v", "5", "-start_number", "0", join(proj, "k/%03d.jpg"));

  const letter = [..."TUVXYZ"].find((l) => !existsSync(`${l}:\\`))!;
  execFileSync("subst.exe", [`${letter}:`, projects]);
  const db = openDatabase(join(tmp, "data"));
  const app = Fastify();
  ctx.after(async () => {
    await app.close();
    db.close();
    execFileSync("subst.exe", [`${letter}:`, "/D"]);
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  });
  const gpu = new GpuQueue(db, () => {});
  const values: Record<string, unknown> = { "gpu.workerNetworks": [], "gpu.pollSeconds": 3, "gpu.keepFinished": 30, "gpu.shutdownDelaySeconds": 60 };
  registerGpuRoutes(app, {
    gpu,
    projects: { projectPath: async (n: string) => join(projects, n), layerFor: async () => ({ values: {} }) } as never,
    config: { paths: { data: tmp }, network: { lanSubnets: [], vpnSubnets: [] } } as never,
    setting: (<T,>(k: string) => values[k] as T) as never,
  });
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  writeFileSync(join(conf, "config.json"), JSON.stringify({ url, projectsDrive: `${letter}:`, pollSeconds: 3, ffmpegPath: ffmpeg, lang: "de" }));
  const token = gpu.createToken("PC").token;
  const script = fileURLToPath(new URL("../worker/AgentDeck-Worker.ps1", import.meta.url));
  const worker = () =>
    new Promise<string>((done) => {
      const p = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-ConfigDir", conf, "-Once"], { env: { ...process.env, AGENTDECK_WORKER_TOKEN: token } });
      let out = "";
      p.stdout.on("data", (d) => (out += d));
      p.stderr.on("data", (d) => (out += d));
      p.on("close", () => done(out));
    });
  const create = async (steps: unknown[], name = "plan.json") => {
    writeFileSync(join(proj, name), JSON.stringify({ width: 320, height: 180, steps }));
    const r = await app.inject({ method: "POST", url: "/api/gpu/jobs", payload: { kind: "video", project: "film", params: { plan: name } } });
    assert.equal(r.statusCode, 200, r.body);
    return (r.json() as { job: GpuJob }).job;
  };
  const approve = async (id: string) => {
    const r = await app.inject({ method: "POST", url: `/api/gpu/jobs/${id}/approve`, payload: {} });
    assert.equal(r.statusCode, 200, r.body);
  };
  const seconds = (f: string) => {
    const m = /Duration: 00:00:([\d.]+)/.exec(execFileSync("cmd.exe", ["/d", "/c", ffmpeg!, "-hide_banner", "-i", join(proj, f), "-f", "null", "-", "2>&1"], { encoding: "utf8" }));
    return Number(m?.[1]);
  };
  const moves = ["in", "out", "left", "right", "up", "down", "none"];
  const steps = [
    ...moves.map((move) => clip({ output: `aus/${move}.mp4`, image: "b/Küste 1.jpg", move, saturation: 1.06, contrast: 1.03, overlays: [{ image: "b/t.png", from: 0.2, to: 0.8 }] })),
    clip({ output: "aus/karte.mp4", duration: 2, image: undefined, sequence: { files: "k/%03d.jpg", count: 5, fps: 5, hold: 0.4 } }),
    { type: "join", output: "aus/film.mp4", duration: 2.4, crossfade: 0.5, fadeIn: 0.2, fadeOut: 0.3, maxrate: 9000, clips: [{ file: "aus/in.mp4", at: 0 }, { file: "aus/karte.mp4", at: 0.5 }] },
    { type: "scale", output: "aus/klein.mp4", input: "aus/film.mp4", width: 160 },
  ];

  await ctx.test("alle Schritte laufen und liefern die richtige Länge", async () => {
    const j = await create(steps);
    assert.equal(j.status, "wartet-auf-freigabe");
    await worker(); // ohne Freigabe passiert nichts
    assert.equal(gpu.get(j.id)!.status, "wartet-auf-freigabe");
    assert.ok(gpu.workerState(60).ffmpegVersion);
    const shown = (await app.inject({ url: `/api/gpu/jobs/${j.id}/inputs` })).json() as { command: string; warnings: string[] };
    assert.deepEqual(shown.warnings, []);
    assert.equal(shown.command.split("\n\n").length, steps.length);
    await approve(j.id);
    const out = await worker();
    const done = gpu.get(j.id)!;
    assert.equal(done.status, "fertig", `${done.error}\n${done.log}\n${out}`);
    assert.equal((done.result!.files as string[]).length, steps.length);
    for (const m of moves) assert.equal(seconds(`aus/${m}.mp4`), 1, m);
    assert.equal(seconds("aus/karte.mp4"), 2);
    assert.equal(seconds("aus/film.mp4"), 2.4);
    assert.equal(seconds("aus/klein.mp4"), 2.4);
    assert.deepEqual(readdirSync(join(proj, "aus")).filter((f) => f.includes(".teil-")), []);
  });

  await ctx.test("geänderter Plan und geänderte Bilder laufen nicht", async () => {
    const a = await create([clip({ image: "b/Küste 1.jpg" })]);
    await approve(a.id);
    writeFileSync(join(proj, "plan.json"), JSON.stringify({ steps: [clip({ image: "b/t.png" })] }));
    await worker();
    assert.match(gpu.get(a.id)!.error ?? "", /nach Freigabe geändert/);
    // schon vor der Freigabe auf andere Dateien umgestellt
    const b = await create([clip({ image: "b/Küste 1.jpg" })]);
    writeFileSync(join(proj, "plan.json"), JSON.stringify({ steps: [clip({ image: "b/t.png" })] }));
    await approve(b.id);
    await worker();
    assert.match(gpu.get(b.id)!.error ?? "", /andere Dateien/);
  });

  await ctx.test("der Worker lehnt fremde ffmpeg-Aufrufe selbst ab", () => {
    const plan = videoPlan(parseCut(JSON.stringify({ steps })));
    const ok = plan.steps[0]!;
    const swap = (from: string, to: WorkerArg) => ({ ...ok, args: ok.args.map((a) => (a === from ? to : a)) });
    const graph = ok.args[ok.args.indexOf("-filter_complex") + 1] as string;
    const bad = [
      swap(graph, "movie=C\\:/x.mp4[v]"),
      swap(graph, "movie=x.mp4[v]"),
      swap(graph, `${graph};[v]drawtext=textfile=x[w]`),
      swap("-nostdin", "-report"),
      swap("-i", "-attach"),
      { ...ok, args: [...ok.args.slice(0, -1), "C:\\x.mp4"] },
      { ...ok, args: [...ok.args.slice(0, -1), "-f", "tee", ok.args.at(-1)!] },
      { ...ok, args: ["-i", "http://x/y.mp4", ...ok.args] },
      { ...ok, output: "anders.mp4" },
    ];
    writeFileSync(join(tmp, "calls.json"), JSON.stringify({ good: plan.steps, bad }));
    const ps = `. '${script}' -LoadOnly -ConfigDir '${conf}' -Lang de; $c = Get-Content -Raw -Encoding UTF8 '${join(tmp, "calls.json")}' | ConvertFrom-Json; foreach ($s in $c.good) { 'G:' + (Test-VideoArgs $s) }; foreach ($s in $c.bad) { 'B:' + (Test-VideoArgs $s) }`;
    const lines = execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps], { encoding: "utf8" }).trim().split(/\r?\n/);
    assert.deepEqual(lines.filter((l) => l.startsWith("G:")), plan.steps.map(() => "G:"));
    const rejected = lines.filter((l) => l.startsWith("B:"));
    assert.equal(rejected.length, bad.length);
    for (const l of rejected) assert.ok(l.length > 5, `nicht abgelehnt: ${rejected.indexOf(l)}`);
  });

  await ctx.test("Abbruch beendet ffmpeg und lässt das alte Video stehen", async () => {
    const before = statSync(join(proj, "aus/in.mp4")).size;
    const j = await create([clip({ output: "aus/in.mp4", image: "b/Küste 1.jpg", duration: 1500, preset: "slow" })]);
    await approve(j.id);
    const w = worker();
    while (gpu.get(j.id)!.status === "freigegeben") await new Promise((r) => setTimeout(r, 200));
    await new Promise((r) => setTimeout(r, 2500));
    await app.inject({ method: "POST", url: `/api/gpu/jobs/${j.id}/cancel`, payload: {} });
    await w;
    assert.equal(gpu.get(j.id)!.status, "abgebrochen", gpu.get(j.id)!.error ?? "");
    assert.equal(statSync(join(proj, "aus/in.mp4")).size, before);
    assert.deepEqual(readdirSync(join(proj, "aus")).filter((f) => f.includes(".teil-")), []);
  });
});
