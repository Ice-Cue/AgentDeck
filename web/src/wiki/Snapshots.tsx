// Reiter „Sicherungen“ im Wiki-Panel und Abschnitt in den Einstellungen (Projekte & Wiki): Schnappschüsse des ganzen Wikis anlegen, vergleichen, zurückholen, laden, löschen.
import { ChevronDown, ChevronRight, DatabaseBackup, Download, FileDown, RefreshCw, RotateCcw, Settings, Trash2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { WikiSnapshotChange, WikiSnapshotInfo, WikiSnapshotReason, WikiSnapshotState } from "../../../shared/src/wiki.ts";
import { fmtDateTime, t, tn } from "../../../shared/src/i18n.ts";
import { formatBytes } from "../files/fileApi.ts";
import { toast, useSetting } from "../state/store.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { Targets } from "./Targets.tsx";
import { wikiApi } from "./wikiApi.ts";

const REASON: Record<WikiSnapshotReason, string> = { auto: t("automatisch"), manuell: t("von Hand"), "vor-wiederherstellung": t("vor dem Wiederherstellen"), geholt: t("von anderem Ort geholt") };
const STATUS: Record<WikiSnapshotChange["status"], string> = { fehlt: t("fehlt heute"), geaendert: t("heute anders"), neu: t("seither neu") };
const SCHEDULE: Record<string, string> = { daily: t("Automatisch: täglich"), weekly: t("Automatisch: wöchentlich"), off: t("Automatisch: aus") };

type Changes = { files: WikiSnapshotChange[]; total: number } | "laden";

// onSettings: Knopf zu den Einstellungen (im Wiki-Panel; in den Einstellungen selbst stehen sie gleich darüber)
export function Snapshots({ onSettings }: { onSettings?: () => void } = {}) {
  const [state, setState] = useState<WikiSnapshotState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, Changes>>({});
  const watching = useRef<"backup" | "restore" | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await wikiApi.snapshots();
      setState(next);
      setError(null);
      // gerade fertig geworden: Ergebnis melden, Vergleiche sind überholt
      if (watching.current && !next.busy) {
        const what = watching.current;
        watching.current = null;
        setOpen({});
        if (next.error) toast(next.error, "error");
        else toast(what === "restore" ? t("Wiki wiederhergestellt.") : t("Wiki gesichert."), "ok");
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  const busy = state?.busy ?? null;
  const schedule = useSetting<string>("wiki.snapshots");
  const folder = useSetting<string>("wiki.snapshotDir");
  useEffect(() => {
    void load();
    const timer = setInterval(() => document.visibilityState === "visible" && void load(), busy ? 1500 : 30_000);
    return () => clearInterval(timer);
  }, [load, busy, schedule, folder]);

  const start = async (what: "backup" | "restore", fn: () => Promise<unknown>) => {
    try {
      await fn();
      watching.current = what;
      setState((s) => (s ? { ...s, busy: what } : s));
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };
  const compare = async (id: string) => {
    setOpen((o) => ({ ...o, [id]: "laden" }));
    try {
      const r = await wikiApi.snapshotChanges(id);
      setOpen((o) => ({ ...o, [id]: r }));
    } catch (err) {
      setOpen(({ [id]: _, ...rest }) => rest);
      toast((err as Error).message, "error");
    }
  };
  const toggle = (id: string) => (open[id] ? setOpen(({ [id]: _, ...rest }) => rest) : void compare(id));

  const restoreFile = async (s: WikiSnapshotInfo, c: WikiSnapshotChange) => {
    const ok = await confirmDialog({
      title: t("„{datei}“ zurückholen?", { datei: c.path }),
      text: t("Die Datei bekommt den Stand vom {zeit}. Der heutige Stand bleibt im Verlauf des Wikis erhalten.", { zeit: fmtDateTime(s.createdAt) }),
      confirmLabel: t("Zurückholen"),
    });
    if (!ok) return;
    try {
      await wikiApi.snapshotRestore(s.id, c.path);
      toast(t("„{datei}“ zurückgeholt.", { datei: c.path }), "ok");
      await compare(s.id);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };
  const restoreAll = async (s: WikiSnapshotInfo) => {
    const ok = await confirmDialog({
      title: t("Ganzes Wiki auf den Stand vom {zeit} zurücksetzen?", { zeit: fmtDateTime(s.createdAt) }),
      text: t("Seither neue Dateien verschwinden, geänderte und gelöschte kommen zurück. Vorher sichert AgentDeck den heutigen Stand, du kannst also wieder zurück. Der git-Verlauf bleibt erhalten."),
      confirmLabel: t("Wiki zurücksetzen"),
      danger: true,
    });
    if (ok) await start("restore", () => wikiApi.snapshotRestore(s.id));
  };
  const remove = async (s: WikiSnapshotInfo) => {
    const ok = await confirmDialog({ title: t("Sicherung vom {zeit} löschen?", { zeit: fmtDateTime(s.createdAt) }), text: t("Andere Sicherungen bleiben vollständig."), confirmLabel: t("Löschen"), danger: true });
    if (!ok) return;
    try {
      await wikiApi.snapshotDelete(s.id);
    } catch (err) {
      toast((err as Error).message, "error");
    }
    await load();
  };

  if (error) return <p className="error">{error}</p>;
  if (!state) return <p className="muted">{t("Lade …")}</p>;
  return (
    <>
      <div className="row wrap">
        <button disabled={busy !== null} onClick={() => void start("backup", wikiApi.snapshotCreate)}>
          <DatabaseBackup size={15} /> {t("Jetzt sichern")}
        </button>
        <span className="muted small grow">
          {SCHEDULE[state.schedule] ?? state.schedule}
          {state.lastCheck !== null && ` · ${t("zuletzt geprüft {zeit}", { zeit: fmtDateTime(state.lastCheck) })}`}
        </span>
        {onSettings && (
          <button className="icon-btn" title={t("Häufigkeit, Anzahl und Ordner einstellen")} onClick={onSettings}>
            <Settings size={15} />
          </button>
        )}
        <button className="icon-btn" title={t("Neu laden")} onClick={() => void load()}>
          <RefreshCw size={15} />
        </button>
      </div>
      {busy && <p className="notice">{busy === "restore" ? t("Wiki wird wiederhergestellt …") : t("Wiki wird gesichert …")}</p>}
      {state.error && !busy && <p className="notice warn">{t("Letzte Sicherung fehlgeschlagen: {fehler}", { fehler: state.error })}</p>}
      {state.snapshots.length === 0 && !busy && <p className="muted">{t("Noch keine Sicherung.")}</p>}
      {state.usage && state.snapshots.length > 0 && (
        <p className="muted small">
          {t("Alle Sicherungen zusammen belegen {groesse}. Gleiche Dateien liegen nur einmal auf der Platte und werden erst frei, wenn die letzte Sicherung mit ihnen gelöscht ist.", { groesse: formatBytes(state.usage.total) })}
        </p>
      )}
      <ul className="plain-list">
        {state.snapshots.map((s) => {
          const c = open[s.id];
          return (
            <li key={s.id}>
              <div className="row">
                <button className="link-btn" title={t("Unterschiede zum heutigen Wiki zeigen")} onClick={() => toggle(s.id)}>
                  {c ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {fmtDateTime(s.createdAt)}
                </button>
                <span className={`badge ${s.reason === "auto" ? "muted" : ""}`}>{REASON[s.reason]}</span>
                <span className="grow" />
                <a className="icon-btn" title={t("Ganze Sicherung herunterladen (.tar.gz)")} href={wikiApi.snapshotUrl(s.id)} download={`wiki-${s.id}.tar.gz`}>
                  <Download size={15} />
                </a>
                <button className="icon-btn" title={t("Ganzes Wiki auf diesen Stand zurücksetzen …")} disabled={busy !== null} onClick={() => void restoreAll(s)}>
                  <RotateCcw size={15} />
                </button>
                <button className="icon-btn danger-text" title={t("Sicherung löschen")} disabled={busy !== null} onClick={() => void remove(s)}>
                  <Trash2 size={15} />
                </button>
              </div>
              <div className="muted tiny">
                {tn(s.files, "1 Datei", "{n} Dateien")} · {t("{groesse} Inhalt", { groesse: formatBytes(s.bytes) })}
                {state.usage?.own[s.id] !== undefined && ` · ${t("Löschen gibt {frei} frei", { frei: formatBytes(state.usage.own[s.id]!) })}`}
              </div>
              {c === "laden" && <div className="muted tiny">{t("Vergleiche …")}</div>}
              {c && c !== "laden" && (
                <ul className="plain-list indent">
                  {c.files.length === 0 && <li className="muted small">{t("Das Wiki ist heute auf demselben Stand.")}</li>}
                  {c.files.map((f) => (
                    <li key={f.path} className="row">
                      <span className="small ellipsis grow" title={f.path}>
                        {f.path} <span className="muted tiny">{STATUS[f.status]}</span>
                      </span>
                      {f.status !== "neu" && (
                        <>
                          <a className="icon-btn" title={t("Alten Stand dieser Datei herunterladen")} href={wikiApi.snapshotUrl(s.id, f.path)} download={f.path.split("/").pop()}>
                            <FileDown size={14} />
                          </a>
                          <button className="icon-btn" title={t("Diese Datei zurückholen …")} disabled={busy !== null} onClick={() => void restoreFile(s, f)}>
                            <Undo2 size={14} />
                          </button>
                        </>
                      )}
                    </li>
                  ))}
                  {c.total > c.files.length && <li className="muted tiny">{t("… und {n} weitere", { n: c.total - c.files.length })}</li>}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <p className="muted tiny">{t("Ordner: {ordner}", { ordner: state.dir })}</p>
      <Targets onFetched={() => void load()} />
    </>
  );
}
