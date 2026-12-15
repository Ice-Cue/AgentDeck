// Metadaten eines PNG (ComfyUI: prompt/workflow, A1111: parameters) lesbar anzeigen.
import { useEffect, useState } from "react";
import { t } from "../../../shared/src/i18n.ts";
import { copyText } from "../files/fileActions.ts";
import { type FileRef, filesApi, refKey } from "../files/fileApi.ts";

interface Summary {
  seed?: string;
  steps?: string;
  cfg?: string;
  sampler?: string;
  model?: string;
  positive: string[];
  negative: string[];
}

// ComfyUI-Prompt (API-Format): Knoten nach Typ auswerten
function summarizeComfy(json: string): Summary | null {
  let nodes: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>;
  try {
    nodes = JSON.parse(json) as typeof nodes;
  } catch {
    return null;
  }
  const s: Summary = { positive: [], negative: [] };
  const textOf = (ref: unknown): string | null => {
    if (!Array.isArray(ref)) return null;
    const n = nodes[String(ref[0])];
    const txt = n?.inputs?.text ?? n?.inputs?.text_g ?? n?.inputs?.prompt;
    return typeof txt === "string" ? txt : null;
  };
  for (const n of Object.values(nodes)) {
    const i = n.inputs ?? {};
    const type = n.class_type ?? "";
    if (/KSampler|SamplerCustom/i.test(type)) {
      const seed = i.seed ?? i.noise_seed;
      if (seed !== undefined && !Array.isArray(seed)) s.seed = String(seed);
      if (i.steps !== undefined && !Array.isArray(i.steps)) s.steps = String(i.steps);
      if (i.cfg !== undefined && !Array.isArray(i.cfg)) s.cfg = String(i.cfg);
      if (typeof i.sampler_name === "string") s.sampler = `${i.sampler_name}${typeof i.scheduler === "string" ? ` / ${i.scheduler}` : ""}`;
      const pos = textOf(i.positive);
      const neg = textOf(i.negative);
      if (pos) s.positive.push(pos);
      if (neg) s.negative.push(neg);
    }
    if (/CheckpointLoader|UNETLoader/i.test(type)) {
      const m = i.ckpt_name ?? i.unet_name;
      if (typeof m === "string") s.model = m;
    }
  }
  if (!s.positive.length) {
    for (const n of Object.values(nodes)) {
      if (/CLIPTextEncode/i.test(n.class_type ?? "") && typeof n.inputs?.text === "string") s.positive.push(n.inputs.text);
    }
  }
  return s;
}

export function PngMetaView({ fileRef }: { fileRef: FileRef }) {
  const [meta, setMeta] = useState<{ width: number; height: number; text: Record<string, string> } | null | undefined>(undefined);
  const key = refKey(fileRef);
  useEffect(() => {
    setMeta(undefined);
    filesApi.pngmeta(fileRef).then(
      (r) => setMeta(r.meta),
      () => setMeta(null),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (meta === undefined) return <p className="muted small">{t("Lese Metadaten …")}</p>;
  if (!meta) return null;
  const comfy = meta.text.prompt ? summarizeComfy(meta.text.prompt) : null;
  const a1111 = meta.text.parameters;
  const rows: [string, string | undefined][] = comfy
    ? [
        ["Seed", comfy.seed],
        [t("Schritte"), comfy.steps],
        ["CFG", comfy.cfg],
        ["Sampler", comfy.sampler],
        [t("Modell"), comfy.model],
      ]
    : [];
  return (
    <div className="png-meta small">
      <div className="muted">
        {meta.width} × {meta.height} px
      </div>
      {comfy && (
        <table className="frontmatter">
          <tbody>
            {rows
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <tr key={k}>
                  <th>{k}</th>
                  <td>{v}</td>
                </tr>
              ))}
            {comfy.positive.map((p, i) => (
              <tr key={`p${i}`}>
                <th>Prompt</th>
                <td className="prewrap">
                  {p}{" "}
                  <button className="link-btn tiny" onClick={() => void copyText(p, "Prompt")}>
                    {t("kopieren")}
                  </button>
                </td>
              </tr>
            ))}
            {comfy.negative.map((p, i) => (
              <tr key={`n${i}`}>
                <th>{t("Negativ")}</th>
                <td className="prewrap">{p}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {a1111 && <pre className="prewrap">{a1111}</pre>}
      {Object.keys(meta.text).length > 0 && (
        <details>
          <summary className="muted">{t("Alle Textfelder ({felder})", { felder: Object.keys(meta.text).join(", ") })}</summary>
          {Object.entries(meta.text).map(([k, v]) => (
            <div key={k}>
              <strong>{k}</strong>
              <pre className="prewrap meta-raw">{v.length > 20000 ? `${v.slice(0, 20000)} …` : v}</pre>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
