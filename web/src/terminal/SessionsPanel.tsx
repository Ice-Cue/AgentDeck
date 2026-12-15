// Panel "sessions": alle Terminal-Sitzungen mit Ordner, Startzeit und verbundenen Geräten.
import { renameSession } from "./renameSession.ts";
import { Fragment, useState } from "react";
import type { TerminalInfo } from "../../../shared/src/api.ts";
import { BookOpen, Bot, Pencil, Plus, Power, RotateCw, SquareArrowOutUpRight, Trash2 } from "lucide-react";
import { newAiSession } from "../ai/NewAiSession.tsx";
import { api } from "../api.ts";
import { openTerminalSession } from "../layout/workbench.ts";
import { toast, useSetting } from "../state/store.ts";
import { confirmDialog, promptDialog } from "../ui/dialogs.tsx";
import { endReasonText, sessionLabel, useTerminals } from "./useTerminals.ts";
import { fmtDateTime, locale, t, tn } from "../../../shared/src/i18n.ts";

const fmt = (ms: number) => fmtDateTime(ms);

type Sort = "new" | "old" | "account";
const SORT_KEY = "agentdeck.sessions.sort";
const NO_ACCOUNT = t("Ohne Konto");

function loadSort(): Sort {
  try {
    const v = localStorage.getItem(SORT_KEY);
    return v === "old" || v === "account" ? v : "new";
  } catch {
    return "new";
  }
}

const account = (term: TerminalInfo) => term.profileName ?? NO_ACCOUNT;

// Konto: alphabetisch, „Ohne Konto“ (z. B. Shells) zuletzt; innerhalb eines Kontos neueste zuerst
function sortSessions(list: TerminalInfo[], sort: Sort): TerminalInfo[] {
  return [...list].sort((a, b) => {
    if (sort === "account") {
      const ka = account(a);
      const kb = account(b);
      if (ka !== kb) return ka === NO_ACCOUNT ? 1 : kb === NO_ACCOUNT ? -1 : ka.localeCompare(kb, locale());
    }
    return sort === "old" ? a.createdAt - b.createdAt : b.createdAt - a.createdAt;
  });
}

// Zwischenüberschrift bei Kontowechsel (nur in der Kontosortierung)
function groupHead(list: TerminalInfo[], i: number, sort: Sort) {
  const cur = list[i];
  const prev = list[i - 1];
  if (sort !== "account" || !cur || (prev && account(prev) === account(cur))) return null;
  const name = account(cur);
  return (
    <tr className="muted">
      <td colSpan={2} className="small">
        <strong>{name}</strong> ({list.filter((term) => account(term) === name).length})
      </td>
    </tr>
  );
}

export function SessionsPanel() {
  const { terminals, serverUp, loaded, error } = useTerminals();
  const [sort, setSortState] = useState<Sort>(loadSort);
  const defaultCwd = useSetting<string>("ai.defaultCwd");
  const setSort = (v: Sort) => {
    setSortState(v);
    try {
      localStorage.setItem(SORT_KEY, v);
    } catch {
      /* ohne Merken weiter */
    }
  };
  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const running = sortSessions(terminals.filter((term) => term.endedAt === null), sort);
  const ended = sortSessions(terminals.filter((term) => term.endedAt !== null), sort);

  // Mehrere nacheinander; Fehler einzeln sammeln, damit eine hängende Sitzung den Rest nicht aufhält
  const bulk = async (ids: string[], fn: (id: string) => Promise<unknown>, done: string) => {
    let failed = 0;
    for (const id of ids) await fn(id).catch(() => failed++);
    toast(failed ? t("{text} – {n} davon fehlgeschlagen.", { text: done, n: failed }) : done, failed ? "warn" : "info");
  };

  const endAll = async () => {
    const open = running.filter((term) => term.viewers.length > 0).length;
    const ok = await confirmDialog({
      title: t("Alle {n} laufenden Sitzungen beenden?", { n: running.length }),
      text: (
        <>
          {t("Alle Programme in diesen Sitzungen werden beendet, auch laufende KI-Sitzungen.")}
          {open > 0 && ` ${tn(open, "1 davon ist gerade auf einem Gerät geöffnet.", "{n} davon sind gerade auf einem Gerät geöffnet.")}`}
        </>
      ),
      confirmLabel: t("Alle beenden"),
      danger: true,
    });
    if (ok) await bulk(running.map((term) => term.id), api.endTerminal, tn(running.length, "1 Sitzung beendet.", "{n} Sitzungen beendet."));
  };

  return (
    <div className="panel-scroll stack">
      <div className="row wrap">
        <button onClick={() => void newAiSession()}>
          <Bot size={15} /> {t("Neue KI-Sitzung")}
        </button>
        {/* wie im leeren Terminal-Panel: nur nötig, wenn KI-Sitzungen nicht ohnehin im Wiki starten */}
        {defaultCwd === "projects" && (
          <button className="ghost" onClick={() => void newAiSession({ wiki: true })}>
            <BookOpen size={15} /> {t("Wiki-Sitzung")}
          </button>
        )}
        <button className="ghost" onClick={() => run(async () => openTerminalSession((await api.newShell()).id))}>
          <Plus size={15} /> {t("Neue Shell")}
        </button>
        <span className="muted small grow">
          {t("Sitzungen laufen auf dem Server weiter, auch wenn Browser oder Panel geschlossen werden. Ein Neustart der VM beendet sie.")}
        </span>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} title={t("Sortierung")}>
          <option value="new">{t("Neueste zuerst")}</option>
          <option value="old">{t("Älteste zuerst")}</option>
          <option value="account">{t("Nach Konto")}</option>
        </select>
      </div>
      {!serverUp && (
        <p className="notice warn">
          {t("Der tmux-Dienst läuft nicht. Auf dem Server:")} <code>systemctl --user -M deck@ start agentdeck-tmux</code>
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {loaded && terminals.length === 0 && <p className="muted">{t("Noch keine Sitzungen.")}</p>}

      {running.length > 0 && (
        <div className="row">
          <h3 className="grow">{t("Laufend ({n})", { n: running.length })}</h3>
          {running.length > 1 && (
            <button className="ghost danger-text" onClick={() => void endAll()}>
              <Power size={15} /> {t("Alle beenden")}
            </button>
          )}
        </div>
      )}
      <table className="table">
        <tbody>
          {running.map((term, i) => (
            <Fragment key={term.id}>
              {groupHead(running, i, sort)}
              <tr>
                <td>
                  <strong>{sessionLabel(term)}</strong> <span className="badge">{term.kind === "ai" ? t("KI") : t("Shell")}</span>
                  {sessionLabel(term) !== term.title && <span className="muted small"> · {term.title}</span>}
                  <div className="muted tiny">
                    {term.cwd} · {t("seit {zeit}", { zeit: fmt(term.createdAt) })}
                    {term.viewers.length > 0 ? ` · ${t("offen auf: {geraete}", { geraete: term.viewers.join(", ") })}` : ` · ${t("nirgends geöffnet")}`}
                  </div>
                </td>
                <td className="actions">
                  <button className="icon-btn" title={t("Öffnen")} onClick={() => openTerminalSession(term.id)}>
                    <SquareArrowOutUpRight size={15} />
                  </button>
                  <button
                    className="icon-btn"
                    title={t("Umbenennen")}
                    onClick={async () => {
                      const title = await promptDialog({
                        title: t("Sitzung umbenennen"),
                        label: t("Name"),
                        defaultValue: sessionLabel(term),
                        maxLength: 120,
                        text: term.customTitle
                          ? t("Automatischer Name: „{name}“. Gibst du ihn wieder ein, folgt die Sitzung wieder dem automatischen Namen.", { name: term.liveTitle || term.title })
                          : undefined,
                      });
                      if (title) await run(() => renameSession(term.id, title));
                    }}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    className="icon-btn danger-text"
                    title={t("Beenden")}
                    onClick={async () => {
                      const ok = await confirmDialog({
                        title: t("Sitzung „{name}“ beenden?", { name: sessionLabel(term) }),
                        text: t("Alle Programme in dieser Sitzung werden beendet."),
                        confirmLabel: t("Beenden"),
                        danger: true,
                      });
                      if (ok) await run(() => api.endTerminal(term.id));
                    }}
                  >
                    <Power size={15} />
                  </button>
                </td>
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>

      {ended.length > 0 && (
        <div className="row">
          <h3 className="grow">{t("Beendet ({n})", { n: ended.length })}</h3>
          {ended.length > 1 && (
            <button className="ghost" title={t("Beendete Sitzungen aus der Liste entfernen")} onClick={() => void bulk(ended.map((term) => term.id), api.removeTerminal, tn(ended.length, "1 beendete Sitzung entfernt.", "{n} beendete Sitzungen entfernt."))}>
              <Trash2 size={15} /> {t("Alle entfernen")}
            </button>
          )}
        </div>
      )}
      <table className="table">
        <tbody>
          {ended.map((term, i) => (
            <Fragment key={term.id}>
              {groupHead(ended, i, sort)}
              <tr className="muted">
                <td>
                  {sessionLabel(term)}
                  {sessionLabel(term) !== term.title && <span className="small"> · {term.title}</span>}
                  <div className="tiny">
                    {term.cwd} · {endReasonText(term.endReason)} · {t("gestartet {zeit}", { zeit: fmt(term.createdAt) })}
                  </div>
                </td>
                <td className="actions">
                  <button
                    className="icon-btn"
                    title={t("Neu starten (gleicher Ordner und Befehl)")}
                    onClick={() => run(async () => openTerminalSession((await api.restartTerminal(term.id)).id))}
                  >
                    <RotateCw size={15} />
                  </button>
                  <button className="icon-btn" title={t("Aus der Liste entfernen")} onClick={() => run(() => api.removeTerminal(term.id))}>
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
