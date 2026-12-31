// Panel "terminal": zeigt eine Sitzung oder bietet die Auswahl an.
// Panel schließen trennt nur; die Sitzung läuft auf dem Server weiter.
import type { IDockviewPanelProps } from "dockview-react";
import { ArrowRightLeft, BookOpen, Bot, FileArchive, FileText, GitBranch, GitFork, Paperclip, Plus, Power, RotateCw, Send, Undo2, Unplug, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.ts";
import { getSetting, toast, useAppState, useSetting } from "../state/store.ts";
import { newAiSession } from "../ai/NewAiSession.tsx";
import { openFork, openHandoff } from "../ai/ForkHandoff.tsx";
import { openWorktrees } from "../projects/Worktrees.tsx";
import { confirmDialog } from "../ui/dialogs.tsx";
import { type AttachmentPreview, formatSize, uploadImages } from "./images.ts";
import { ExtraKeys, useShowExtraKeys } from "./ExtraKeys.tsx";
import { type ConnState, TerminalView } from "./TerminalView.tsx";
import { endReasonText, sessionLabel, useTerminals } from "./useTerminals.ts";
import { cleanTerminalTitle } from "../../../shared/src/terminalTitle.ts";
import type { ServerEvent } from "../../../shared/src/api.ts";
import { t, tn } from "../../../shared/src/i18n.ts";

type Params = { sessionId?: string };

// Zuletzt benutzte Sitzung dieses Browsers (nur Komfort; fehlt sie, bleibt die Auswahl)
const LAST_KEY = "agentdeck.lastTerminal";
function rememberSession(id: string): void {
  try {
    localStorage.setItem(LAST_KEY, id);
  } catch {
    /* ohne Speicher eben nicht */
  }
}
function lastSession(): string | null {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}

export function TerminalPanel({ api: panel, params }: IDockviewPanelProps<Params>) {
  const [sessionId, setSessionId] = useState<string | undefined>(params.sessionId);
  // Verbindungszustand gehört immer zu genau einer Sitzung; beim Wechsel gilt wieder "verbinde"
  const [connState, setConnState] = useState<{ id: string | undefined; state: ConnState }>({ id: params.sessionId, state: { kind: "verbinde" } });
  const conn: ConnState = connState.id === sessionId ? connState.state : { kind: "verbinde" };
  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;
  const setConn = useCallback((state: ConnState) => setConnState({ id: sessionIdRef.current, state }), []);
  const { terminals, serverUp, loaded } = useTerminals();
  const info = terminals.find((term) => term.id === sessionId);
  const focusRef = useRef<() => void>(() => {});

  const choose = useCallback(
    (id: string | undefined) => {
      setSessionId(id);
      panel.updateParameters({ sessionId: id });
      if (id) rememberSession(id);
    },
    [panel],
  );

  // Aktives Panel mit Sitzung = zuletzt benutzt
  useEffect(() => {
    if (sessionId && panel.isActive) rememberSession(sessionId);
    const d = panel.onDidActiveChange((e) => {
      if (e.isActive && sessionIdRef.current) rememberSession(sessionIdRef.current);
    });
    return () => d.dispose();
  }, [panel, sessionId]);

  // Leeres Panel: einmal beim Öffnen an die zuletzt benutzte, noch laufende Sitzung hängen
  // (nicht nach „Trennen“, dann soll die Auswahl stehen bleiben)
  const autoAttach = useSetting<string>("terminal.autoAttach");
  const mobileSetting = useSetting<string>("ui.mobileLayout");
  const deviceKind = useAppState((s) => s.bundle?.device?.kind);
  const mobile = mobileSetting === "on" || (mobileSetting !== "off" && deviceKind === "mobile");
  const autoDone = useRef(params.sessionId !== undefined);
  useEffect(() => {
    if (autoDone.current || sessionId || !loaded) return;
    autoDone.current = true;
    if (autoAttach === "never" || (autoAttach !== "always" && !mobile)) return;
    const last = lastSession();
    const found = last ? terminals.find((x) => x.id === last && x.endedAt === null) : undefined;
    if (found) choose(found.id);
  }, [loaded, sessionId, terminals, autoAttach, mobile, choose]);

  // Profilwechsel (Kontingent knapp): Dieses Panel zeigt danach die neue Sitzung
  useEffect(() => {
    const on = (e: Event) => {
      const ev = (e as CustomEvent<ServerEvent>).detail;
      if (ev.type !== "ai-switched" || ev.oldId !== sessionIdRef.current) return;
      toast(ev.message, ev.ok ? "info" : "warn");
      for (const w of ev.warnings) toast(w, "warn");
      if (ev.newId) choose(ev.newId);
    };
    window.addEventListener("agentdeck:event", on);
    return () => window.removeEventListener("agentdeck:event", on);
  }, [choose]);

  const switchProfile = async (profileId?: string) => {
    if (!sessionId) return;
    const ok = await confirmDialog({
      title: profileId ? t("Gespräch mit anderem Profil fortsetzen?") : t("Gespräch mit einem anderen Profil fortsetzen?"),
      text: t("Die Sitzung wird beendet und das Gespräch mit dem anderen Konto fortgesetzt (Verlauf bleibt erhalten). Arbeitet die KI gerade noch, bricht diese Antwort ab."),
      confirmLabel: t("Wechseln"),
    });
    if (!ok) return;
    try {
      const r = await api.switchAi(sessionId, profileId);
      for (const w of r.warnings) toast(w, "warn");
      choose(r.id);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  // Tab-Titel: Fenstertitel des Programms (z. B. Sitzungsname von Claude), sonst Titel der Sitzung
  const [liveTitle, setLiveTitle] = useState<string>("");
  useEffect(() => setLiveTitle(""), [sessionId]);
  const onTitle = useCallback((title: string) => setLiveTitle(cleanTerminalTitle(title)), []);
  useEffect(() => {
    if (!sessionId) panel.setTitle("Terminal");
    else if (info?.customTitle) panel.setTitle(info.customTitle);
    else if (liveTitle) panel.setTitle(liveTitle);
    else if (info) panel.setTitle(sessionLabel(info));
  }, [info, sessionId, panel, liveTitle]);

  // Beim Aktivieren des Panels die Tastatur ins Terminal holen
  useEffect(() => {
    const d = panel.onDidActiveChange((e) => e.isActive && window.setTimeout(() => focusRef.current(), 0));
    return () => d.dispose();
  }, [panel]);
  // Neu geöffnetes Terminal: Das Panel ist dann oft schon aktiv (kein onDidActiveChange mehr),
  // also die Tastatur direkt holen, sobald xterm bereit ist.
  const onFocusTerminal = useCallback(
    (f: () => void) => {
      focusRef.current = f;
      if (panel.isActive) window.setTimeout(f, 0);
    },
    [panel],
  );

  // Kurze Vorschau eines gerade eingefügten Bildes mit "Rückgängig"
  const [preview, setPreview] = useState<AttachmentPreview | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const on = (e: Event) => {
      const p = (e as CustomEvent<AttachmentPreview>).detail;
      if (p.sessionId !== sessionId) return;
      setPreview(p);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setPreview(null), 8000);
    };
    window.addEventListener("agentdeck:attachment", on);
    return () => {
      window.removeEventListener("agentdeck:attachment", on);
      window.clearTimeout(timer);
    };
  }, [sessionId]);
  const fileInput = useRef<HTMLInputElement>(null);
  const showKeys = useShowExtraKeys();

  const newShell = async () => {
    try {
      const r = await api.newShell();
      choose(r.id);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  if (!sessionId) {
    const running = terminals.filter((term) => term.endedAt === null);
    const defaultCwd = getSetting<string>("ai.defaultCwd");
    return (
      <div className="terminal-chooser">
        {!serverUp && <p className="notice warn">{t("Der tmux-Dienst läuft nicht. Auf dem Server:")} <code>systemctl --user -M deck@ start agentdeck-tmux</code></p>}
        <div className="row wrap">
          <button onClick={() => void newAiSession({ onStarted: choose })}>
            <Bot size={15} /> {t("Neue KI-Sitzung")}
          </button>
          {/* Nur nötig, wenn KI-Sitzungen nicht ohnehin im Wiki starten */}
          {defaultCwd === "projects" && (
            <button className="ghost" onClick={() => void newAiSession({ wiki: true, onStarted: choose })}>
              <BookOpen size={15} /> {t("Wiki-Sitzung")}
            </button>
          )}
          <button className="ghost" onClick={() => void newShell()}>
            <Plus size={15} /> {t("Neue Shell")}
          </button>
        </div>
        {running.length > 0 && <p className="muted small">{t("oder an eine laufende Sitzung anhängen:")}</p>}
        <ul className="session-list">
          {running.map((term) => (
            <li key={term.id}>
              <button className="ghost" onClick={() => choose(term.id)}>
                <strong>{sessionLabel(term)}</strong>
                <span className="muted small"> · {sessionLabel(term) !== term.title ? `${term.title} · ` : ""}{term.cwd}</span>
                {term.viewers.length > 0 && <span className="muted tiny"> · {t("offen auf {geraete}", { geraete: term.viewers.join(", ") })}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const ended = conn.kind === "beendet" || (info !== undefined && info.endedAt !== null);
  return (
    <div className="terminal-panel">
      <div className="terminal-bar" ref={(el) => el?.style.setProperty("--profile-color", info?.color ?? "transparent")}>
        <span className={`dot ${ended ? "off" : conn.kind}`} />
        {info?.providerName && (
          <span className="small profile-label" title={info.title}>
            {info.providerName} · {info.profileName}
          </span>
        )}
        {(info?.includeWiki || info?.isWiki) && (
          <span title={info.isWiki ? t("Wiki-Sitzung") : t("Wiki eingebunden")}>
            <BookOpen size={14} />
          </span>
        )}
        <span className="small">
          {ended
            ? info?.endedAt
              ? endReasonText(info.endReason)
              : conn.kind === "beendet"
                ? conn.message
                : t("beendet")
            : conn.kind === "verbunden"
              ? t("verbunden")
              : conn.kind === "verbinde"
                ? t("verbinde …")
                : t("getrennt · neuer Versuch in {n} s", { n: conn.retryIn })}
        </span>
        {info?.worktree && (
          <button className="badge link-btn" title={t("Arbeitskopie von „{projekt}“: ansehen, übernehmen, entfernen", { projekt: info.worktree.project })} onClick={() => openWorktrees(info.worktree!.project)}>
            <GitBranch size={11} /> {info.worktree.name}
          </button>
        )}
        <span className="muted tiny ellipsis">{info?.cwd}</span>
        {info && info.viewers.length > 1 && <span className="muted tiny">· {tn(info.viewers.length - 1, "auch offen auf 1 weiteren", "auch offen auf {n} weiteren")}</span>}
        <span className="grow" />
        {!ended && (
          <>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                if (files.length) void uploadImages(sessionId, files, "bild");
              }}
            />
            <button className="icon-btn" title={t("Datei anhängen (auch per Ziehen; Bilder auch per Strg+V)")} onClick={() => fileInput.current?.click()}>
              <Paperclip size={15} />
            </button>
          </>
        )}
        {!ended && info?.autoSwitch?.possible && (
          <button className="icon-btn" title={t("Mit anderem Profil fortsetzen (anderes Konto desselben Anbieters, Verlauf bleibt)")} onClick={() => void switchProfile()}>
            <ArrowRightLeft size={15} />
          </button>
        )}
        {!ended && info?.kind === "ai" && (
          <button className="icon-btn" title={t("Arbeit an eine andere Sitzung übergeben …")} onClick={() => openHandoff(info, panel.id)}>
            <Send size={15} />
          </button>
        )}
        {!ended && info?.canFork && (
          <button className="icon-btn" title={t("Gespräch abzweigen (zweiten Weg ausprobieren) …")} onClick={() => openFork(info, panel.id)}>
            <GitFork size={15} />
          </button>
        )}
        <button className="icon-btn" title={t("Trennen (Sitzung läuft weiter)")} onClick={() => choose(undefined)}>
          <Unplug size={15} />
        </button>
        {!ended && (
          <button
            className="icon-btn danger-text"
            title={t("Sitzung beenden")}
            onClick={async () => {
              const ok = await confirmDialog({
                title: t("Sitzung „{name}“ beenden?", { name: info?.title ?? sessionId }),
                text: t("Alle Programme in dieser Sitzung werden beendet. Zum bloßen Schließen das Panel schließen oder trennen."),
                confirmLabel: t("Beenden"),
                danger: true,
              });
              if (ok) await api.endTerminal(sessionId).catch((err: Error) => toast(err.message, "error"));
            }}
          >
            <Power size={15} />
          </button>
        )}
      </div>
      {!ended && (info?.autoSwitch?.offer || info?.autoSwitch?.notice) && (
        <div className="switch-bar">
          <ArrowRightLeft size={14} />
          <span className="grow small">
            {info.autoSwitch.offer ? t("{grund}. Mit {profil} fortsetzen?", { grund: info.autoSwitch.offer.reason, profil: info.autoSwitch.offer.profileName }) : info.autoSwitch.notice}
          </span>
          {info.autoSwitch.offer && <button onClick={() => void switchProfile(info.autoSwitch!.offer!.profileId)}>{t("Zu {profil} wechseln", { profil: info.autoSwitch.offer.profileName })}</button>}
          <button className="icon-btn" title={t("Ausblenden (10 Minuten)")} onClick={() => void api.dismissSwitch(sessionId).catch(() => {})}>
            <X size={14} />
          </button>
        </div>
      )}
      {ended ? (
        <div className="placeholder">
          <p>{t("Diese Sitzung ist {status}.", { status: info ? endReasonText(info.endReason) : t("beendet") })}</p>
          <div className="row">
            <button
              onClick={async () => {
                try {
                  const r = info?.kind === "ai" ? await api.restartAi(sessionId) : await api.restartTerminal(sessionId);
                  if ("warnings" in r) for (const w of r.warnings as string[]) toast(w, "warn");
                  choose(r.id);
                } catch (err) {
                  toast((err as Error).message, "error");
                }
              }}
            >
              <RotateCw size={15} /> {t("Neu starten (gleicher Ordner)")}
            </button>
            <button className="ghost" onClick={() => choose(undefined)}>
              {t("Andere Sitzung wählen")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <TerminalView key={sessionId} sessionId={sessionId} onState={setConn} onTitle={onTitle} onFocusTerminal={onFocusTerminal} />
          {showKeys && <ExtraKeys sessionId={sessionId} />}
        </>
      )}
      {preview && (
        <div className="attach-preview">
          {preview.url ? (
            <img src={preview.url} alt="" />
          ) : preview.result.name.endsWith(".pdf") ? (
            <FileText size={40} className="attach-preview-icon" />
          ) : (
            <FileArchive size={40} className="attach-preview-icon" />
          )}
          <div className="stack">
            <span className="small ellipsis" title={preview.result.relPath}>
              {preview.result.name}
            </span>
            <span className="muted tiny">
              {formatSize(preview.result.size)} · {preview.result.insert ? t("Pfad eingefügt") : t("nur gespeichert")}
            </span>
            <button
              className="ghost"
              onClick={async () => {
                await api.deleteAttachment(sessionId, preview.result.name).catch(() => {});
                setPreview(null);
                toast(t("Anhang gelöscht. Der eingefügte Pfad steht noch im Terminal; bitte selbst entfernen."), "info");
              }}
            >
              <Undo2 size={14} /> {t("Rückgängig")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
