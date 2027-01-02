// Dialog „Neuer GPU-Auftrag“ (Blender, ComfyUI oder Videoschnitt). Öffnen über newGpuJob(…), z. B. aus dem
// Kontextmenü des Explorers bei .blend- bzw. Workflow-Dateien. Aufträge warten danach auf Freigabe.
import { Cpu } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { BLENDER_DEVICES, BLENDER_FORMATS, type NewGpuJobRequest } from "../../../shared/src/gpu.ts";
import { api } from "../api.ts";
import { fileIndex } from "../files/hooks.ts";
import { openPanel } from "../layout/workbench.ts";
import { toast } from "../state/store.ts";
import { t } from "../../../shared/src/i18n.ts";

type Kind = "blender" | "comfy" | "video";
interface Request {
  kind: Kind;
  project?: string;
  file?: string; // relativ zum Projekt
}

let current: Request | null = null;
const listeners = new Set<() => void>();
const set = (r: Request | null) => {
  current = r;
  for (const l of listeners) l();
};

export function newGpuJob(r: Request): void {
  set(r);
}

export function NewGpuJobHost() {
  const req = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  if (!req) return null;
  return <NewGpuJobDialog key={`${req.kind}:${req.project}:${req.file}`} req={req} />;
}

// Overrides-Zeilen „Knoten.Eingang=Wert“ → Objekt (Zahlen und true/false werden umgewandelt)
function parseOverrides(text: string): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) throw new Error(t("Überschreibung „{zeile}“: bitte Knoten.Eingang=Wert", { zeile: line }));
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim();
    out[k] = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v === "true" ? true : v === "false" ? false : v;
  }
  return out;
}

function NewGpuJobDialog({ req }: { req: Request }) {
  const [kind, setKind] = useState<Kind>(req.kind);
  const [projects, setProjects] = useState<string[]>([]);
  const [project, setProject] = useState(req.project ?? "");
  const [files, setFiles] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Blender
  const [blend, setBlend] = useState(req.kind === "blender" ? (req.file ?? "") : "");
  const [mode, setMode] = useState<"frame" | "anim">("frame");
  const [frame, setFrame] = useState("1");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [script, setScript] = useState("");
  const [bOutput, setBOutput] = useState("renders/{job}/frame_####");
  const [engine, setEngine] = useState("");
  const [format, setFormat] = useState("");
  const [device, setDevice] = useState("");
  // ComfyUI
  const [workflow, setWorkflow] = useState(req.kind === "comfy" ? (req.file ?? "") : "");
  const [images, setImages] = useState("");
  const [overrides, setOverrides] = useState("");
  const [cOutput, setCOutput] = useState("ausgabe/{job}");
  // Videoschnitt
  const [cut, setCut] = useState(req.kind === "video" ? (req.file ?? "") : "");
  const [title, setTitle] = useState("");

  useEffect(() => {
    api.projects().then((r) => setProjects(r.projects.map((p) => p.name)), () => {});
    void fileIndex("projekte").then(setFiles);
  }, []);

  // Dateien des gewählten Projekts (relativ zum Projekt) für die Vorschläge
  const projectFiles = useMemo(() => (project ? files.filter((f) => f.startsWith(`${project}/`)).map((f) => f.slice(project.length + 1)) : []), [files, project]);
  const byExt = (re: RegExp) => projectFiles.filter((f) => re.test(f)).slice(0, 300);

  const close = () => set(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      let body: NewGpuJobRequest;
      if (kind === "blender") {
        const params: Record<string, unknown> = { blend: blend.trim(), output: bOutput.trim() || "renders/{job}/frame_####" };
        if (mode === "frame") params.frame = Number(frame);
        else {
          params.animation = true;
          if (start.trim()) params.frameStart = Number(start);
          if (end.trim()) params.frameEnd = Number(end);
        }
        if (script.trim()) params.script = script.trim();
        if (engine) params.engine = engine;
        if (format) params.format = format;
        if (device) params.device = device;
        body = { kind: "blender", project, ...(title.trim() ? { title: title.trim() } : {}), params } as NewGpuJobRequest;
      } else if (kind === "video") {
        body = { kind: "video", project, ...(title.trim() ? { title: title.trim() } : {}), params: { plan: cut.trim() } };
      } else {
        const params = {
          workflow: workflow.trim(),
          images: images.split("\n").map((s) => s.trim()).filter(Boolean),
          overrides: parseOverrides(overrides),
          output: cOutput.trim() || "ausgabe/{job}",
        };
        body = { kind: "comfy", project, ...(title.trim() ? { title: title.trim() } : {}), params } as NewGpuJobRequest;
      }
      const r = await api.gpuNewJob(body);
      toast(r.job.status === "freigegeben" ? t("Auftrag angelegt und automatisch freigegeben.") : t("Auftrag angelegt. Er wartet im GPU-Panel auf Freigabe."), "info");
      openPanel("gpu");
      close();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={close}>
      <form className="dialog card wide stack" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && close()}>
        <h2 className="row">
          <Cpu size={18} /> {t("Neuer GPU-Auftrag")}
        </h2>
        <div className="row wrap">
          <div className="segmented">
            <button type="button" className={kind === "blender" ? "on" : ""} onClick={() => setKind("blender")}>
              Blender
            </button>
            <button type="button" className={kind === "comfy" ? "on" : ""} onClick={() => setKind("comfy")}>
              ComfyUI
            </button>
            <button type="button" className={kind === "video" ? "on" : ""} onClick={() => setKind("video")}>
              {t("Videoschnitt")}
            </button>
          </div>
          <label className="grow">
            {t("Projekt")}
            <select value={project} onChange={(e) => setProject(e.target.value)} required>
              <option value="">{t("– bitte wählen –")}</option>
              {projects.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
        </div>
        <datalist id="gpu-blend">{byExt(/\.blend$/i).map((f) => <option key={f} value={f} />)}</datalist>
        <datalist id="gpu-py">{byExt(/\.py$/i).map((f) => <option key={f} value={f} />)}</datalist>
        <datalist id="gpu-json">{byExt(/\.json$/i).map((f) => <option key={f} value={f} />)}</datalist>
        <datalist id="gpu-img">{byExt(/\.(png|jpe?g|webp|bmp|tiff?)$/i).map((f) => <option key={f} value={f} />)}</datalist>

        {kind === "blender" ? (
          <>
            <label>
              {t("Szene (.blend, relativ zum Projekt)")}
              <input list="gpu-blend" value={blend} onChange={(e) => setBlend(e.target.value)} placeholder={t("blender/szene.blend")} required />
            </label>
            <div className="row wrap">
              <label className="switch">
                <input type="radio" checked={mode === "frame"} onChange={() => setMode("frame")} />
                <span>{t("Einzelbild")}</span>
              </label>
              {mode === "frame" && <input type="number" min={0} value={frame} onChange={(e) => setFrame(e.target.value)} style={{ width: "6em" }} title={t("Bildnummer")} />}
              <label className="switch">
                <input type="radio" checked={mode === "anim"} onChange={() => setMode("anim")} />
                <span>{t("Animation")}</span>
              </label>
              {mode === "anim" && (
                <>
                  <input type="number" min={0} value={start} onChange={(e) => setStart(e.target.value)} placeholder={t("von")} style={{ width: "6em" }} title={t("leer = Anfang der Szene")} />
                  <input type="number" min={0} value={end} onChange={(e) => setEnd(e.target.value)} placeholder={t("bis")} style={{ width: "6em" }} title={t("leer = Ende der Szene")} />
                </>
              )}
            </div>
            <label>
              {t("Ausgabe ({job} = Auftrags-ID, #### = Bildnummer)")}
              <input value={bOutput} onChange={(e) => setBOutput(e.target.value)} />
            </label>
            <div className="row wrap">
              <label>
                Engine
                <select value={engine} onChange={(e) => setEngine(e.target.value)}>
                  <option value="">{t("wie in der Datei")}</option>
                  <option value="CYCLES">Cycles</option>
                  <option value="BLENDER_EEVEE">EEVEE</option>
                  <option value="BLENDER_WORKBENCH">Workbench</option>
                </select>
              </label>
              <label>
                {t("Format")}
                <select value={format} onChange={(e) => setFormat(e.target.value)}>
                  <option value="">{t("wie in der Datei")}</option>
                  {BLENDER_FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Gerät (Cycles)")}
                <select value={device} onChange={(e) => setDevice(e.target.value)}>
                  <option value="">{t("Einstellung in AgentDeck")}</option>
                  {BLENDER_DEVICES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              {t("Python-Skript (optional, läuft vor dem Rendern)")}
              <input list="gpu-py" value={script} onChange={(e) => setScript(e.target.value)} placeholder={t("skripte/vorbereiten.py")} />
            </label>
          </>
        ) : kind === "video" ? (
          <>
            <label>
              {t("Schnittplan (.json, relativ zum Projekt)")}
              <input list="gpu-json" value={cut} onChange={(e) => setCut(e.target.value)} placeholder={t("video/schnittplan.json")} required />
            </label>
            <p className="muted tiny">{t("Der Plan enthält nur feste Schritte (Foto mit Kamerafahrt, Überblendungen, Verkleinern). Das Format steht im Handbuch unter „GPU-Aufträge“.")}</p>
          </>
        ) : (
          <>
            <label>
              {t("Workflow im API-Format (.json, relativ zum Projekt)")}
              <input list="gpu-json" value={workflow} onChange={(e) => setWorkflow(e.target.value)} placeholder={t("workflows/bild.json")} required />
            </label>
            <label>
              {t("Eingabebilder (eine Datei je Zeile; im Workflow muss ihr Dateiname stehen)")}
              <textarea rows={2} value={images} onChange={(e) => setImages(e.target.value)} placeholder={t("eingabe/foto.png")} />
            </label>
            <label>
              {t("Überschreibungen (je Zeile Knoten.Eingang=Wert, Knoten = ID oder Titel)")}
              <textarea rows={3} className="mono" value={overrides} onChange={(e) => setOverrides(e.target.value)} placeholder={t("3.seed=42\n6.text=ein Leuchtturm bei Sonnenuntergang")} />
            </label>
            <label>
              {t("Ausgabe-Ordner ({job} = Auftrags-ID)")}
              <input value={cOutput} onChange={(e) => setCOutput(e.target.value)} />
            </label>
          </>
        )}
        <label>
          {t("Titel (optional)")}
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </label>
        <p className="muted tiny">{t("Der Auftrag wartet im GPU-Panel auf deine Freigabe; dort siehst du vorher die genaue Befehlszeile bzw. den Workflow.")}</p>
        <div className="row end">
          <button type="button" className="ghost" onClick={close}>
            {t("Abbrechen")}
          </button>
          <button type="submit" disabled={busy || !project}>
            {busy ? t("Lege an …") : t("Anlegen")}
          </button>
        </div>
      </form>
    </div>
  );
}
