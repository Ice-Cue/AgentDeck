// Hinweis unten rechts, sobald ein GPU-Auftrag auf Freigabe wartet: Prüfen, Freigeben,
// Ablehnen, „Alle dieser Sitzung freigeben“ oder Später. Abschaltbar (gpu.approvalPopup).
import { Check, Cpu, Eye, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { GPU_KIND_LABEL, type GpuJob } from "../../../shared/src/gpu.ts";
import { api } from "../api.ts";
import { toast, useSetting } from "../state/store.ts";
import { useTerminals } from "../terminal/useTerminals.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { lazyPart } from "../ui/lazyPart.tsx";
import { useGpu } from "./useGpu.ts";
import { t, tn } from "../../../shared/src/i18n.ts";

const ReviewDialog = lazyPart(() => import("./GpuPanel.tsx").then((m) => m.ReviewDialog));

const sessionOf = (job: GpuJob) => (job.source.startsWith("cli:") ? job.source.slice(4) : null);

export function ApprovalPopupHost() {
  const enabled = useSetting<boolean>("gpu.approvalPopup");
  const gpu = useGpu();
  const { terminals } = useTerminals();
  const [later, setLater] = useState<Set<string>>(new Set());
  const [review, setReview] = useState<GpuJob | null>(null);
  const [busy, setBusy] = useState(false);

  const waiting = (gpu.data?.jobs ?? []).filter((j) => j.status === "wartet-auf-freigabe").sort((a, b) => a.createdAt - b.createdAt);
  const job = waiting.find((j) => !later.has(j.id));
  if (review) return <ReviewDialog job={review} onClose={() => setReview(null)} />;
  if (!enabled || !job) return null;

  const sid = sessionOf(job);
  const session = sid ? terminals.find((term) => term.id === sid) : undefined;
  const sameSession = sid ? waiting.filter((j) => sessionOf(j) === sid).length : 0;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const allForSession = async () => {
    if (!sid) return;
    const ok = await confirmDialog({
      title: t("Alle Aufträge dieser Sitzung freigeben?"),
      text:
        sameSession > 1
          ? t("Alle GPU-Aufträge aus „{sitzung}“ laufen dann ohne Prüfung auf dem Windows-PC, auch künftige (jetzt wartend: {n}). Blender-Aufträge können Python-Skripte enthalten. Zurücknehmen geht im GPU-Panel.", { sitzung: session?.title ?? sid, n: sameSession })
          : t("Alle GPU-Aufträge aus „{sitzung}“ laufen dann ohne Prüfung auf dem Windows-PC, auch künftige. Blender-Aufträge können Python-Skripte enthalten. Zurücknehmen geht im GPU-Panel.", { sitzung: session?.title ?? sid }),
      confirmLabel: t("Alle freigeben"),
      danger: true,
    });
    if (!ok) return;
    await run(async () => {
      const r = await api.gpuSessionAuto(sid, true);
      toast(r.approved ? tn(r.approved, "Für diese Sitzung freigegeben (1 Auftrag sofort).", "Für diese Sitzung freigegeben ({n} Aufträge sofort).") : t("Für diese Sitzung freigegeben."), "info");
      await gpu.reload();
    });
  };

  return (
    <div className="approval-popup card" role="alertdialog" aria-label={t("GPU-Auftrag wartet auf Freigabe")}>
      <div className="row">
        <Cpu size={16} />
        <strong className="grow">{waiting.length > 1 ? t("Freigabe nötig ({n})", { n: waiting.length }) : t("Freigabe nötig")}</strong>
        <button className="icon-btn" title={t("Später (Anzeige oben blinkt weiter)")} onClick={() => setLater((s) => new Set(s).add(job.id))}>
          <X size={15} />
        </button>
      </div>
      <div className="small">
        <strong>{t(GPU_KIND_LABEL[job.kind])}</strong>: {job.title}
      </div>
      <div className="muted tiny">
        {job.project ? t("Projekt {name}", { name: job.project }) : t("ohne Projekt")}
        {" · "}
        {session ? t("aus „{sitzung}“", { sitzung: session.title }) : sid ? t("aus einer KI-Sitzung") : t("aus der Oberfläche")}
      </div>
      <div className="row wrap approval-actions">
        <button className="ghost" disabled={busy} onClick={() => setReview(job)}>
          <Eye size={15} /> {t("Prüfen")}
        </button>
        <button className="ghost" disabled={busy} onClick={() => void run(() => api.gpuJobAction(job.id, "reject"))}>
          <X size={15} /> {t("Ablehnen")}
        </button>
        <button disabled={busy} onClick={() => void run(() => api.gpuJobAction(job.id, "approve"))}>
          <Check size={15} /> {t("Freigeben")}
        </button>
      </div>
      {sid && (
        <button className="link-btn small" disabled={busy} onClick={() => void allForSession()}>
          <ShieldCheck size={14} /> {t("Alle Aufträge dieser Sitzung freigeben")}
        </button>
      )}
    </div>
  );
}
