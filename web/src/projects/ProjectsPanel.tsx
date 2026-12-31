// Panel "projects": alle Projekte im Projektordner mit git-Stand, letzter Änderung und
// laufenden Sitzungen; neues Projekt aus Vorlage, Archivieren, Projekt-Einstellungen (.agentdeck.json).
// Löschen gibt es hier bewusst nicht.
import { Archive, ArchiveRestore, BarChart3, Bot, CloudUpload, Eye, EyeOff, FileDiff, FolderPlus, FolderTree, GitBranch, Info, PenLine, RefreshCw, Settings2, SquareTerminal } from "lucide-react";
import { type FormEvent, type TouchEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ProjectInfo, ProjectListResponse } from "../../../shared/src/projects.ts";
import { showContextMenu } from "../files/ContextMenu.tsx";
import { openAllProjectsStats, openProjectInfo, PROJECTS_CHANGED, renameProject, setExcludedFromTotals } from "./ProjectInfo.tsx";
import { openPublish } from "./Publish.tsx";
import { openWorktrees } from "./Worktrees.tsx";
import { PROJECT_NAME_RE } from "../../../shared/src/projects.ts";
import { resolveSetting, SETTINGS, type SettingValue, type SettingValues } from "../../../shared/src/settings.ts";
import { newAiSession } from "../ai/NewAiSession.tsx";
import { api } from "../api.ts";
import { openPanel, openTerminalSession } from "../layout/workbench.ts";
import { openGitDiff, revealInExplorer } from "../files/open.ts";
import { Control } from "../panels/settings/SettingsForm.tsx";
import { settingLayers, toast, useSetting } from "../state/store.ts";
import { useTerminals } from "../terminal/useTerminals.ts";
import { GPU_ACTIVE } from "../../../shared/src/gpu.ts";
import { useGpu } from "../gpu/useGpu.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { fmtDateTime, locale, t, tn } from "../../../shared/src/i18n.ts";

const fmt = (ms: number) => (ms ? fmtDateTime(ms) : "–");

function ago(ms: number): string {
  if (!ms) return "–";
  const s = (Date.now() - ms) / 1000;
  if (s < 90) return t("gerade eben");
  if (s < 3600) return t("vor {n} Min.", { n: Math.round(s / 60) });
  if (s < 86400) return t("vor {n} Std.", { n: Math.round(s / 3600) });
  if (s < 86400 * 45) return t("vor {n} Tagen", { n: Math.round(s / 86400) });
  return fmt(ms);
}

type Sort = "name" | "change";

export function ProjectsPanel() {
  const [data, setData] = useState<ProjectListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<Sort>("change");
  const [showArchive, setShowArchive] = useState(false);
  const [dialog, setDialog] = useState<{ kind: "new" } | { kind: "settings"; name: string } | null>(null);
  const refreshSeconds = useSetting<number>("projects.refreshSeconds");
  const longPressMs = useSetting<number>("files.longPressMs");
  const { terminals } = useTerminals();
  const gpu = useGpu();
  // offene GPU-Aufträge je Projekt (wartet auf Freigabe, freigegeben, läuft)
  const gpuOpen = (name: string) => (gpu.data?.jobs ?? []).filter((j) => j.project === name && GPU_ACTIVE.has(j.status));

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setData(await api.projects());
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  // nach Umbenennen (auch aus dem Explorer) neu laden
  useEffect(() => {
    const h = () => void load();
    window.addEventListener(PROJECTS_CHANGED, h);
    return () => window.removeEventListener(PROJECTS_CHANGED, h);
  }, [load]);

  useEffect(() => {
    void load();
    if (!refreshSeconds) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, refreshSeconds * 1000);
    return () => clearInterval(timer);
  }, [load, refreshSeconds]);

  // laufende Sitzungen je Projekt (über den Ordner der Sitzung)
  const sessionsOf = useMemo(() => {
    const running = terminals.filter((term) => term.endedAt === null);
    return (p: ProjectInfo) => running.filter((term) => term.cwd === p.path || term.cwd.startsWith(p.path + "/") || term.worktree?.project === p.name);
  }, [terminals]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const list = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const items = (data?.projects ?? []).filter((p) => !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q));
    return [...items].sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name, locale()) : b.lastChange - a.lastChange));
  }, [data, filter, sort]);

  const showInExplorer = (p: ProjectInfo) => revealInExplorer({ root: "projekte", path: p.name });

  const archive = async (p: ProjectInfo) => {
    const n = sessionsOf(p).length;
    if (n) return toast(tn(n, "In „{name}“ läuft noch 1 Sitzung. Bitte zuerst beenden.", "In „{name}“ laufen noch {n} Sitzungen. Bitte zuerst beenden.", { name: p.name }), "warn");
    const ok = await confirmDialog({
      title: t("„{name}“ archivieren?", { name: p.name }),
      text: t("Der Ordner wird nach {ziel} verschoben. Es wird nichts gelöscht; „Zurückholen“ macht es rückgängig.", { ziel: `${data?.archiveFolder ?? "_archiv"}/${p.name}` }),
      confirmLabel: t("Archivieren"),
    });
    if (!ok) return;
    await run(async () => {
      await api.archiveProject(p.name);
      toast(t("„{name}“ archiviert.", { name: p.name }), "info");
      await load();
    });
  };

  const openShell = (p: ProjectInfo) => run(async () => openTerminalSession((await api.newShell({ cwd: p.path, title: `Shell · ${p.name}` })).id));

  // Rechtsklick bzw. Langdruck auf ein Projekt
  const openMenu = (p: ProjectInfo, x: number, y: number) =>
    showContextMenu({
      x,
      y,
      title: p.name,
      items: [
        { id: "info", label: t("Infos …"), icon: Info, run: () => openProjectInfo(p.name) },
        { id: "stats", label: t("Statistik …"), icon: BarChart3, run: () => openProjectInfo(p.name, "stats") },
        p.excludedFromTotals
          ? { id: "include", label: t("In Gesamtstatistik mitzählen"), icon: Eye, run: () => void setExcludedFromTotals(p.name, false) }
          : { id: "exclude", label: t("Nicht in Gesamtstatistik"), icon: EyeOff, run: () => void setExcludedFromTotals(p.name, true) },
        "-",
        { id: "explorer", label: t("Im Explorer zeigen"), icon: FolderTree, run: () => showInExplorer(p) },
        { id: "shell", label: t("Shell im Projekt öffnen"), icon: SquareTerminal, run: () => void openShell(p) },
        { id: "ai", label: t("KI-Sitzung im Projekt …"), icon: Bot, run: () => void newAiSession({ cwd: p.path }) },
        ...(p.git
          ? [
              {
                id: "gitdiff",
                label: p.git.changes ? t("Änderungen (git) anzeigen · {n}", { n: p.git.changes }) : t("Änderungen (git) anzeigen"),
                icon: FileDiff,
                run: () => openGitDiff({ root: "projekte", path: p.name }),
              },
            ]
          : []),
        ...(p.git ? [{ id: "worktrees", label: p.worktrees ? t("Arbeitskopien … · {n}", { n: p.worktrees }) : t("Arbeitskopien …"), icon: GitBranch, run: () => openWorktrees(p.name) }] : []),
        { id: "publish", label: t("Zu GitHub hochladen …"), icon: CloudUpload, run: () => openPublish(p.name) },
        "-",
        { id: "rename", label: t("Umbenennen …"), icon: PenLine, run: () => void renameProject(p.name) },
        { id: "settings", label: t("Projekt-Einstellungen …"), icon: Settings2, run: () => setDialog({ kind: "settings", name: p.name }) },
        { id: "archive", label: t("Archivieren …"), icon: Archive, run: () => void archive(p) },
      ],
    });

  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const touchStart = (p: ProjectInfo) => (e: TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    const st = { timer: 0, x: touch.clientX, y: touch.clientY, fired: false };
    st.timer = window.setTimeout(() => {
      st.fired = true;
      openMenu(p, st.x, st.y);
    }, longPressMs);
    press.current = st;
  };
  const touchMove = (e: TouchEvent) => {
    const touch = e.touches[0];
    const st = press.current;
    if (st && touch && Math.hypot(touch.clientX - st.x, touch.clientY - st.y) > 10) window.clearTimeout(st.timer);
  };
  const touchEnd = (e: TouchEvent) => {
    const st = press.current;
    if (!st) return;
    window.clearTimeout(st.timer);
    if (st.fired) e.preventDefault();
  };

  return (
    <div className="panel-scroll stack">
      <div className="row wrap">
        <button onClick={() => setDialog({ kind: "new" })}>
          <FolderPlus size={15} /> {t("Neues Projekt")}
        </button>
        <input className="grow" placeholder={t("Filtern …")} value={filter} onChange={(e) => setFilter(e.target.value)} />
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} title={t("Sortierung")}>
          <option value="change">{t("Zuletzt geändert")}</option>
          <option value="name">{t("Name")}</option>
        </select>
        <button className="icon-btn" title={t("Statistik aller Projekte")} onClick={openAllProjectsStats}>
          <BarChart3 size={15} />
        </button>
        <button className="icon-btn" title={t("Neu laden")} onClick={() => void load()} disabled={busy}>
          <RefreshCw size={15} />
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {data && !data.rootExists && <p className="notice warn">{t("Der Projektordner {ordner} existiert nicht.", { ordner: data.root })}</p>}
      {data && data.rootExists && data.projects.length === 0 && <p className="muted">{t("Noch keine Projekte in {ordner}.", { ordner: data.root })}</p>}

      <table className="table">
        <tbody>
          {list.map((p) => {
            const sessions = sessionsOf(p);
            return (
              <tr
                key={p.name}
                onContextMenu={(ev) => {
                  ev.preventDefault();
                  openMenu(p, ev.clientX, ev.clientY);
                }}
                onTouchStart={touchStart(p)}
                onTouchMove={touchMove}
                onTouchEnd={touchEnd}
              >
                <td>
                  <strong>{p.name}</strong>
                  {p.git ? (
                    <>
                      {" "}
                      <span className="badge" title={t("Branch")}>
                        {p.git.branch}
                      </span>
                      {p.git.changes > 0 && (
                        <button className="badge warn link-btn" title={t("Nicht eingecheckte Änderungen anzeigen")} onClick={() => openGitDiff({ root: "projekte", path: p.name })}>
                          {t("{n} geändert", { n: p.git.changes })}
                        </button>
                      )}
                      {p.git.ahead > 0 && <span className="badge" title={t("Lokale Commits, noch nicht gepusht")}>↑{p.git.ahead}</span>}
                      {p.git.behind > 0 && <span className="badge" title={t("Neuere Commits auf dem Server")}>↓{p.git.behind}</span>}
                    </>
                  ) : (
                    <span className="badge muted" title={t("Kein git-Repo")}>
                      {t("kein git")}
                    </span>
                  )}
                  {p.worktrees > 0 && (
                    <button className="badge link-btn" title={t("Arbeitskopien ansehen und übernehmen")} onClick={() => openWorktrees(p.name)}>
                      <GitBranch size={11} /> {tn(p.worktrees, "1 Arbeitskopie", "{n} Arbeitskopien")}
                    </button>
                  )}
                  {p.excludedFromTotals && (
                    <span className="badge muted" title={t("Zählt nicht in der Gesamtstatistik (Rechtsklick zum Ändern)")}>
                      <EyeOff size={11} /> {t("nicht in Statistik")}
                    </span>
                  )}
                  {gpuOpen(p.name).length > 0 && (
                    <button className="badge warn link-btn" title={gpuOpen(p.name).map((j) => `${j.title} (${j.status})`).join("\n")} onClick={() => openPanel("gpu")}>
                      GPU: {gpuOpen(p.name).length}
                    </button>
                  )}
                  {sessions.length > 0 && (
                    <span className="badge ok" title={sessions.map((s) => s.title).join("\n")}>
                      {tn(sessions.length, "1 Sitzung", "{n} Sitzungen")}
                    </span>
                  )}
                  <div className="muted tiny" title={fmt(p.lastChange)}>
                    {p.description ? `${p.description} · ` : ""}{t("geändert {wann}", { wann: ago(p.lastChange) })}
                    {p.template ? " · " + t("Vorlage {name}", { name: p.template }) : ""}
                  </div>
                  {sessions.length > 0 && (
                    <div className="tiny">
                      {sessions.map((s) => (
                        <button key={s.id} className="link-btn project-session" onClick={() => openTerminalSession(s.id)} title={s.cwd}>
                          {s.kind === "ai" ? t("KI") : "Shell"}: {s.customTitle || s.liveTitle || s.title}
                        </button>
                      ))}
                    </div>
                  )}
                </td>
                <td className="actions">
                  <button className="icon-btn" title={t("Infos (auch per Rechtsklick)")} onClick={() => openProjectInfo(p.name)}>
                    <Info size={15} />
                  </button>
                  <button className="icon-btn" title={t("Im Explorer zeigen")} onClick={() => showInExplorer(p)}>
                    <FolderTree size={15} />
                  </button>
                  <button className="icon-btn" title={t("Shell im Projekt öffnen")} onClick={() => void openShell(p)}>
                    <SquareTerminal size={15} />
                  </button>
                  <button className="icon-btn" title={t("KI-Sitzung im Projekt …")} onClick={() => void newAiSession({ cwd: p.path })}>
                    <Bot size={15} />
                  </button>
                  <button className="icon-btn" title={t("Projekt-Einstellungen (.agentdeck.json)")} onClick={() => setDialog({ kind: "settings", name: p.name })}>
                    <Settings2 size={15} />
                  </button>
                  <button className="icon-btn" title={t("Archivieren")} onClick={() => void archive(p)}>
                    <Archive size={15} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {data && data.archived.length > 0 && (
        <>
          <button className="ghost small" onClick={() => setShowArchive((v) => !v)}>
            {showArchive ? "▾" : "▸"} {t("Archiv ({n}) · {ordner}", { n: data.archived.length, ordner: data.archiveFolder })}
          </button>
          {showArchive && (
            <table className="table">
              <tbody>
                {data.archived.map((a) => (
                  <tr key={a.name} className="muted">
                    <td>
                      {a.name}
                      <div className="tiny">{t("archiviert bzw. geändert {wann}", { wann: ago(a.lastChange) })}</div>
                    </td>
                    <td className="actions">
                      <button
                        className="icon-btn"
                        title={t("Zurückholen")}
                        onClick={() =>
                          run(async () => {
                            await api.restoreProject(a.name);
                            toast(t("„{name}“ zurückgeholt.", { name: a.name }), "info");
                            await load();
                          })
                        }
                      >
                        <ArchiveRestore size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      {dialog?.kind === "new" && (
        <NewProjectDialog
          existing={[...(data?.projects.map((p) => p.name) ?? []), ...(data?.archived.map((a) => a.name) ?? [])]}
          onClose={async (created) => {
            setDialog(null);
            if (created) await load();
          }}
        />
      )}
      {dialog?.kind === "settings" && (
        <ProjectSettingsDialog
          name={dialog.name}
          onClose={async (saved) => {
            setDialog(null);
            if (saved) await load();
          }}
        />
      )}
    </div>
  );
}

// ---------- Dialog „Neues Projekt“ ----------
function NewProjectDialog({ existing, onClose }: { existing: string[]; onClose: (created: boolean) => void }) {
  const rulesDefault = useSetting<boolean>("projects.rulesByDefault");
  const rulesFile = useSetting<string>("projects.rulesFile");
  const [templates, setTemplates] = useState<{ id: string; name: string; description: string }[]>([]);
  const [options, setOptions] = useState<{ id: string; name: string; description: string }[]>([]);
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("leer");
  const [description, setDescription] = useState("");
  const [rules, setRules] = useState(rulesDefault);
  const [blender, setBlender] = useState(false);
  const [comfyui, setComfyui] = useState(false);
  const [git, setGit] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.projectTemplates().then(
      (r) => {
        setTemplates(r.templates);
        setOptions(r.options);
      },
      (err: Error) => toast(err.message, "error"),
    );
  }, []);

  const clash = existing.find((n) => n.toLowerCase() === name.trim().toLowerCase());
  const nameProblem = !name.trim()
    ? null
    : !PROJECT_NAME_RE.test(name.trim())
      ? t("Nur Buchstaben, Ziffern, - und _ (höchstens 64 Zeichen, Anfang Buchstabe oder Ziffer).")
      : clash
        ? t("„{name}“ gibt es schon (auch im Archiv zählt).", { name: clash })
        : null;
  const chosen = templates.find((tpl) => tpl.id === template);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (nameProblem || !name.trim()) return;
    setBusy(true);
    try {
      const r = await api.newProject({ name: name.trim(), template, description: description.trim(), rules, blender, comfyui, git });
      for (const w of r.warnings) toast(w, "warn");
      toast(t("Projekt „{name}“ angelegt.", { name: r.name }), "info");
      onClose(true);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={() => onClose(false)}>
      <form className="dialog card" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && onClose(false)}>
        <h2 className="row">
          <FolderPlus size={18} /> {t("Neues Projekt")}
        </h2>
        <label>
          {t("Name")}
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={t("z. B. Mein-Projekt")} maxLength={64} />
        </label>
        {nameProblem && <p className="warn small">{nameProblem}</p>}
        <label>
          {t("Beschreibung (optional)")}
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        </label>
        <label>
          {t("Vorlage")}
          <select value={template} onChange={(e) => setTemplate(e.target.value)}>
            {templates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name}
              </option>
            ))}
          </select>
        </label>
        {chosen && <p className="muted tiny">{chosen.description}</p>}
        {options.map((o) => (
          <div key={o.id}>
            <label className="switch" title={o.description}>
              <input
                type="checkbox"
                checked={o.id === "blender" ? blender : comfyui}
                onChange={(e) => (o.id === "blender" ? setBlender : setComfyui)(e.target.checked)}
              />
              <span>{o.name}</span>
            </label>
            <div className="muted tiny">{o.description}</div>
          </div>
        ))}
        <label className="switch">
          <input type="checkbox" checked={rules} onChange={(e) => setRules(e.target.checked)} />
          <span>{t("Regeldatei {datei} anlegen", { datei: rulesFile })}</span>
        </label>
        <label className="switch">
          <input type="checkbox" checked={git} onChange={(e) => setGit(e.target.checked)} />
          <span>{t("git-Repo anlegen (Branch main, erster Commit)")}</span>
        </label>
        <p className="muted tiny">{t("Immer dabei: README, .gitignore (inkl. .deck-anhaenge/.deck-papierkorb), .gitattributes (LF) und .agentdeck.json. Es wird nie etwas überschrieben.")}</p>
        <div className="row end">
          <button type="button" className="ghost" onClick={() => onClose(false)}>
            {t("Abbrechen")}
          </button>
          <button type="submit" disabled={busy || !name.trim() || !!nameProblem}>
            {busy ? t("Lege an …") : t("Anlegen")}
          </button>
        </div>
      </form>
    </div>
  );
}

// ---------- Dialog Projekt-Einstellungen ----------
const PROJECT_DEFS = SETTINGS.filter((d) => d.scope === "project");

function ProjectSettingsDialog({ name, onClose }: { name: string; onClose: (saved: boolean) => void }) {
  const [description, setDescription] = useState("");
  const [values, setValues] = useState<SettingValues | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.projectSettings(name).then(
      (r) => {
        setDescription(r.description);
        setValues(r.settings);
        setWarnings(r.warnings);
      },
      (err: Error) => {
        toast(err.message, "error");
        onClose(false);
      },
    );
    // nur beim Öffnen laden; onClose ändert sich bei jedem Neuzeichnen des Panels
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  const set = (key: string, v: SettingValue | undefined) =>
    setValues((cur) => {
      const n = { ...(cur ?? {}) };
      if (v === undefined) delete n[key];
      else n[key] = v;
      return n;
    });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!values) return;
    setBusy(true);
    try {
      await api.saveProjectSettings(name, description.trim(), values);
      toast(t("Projekt-Einstellungen gespeichert."), "info");
      onClose(true);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const outer = settingLayers();
  return (
    <div className="overlay" onMouseDown={() => onClose(false)}>
      <form className="dialog card" onMouseDown={(e) => e.stopPropagation()} onSubmit={save} onKeyDown={(e) => e.key === "Escape" && onClose(false)}>
        <h2 className="row">
          <Settings2 size={18} /> {name}
        </h2>
        <p className="muted tiny">{t("Gespeichert in {datei}. Werte hier gelten nur für dieses Projekt und haben Vorrang vor Gerät und global.", { datei: `${name}/.agentdeck.json` })}</p>
        {warnings.map((w) => (
          <p key={w} className="warn small">
            {w}
          </p>
        ))}
        <label>
          {t("Beschreibung")}
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        </label>
        {values === null ? (
          <p className="muted">{t("Lade …")}</p>
        ) : PROJECT_DEFS.length === 0 ? (
          <p className="muted">{t("Es gibt noch keine Einstellungen, die pro Projekt gelten.")}</p>
        ) : (
          PROJECT_DEFS.map((def) => {
            const own = values[def.key];
            const inherited = resolveSetting(def.key, outer).value;
            return (
              <div key={def.key} className={`setting-row ${own !== undefined ? "modified" : ""}`}>
                <div className="setting-text">
                  <div className="setting-label">
                    {t(def.label)}
                    {own !== undefined && <span className="badge">{t("Projekt")}</span>}
                  </div>
                  <div className="muted small">{t(def.description)}</div>
                  {own === undefined && (
                    <div className="muted tiny">
                      {t("übernommen (Gerät/global): {wert}", { wert: typeof inherited === "boolean" ? (inherited ? t("An") : t("Aus")) : String(inherited) })}
                    </div>
                  )}
                </div>
                <div className="setting-control">
                  <Control def={def} value={own ?? inherited} onChange={(v) => set(def.key, v)} />
                  <button
                    type="button"
                    className="ghost small"
                    disabled={own === undefined}
                    title={t("Projektwert entfernen; dann gilt wieder der Wert von Gerät bzw. global")}
                    onClick={() => set(def.key, undefined)}
                  >
                    {t("Zurücksetzen")}
                  </button>
                </div>
              </div>
            );
          })
        )}
        <div className="row end">
          <span className="muted tiny grow">{t("Änderungen gelten erst nach „Speichern“.")}</span>
          <button type="button" className="ghost" onClick={() => onClose(false)}>
            {t("Abbrechen")}
          </button>
          <button type="submit" disabled={busy || values === null}>
            {busy ? t("Speichere …") : t("Speichern")}
          </button>
        </div>
      </form>
    </div>
  );
}
