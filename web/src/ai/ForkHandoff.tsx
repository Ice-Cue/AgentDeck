// Dialoge „Gespräch abzweigen“ und „Arbeit übergeben“ (Knöpfe in der Leiste über dem Terminal).
import { GitFork, Send } from "lucide-react";
import { type FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { type HandoffInfo, MAX_PROMPT, type TerminalInfo } from "../../../shared/src/api.ts";
import { t } from "../../../shared/src/i18n.ts";
import { api, type ProfileView, type ProviderView } from "../api.ts";
import { openTerminalSession } from "../layout/workbench.ts";
import { toast } from "../state/store.ts";
import { sessionLabel, useTerminals } from "../terminal/useTerminals.ts";
import { startAiSession } from "./NewAiSession.tsx";
import { useWorktree, WorktreeField } from "./WorktreeField.tsx";

type Request = { kind: "fork" | "handoff"; term: TerminalInfo; panelId?: string };
let current: Request | null = null;
const listeners = new Set<() => void>();
function set(r: Request | null) {
  current = r;
  for (const l of listeners) l();
}
export const openFork = (term: TerminalInfo, panelId?: string) => set({ kind: "fork", term, panelId });
export const openHandoff = (term: TerminalInfo, panelId?: string) => set({ kind: "handoff", term, panelId });

export function ForkHandoffHost() {
  const r = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  if (!r) return null;
  const close = () => set(null);
  return r.kind === "fork" ? <ForkDialog key={r.term.id} r={r} onClose={close} /> : <HandoffDialog key={r.term.id} r={r} onClose={close} />;
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
}

function ForkDialog({ r, onClose }: { r: Request; onClose: () => void }) {
  const sameFolder = r.term.canFork === "folder";
  const wt = useWorktree(r.term.cwd, { preferOn: true, carry: true });
  const option = sameFolder ? undefined : wt.option;
  const [busy, setBusy] = useState(false);
  useEscape(onClose);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.forkAi(r.term.id, option);
      for (const w of res.warnings) toast(w, "warn");
      openTerminalSession(res.id, r.panelId);
      onClose();
    } catch (err) {
      toast((err as Error).message, "error");
      setBusy(false);
    }
  };
  return (
    <div className="overlay" onMouseDown={onClose}>
      <form className="dialog card" role="dialog" aria-label={t("Gespräch abzweigen")} onMouseDown={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2 className="row">
          <GitFork size={18} /> {t("Gespräch abzweigen")}
        </h2>
        <p className="muted">
          {t("Startet eine zweite Sitzung, die den ganzen bisherigen Verlauf kennt. „{name}“ läuft unverändert weiter, so probierst du einen anderen Weg aus.", { name: sessionLabel(r.term) })}
        </p>
        {sameFolder ? (
          <p className="muted small">{t("{anbieter} kann nur im selben Ordner abzweigen. Für eine eigene Arbeitskopie nimm „Arbeit übergeben“ mit einer neuen Sitzung.", { anbieter: r.term.providerName ?? "KI" })}</p>
        ) : (
          <WorktreeField s={wt} />
        )}
        {wt.info !== null && !option && <p className="warn small">{t("Beide Sitzungen arbeiten dann im selben Ordner und können sich gegenseitig Dateien ändern.")}</p>}
        <div className="row end">
          <button type="button" className="ghost" onClick={onClose}>
            {t("Abbrechen")}
          </button>
          <button type="submit" disabled={busy || wt.info === null} autoFocus>
            {busy ? t("Starte …") : t("Abzweigen")}
          </button>
        </div>
      </form>
    </div>
  );
}

type Task = "build" | "review" | "free";
const taskText = (task: Task): string =>
  task === "build"
    ? t("Setze den folgenden Plan um. Prüfe vorher kurz, ob er zum aktuellen Stand der Dateien passt, und frag nach, wenn etwas unklar ist.")
    : task === "review"
      ? t("Prüfe die folgende Arbeit einer anderen KI-Sitzung. Sieh dir die Änderungen in diesem Ordner an (auch mit git diff), suche Fehler und offene Punkte und nenne sie nach Wichtigkeit. Ändere noch nichts.")
      : "";

function HandoffDialog({ r, onClose }: { r: Request; onClose: () => void }) {
  const { terminals } = useTerminals();
  const [profiles, setProfiles] = useState<ProfileView[]>([]);
  const [providers, setProviders] = useState<ProviderView[]>([]);
  const [vaultPath, setVaultPath] = useState("");
  const [target, setTarget] = useState(""); // p:<profil> | s:<sitzung>
  const [task, setTask] = useState<Task>("build");
  const [instruction, setInstruction] = useState(() => taskText("build"));
  const [info, setInfo] = useState<HandoffInfo | null>(null);
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const wt = useWorktree(r.term.cwd, { carry: true });
  useEscape(onClose);

  useEffect(() => {
    void Promise.all([api.profiles(), api.providers(), api.folders()]).then(
      ([p, prov, f]) => {
        setProviders(prov.providers);
        const usable = p.profiles.filter((x) => prov.providers.some((y) => y.id === x.providerId && y.enabled && y.installed && y.promptArgs));
        setProfiles(usable);
        setVaultPath(f.vault);
        // Vorschlag: ein anderes Werkzeug als das der Quelle
        const first = usable.find((x) => x.providerId !== r.term.providerId) ?? usable[0];
        if (first) setTarget((cur) => cur || `p:${first.id}`);
      },
      (err: Error) => toast(err.message, "error"),
    );
    api.handoff(r.term.id).then(
      (h) => {
        setInfo(h);
        setContent(h.text);
      },
      (err: Error) => toast(err.message, "error"),
    );
  }, [r.term.id, r.term.providerId]);

  const others = terminals.filter((x) => x.kind === "ai" && x.endedAt === null && x.id !== r.term.id && !x.host);
  const isNew = target.startsWith("p:");
  const other = others.find((x) => target === `s:${x.id}`);
  const message = [
    instruction.trim(),
    content.trim() && `--- ${t("Übergabe aus „{name}“ ({anbieter})", { name: sessionLabel(r.term), anbieter: r.term.providerName ?? "KI" })} ---\n\n${content.trim()}`,
    // Eine laufende Sitzung in einem anderen Ordner sieht die Dateien sonst nicht
    other && other.cwd !== r.term.cwd && t("Der Ordner der übergebenden Sitzung ist {ordner}.", { ordner: r.term.cwd }),
  ]
    .filter(Boolean)
    .join("\n\n");
  const tooLong = message.length > MAX_PROMPT;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (isNew) {
        const profile = profiles.find((p) => `p:${p.id}` === target);
        if (!profile) return;
        const id = await startAiSession({
          profile,
          provider: providers.find((p) => p.id === profile.providerId),
          wiki: r.term.cwd === vaultPath,
          cwd: r.term.cwd,
          includeWiki: r.term.includeWiki,
          vaultPath,
          nearPanelId: r.panelId,
          worktree: wt.option,
          prompt: message,
        });
        if (id) onClose();
      } else if (other) {
        await api.sendAi(other.id, message);
        toast(t("An „{name}“ übergeben.", { name: sessionLabel(other) }), "info");
        openTerminalSession(other.id, r.panelId);
        onClose();
      }
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <form className="dialog card wide handoff" role="dialog" aria-label={t("Arbeit übergeben")} onMouseDown={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2 className="row">
          <Send size={18} /> {t("Arbeit übergeben")}
        </h2>
        <label>
          {t("An")}
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <optgroup label={t("Neue Sitzung")}>
              {profiles.map((p) => (
                <option key={p.id} value={`p:${p.id}`}>
                  {providers.find((x) => x.id === p.providerId)?.name ?? p.providerId} · {p.name}
                </option>
              ))}
            </optgroup>
            {others.length > 0 && (
              <optgroup label={t("Laufende Sitzung")}>
                {others.map((x) => (
                  <option key={x.id} value={`s:${x.id}`}>
                    {sessionLabel(x)} · {x.providerName} · {x.profileName}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <label>
          {t("Aufgabe")}
          <select
            value={task}
            onChange={(e) => {
              const v = e.target.value as Task;
              setTask(v);
              setInstruction(taskText(v));
            }}
          >
            <option value="build">{t("Umsetzen")}</option>
            <option value="review">{t("Prüfen")}</option>
            <option value="free">{t("Eigene Anweisung")}</option>
          </select>
        </label>
        <textarea rows={3} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder={t("Was soll die andere Sitzung tun?")} aria-label={t("Anweisung")} />
        <label>
          {info?.source === "screen" ? t("Inhalt (sichtbarer Bildschirm, bitte kürzen)") : t("Inhalt (letzte Antwort der KI)")}
          <textarea rows={10} value={info ? content : t("Lade …")} disabled={!info} onChange={(e) => setContent(e.target.value)} />
        </label>
        {isNew && <WorktreeField s={wt} />}
        {tooLong && <p className="warn small">{t("Der Text ist zu lang ({n} von höchstens {max} Zeichen).", { n: message.length, max: MAX_PROMPT })}</p>}
        <div className="row end">
          <button type="button" className="ghost" onClick={onClose}>
            {t("Abbrechen")}
          </button>
          <button type="submit" disabled={busy || !info || !target || !message || tooLong}>
            {busy ? t("Starte …") : t("Übergeben")}
          </button>
        </div>
      </form>
    </div>
  );
}
