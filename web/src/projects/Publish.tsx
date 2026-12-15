// Dialog „Zu GitHub hochladen“: zeigt den git-Stand, committet auf Wunsch alle Änderungen und pusht.
// Ohne Remote kann ein neues GitHub-Repo angelegt werden (Standard privat). Aufruf: openPublish(name).
import { CloudUpload, ExternalLink } from "lucide-react";
import { type FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import type { ProjectGitStatus, PublishResult } from "../../../shared/src/projects.ts";
import { api } from "../api.ts";
import { toast } from "../state/store.ts";
import { PROJECTS_CHANGED } from "./ProjectInfo.tsx";
import { t, tn } from "../../../shared/src/i18n.ts";

let current: string | null = null;
const listeners = new Set<() => void>();
function set(v: string | null) {
  current = v;
  for (const l of listeners) l();
}
export function openPublish(name: string): void {
  set(name);
}

export function PublishHost() {
  const name = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  return name ? <PublishDialog key={name} name={name} onClose={() => set(null)} /> : null;
}

const STATUS_LABEL: Record<string, string> = { M: t("geändert"), A: t("neu"), D: t("gelöscht"), R: t("umbenannt"), "??": t("neu"), "?": t("neu"), U: t("Konflikt") };

function PublishDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const [s, setS] = useState<ProjectGitStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [commit, setCommit] = useState(true);
  const [message, setMessage] = useState("");
  const [repoName, setRepoName] = useState(name);
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [busy, setBusy] = useState(false);
  const [allowSensitive, setAllowSensitive] = useState(false);
  const [result, setResult] = useState<PublishResult | null>(null);

  const load = () =>
    api.projectGitStatus(name).then(
      (r) => {
        setS(r);
        setRepoName(r.suggestedName.replace(/[^A-Za-z0-9._-]/g, "-").replace(/^[^A-Za-z0-9]+/, "") || "projekt");
      },
      (err: Error) => setError(err.message),
    );
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  const needsCommit = !!s && (s.changesTotal > 0 || !s.hasCommits);
  const willCommit = needsCommit && (commit || !s?.hasCommits);
  const needsCreate = !!s && !s.remote;
  const nothingToDo = !!s && s.remote !== null && !willCommit && s.ahead === 0 && s.upstream;
  const blockedBySensitive = willCommit && !!s && s.sensitive.length > 0 && !allowSensitive;
  const canSubmit = !!s && !busy && !blockedBySensitive && (!willCommit || message.trim().length > 0) && (!needsCreate || (s.gh.available && /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(repoName))) && !nothingToDo;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await api.publishProject(name, {
        ...(willCommit ? { message: message.trim(), ...(allowSensitive ? { allowSensitive: true } : {}) } : {}),
        ...(needsCreate ? { create: { name: repoName, visibility } } : {}),
      });
      setResult(r);
      if (r.ok) {
        toast(t("„{name}“ hochgeladen.", { name }), "ok");
        setMessage("");
        window.dispatchEvent(new CustomEvent(PROJECTS_CHANGED));
        await load();
      }
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={() => !busy && onClose()}>
      <form className="dialog card project-info" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2 className="row">
          <CloudUpload size={18} /> {t("{name} zu GitHub hochladen", { name })}
        </h2>
        <div className="pi-body">
          {error && <p className="error">{error}</p>}
          {!s && !error && <p className="muted">{t("Lese git-Stand …")}</p>}
          {s && (
            <>
              <dl className="about-facts">
                <dt>git</dt>
                <dd>{s.isGit ? (s.hasCommits ? t("Branch {branch}", { branch: s.branch ?? "?" }) : t("Branch {branch} (noch kein Commit)", { branch: s.branch ?? "?" })) : t("noch kein git-Repo – wird angelegt (Branch main)")}</dd>
                <dt>GitHub</dt>
                <dd>
                  {s.remoteUrl ? (
                    <a href={s.remoteUrl} target="_blank" rel="noopener noreferrer">
                      {s.remoteUrl.replace(/^https:\/\//, "")} <ExternalLink size={12} />
                    </a>
                  ) : s.remote ? (
                    s.remote
                  ) : (
                    t("noch kein Repo verbunden")
                  )}
                </dd>
                {s.remote && (
                  <>
                    <dt>{t("Stand auf GitHub")}</dt>
                    <dd>
                      {s.ahead > 0
                        ? tn(s.ahead, "1 Commit noch nicht hochgeladen", "{n} Commits noch nicht hochgeladen")
                        : s.upstream
                          ? t("alle Commits sind oben")
                          : t("Branch noch nicht hochgeladen")}
                      {s.behind > 0 ? " · " + tn(s.behind, "1 neuerer Commit auf GitHub – vorher holen (git pull)", "{n} neuere Commits auf GitHub – vorher holen (git pull)") : ""}
                    </dd>
                  </>
                )}
              </dl>

              {needsCommit && (
                <section>
                  <h3>
                    {tn(s.changesTotal, "1 nicht eingecheckte Änderung", "{n} nicht eingecheckte Änderungen")}
                  </h3>
                  <ul className="pi-list publish-changes">
                    {s.changes.map((c) => (
                      <li key={c.path} className={s.sensitive.includes(c.path) ? "sensitive" : ""}>
                        <span className="ellipsis" title={c.path}>
                          {c.path}
                        </span>
                        <span className="muted">{STATUS_LABEL[c.status] ?? c.status}</span>
                      </li>
                    ))}
                    {s.changesTotal > s.changes.length && <li className="muted">{t("… und {n} weitere", { n: s.changesTotal - s.changes.length })}</li>}
                  </ul>
                  {willCommit && s.sensitive.length > 0 && (
                    <div className="notice warn small">
                      <strong>{t("Achtung:")}</strong>{" "}
                      {tn(s.sensitive.length, "1 Datei sieht nach Schlüsseln oder Zugangsdaten aus ({dateien}). Am besten in die .gitignore eintragen.", "{n} Dateien sehen nach Schlüsseln oder Zugangsdaten aus ({dateien}). Am besten in die .gitignore eintragen.", { dateien: s.sensitive.join(", ") })}
                      <label className="switch">
                        <input type="checkbox" checked={allowSensitive} onChange={(e) => setAllowSensitive(e.target.checked)} />
                        <span>{t("Trotzdem mit hochladen")}</span>
                      </label>
                    </div>
                  )}
                  {s.hasCommits && (
                    <label className="switch">
                      <input type="checkbox" checked={commit} onChange={(e) => setCommit(e.target.checked)} />
                      <span>{t("Alle Änderungen committen und mit hochladen")}</span>
                    </label>
                  )}
                  {willCommit && (
                    <label>
                      {t("Commit-Nachricht")}
                      <textarea rows={2} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={t("Was wurde geändert?")} autoFocus maxLength={2000} />
                    </label>
                  )}
                </section>
              )}

              {needsCreate && (
                <section>
                  <h3>{t("Neues GitHub-Repo")}</h3>
                  {s.gh.available ? (
                    <>
                      <label>
                        {t("Name")} {s.gh.user ? <span className="muted">({s.gh.user}/…)</span> : null}
                        <input value={repoName} onChange={(e) => setRepoName(e.target.value.trim())} maxLength={100} />
                      </label>
                      <div className="row wrap">
                        <label className="switch">
                          <input type="radio" name="vis" checked={visibility === "private"} onChange={() => setVisibility("private")} />
                          <span>{t("Privat")}</span>
                        </label>
                        <label className="switch">
                          <input type="radio" name="vis" checked={visibility === "public"} onChange={() => setVisibility("public")} />
                          <span>{t("Öffentlich")}</span>
                        </label>
                      </div>
                      {visibility === "public" && <p className="warn small">{t("Öffentlich: Jeder kann den gesamten Inhalt und die Geschichte sehen. Vorher prüfen, dass nichts Persönliches drin ist.")}</p>}
                    </>
                  ) : (
                    <p className="warn small">{t("Die GitHub-CLI ist nicht angemeldet. Im Terminal „gh auth login“ ausführen oder selbst ein Remote „origin“ eintragen.")}</p>
                  )}
                </section>
              )}

              {nothingToDo && <p className="muted">{t("Alles ist schon hochgeladen.")}</p>}

              {result && (
                <section>
                  <h3>{result.ok ? t("Erledigt") : (result.error ?? t("Fehlgeschlagen"))}</h3>
                  {result.ok && result.remoteUrl && (
                    <p>
                      <a href={result.remoteUrl} target="_blank" rel="noopener noreferrer">
                        {t("Auf GitHub öffnen")} <ExternalLink size={12} />
                      </a>
                    </p>
                  )}
                  {result.log && <pre className="publish-log">{result.log}</pre>}
                </section>
              )}
            </>
          )}
        </div>
        <div className="row end">
          <button type="button" className="ghost" onClick={onClose} disabled={busy}>
            {t("Schließen")}
          </button>
          <button type="submit" disabled={!canSubmit}>
            <CloudUpload size={14} /> {busy ? t("Lade hoch …") : needsCreate ? t("Repo anlegen und hochladen") : willCommit ? t("Committen und hochladen") : t("Hochladen")}
          </button>
        </div>
      </form>
    </div>
  );
}
