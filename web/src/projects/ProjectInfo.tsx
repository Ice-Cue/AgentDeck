// Projekt-Infos: Dialog mit Reitern „Übersicht“ (Codezeilen, git) und „Statistik“ (Entstehung,
// investierte Zeit, Aktivität der letzten 26 Wochen). Aufruf von überall: openProjectInfo(name).
// Außerdem: Projekt umbenennen (zieht Einstellungen, Zeiterfassung und GPU-Aufträge mit).
import { BarChart3, Eye, EyeOff, Info, PenLine } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { AllProjectsStats, LineStats, ProjectDetails, ProjectStats } from "../../../shared/src/projects.ts";
import { api } from "../api.ts";
import { formatBytes } from "../files/fileApi.ts";
import { toast } from "../state/store.ts";
import { promptDialog } from "../ui/dialogs.tsx";
import { fmtDate as fmtDateL, fmtDateTime, fmtNum, locale, t, tn } from "../../../shared/src/i18n.ts";

// ---------- Aufruf ----------
type Tab = "overview" | "stats";
let current: { name: string; tab: Tab } | null = null;
const listeners = new Set<() => void>();
function set(v: typeof current) {
  current = v;
  for (const l of listeners) l();
}
export function openProjectInfo(name: string, tab: Tab = "overview"): void {
  set({ name, tab });
}

export const PROJECTS_CHANGED = "agentdeck:projects-changed";

// Projekt aus der Gesamtstatistik nehmen bzw. wieder aufnehmen
export async function setExcludedFromTotals(name: string, exclude: boolean): Promise<boolean> {
  try {
    await api.setProjectExcluded(name, exclude);
    toast(exclude ? t("„{name}“ zählt nicht mehr in der Gesamtstatistik.", { name }) : t("„{name}“ zählt wieder in der Gesamtstatistik.", { name }), "ok");
    window.dispatchEvent(new CustomEvent(PROJECTS_CHANGED));
    return true;
  } catch (err) {
    toast((err as Error).message, "error");
    return false;
  }
}

// Projekt umbenennen; liefert den neuen Namen oder null
export async function renameProject(name: string): Promise<string | null> {
  const next = (
    await promptDialog({
      title: t("Projekt „{name}“ umbenennen", { name }),
      label: t("Neuer Name"),
      defaultValue: name,
      text: t("Laufende Sitzungen im Projekt bitte vorher beenden. Einstellungen, Zeiterfassung und GPU-Aufträge ziehen mit; im Editor offene Dateien zeigen danach noch auf den alten Pfad."),
      confirmLabel: t("Umbenennen"),
      maxLength: 64,
    })
  )?.trim();
  if (!next || next === name) return null;
  try {
    const r = await api.renameProject(name, next);
    for (const w of r.warnings ?? []) toast(w, "warn");
    toast(t("„{alt}“ heißt jetzt „{neu}“.", { alt: name, neu: r.name }), "ok");
    window.dispatchEvent(new CustomEvent(PROJECTS_CHANGED));
    if (current?.name === name) set({ ...current, name: r.name });
    return r.name;
  } catch (err) {
    toast((err as Error).message, "error");
    return null;
  }
}

// Gesamtstatistik über alle Projekte
let allOpen = false;
export function openAllProjectsStats(): void {
  allOpen = true;
  for (const l of listeners) l();
}

export function ProjectInfoHost() {
  const c = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  const all = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => allOpen,
  );
  return (
    <>
      {all && (
        <AllStatsDialog
          onClose={() => {
            allOpen = false;
            for (const l of listeners) l();
          }}
        />
      )}
      {c && <ProjectInfoDialog key={c.name} name={c.name} initialTab={c.tab} onClose={() => set(null)} />}
    </>
  );
}

// ---------- Formatierung ----------
const num = (n: number) => fmtNum(n);
const compact = (n: number) => new Intl.NumberFormat(locale(), { notation: "compact", maximumFractionDigits: 1 }).format(n);
const fmt = (ms: number) => fmtDateTime(ms);
const fmtDate = (ms: number) => fmtDateL(ms, { dateStyle: "medium" });
const dur = (min: number) => (min < 60 ? `${min} min` : `${num(Math.floor(min / 60))} h ${String(min % 60).padStart(2, "0")} min`);
const CATEGORY_LABEL = { code: t("Code"), daten: t("Daten/Konfiguration"), text: t("Text/Doku") } as const;

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

// ---------- Dialog ----------
function ProjectInfoDialog({ name, initialTab, onClose }: { name: string; initialTab: Tab; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [info, setInfo] = useState<ProjectDetails | null>(null);
  const [stats, setStats] = useState<ProjectStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    // beide gleich laden, damit der zweite Reiter meist schon fertig ist
    api.projectInfo(name).then(
      (r) => alive && setInfo(r),
      (err: Error) => alive && setError(err.message),
    );
    api.projectStats(name).then(
      (r) => alive && setStats(r),
      (err: Error) => alive && setStatsError(err.message),
    );
    return () => {
      alive = false;
    };
  }, [name]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="dialog card project-info" role="dialog" aria-label={t("Infos zu {name}", { name })} onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="row">
          <Info size={18} /> {name}
        </h2>
        <div className="pi-tabs" role="tablist">
          <button role="tab" aria-selected={tab === "overview"} className={tab === "overview" ? "active" : ""} onClick={() => setTab("overview")}>
            <Info size={14} /> {t("Übersicht")}
          </button>
          <button role="tab" aria-selected={tab === "stats"} className={tab === "stats" ? "active" : ""} onClick={() => setTab("stats")}>
            <BarChart3 size={14} /> {t("Statistik")}
          </button>
        </div>
        <div className="pi-body">
          {tab === "overview" ? (
            <Overview info={info} error={error} />
          ) : (
            <StatsView stats={stats} error={statsError} lines={info?.lines ?? null} />
          )}
        </div>
        <div className="row end">
          <button type="button" className="ghost pi-rename" onClick={() => void renameProject(name)}>
            <PenLine size={14} /> {t("Umbenennen …")}
          </button>
          <button type="button" autoFocus onClick={onClose}>
            {t("Schließen")}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Reiter „Übersicht“ ----------
function Overview({ info, error }: { info: ProjectDetails | null; error: string | null }) {
  if (error) return <p className="error">{error}</p>;
  if (!info) return <p className="muted">{t("Zähle Dateien und Zeilen …")}</p>;
  const l = info.lines;
  const groups = (["code", "daten", "text"] as const).map((c) => ({ c, rows: l.languages.filter((x) => x.category === c) })).filter((g) => g.rows.length);
  const otherCode = l.languages.filter((x) => x.category !== "code").reduce((n, x) => n + x.code, 0);
  return (
    <>
      <div className="loc-hero">
        <div className="loc-number">{num(l.totals.code)}</div>
        <div className="muted small">
          {t("Codezeilen ohne Kommentare und Leerzeilen (nur Programmcode)")}
          <br />
          {t("{kommentar} Kommentarzeilen · {leer} Leerzeilen · {dateien} Code-Dateien", { kommentar: num(l.totals.comment), leer: num(l.totals.blank), dateien: num(l.totals.files) })}
          {otherCode > 0 && (
            <>
              <br />
              {t("mit Daten/Konfiguration und Text zusammen: {n} Zeilen", { n: num(l.totals.code + otherCode) })}
            </>
          )}
        </div>
      </div>
      <dl className="about-facts">
        {info.description && <Fact label={t("Beschreibung")}>{info.description}</Fact>}
        <dt>{t("Ordner")}</dt>
        <dd className="ellipsis" title={info.path}>
          {info.path}
        </dd>
        <Fact label={t("Dateien")}>
          {num(l.files)} ({formatBytes(l.bytes)}){l.source === "git" ? t(", laut git ohne Ignoriertes") : t(", ohne node_modules, dist & Co.")}
        </Fact>
        <Fact label={t("Geändert")}>{fmt(info.lastChange)}</Fact>
        {info.template && <Fact label={t("Vorlage")}>{info.template}</Fact>}
        {info.git ? (
          <>
            <Fact label="git">
              {t("Branch {branch}", { branch: info.git.branch })} · {tn(info.git.commits, "1 Commit", "{n} Commits")}
              {info.git.changes > 0 ? " · " + t("{n} geändert", { n: info.git.changes }) : ""}
              {info.git.ahead > 0 ? ` · ↑${info.git.ahead}` : ""}
              {info.git.behind > 0 ? ` · ↓${info.git.behind}` : ""}
            </Fact>
            {info.git.remote && (
              <>
                <dt>Remote</dt>
                <dd className="ellipsis" title={info.git.remote}>
                  {info.git.remote}
                </dd>
              </>
            )}
          </>
        ) : (
          <Fact label="git">{t("kein git-Repo")}</Fact>
        )}
      </dl>
      {groups.length > 0 ? (
        <div className="loc-table-wrap">
          <table className="table loc-table">
            <thead>
              <tr>
                <th>{t("Sprache")}</th>
                <th>{t("Dateien")}</th>
                <th>{t("Code")}</th>
                <th>{t("Kommentar")}</th>
                <th>{t("Leer")}</th>
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.c}>
                <tr className="loc-group">
                  <td colSpan={5}>{CATEGORY_LABEL[g.c]}</td>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.name}>
                    <td>{r.name}</td>
                    <td>{num(r.files)}</td>
                    <td>{num(r.code)}</td>
                    <td>{num(r.comment)}</td>
                    <td>{num(r.blank)}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      ) : (
        <p className="muted">{t("Keine Dateien mit bekannter Sprache gefunden.")}</p>
      )}
      <p className="muted tiny">
        {t("Die große Zahl zählt nur die Gruppe „Code“ (Programmiersprachen), nicht Konfiguration, JSON, YAML, Text oder Markdown.")}
        {l.skipped > 0 ? " " + t("{n} Datei(en) übersprungen (binär, über 2 MB oder generiert wie package-lock.json).", { n: num(l.skipped) }) : ""}
        {l.truncated ? " " + t("Abgebrochen nach Zeit- oder Dateigrenze, Zahlen sind unvollständig.") : ""} {t("Gezählt in {n} ms.", { n: num(l.durationMs) })}
      </p>
    </>
  );
}

// ---------- Reiter „Statistik“ ----------
function StatsView({ stats: s, error, lines }: { stats: ProjectStats | null; error: string | null; lines: LineStats | null }) {
  if (error) return <p className="error">{error}</p>;
  if (!s) return <p className="muted">{t("Werte git-Verlauf und KI-Sitzungen aus …")}</p>;
  const tm = s.time;
  return (
    <>
      <div className="loc-hero">
        <div className="loc-number">{dur(tm.totalMin)}</div>
        <div className="muted small">
          {t("investierte Zeit (geschätzt)")}
          <br />
          {tn(s.activeDays, "1 aktiver Tag", "{n} aktive Tage")} · {tn(s.longestStreak, "längste Serie 1 Tag", "längste Serie {n} Tage")}
        </div>
      </div>
      <dl className="about-facts">
        <Fact label={t("Erstellt")}>{s.created ? `${fmtDate(s.created)} (${s.createdSource})` : t("unbekannt")}</Fact>
        {s.lastActivity && <Fact label={t("Zuletzt aktiv")}>{fmt(s.lastActivity)}</Fact>}
        <Fact label={t("Mit KI")}>{tm.aiMin ? dur(tm.aiMin) : "–"}</Fact>
        <Fact label={t("Laut git")}>{tm.gitMin ? t("{dauer} (aus Commit-Abständen)", { dauer: dur(tm.gitMin) }) : "–"}</Fact>
        <Fact label={t("Gemessen")}>
          {tm.trackedMin ? dur(tm.trackedMin) : "–"}
          {tm.trackedSince ? <span className="muted"> · {t("Zeiterfassung seit {datum}", { datum: fmtDate(tm.trackedSince) })}</span> : <span className="muted"> · {t("Zeiterfassung startet ab jetzt")}</span>}
        </Fact>
      </dl>

      {lines && <LanguageBar languages={lines.languages} />}

      <WeekChart weeks={s.weeks} />

      <div className="pi-columns">
        {s.git && (
          <section>
            <h3>git</h3>
            <dl className="about-facts">
              <Fact label={t("Commits")}>{num(s.git.commits)}</Fact>
              <Fact label={t("Zeilen")}>
                <span className="pi-plus">+{num(s.git.added)}</span> / <span className="pi-minus">−{num(s.git.removed)}</span>
              </Fact>
              {s.git.authors.length > 0 && <Fact label={t("Autoren")}>{s.git.authors.map((a) => `${a.name} (${num(a.commits)})`).join(", ")}</Fact>}
            </dl>
            {s.git.topFiles.length > 0 && (
              <>
                <div className="muted tiny">{t("Am häufigsten geändert")}</div>
                <ol className="pi-list">
                  {s.git.topFiles.map((f) => (
                    <li key={f.path} title={f.path}>
                      <span className="ellipsis">{f.path}</span>
                      <span className="muted">{num(f.changes)}×</span>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
        )}
        <section>
          <h3>{t("KI-Sitzungen")}</h3>
          {s.ai.sessions === 0 ? (
            <p className="muted small">{t("Keine Verläufe auf dem Server gefunden.")}</p>
          ) : (
            <dl className="about-facts">
              <Fact label={t("Sitzungen")}>{num(s.ai.sessions)}</Fact>
              <Fact label={t("Anfragen")}>{num(s.ai.prompts)}</Fact>
              <Fact label={t("Tokens")}>
                {t("{rein} rein · {raus} raus", { rein: compact(s.ai.tokensIn), raus: compact(s.ai.tokensOut) })}
              </Fact>
              {s.ai.profiles.length > 0 && <Fact label={t("Profile")}>{s.ai.profiles.map((p) => `${p.name} (${num(p.sessions)})`).join(", ")}</Fact>}
              {s.ai.models.length > 0 && <Fact label={t("Modelle")}>{s.ai.models.map((m) => m.name).join(", ")}</Fact>}
            </dl>
          )}
        </section>
      </div>

      <p className="muted tiny">
        {t("Zeit = Arbeitsblöcke aus allen Quellen, Überschneidungen zählen einmal. KI: Nachrichten im Abstand unter 15 min. git: Commits im Abstand unter 2 h, plus 30 min vor dem ersten Commit eines Blocks. Gemessen: Minuten mit Eingabe im Terminal oder gespeicherter Datei in AgentDeck. Sitzungen, die nur auf dem PC liefen, sieht der Server nicht.")}{" "}
        {s.truncated ? t("Abgebrochen nach Zeitgrenze, Werte sind unvollständig.") + " " : ""}
        {t("Ausgewertet in {n} ms.", { n: num(s.durationMs) })}
      </p>
    </>
  );
}

// Balken je Woche (eine Reihe, daher ohne Legende; Hover zeigt Wert und Commits)
function WeekChart({ weeks }: { weeks: ProjectStats["weeks"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const W = 520;
  const H = 120;
  const pad = { l: 4, r: 4, t: 8, b: 18 };
  const max = Math.max(60, ...weeks.map((w) => w.minutes));
  const slot = (W - pad.l - pad.r) / weeks.length;
  const bw = Math.max(4, slot - 4);
  const y = (m: number) => pad.t + (H - pad.t - pad.b) * (1 - m / max);
  const base = H - pad.b;
  const bar = (x: number, top: number) => {
    const h = base - top;
    if (h <= 0) return "";
    const r = Math.min(4, h, bw / 2);
    return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${base}Z`;
  };
  const kw = (ms: number) => t("Woche ab {datum}", { datum: fmtDateL(ms, { day: "2-digit", month: "2-digit" }) });
  const h = hover !== null ? weeks[hover] : null;
  const total = weeks.reduce((n, w) => n + w.minutes, 0);

  return (
    <section className="pi-chart">
      <div className="row">
        <h3 className="grow">{t("Aktivität je Woche (letzte 26 Wochen)")}</h3>
        <button className="ghost small" onClick={() => setAsTable((v) => !v)}>
          {asTable ? t("Als Diagramm") : t("Als Tabelle")}
        </button>
      </div>
      {total === 0 ? (
        <p className="muted small">{t("In den letzten 26 Wochen keine Aktivität.")}</p>
      ) : asTable ? (
        <div className="loc-table-wrap">
          <table className="table loc-table">
            <thead>
              <tr>
                <th>{t("Woche")}</th>
                <th>{t("Zeit")}</th>
                <th>{t("Commits")}</th>
              </tr>
            </thead>
            <tbody>
              {weeks
                .filter((w) => w.minutes || w.commits)
                .map((w) => (
                  <tr key={w.start}>
                    <td>{kw(w.start)}</td>
                    <td>{dur(w.minutes)}</td>
                    <td>{num(w.commits)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="pi-tip small" aria-live="polite">
            {h ? (
              <>
                <strong>{kw(h.start)}</strong>: {dur(h.minutes)} · {tn(h.commits, "1 Commit", "{n} Commits")}
              </>
            ) : (
              <span className="muted">{t("Balken antippen oder darüberfahren für Details · höchster Wert {wert}", { wert: dur(Math.max(...weeks.map((w) => w.minutes))) })}</span>
            )}
          </div>
          <svg className="pi-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Investierte Zeit je Woche")} onMouseLeave={() => setHover(null)}>
            <line x1={pad.l} x2={W - pad.r} y1={base} y2={base} className="pi-axis" />
            {weeks.map((w, i) => {
              const x = pad.l + i * slot + (slot - bw) / 2;
              return (
                <g key={w.start}>
                  <path d={bar(x, y(w.minutes))} className={`pi-bar ${hover === i ? "hover" : ""}`} />
                  {w.minutes === 0 && w.commits > 0 && <circle cx={x + bw / 2} cy={base - 3} r={2} className="pi-bar" />}
                  <rect
                    x={pad.l + i * slot}
                    y={0}
                    width={slot}
                    height={H}
                    fill="transparent"
                    onMouseEnter={() => setHover(i)}
                    onClick={() => setHover(i)}
                  />
                </g>
              );
            })}
            {[0, 13, 25].map((i) => (
              <text key={i} x={pad.l + i * slot + slot / 2} y={H - 4} className="pi-label" textAnchor={i === 0 ? "start" : i === 25 ? "end" : "middle"}>
                {fmtDateL(weeks[i]!.start, { day: "2-digit", month: "2-digit" })}
              </text>
            ))}
          </svg>
        </>
      )}
    </section>
  );
}

// Sprachen als Leiste wie bei GitHub: Anteil an den Codezeilen (nur Programmcode).
// Farben folgen der Sprache (GitHub-Linguist-Farben), nicht dem Rang; TSX zählt zu TypeScript, JSX zu JavaScript.
const LANG_COLOR: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572a5",
  PHP: "#4f5d95",
  Shell: "#89e051",
  PowerShell: "#012456",
  CSS: "#663399",
  "SCSS/Less": "#c6538c",
  HTML: "#e34c26",
  "Vue/Svelte": "#41b883",
  SQL: "#e38c00",
  Go: "#00add8",
  Rust: "#dea584",
  Java: "#b07219",
  Kotlin: "#a97bff",
  "C#": "#178600",
  C: "#555555",
  "C++": "#f34b7d",
  Lua: "#000080",
  Ruby: "#701516",
  Dart: "#00b4ab",
  Swift: "#f05138",
  Dockerfile: "#384d54",
  Makefile: "#427819",
  Batch: "#c1f12e",
};
const MERGE: Record<string, string> = { TSX: "TypeScript", JSX: "JavaScript" };
const OTHER_COLOR = "#8b949e";

function LanguageBar({ languages }: { languages: LineStats["languages"] }) {
  const sums = new Map<string, number>();
  for (const l of languages) {
    if (l.category !== "code" || l.code === 0) continue;
    const name = MERGE[l.name] ?? l.name;
    sums.set(name, (sums.get(name) ?? 0) + l.code);
  }
  const total = [...sums.values()].reduce((a, b) => a + b, 0);
  if (!total) return null;
  const sorted = [...sums.entries()].sort((a, b) => b[1] - a[1]);
  // höchstens 8 Einträge, der Rest als „Andere“
  const shown = sorted.slice(0, sorted.length > 8 ? 7 : 8);
  const rest = sorted.slice(shown.length).reduce((n, [, v]) => n + v, 0);
  const items = [...shown.map(([name, v]) => ({ name, v, color: LANG_COLOR[name] ?? OTHER_COLOR })), ...(rest ? [{ name: t("Andere"), v: rest, color: OTHER_COLOR }] : [])];
  const pct = (v: number) => {
    const p = (v / total) * 100;
    return p < 0.1 ? `<${fmtNum(0.1, { minimumFractionDigits: 1 })} %` : `${fmtNum(p, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`;
  };
  return (
    <section>
      <h3>{t("Sprachen")}</h3>
      <div className="lang-bar" role="img" aria-label={items.map((i) => `${i.name} ${pct(i.v)}`).join(", ")}>
        {items.map((i) => (
          <span key={i.name} style={{ width: `${(i.v / total) * 100}%`, background: i.color }} title={t("{sprache}: {anteil} ({n} Zeilen)", { sprache: i.name, anteil: pct(i.v), n: num(i.v) })} />
        ))}
      </div>
      <ul className="lang-legend">
        {items.map((i) => (
          <li key={i.name} title={t("{n} Codezeilen", { n: num(i.v) })}>
            <span className="lang-dot" style={{ background: i.color }} />
            <strong>{i.name}</strong> <span className="muted">{pct(i.v)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- Gesamtstatistik ----------
type AllSort = "totalMin" | "code" | "commits" | "aiSessions" | "lastActivity" | "name";

function AllStatsDialog({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<AllProjectsStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<AllSort>("totalMin");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    api.allProjectsStats().then(
      (r) => alive && setData(r),
      (err: Error) => alive && setError(err.message),
    );
    return () => {
      alive = false;
    };
  }, [reload]);

  const toggle = async (name: string, exclude: boolean) => {
    if (await setExcludedFromTotals(name, exclude)) setReload((n) => n + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const tot = data?.totals;
  const rows = data
    ? [...data.projects].sort((a, b) =>
        sort === "name" ? a.name.localeCompare(b.name, locale()) : ((b[sort] ?? 0) as number) - ((a[sort] ?? 0) as number),
      )
    : [];
  const th = (key: AllSort, label: string) => (
    <th>
      <button className={`link-btn ${sort === key ? "active" : ""}`} onClick={() => setSort(key)} title={t("Danach sortieren")}>
        {label}
        {sort === key ? " ▾" : ""}
      </button>
    </th>
  );

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="dialog card project-info" role="dialog" aria-label={t("Statistik aller Projekte")} onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="row">
          <BarChart3 size={18} /> {t("Alle Projekte")}
        </h2>
        <div className="pi-body">
          {error && <p className="error">{error}</p>}
          {!data && !error && <p className="muted">{t("Werte alle Projekte aus … Beim ersten Mal kann das eine Weile dauern.")}</p>}
          {data && tot && (
            <>
              <div className="pi-hero-row">
                <div className="loc-hero">
                  <div className="loc-number">{dur(tot.totalMin)}</div>
                  <div className="muted small">
                    {t("investierte Zeit (geschätzt)")}
                    <br />
                    {tn(tot.activeDays, "1 aktiver Tag", "{n} aktive Tage")} · {tn(tot.projects, "1 Projekt", "{n} Projekte")}
                  </div>
                </div>
                <div className="loc-hero">
                  <div className="loc-number">{num(tot.code)}</div>
                  <div className="muted small">
                    {t("Codezeilen ohne Kommentare")}
                    <br />
                    {t("{n} Code-Dateien", { n: num(tot.files) })}
                  </div>
                </div>
              </div>
              <dl className="about-facts">
                <Fact label={t("Mit KI")}>{tot.aiMin ? dur(tot.aiMin) : "–"}</Fact>
                <Fact label={t("Commits")}>
                  {num(tot.commits)} · <span className="pi-plus">+{num(tot.added)}</span> / <span className="pi-minus">−{num(tot.removed)}</span> {t("Zeilen")}
                </Fact>
                <Fact label={t("KI-Sitzungen")}>
                  {t("{sitzungen} · {anfragen} Anfragen · {rein} Tokens rein · {raus} raus", { sitzungen: num(tot.aiSessions), anfragen: num(tot.prompts), rein: compact(tot.tokensIn), raus: compact(tot.tokensOut) })}
                </Fact>
              </dl>

              <LanguageBar languages={data.languages} />
              <WeekChart weeks={data.weeks} />

              <section>
                <h3>{t("Projekte")}</h3>
                <div className="loc-table-wrap">
                  <table className="table loc-table all-table">
                    <thead>
                      <tr>
                        {th("name", t("Projekt"))}
                        {th("totalMin", t("Zeit"))}
                        {th("code", t("Code"))}
                        {th("commits", t("Commits"))}
                        {th("aiSessions", t("KI"))}
                        {th("lastActivity", t("Zuletzt"))}
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.name}>
                          <td>
                            <button className="link-btn" onClick={() => openProjectInfo(r.name, "stats")} title={t("Statistik dieses Projekts")}>
                              {r.name}
                            </button>
                          </td>
                          <td>{r.totalMin ? dur(r.totalMin) : "–"}</td>
                          <td>{num(r.code)}</td>
                          <td>{num(r.commits)}</td>
                          <td>{num(r.aiSessions)}</td>
                          <td>{r.lastActivity ? fmtDate(r.lastActivity) : "–"}</td>
                          <td>
                            <button className="icon-btn" title={t("Nicht in die Gesamtstatistik")} onClick={() => void toggle(r.name, true)}>
                              <EyeOff size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              {data.excluded.length > 0 && (
                <section>
                  <h3>{t("Nicht mitgezählt ({n})", { n: data.excluded.length })}</h3>
                  <ul className="excluded-list">
                    {data.excluded.map((n) => (
                      <li key={n}>
                        <span>{n}</span>
                        <button className="ghost small" onClick={() => void toggle(n, false)}>
                          <Eye size={13} /> {t("Wieder mitzählen")}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <p className="muted tiny">
                {t("Zeit je Projekt zusammengezählt; arbeiten zwei Sitzungen gleichzeitig an verschiedenen Projekten, zählt die Zeit doppelt. Archivierte Projekte zählen nicht mit.")}
                {data.truncated ? " " + t("Abgebrochen nach Zeitgrenze, Werte sind unvollständig.") : ""} {t("Ausgewertet in {n} ms.", { n: num(data.durationMs) })}
              </p>
            </>
          )}
        </div>
        <div className="row end">
          <button type="button" autoFocus onClick={onClose}>
            {t("Schließen")}
          </button>
        </div>
      </div>
    </div>
  );
}
