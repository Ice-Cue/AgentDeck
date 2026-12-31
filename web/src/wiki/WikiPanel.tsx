// Panel "wiki": Übersicht (Schnellzugriff, Todo, zuletzt geändert, Log), Änderungen je KI-Sitzung
// mit Wiki-Zugriff (Übernehmen/Zurücksetzen gegenüber dem Startzustand) und Verlauf (git log).
import { BookOpen, Check, ChevronDown, ChevronRight, FileDiff, RefreshCw, Search, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { WikiChange, WikiHistoryEntry, WikiOverview, WikiSessionInfo } from "../../../shared/src/wiki.ts";
import { newAiSession } from "../ai/NewAiSession.tsx";
import { openInEditor, openInPreview } from "../files/open.ts";
import { openPanel } from "../layout/workbench.ts";
import { openTerminalSession } from "../layout/workbench.ts";
import { toast, useSetting } from "../state/store.ts";
import { useTerminals } from "../terminal/useTerminals.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { openSettingsTab } from "../panels/settings/settingsTab.ts";
import { onPanelTab } from "../ui/panelTab.ts";
import { Snapshots } from "./Snapshots.tsx";
import { fmtTime, STATUS_TEXT, wikiApi } from "./wikiApi.ts";
import { useWikiSessionsRunning } from "./useWikiActivity.ts";
import { t, tn } from "../../../shared/src/i18n.ts";

type Tab = "uebersicht" | "sitzungen" | "verlauf" | "sicherungen";
const WIKI = "wiki"; // Stammordner-ID des Vaults

function ago(ms: number): string {
  const s = (Date.now() - ms) / 1000;
  if (s < 90) return t("gerade eben");
  if (s < 3600) return t("vor {n} Min.", { n: Math.round(s / 60) });
  if (s < 86400) return t("vor {n} Std.", { n: Math.round(s / 3600) });
  if (s < 86400 * 30) return t("vor {n} Tagen", { n: Math.round(s / 86400) });
  return fmtTime(ms);
}

const openNote = (path: string, line?: number) => (line ? openInEditor({ root: WIKI, path }, { line }) : openInPreview({ root: WIKI, path }));
const noteName = (p: string) => p.split("/").pop()!.replace(/\.md$/i, "");

export function openWikiDiff(o: { session?: string; commit?: string; path: string }): void {
  openPanel("diff", { mode: "wiki", ...o }, { newInstance: true });
}

export function WikiPanel() {
  const [tab, setTab] = useState<Tab>("uebersicht");
  const running = useWikiSessionsRunning();
  useEffect(() => onPanelTab<Tab>("agentdeck:wiki-tab", setTab), []);
  return (
    <div className="panel-scroll stack">
      <div className="row wrap">
        <div className="segmented">
          <button className={tab === "uebersicht" ? "on" : ""} onClick={() => setTab("uebersicht")}>
            {t("Übersicht")}
          </button>
          <button className={tab === "sitzungen" ? "on" : ""} onClick={() => setTab("sitzungen")}>
            {t("Sitzungsänderungen")}
          </button>
          <button className={tab === "verlauf" ? "on" : ""} onClick={() => setTab("verlauf")}>
            {t("Verlauf")}
          </button>
          <button className={tab === "sicherungen" ? "on" : ""} onClick={() => setTab("sicherungen")}>
            {t("Sicherungen")}
          </button>
        </div>
        <span className="grow" />
        <button className="icon-btn" title={t("Im Wiki suchen")} onClick={() => openPanel("search", { root: WIKI }, { newInstance: true })}>
          <Search size={15} />
        </button>
        <button className="icon-btn" title={t("Wiki-Sitzung starten …")} onClick={() => void newAiSession({ wiki: true })}>
          <BookOpen size={15} />
        </button>
      </div>
      {running.length > 0 && (
        <p className="notice warn">
          {t("KI arbeitet hier – bitte nicht über Windows bearbeiten:")}{" "}
          {running.map((term, i) => (
            <span key={term.id}>
              {i > 0 && ", "}
              <button className="link-btn" onClick={() => openTerminalSession(term.id)}>
                {term.title}
              </button>
            </span>
          ))}
        </p>
      )}
      {tab === "uebersicht" && <Overview />}
      {tab === "sitzungen" && <SessionChanges />}
      {tab === "verlauf" && <History />}
      {tab === "sicherungen" && <Snapshots onSettings={() => openSettingsTab("projekte", "Wiki-Sicherungen")} />}
    </div>
  );
}

// ---------- Übersicht ----------
function Overview() {
  const [data, setData] = useState<WikiOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showOpen, setShowOpen] = useState(false);
  const load = useCallback(async () => {
    try {
      setData(await wikiApi.overview());
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">{t("Lade …")}</p>;
  if (!data.exists) return <p className="notice warn">{t("Der Vault ist noch nicht eingerichtet.")}</p>;
  return (
    <>
      <div className="row wrap">
        {data.links.map((l) => (
          <button key={l.path} className="ghost small" disabled={!l.exists} title={l.exists ? l.path : t("{pfad} fehlt", { pfad: l.path })} onClick={() => openNote(l.path)}>
            {noteName(l.path)}
          </button>
        ))}
        <span className="grow" />
        <button className="icon-btn" title={t("Neu laden")} onClick={() => void load()}>
          <RefreshCw size={15} />
        </button>
      </div>

      {data.due.length > 0 && (
        <section>
          <h3>{t("Fällig")}</h3>
          <ul className="plain-list">
            {data.due.map((todo) => (
              <li key={`d${todo.line}`}>
                <button className="link-btn" onClick={() => openNote("Todo.md", todo.line)}>
                  {todo.title}
                </button>{" "}
                <span className="badge warn">{t("fällig {datum}", { datum: todo.due ?? "" })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3>{t("Offene Fragen an dich ({n})", { n: data.questions.length })}</h3>
        {data.questions.length === 0 ? (
          <p className="muted small">{t("Keine.")}</p>
        ) : (
          <ul className="plain-list">
            {data.questions.map((todo) => (
              <li key={`q${todo.line}`}>
                <button className="link-btn" onClick={() => openNote("Todo.md", todo.line)}>
                  {todo.title}
                </button>
                {todo.since && <span className="muted tiny"> · {t("seit {datum}", { datum: todo.since })}</span>}
              </li>
            ))}
          </ul>
        )}
        <button className="ghost small" onClick={() => setShowOpen((v) => !v)}>
          {showOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {t("Offene Punkte ({n})", { n: data.openCount })}
        </button>
        {showOpen && (
          <ul className="plain-list">
            {data.open.map((todo) => (
              <li key={`o${todo.line}`}>
                <button className="link-btn" onClick={() => openNote("Todo.md", todo.line)}>
                  {todo.title}
                </button>
                {todo.tags.length > 0 && <span className="muted tiny"> {todo.tags.map((x) => `#${x}`).join(" ")}</span>}
              </li>
            ))}
            {data.openCount > data.open.length && <li className="muted tiny">{t("… weitere in Todo.md")}</li>}
          </ul>
        )}
      </section>

      <section>
        <h3>{t("Zuletzt geändert")}</h3>
        <ul className="plain-list">
          {data.recent.map((n) => (
            <li key={n.path} title={n.path}>
              <button className="link-btn" onClick={() => openNote(n.path)}>
                {noteName(n.path)}
              </button>{" "}
              <span className="muted tiny">
                {n.path.includes("/") ? `${n.path.slice(0, n.path.lastIndexOf("/"))} · ` : ""}
                {ago(n.mtime)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {data.log.length > 0 && (
        <section>
          <h3>{t("Letzte Log-Einträge")}</h3>
          <ul className="plain-list">
            {data.log.map((l) => (
              <li key={l.line}>
                <span className="muted tiny">{l.date}</span> <span className="badge muted">{l.kind}</span>{" "}
                <button className="link-btn" onClick={() => openNote("log.md", l.line)}>
                  {l.title}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// ---------- Änderungen je Sitzung ----------
function SessionChanges() {
  const [sessions, setSessions] = useState<WikiSessionInfo[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [files, setFiles] = useState<WikiChange[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { terminals } = useTerminals();

  const loadSessions = useCallback(async () => {
    try {
      const r = await wikiApi.sessions();
      setSessions(r.sessions);
      setSelected((cur) => (cur && r.sessions.some((s) => s.id === cur) ? cur : (r.sessions[0]?.id ?? null)));
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  const loadFiles = useCallback(async (id: string | null) => {
    if (!id) return setFiles(null);
    try {
      setFiles((await wikiApi.changes(id)).files);
      setError(null);
    } catch (err) {
      setFiles(null);
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions, terminals.length]);
  useEffect(() => {
    void loadFiles(selected);
    const timer = setInterval(() => document.visibilityState === "visible" && void loadFiles(selected), 10_000);
    return () => clearInterval(timer);
  }, [selected, loadFiles]);

  const session = sessions?.find((s) => s.id === selected) ?? null;
  const refresh = async () => {
    await loadSessions();
    await loadFiles(selected);
  };
  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast(done, "ok");
      await refresh();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const revert = async (paths?: string[]) => {
    if (!session) return;
    const vars = { sitzung: session.title, zeit: fmtTime(session.startedAt) };
    const text = paths
      ? t("„{datei}“ von „{sitzung}“ wird auf den Stand vom Sitzungsstart ({zeit}) zurückgesetzt und als Commit festgehalten. Über den Verlauf bleibt alles nachvollziehbar.", { ...vars, datei: paths[0]! })
      : t("Alle {n} Änderungen von „{sitzung}“ werden auf den Stand vom Sitzungsstart ({zeit}) zurückgesetzt und als Commit festgehalten. Über den Verlauf bleibt alles nachvollziehbar.", { ...vars, n: files?.length ?? 0 });
    const ok = await confirmDialog({
      title: t("Zurücksetzen?"),
      text,
      confirmLabel: t("Zurücksetzen"),
      danger: true,
    });
    if (ok) await act(() => wikiApi.revert(session.id, paths), t("Zurückgesetzt."));
  };

  if (sessions === null) return error ? <p className="error">{error}</p> : <p className="muted">{t("Lade …")}</p>;
  if (sessions.length === 0)
    return (
      <p className="muted">
        {t("Noch keine KI-Sitzung mit Wiki-Zugriff. Für Wiki-Sitzungen und Sitzungen mit „Wiki einbinden“ merkt sich AgentDeck den Startzustand und zeigt hier, was sich seitdem im Vault geändert hat.")}
      </p>
    );
  return (
    <>
      <div className="row wrap">
        <select className="grow" value={selected ?? ""} onChange={(e) => setSelected(e.target.value)}>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.running ? "● " : ""}
              {s.title} · {fmtTime(s.startedAt)} · {tn(s.changes, "1 Änderung", "{n} Änderungen")}
            </option>
          ))}
        </select>
        <button className="icon-btn" title={t("Neu laden")} onClick={() => void refresh()} disabled={busy}>
          <RefreshCw size={15} />
        </button>
      </div>
      {session && (
        <p className="muted tiny">
          {t("Startzustand {commit} ({zeit})", { commit: session.base.slice(0, 7), zeit: fmtTime(session.startedAt) })}
          {session.backup ? " · " + t("Vorab-Sicherung {commit}", { commit: session.backup.slice(0, 7) }) : ""}
          {" · "}
          {session.running ? t("Sitzung läuft noch") : t("Sitzung beendet")}
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {files && files.length === 0 && <p className="muted">{t("Keine Änderungen seit dem Start der Sitzung.")}</p>}
      {files && files.length > 0 && session && (
        <>
          <div className="row wrap">
            <button disabled={busy} onClick={() => void act(() => wikiApi.accept(session.id), t("Alle Änderungen übernommen."))}>
              <Check size={15} /> {t("Alles übernehmen")}
            </button>
            <button className="danger" disabled={busy} onClick={() => void revert()}>
              <Undo2 size={15} /> {t("Alles zurücksetzen")}
            </button>
          </div>
          <table className="table">
            <tbody>
              {files.map((f) => (
                <tr key={f.path}>
                  <td>
                    <button className="link-btn" title={t("Änderungen anzeigen")} onClick={() => openWikiDiff({ session: session.id, path: f.path })}>
                      {f.path}
                    </button>{" "}
                    <span className={`badge ${f.status === "D" ? "warn" : f.status === "A" ? "ok" : ""}`}>{STATUS_TEXT[f.status]}</span>
                    {!f.committed && (
                      <span className="badge muted" title={t("Noch nicht committet")}>
                        {t("offen")}
                      </span>
                    )}
                  </td>
                  <td className="actions">
                    <button className="icon-btn" title={t("Änderungen anzeigen")} onClick={() => openWikiDiff({ session: session.id, path: f.path })}>
                      <FileDiff size={15} />
                    </button>
                    <button className="icon-btn" title={t("Übernehmen")} disabled={busy} onClick={() => void act(() => wikiApi.accept(session.id, [f.path]), t("„{datei}“ übernommen.", { datei: f.path }))}>
                      <Check size={15} />
                    </button>
                    <button className="icon-btn" title={t("Zurücksetzen")} disabled={busy} onClick={() => void revert([f.path])}>
                      <Undo2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted tiny">
            {t("Übernehmen committet noch offene Änderungen und blendet die Datei aus. Zurücksetzen stellt den Stand vom Sitzungsstart wieder her. Änderungen, die du während der Sitzung selbst gemacht hast, erscheinen hier ebenfalls.")}
          </p>
        </>
      )}
    </>
  );
}

// ---------- Verlauf ----------
function History() {
  const count = useSetting<number>("wiki.historyCount");
  const [commits, setCommits] = useState<WikiHistoryEntry[] | null>(null);
  const [open, setOpen] = useState<Record<string, { path: string; status: string }[] | "laden">>({});
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const load = useCallback(async () => {
    try {
      setCommits((await wikiApi.history(count)).commits);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [count]);
  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (hash: string) => {
    if (open[hash]) {
      const { [hash]: _, ...rest } = open;
      return setOpen(rest);
    }
    setOpen((o) => ({ ...o, [hash]: "laden" }));
    try {
      const r = await wikiApi.commitFiles(hash);
      setOpen((o) => ({ ...o, [hash]: r.files }));
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };
  const list = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (commits ?? []).filter((c) => !q || c.subject.toLowerCase().includes(q) || c.author.toLowerCase().includes(q));
  }, [commits, filter]);

  if (error) return <p className="error">{error}</p>;
  if (!commits) return <p className="muted">{t("Lade …")}</p>;
  return (
    <>
      <div className="row">
        <input className="grow" placeholder={t("Filtern …")} value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button className="icon-btn" title={t("Neu laden")} onClick={() => void load()}>
          <RefreshCw size={15} />
        </button>
      </div>
      <ul className="plain-list">
        {list.map((c) => {
          const files = open[c.hash];
          return (
            <li key={c.hash}>
              <button className="link-btn" onClick={() => void toggle(c.hash)}>
                {files ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {c.subject}
              </button>
              <div className="muted tiny">
                {fmtTime(c.time)} · {c.author} · {tn(c.files, "1 Datei", "{n} Dateien")} · {c.hash.slice(0, 7)}
              </div>
              {files === "laden" && <div className="muted tiny">{t("Lade …")}</div>}
              {Array.isArray(files) && (
                <ul className="plain-list indent">
                  {files.map((f) => (
                    <li key={f.path}>
                      <button className="link-btn small" onClick={() => openWikiDiff({ commit: c.hash, path: f.path })}>
                        {f.path}
                      </button>{" "}
                      <span className="muted tiny">{STATUS_TEXT[f.status] ?? f.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
