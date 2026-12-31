// Dialog „Arbeitskopien“ eines Projekts: Stand je Kopie, übernehmen, Stand holen, entfernen. Aufruf: openWorktrees(name).
import { Bot, FileDiff, FolderTree, GitBranch, GitMerge, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { type WorktreeInfo, type WorktreeListResponse, WORKTREES_DIR } from "../../../shared/src/projects.ts";
import { fmtDateTime, t, tn } from "../../../shared/src/i18n.ts";
import { newAiSession } from "../ai/NewAiSession.tsx";
import { api } from "../api.ts";
import { openGitDiff, revealInExplorer } from "../files/open.ts";
import { openTerminalSession } from "../layout/workbench.ts";
import { toast } from "../state/store.ts";
import { sessionLabel, useTerminals } from "../terminal/useTerminals.ts";
import { choiceDialog, confirmDialog, promptDialog } from "../ui/dialogs.tsx";
import { PROJECTS_CHANGED } from "./ProjectInfo.tsx";

let current: string | null = null;
const listeners = new Set<() => void>();
function set(v: string | null) {
  current = v;
  for (const l of listeners) l();
}
export const openWorktrees = (project: string): void => set(project);

export function WorktreesHost() {
  const name = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  return name ? <WorktreesDialog key={name} project={name} onClose={() => set(null)} /> : null;
}

const fileList = (files: string[], total = files.length) => (
  <ul className="plain-list small">
    {files.slice(0, 15).map((f) => (
      <li key={f}>
        <code>{f}</code>
      </li>
    ))}
    {total > 15 && <li>{t("… und {n} weitere", { n: total - 15 })}</li>}
  </ul>
);

function WorktreesDialog({ project, onClose }: { project: string; onClose: () => void }) {
  const [data, setData] = useState<WorktreeListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { terminals } = useTerminals();

  const load = useCallback(
    () =>
      api.worktrees(project).then(
        (r) => {
          setData(r);
          setError(null);
        },
        (err: Error) => setError(err.message),
      ),
    [project],
  );
  useEffect(() => void load(), [load]);

  const run = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name);
    try {
      await fn();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(null);
      await load();
      window.dispatchEvent(new Event(PROJECTS_CHANGED));
    }
  };

  const update = (c: WorktreeInfo) =>
    run(c.name, async () => {
      const r = await api.updateWorktree(project, c.name);
      if (r.conflicts.length)
        await confirmDialog({
          title: t("Konflikte in der Arbeitskopie"),
          text: (
            <>
              <p>{t("Der Stand des Projektordners ist geholt, in diesen Dateien gibt es Konflikte. Sag der KI in dieser Arbeitskopie: „Löse die Merge-Konflikte und checke das Ergebnis ein.“ Danach geht das Übernehmen.")}</p>
              {fileList(r.conflicts)}
            </>
          ),
          confirmLabel: t("Verstanden"),
        });
      else toast(r.updated ? t("Neuen Stand in „{name}“ geholt.", { name: c.name }) : t("„{name}“ ist schon auf dem neuesten Stand.", { name: c.name }), "info");
    });

  const drop = async (c: WorktreeInfo, discard: boolean) => {
    await api.removeWorktree(project, c.name, discard);
    toast(t("Arbeitskopie „{name}“ entfernt.", { name: c.name }), "info");
  };

  const merge = (c: WorktreeInfo) =>
    run(c.name, async () => {
      let message: string | undefined;
      if (c.dirty) {
        const m = await promptDialog({
          title: t("Änderungen einchecken und übernehmen"),
          text: tn(c.dirty, "In der Arbeitskopie ist 1 Datei noch nicht eingecheckt. Sie wird mit dieser Nachricht eingecheckt.", "In der Arbeitskopie sind {n} Dateien noch nicht eingecheckt. Sie werden mit dieser Nachricht eingecheckt."),
          label: t("Commit-Nachricht"),
          defaultValue: c.name,
          confirmLabel: t("Einchecken und übernehmen"),
          maxLength: 500,
        });
        if (!m) return;
        message = m;
      }
      const r = await api.mergeWorktree(project, c.name, message);
      if (r.conflicts.length) {
        const pick = await choiceDialog({
          title: t("Konflikte: nichts übernommen"),
          text: (
            <>
              <p>{t("Diese Dateien wurden auch im Projektordner geändert. Dort bleibt alles, wie es ist. Hol zuerst den neuen Stand in die Arbeitskopie und lass die KI die Konflikte dort lösen.")}</p>
              {fileList(r.conflicts)}
            </>
          ),
          choices: [{ id: "update", label: t("Neuen Stand holen"), primary: true }],
        });
        if (pick === "update") void update(c);
        return;
      }
      toast(
        r.merged ? tn(r.commits, "1 Commit in „{branch}“ übernommen.", "{n} Commits in „{branch}“ übernommen.", { branch: r.target }) : t("„{name}“ enthält nichts Neues.", { name: c.name }),
        "info",
      );
      if (c.sessions) return;
      const ok = await confirmDialog({
        title: t("Arbeitskopie „{name}“ jetzt entfernen?", { name: c.name }),
        text: t("Alles ist übernommen. Ordner und Branch der Kopie werden nicht mehr gebraucht."),
        confirmLabel: t("Entfernen"),
      });
      if (ok) await drop(c, false);
    });

  const remove = (c: WorktreeInfo) =>
    run(c.name, async () => {
      const lost = c.ahead > 0 || c.dirty > 0;
      const ok = await confirmDialog({
        title: lost ? t("Arbeitskopie „{name}“ verwerfen?", { name: c.name }) : t("Arbeitskopie „{name}“ entfernen?", { name: c.name }),
        text: lost ? (
          <p>
            {t("Noch nicht übernommen und danach endgültig weg:")} {tn(c.ahead, "1 Commit", "{n} Commits")}, {tn(c.dirty, "1 nicht eingecheckte Datei", "{n} nicht eingecheckte Dateien")}.
          </p>
        ) : (
          t("Alles ist übernommen. Ordner und Branch der Kopie werden nicht mehr gebraucht.")
        ),
        confirmLabel: lost ? t("Verwerfen") : t("Entfernen"),
        danger: lost,
      });
      if (ok) await drop(c, lost);
    });

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="dialog card wide worktrees" role="dialog" aria-label={t("Arbeitskopien")} onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="row">
          <GitBranch size={18} /> <span className="grow">{t("Arbeitskopien · {projekt}", { projekt: project })}</span>
          <button className="icon-btn" title={t("Neu laden")} onClick={() => void load()}>
            <RefreshCw size={15} />
          </button>
        </h2>
        <p className="muted small">
          {t("Jede Arbeitskopie ist ein eigener Ordner mit eigenem Branch. „Übernehmen“ holt ihre Änderungen in den Projektordner.")}
          {data?.branch ? ` ${t("Dort ist gerade „{branch}“ ausgecheckt.", { branch: data.branch })}` : ""}
        </p>
        {error && <p className="error">{error}</p>}
        {!data && !error && <p className="muted">{t("Lade …")}</p>}
        {data?.copies.length === 0 && <p className="muted">{t("Noch keine Arbeitskopie. Beim Start einer KI-Sitzung im Projekt „Eigene Arbeitskopie“ einschalten.")}</p>}
        <table className="table">
          <tbody>
            {data?.copies.map((c) => {
              const ref = { root: "projekte", path: `${WORKTREES_DIR}/${project}/${c.name}` };
              const running = terminals.filter((x) => x.endedAt === null && x.worktree?.project === project && x.worktree.name === c.name);
              return (
                <tr key={c.name}>
                  <td>
                    <strong>{c.name}</strong> <span className="badge">{c.branch ?? t("(losgelöst)")}</span>
                    {c.conflict && <span className="badge warn">{t("Konflikte offen")}</span>}
                    {c.ahead > 0 && <span className="badge ok">{tn(c.ahead, "1 neuer Commit", "{n} neue Commits")}</span>}
                    {c.dirty > 0 && (
                      <button className="badge warn link-btn" title={t("Nicht eingecheckte Änderungen anzeigen")} onClick={() => (onClose(), openGitDiff(ref))}>
                        {t("{n} geändert", { n: c.dirty })}
                      </button>
                    )}
                    {!c.ahead && !c.dirty && <span className="badge muted">{t("nichts Neues")}</span>}
                    <div className="muted tiny">
                      {c.lastCommit ? t("letzter Commit {zeit}", { zeit: fmtDateTime(c.lastCommit) }) : ""}
                      {c.behind > 0 && ` · ${tn(c.behind, "1 Commit hinter dem Projektordner", "{n} Commits hinter dem Projektordner")}`}
                    </div>
                    {c.filesTotal > 0 && (
                      <details className="small">
                        <summary>{tn(c.filesTotal, "1 geänderte Datei in den Commits", "{n} geänderte Dateien in den Commits")}</summary>
                        {fileList(c.files, c.filesTotal)}
                      </details>
                    )}
                    <div className="tiny">
                      {running.map((s) => (
                        <button key={s.id} className="link-btn project-session" onClick={() => (onClose(), openTerminalSession(s.id))}>
                          {s.kind === "ai" ? t("KI") : "Shell"}: {sessionLabel(s)}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="actions">
                    <button className="small" disabled={busy !== null || c.conflict || (!c.ahead && !c.dirty)} onClick={() => void merge(c)}>
                      <GitMerge size={14} /> {t("In Projekt übernehmen")}
                    </button>
                    <button className="icon-btn" title={t("Neuen Stand aus dem Projektordner holen")} disabled={busy !== null || !c.behind} onClick={() => void update(c)}>
                      <RefreshCw size={15} />
                    </button>
                    <button className="icon-btn" title={t("KI-Sitzung in dieser Kopie …")} onClick={() => (onClose(), void newAiSession({ cwd: c.path }))}>
                      <Bot size={15} />
                    </button>
                    <button className="icon-btn" title={t("Änderungen (git) anzeigen")} onClick={() => (onClose(), openGitDiff(ref))}>
                      <FileDiff size={15} />
                    </button>
                    <button className="icon-btn" title={t("Im Explorer zeigen")} onClick={() => (onClose(), revealInExplorer(ref))}>
                      <FolderTree size={15} />
                    </button>
                    <button className="icon-btn danger-text" title={c.sessions ? t("Erst die laufende Sitzung beenden") : t("Entfernen")} disabled={busy !== null || c.sessions > 0} onClick={() => void remove(c)}>
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="row end">
          <button className="ghost" onClick={onClose}>
            {t("Schließen")}
          </button>
        </div>
      </div>
    </div>
  );
}
