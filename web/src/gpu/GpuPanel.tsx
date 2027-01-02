// Panel "gpu": GPU-Worker (Status, Token, Einrichtung) und die gemeinsame Warteschlange
// für Blender, ComfyUI und Videoschnitt. Neue Aufträge warten auf Freigabe; vor dem Freigeben sieht man
// Parameter und Inhalte (Skript als Python, Workflow als JSON).
import { ArrowDown, ArrowUp, Ban, Check, ChevronDown, ChevronRight, Cpu, Download, Eye, Images, KeyRound, Plus, Power, PowerOff, RefreshCw, Trash2, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GPU_KIND_LABEL, GPU_STATUS_LABEL, type GpuJob, type GpuJobInputsResponse, type GpuJobStatus, type GpuStateResponse } from "../../../shared/src/gpu.ts";
import { api } from "../api.ts";
import { highlightElement } from "../preview/highlight.ts";
import { toast } from "../state/store.ts";
import { confirmDialog, promptDialog } from "../ui/dialogs.tsx";
import { openGallery, openInPreview } from "../files/open.ts";
import type { BlenderGpu, ComfyModels } from "../../../shared/src/gpu.ts";
import { newGpuJob } from "./NewGpuJob.tsx";
import { useGpu } from "./useGpu.ts";
import { useTerminals } from "../terminal/useTerminals.ts";
import { fmtDateTime, fmtNum, lang, t, tn } from "../../../shared/src/i18n.ts";
import { rich } from "../ui/rich.tsx";

const fmt = (ms: number | null) => (ms ? fmtDateTime(ms, { dateStyle: "short", timeStyle: "medium" }) : "–");

// Übersetzten Satz mit {platzhaltern} in JSX-Teile zerlegen (für Code, Hervorhebungen und Links mitten im Satz)
function dur(a: number | null, b: number | null): string {
  if (!a) return "";
  const s = Math.max(0, Math.round(((b ?? Date.now()) - a) / 1000));
  return s < 120 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

const STATUS_CLASS: Record<GpuJobStatus, string> = {
  "wartet-auf-freigabe": "warn",
  freigegeben: "",
  laeuft: "ok",
  fertig: "ok",
  fehler: "warn",
  abgebrochen: "muted",
  abgelehnt: "muted",
};


// Farbiger Code-Block (Shiki); Text wird zuerst unformatiert gesetzt
function Code({ text, lang }: { text: string; lang: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.textContent = text;
    void highlightElement(ref.current, lang);
  }, [text, lang]);
  return (
    <pre className="gpu-code">
      <code ref={ref} />
    </pre>
  );
}

const run = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
  } catch (err) {
    toast((err as Error).message, "error");
  }
};


// Karten mit ihren Verfahren zusammenfassen: „NVIDIA GeForce RTX 5080 (OPTIX, CUDA)“
function gpuList(gpus: BlenderGpu[]): string {
  const byName = new Map<string, string[]>();
  for (const g of gpus) byName.set(g.name, [...(byName.get(g.name) ?? []), g.type]);
  return [...byName].map(([name, types]) => `${name} (${types.join(", ")})`).join(" · ");
}
export function GpuPanel() {
  const { data, error, reload } = useGpu();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [review, setReview] = useState<GpuJob | null>(null);
  const [setup, setSetup] = useState(false);
  const [newToken, setNewToken] = useState<{ name: string; token: string } | null>(null);
  const [, tick] = useState(0);

  // Laufzeiten und „zuletzt gesehen“ sekündlich auffrischen, solange etwas läuft
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const action = (job: GpuJob, a: "approve" | "reject" | "cancel" | "up" | "down") =>
    run(async () => {
      if (a === "cancel" && job.status === "laeuft") {
        const ok = await confirmDialog({ title: t("Laufenden Auftrag abbrechen?"), text: t("Der Worker beendet Blender bzw. ffmpeg oder unterbricht ComfyUI beim nächsten Herzschlag."), confirmLabel: t("Abbrechen anfordern"), danger: true });
        if (!ok) return;
      }
      await api.gpuJobAction(job.id, a);
    });

  const ping = () =>
    run(async () => {
      await api.gpuNewJob({ kind: "ping", params: {} });
      toast(t("Testauftrag angelegt. Er wartet auf Freigabe."), "info");
    });

  const createToken = () =>
    run(async () => {
      const name = await promptDialog({ title: t("Neues Worker-Token"), label: t("Name (z. B. der PC)"), defaultValue: "Windows-PC", maxLength: 80, confirmLabel: t("Erzeugen") });
      if (!name) return;
      const r = await api.gpuNewToken(name.trim());
      setNewToken({ name: name.trim(), token: r.token });
      setSetup(true);
    });

  const revoke = (id: string, name: string) =>
    run(async () => {
      const ok = await confirmDialog({ title: t("Token „{name}“ widerrufen?", { name }), text: t("Ein Worker mit diesem Token wird sofort abgewiesen. Das lässt sich nicht rückgängig machen."), confirmLabel: t("Widerrufen"), danger: true });
      if (ok) await api.gpuRevokeToken(id);
    });

  if (!data) return <div className="panel-scroll">{error ? <p className="error">{error}</p> : <p className="muted">{t("Lade …")}</p>}</div>;
  const w = data.worker;
  const activeTokens = data.tokens.filter((tok) => tok.revokedAt === null);
  // Einzeiler für PowerShell (5.1 und 7) mit der Adresse, unter der AgentDeck gerade geöffnet ist
  const origin = window.location.origin;
  // Den Worker gibt es nur auf Deutsch und Englisch: jede andere Sprache von AgentDeck → Englisch
  const workerLang = lang() === "de" ? "de" : "en";
  const installCmd = `[Net.ServicePointManager]::SecurityProtocol='Tls12'; $f="$env:TEMP\\AgentDeck-Worker.ps1"; Invoke-WebRequest -UseBasicParsing -Uri '${origin}/api/worker/script' -OutFile $f; powershell -NoProfile -ExecutionPolicy Bypass -File $f -Install -Url '${origin}' -Lang ${workerLang}`;
  const uninstallCmd = `powershell -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\\AgentDeck-Worker\\AgentDeck-Worker.ps1" -Uninstall`;
  const finished = data.jobs.filter((j) => !["wartet-auf-freigabe", "freigegeben", "laeuft"].includes(j.status));
  const approved = data.jobs.filter((j) => j.status === "freigegeben");

  return (
    <div className="panel-scroll stack">
      {/* ---------- Worker ---------- */}
      <div className="card stack gpu-worker">
        <div className="row wrap">
          <Cpu size={18} />
          <strong>GPU-Worker</strong>
          <span className={`badge ${w.online ? "ok" : "warn"}`}>{w.online ? t("online") : t("offline")}</span>
          {w.hostname && <span className="muted small">{w.hostname}</span>}
          <span className="spacer" />
          <button className="icon-btn" title={t("Neu laden")} onClick={() => void reload()}>
            <RefreshCw size={15} />
          </button>
        </div>
        {w.lastSeen ? (
          <div className="small gpu-facts">
            <span>{w.ip ? t("Zuletzt gemeldet: {zeit} von {ip}", { zeit: fmt(w.lastSeen), ip: w.ip }) : t("Zuletzt gemeldet: {zeit}", { zeit: fmt(w.lastSeen) })}</span>
            <span>Blender: {w.blenderVersion ?? t("nicht gefunden")}</span>
            {w.blenderDevices && (
              <span>
                {t("Grafikkarten für Blender: {liste}", {
                  liste: w.blenderDevices.length ? gpuList(w.blenderDevices) : t("keine (rendert auf der CPU)"),
                })}
              </span>
            )}
            <span title={w.comfyInfo ?? ""}>ComfyUI: {w.comfyReachable === null ? t("unbekannt") : w.comfyReachable ? t("erreichbar") : w.comfyAutostart ? t("aus, startet bei Bedarf") : t("nicht erreichbar")}{w.comfyInfo && (w.comfyReachable || !w.comfyAutostart) ? ` (${w.comfyInfo})` : ""}</span>
            <span>ffmpeg: {w.ffmpegVersion ?? t("nicht eingerichtet")}</span>
            <span>Token: {w.tokenName ?? "–"}{w.workerVersion ? ` · Worker ${w.workerVersion}` : ""}</span>
          </div>
        ) : (
          <p className="muted small">{t("Es hat sich noch kein Worker gemeldet. Einrichtung unten unter „Worker einrichten“.")}</p>
        )}
        <PowerControls data={data} />
        {data.hint && <p className="notice warn small">{data.hint}</p>}
        {data.sessionAuto.length > 0 && <SessionAutoList ids={data.sessionAuto} onChange={() => void reload()} />}
      </div>

      {/* ---------- Warteschlange ---------- */}
      <div className="row wrap">
        <strong className="grow">{t("Warteschlange")}</strong>
        <button className="small" onClick={() => newGpuJob({ kind: "blender" })} title={t("Auftrag für Blender, ComfyUI oder Videoschnitt anlegen")}>
          <Plus size={14} /> {t("Neuer Auftrag")}
        </button>
        <button className="ghost small" onClick={() => void ping()} title={t("Legt einen Auftrag an, der nur den Worker prüft (Blender-Version, ComfyUI erreichbar)")}>
          <Zap size={14} /> {t("Testauftrag")}
        </button>
        {finished.length > 0 && (
          <button className="ghost small" onClick={() => void run(() => api.gpuClearFinished())} title={t("Alle beendeten Aufträge aus der Liste entfernen")}>
            <Trash2 size={14} /> {t("Beendete entfernen")}
          </button>
        )}
      </div>
      {data.jobs.length === 0 && (
        <p className="muted small">
          {rich(t("Keine Aufträge. Anlegen über „Neuer Auftrag“, das Kontextmenü im Explorer (.blend- und Workflow-Dateien) oder in KI-Sitzungen mit {blender}, {comfy} und {video}."), {
            blender: <code>deck-blender</code>,
            comfy: <code>deck-comfy</code>,
            video: <code>deck-video</code>,
          })}
        </p>
      )}

      <table className="table gpu-jobs">
        <tbody>
          {data.jobs.map((j) => {
            const isOpen = open.has(j.id);
            const idx = approved.findIndex((a) => a.id === j.id);
            return (
              <tr key={j.id}>
                <td>
                  <button className="link-btn" onClick={() => toggle(j.id)} title={t("Details")}>
                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <strong>{j.title}</strong>
                  </button>{" "}
                  <span className="badge">{t(GPU_KIND_LABEL[j.kind])}</span>
                  <span className={`badge ${STATUS_CLASS[j.status]}`}>
                    {t(GPU_STATUS_LABEL[j.status])}
                    {j.status === "laeuft" ? ` · ${dur(j.startedAt, null)}` : ""}
                  </span>
                  {j.cancelRequested && j.status === "laeuft" && <span className="badge warn">{t("Abbruch angefordert")}</span>}
                  {j.approvedBy === "auto" && <span className="badge warn" title={t("Automatisch freigegeben (Projekt-Einstellung)")}>{t("auto")}</span>}
                  <div className="muted tiny">
                    {j.project ? t("Projekt {name}", { name: j.project }) + " · " : ""}
                    {t("angelegt {zeit}", { zeit: fmt(j.createdAt) })}
                    {j.finishedAt ? " · " + t("beendet {zeit} ({dauer})", { zeit: fmt(j.finishedAt), dauer: dur(j.startedAt ?? j.createdAt, j.finishedAt) }) : ""}
                  </div>
                  {j.error && <div className="error small">{j.error}</div>}
                  {isOpen && <JobDetails job={j} />}
                </td>
                <td className="actions">
                  {j.status === "wartet-auf-freigabe" && (
                    <>
                      <button className="small" title={t("Parameter und Inhalte ansehen, dann freigeben")} onClick={() => setReview(j)}>
                        <Eye size={14} /> {t("Prüfen")}
                      </button>
                      <button className="icon-btn" title={t("Ablehnen")} onClick={() => void action(j, "reject")}>
                        <X size={15} />
                      </button>
                    </>
                  )}
                  {j.status === "freigegeben" && (
                    <>
                      <button className="icon-btn" title={t("Nach oben")} disabled={idx <= 0} onClick={() => void action(j, "up")}>
                        <ArrowUp size={15} />
                      </button>
                      <button className="icon-btn" title={t("Nach unten")} disabled={idx < 0 || idx >= approved.length - 1} onClick={() => void action(j, "down")}>
                        <ArrowDown size={15} />
                      </button>
                    </>
                  )}
                  {(j.status === "freigegeben" || (j.status === "laeuft" && !j.cancelRequested)) && (
                    <button className="icon-btn" title={t("Abbrechen")} onClick={() => void action(j, "cancel")}>
                      <Ban size={15} />
                    </button>
                  )}
                  {!["wartet-auf-freigabe", "freigegeben", "laeuft"].includes(j.status) && (
                    <button className="icon-btn" title={t("Aus der Liste entfernen")} onClick={() => void run(() => api.gpuRemoveJob(j.id))}>
                      <Trash2 size={15} />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <ModelsSection comfyReachable={w.online && w.comfyReachable === true} />

      {/* ---------- Einrichtung ---------- */}
      <button className="ghost small" onClick={() => setSetup((v) => !v)}>
        {setup ? "▾" : "▸"} {t("Worker einrichten · Token ({n})", { n: activeTokens.length })}
      </button>
      {setup && (
        <div className="card stack small">
          {newToken && (
            <div className="notice warn stack">
              <strong>{t("Token „{name}“ – wird nur jetzt angezeigt:", { name: newToken.name })}</strong>
              <input className="mono" readOnly value={newToken.token} onFocus={(e) => e.currentTarget.select()} />
              <div className="row">
                <button
                  className="small"
                  onClick={() =>
                    void navigator.clipboard?.writeText(newToken.token).then(
                      () => toast(t("Token kopiert."), "info"),
                      () => toast(t("Kopieren nicht möglich – bitte markieren und kopieren."), "warn"),
                    )
                  }
                >
                  {t("Kopieren")}
                </button>
                <button className="ghost small" onClick={() => setNewToken(null)}>
                  {t("Ausblenden")}
                </button>
              </div>
              <span className="muted tiny">{t("AgentDeck speichert nur eine Prüfsumme. Ist das Token weg, einfach ein neues erzeugen und das alte widerrufen.")}</span>
            </div>
          )}
          <ol className="gpu-steps">
            <li>
              {t("Token erzeugen:")}{" "}
              <button className="small" onClick={() => void createToken()}>
                <KeyRound size={14} /> {t("Neues Token")}
              </button>
            </li>
            <li>
              {rich(t("Auf dem Windows-PC {powershell} öffnen (Windows-Taste, „powershell“ tippen, Enter; ohne Adminrechte) und diesen Befehl einfügen. Er lädt den Worker von {adresse} und startet die Einrichtung mit dieser Adresse:"), {
                powershell: <strong>PowerShell</strong>,
                adresse: <code>{origin}</code>,
              })}
              <CopyCommand text={installCmd} />
            </li>
            <li>
              {rich(t("Fragen mit Enter bestätigen (Vorschläge passen meist). Bei „Worker-Token“ das Token einfügen (Rechtsklick fügt ein, die Eingabe bleibt unsichtbar). Die Einrichtung legt alles in {ordner} an, testet die Verbindung und richtet den Start bei der Anmeldung sowie eine Startmenü-Verknüpfung ein. Der Worker zeigt ein kleines Fenster; Schließen blendet es aus, das Symbol bleibt unten rechts im Infobereich."), {
                ordner: <code>%LOCALAPPDATA%\AgentDeck-Worker</code>,
              })}
            </li>
            <li>
              {t("Entfernen:")}
              <CopyCommand text={uninstallCmd} />
            </li>
            <li className="muted">
              {rich(t("Ohne Befehl: Datei {datei} laden und in PowerShell {befehl} ausführen."), {
                datei: (
                  <a className="gpu-dl" href="/api/gpu/worker-files/AgentDeck-Worker.ps1" download="AgentDeck-Worker.ps1">
                    <Download size={13} /> AgentDeck-Worker.ps1
                  </a>
                ),
                befehl: <code>{t("powershell -ExecutionPolicy Bypass -File <Pfad>\\AgentDeck-Worker.ps1 -Install")}</code>,
              })}
            </li>
          </ol>
          <table className="table">
            <tbody>
              {data.tokens.map((tok) => (
                <tr key={tok.id} className={tok.revokedAt ? "muted" : ""}>
                  <td>
                    <KeyRound size={13} /> {tok.name}
                    <div className="tiny muted">
                      {t("erzeugt {zeit} · zuletzt benutzt {benutzt}", { zeit: fmt(tok.createdAt), benutzt: fmt(tok.lastUsed) })}
                      {tok.revokedAt ? " · " + t("widerrufen {zeit}", { zeit: fmt(tok.revokedAt) }) : ""}
                    </div>
                  </td>
                  <td className="actions">
                    {tok.revokedAt ? (
                      <button className="icon-btn" title={t("Widerrufenes Token löschen")} onClick={() => void run(() => api.gpuDeleteToken(tok.id))}>
                        <Trash2 size={15} />
                      </button>
                    ) : (
                      <button className="small" onClick={() => void revoke(tok.id, tok.name)}>
                        {t("Widerrufen")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {review && <ReviewDialog job={review} onClose={() => setReview(null)} />}
    </div>
  );
}

// PC des Workers ein- und ausschalten
function PowerControls({ data }: { data: GpuStateResponse }) {
  const { power: p, worker: w } = data;
  const [busy, setBusy] = useState(false);
  const act = async (action: "wake" | "shutdown" | "cancel") => {
    setBusy(true);
    await run(async () => {
      if (action === "shutdown") {
        const running = data.jobs.some((j) => j.status === "laeuft");
        const ok = await confirmDialog({
          title: t("PC „{name}“ herunterfahren?", { name: w.hostname ?? "PC" }),
          text:
            (running ? t("Der laufende Auftrag wird vorher fertig gerechnet.") + " " : "") +
            t("Windows warnt {s} Sekunden vorher und schließt dann alle Programme. Ungespeichertes geht verloren.", { s: p.delaySeconds }),
          confirmLabel: t("Herunterfahren"),
          danger: true,
        });
        if (!ok) return;
      }
      await api.gpuPower(action);
      if (action === "wake") toast(t("Startsignal gesendet."), "info");
    });
    setBusy(false);
  };
  const s = p.shutdown;
  const running = data.jobs.some((j) => j.status === "laeuft");
  const left = s?.endsAt ? Math.max(0, Math.ceil((s.endsAt - Date.now()) / 1000)) : 0;
  let status: string | null = null;
  if (s?.phase === "requested") status = running ? t("Fährt nach dem laufenden Auftrag herunter.") : t("Herunterfahren angefordert, wartet auf den Worker …");
  else if (s?.phase === "countdown") status = left ? t("Fährt in {s} s herunter.", { s: left }) : t("Fährt herunter …");
  else if (s?.phase === "aborting") status = t("Herunterfahren wird abgebrochen …");
  else if (!w.online && p.wakeSentAt) status = t("Startsignal gesendet {zeit}. Der Worker meldet sich erst nach der Anmeldung in Windows.", { zeit: fmt(p.wakeSentAt) });
  return (
    <>
      <div className="row wrap small">
        {!w.online && (
          <button
            className="small"
            disabled={busy || !p.mac}
            onClick={() => void act("wake")}
            title={p.mac ? t("Wake on LAN an {mac}", { mac: p.mac }) : t("MAC-Adresse unbekannt: unter Einstellungen → GPU-Aufträge eintragen")}
          >
            <Power size={14} /> {t("PC einschalten")}
          </button>
        )}
        {w.online && !s && (
          <button className="ghost small" disabled={busy || !p.canShutdown} onClick={() => void act("shutdown")} title={p.canShutdown ? "" : t("Braucht Worker 0.16: Einrichtungs-Einzeiler unten erneut ausführen")}>
            <PowerOff size={14} /> {t("PC herunterfahren")}
          </button>
        )}
        {s && s.phase !== "aborting" && (
          <button className="small" disabled={busy} onClick={() => void act("cancel")}>
            <X size={14} /> {t("Herunterfahren abbrechen")}
          </button>
        )}
        {status && <span className="muted">{status}</span>}
        {!status && p.mac && <span className="muted tiny mono">{p.mac}</span>}
      </div>
      {p.error && <p className="notice warn small">{p.error}</p>}
    </>
  );
}

function JobDetails({ job }: { job: GpuJob }) {
  return (
    <div className="stack gpu-details">
      <div className="tiny muted">
        {t("ID {id} · Quelle {quelle}", { id: job.id, quelle: job.source })}
        {job.approvedAt
          ? " · " + (job.approvedBy === "auto" ? t("freigegeben {zeit} (automatisch)", { zeit: fmt(job.approvedAt) }) : t("freigegeben {zeit} (von Hand)", { zeit: fmt(job.approvedAt) }))
          : ""}
      </div>
      <Code text={JSON.stringify(job.params, null, 2)} lang="json" />
      {job.checksums && Object.keys(job.checksums).length > 0 && (
        <div className="tiny mono">
          {Object.entries(job.checksums).map(([p, s]) => (
            <div key={p}>
              {s.slice(0, 16)}… {p}
            </div>
          ))}
        </div>
      )}
      <JobResults job={job} />
      {job.result && <Code text={JSON.stringify(job.result, null, 2)} lang="json" />}
      {job.log ? <pre className="gpu-log">{job.log}</pre> : <span className="tiny muted">{t("Noch kein Log.")}</span>}
    </div>
  );
}

// KI-Sitzungen, deren Aufträge ohne Prüfung freigegeben werden (zurücknehmbar)
function SessionAutoList({ ids, onChange }: { ids: string[]; onChange: () => void }) {
  const { terminals } = useTerminals();
  const visible = ids.filter((id) => terminals.some((term) => term.id === id && term.endedAt === null));
  if (!visible.length) return null;
  return (
    <div className="notice warn small stack">
      <span>{t("Ohne Prüfung freigegeben für diese KI-Sitzungen:")}</span>
      {visible.map((id) => (
        <span key={id} className="row">
          <span className="grow">{terminals.find((term) => term.id === id)?.title ?? id}</span>
          <button
            className="ghost"
            onClick={async () => {
              try {
                await api.gpuSessionAuto(id, false);
                toast(t("Zurückgenommen: Aufträge dieser Sitzung warten wieder auf Freigabe."), "info");
                onChange();
              } catch (err) {
                toast((err as Error).message, "error");
              }
            }}
          >
            {t("Zurücknehmen")}
          </button>
        </span>
      ))}
    </div>
  );
}

export function ReviewDialog({ job, onClose }: { job: GpuJob; onClose: () => void }) {
  const [inputs, setInputs] = useState<GpuJobInputsResponse | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.gpuJobInputs(job.id).then(setInputs, (err: Error) => toast(err.message, "error"));
  }, [job.id]);

  const act = async (a: "approve" | "reject") => {
    setBusy(true);
    try {
      await api.gpuJobAction(job.id, a, a === "approve" ? inputs?.checksums : undefined);
      toast(a === "approve" ? t("Freigegeben. Der Worker holt den Auftrag beim nächsten Abfragen.") : t("Abgelehnt."), "info");
      onClose();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="dialog card wide stack" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <h2 className="row">
          <Eye size={18} /> {t("{art}-Auftrag prüfen", { art: t(GPU_KIND_LABEL[job.kind]) })}
        </h2>
        <div className="small">
          <strong>{job.title}</strong>
          {job.project ? " · " + t("Projekt {name}", { name: job.project }) : ""} · {t("angelegt {zeit}", { zeit: fmt(job.createdAt) })} ({job.source})
        </div>
        {inputs?.warnings.map((w) => (
          <p key={w} className="notice warn small">
            {w}
          </p>
        ))}
        <strong className="small">{t("Parameter")}</strong>
        <Code text={JSON.stringify(job.params, null, 2)} lang="json" />
        {inputs?.command && (
          <>
            <strong className="small">{job.kind === "video" ? t("So startet der Worker ffmpeg, ein Aufruf je Schritt (Pfade relativ zum Projekt auf P:)") : t("So startet der Worker Blender (Pfade relativ zum Projekt auf P:)")}</strong>
            <Code text={inputs.command} lang="bash" />
          </>
        )}
        {inputs?.prompt && (
          <>
            <strong className="small">{t("Workflow, wie er an ComfyUI geht (mit Überschreibungen; @@AGENTDECK_IMAGE_n@@ = hochgeladenes Eingabebild)")}</strong>
            <Code text={inputs.prompt} lang="json" />
          </>
        )}
        {job.inputs.length > 0 && <strong className="small">{t("Eingaben (beim Freigeben werden ihre Prüfsummen gespeichert)")}</strong>}
        {!inputs && job.inputs.length > 0 && <p className="muted small">{t("Lade Inhalte …")}</p>}
        {inputs && inputs.files.length > 30 && (
          <details className="small">
            <summary>{t("{n} Binärdateien (Bilder, Videos)", { n: inputs.files.filter((f) => !f.lang).length })}</summary>
            <div className="tiny mono">{inputs.files.filter((f) => !f.lang).map((f) => <div key={f.path}>{f.path}</div>)}</div>
          </details>
        )}
        {inputs?.files.filter((f) => f.lang || inputs.files.length <= 30).map((f) => (
          <div key={f.path} className="stack">
            <span className="small mono">
              {f.path} <span className="muted">({fmtNum(f.size / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} KB)</span>
            </span>
            {f.text !== null ? <Code text={f.text} lang={f.lang} /> : <span className="muted tiny">{f.note}</span>}
          </div>
        ))}
        <div className="row end">
          <button className="ghost" onClick={onClose}>
            {t("Schließen")}
          </button>
          <button className="ghost" disabled={busy} onClick={() => void act("reject")}>
            <X size={15} /> {t("Ablehnen")}
          </button>
          <button disabled={busy || !inputs} onClick={() => void act("approve")} autoFocus>
            <Check size={15} /> {t("Freigeben")}
          </button>
        </div>
      </div>
    </div>
  );
}

// Befehl in einer Zeile mit „Kopieren“
function CopyCommand({ text }: { text: string }) {
  return (
    <div className="row gpu-cmd">
      <input className="mono grow" readOnly value={text} onFocus={(e) => e.currentTarget.select()} />
      <button
        className="small"
        onClick={() =>
          void navigator.clipboard?.writeText(text).then(
            () => toast(t("Befehl kopiert."), "info"),
            () => toast(t("Kopieren nicht möglich – bitte markieren und kopieren."), "warn"),
          )
        }
      >
        {t("Kopieren")}
      </button>
    </div>
  );
}

// Ergebnisse eines Auftrags: Dateien im Projekt, Galerie des Ausgabeordners
function JobResults({ job }: { job: GpuJob }) {
  const files = (job.result?.files as string[] | undefined) ?? [];
  const outDir = job.result?.outputDir as string | undefined;
  if (!job.project || (!files.length && !outDir)) return null;
  const ref = (rel: string) => ({ root: "projekte", path: `${job.project}/${rel}` });
  return (
    <div className="stack">
      <div className="row wrap">
        <strong className="small">{t("Ergebnisse ({n})", { n: files.length })}</strong>
        {outDir && (
          <button className="ghost small" onClick={() => openGallery(ref(outDir))} title={`${job.project}/${outDir}`}>
            <Images size={14} /> {t("In der Galerie öffnen")}
          </button>
        )}
      </div>
      <div className="tiny">
        {files.slice(0, 40).map((f) => (
          <button key={f} className="link-btn mono" onClick={() => openInPreview(ref(f))}>
            {f}
          </button>
        ))}
        {files.length > 40 && <span className="muted"> {t("… und {n} weitere", { n: files.length - 40 })}</span>}
      </div>
    </div>
  );
}

// Modelle, Sampler und Knotentypen, die der Worker zuletzt von ComfyUI gemeldet hat
function ModelsSection({ comfyReachable }: { comfyReachable: boolean }) {
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<ComfyModels | null>(null);
  const [requested, setRequested] = useState(false);
  const [filter, setFilter] = useState("");
  const load = () => api.gpuModels().then((r) => (setModels(r.models), setRequested(r.requested)), (err: Error) => toast(err.message, "error"));
  useEffect(() => {
    if (open) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const q = filter.trim().toLowerCase();
  return (
    <>
      <button className="ghost small" onClick={() => setOpen((v) => !v)}>
        {open ? "▾" : "▸"} {t("ComfyUI-Modelle")}{models ? " · " + t("Stand {zeit}", { zeit: fmt(models.reportedAt) }) : ""}
      </button>
      {open && (
        <div className="card stack small">
          <div className="row wrap">
            <input className="grow" placeholder={t("Filtern …")} value={filter} onChange={(e) => setFilter(e.target.value)} />
            <button
              className="ghost small"
              title={comfyReachable ? t("Neue Liste beim Worker anfordern") : t("ComfyUI ist gerade nicht erreichbar; die Liste kommt, sobald es läuft")}
              onClick={() =>
                void run(async () => {
                  await api.gpuModelsRefresh();
                  setRequested(true);
                  toast(t("Neue Liste angefordert; der Worker meldet sie mit dem nächsten Herzschlag."), "info");
                  window.setTimeout(() => void load(), 15000);
                })
              }
            >
              <RefreshCw size={14} /> {t("Neu einlesen")}
            </button>
          </div>
          {requested && <span className="muted tiny">{comfyReachable ? t("Neue Liste angefordert.") : t("Neue Liste angefordert (wartet, bis ComfyUI läuft).")}</span>}
          {!models && <p className="muted">{t("Noch keine Liste. ComfyUI auf dem PC starten; der Worker meldet sie dann.")}</p>}
          {models &&
            Object.entries(models.folders)
              .filter(([, list]) => list.length)
              .map(([folder, list]) => {
                const shown = q ? list.filter((m) => m.toLowerCase().includes(q)) : list;
                if (q && !shown.length) return null;
                return (
                  <details key={folder} open={!!q}>
                    <summary>
                      {folder} ({list.length})
                    </summary>
                    <div className="mono tiny gpu-models">{shown.map((m) => <div key={m}>{m}</div>)}</div>
                  </details>
                );
              })}
          {models && models.samplers.length > 0 && <div className="tiny">Sampler: {models.samplers.join(", ")}</div>}
          {models && models.schedulers.length > 0 && <div className="tiny">Scheduler: {models.schedulers.join(", ")}</div>}
          {models && <div className="tiny muted">{tn(models.nodes.length, "1 Knotentyp bekannt.", "{n} Knotentypen bekannt.")}</div>}
        </div>
      )}
    </>
  );
}
