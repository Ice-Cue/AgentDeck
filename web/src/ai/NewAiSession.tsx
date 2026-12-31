// Dialog "Neue KI-Sitzung" bzw. "Wiki-Sitzung": Profil, Ordner, Wiki einbinden.
import { BookOpen, Bot } from "lucide-react";
import { type FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { api, type ProfileView, type ProviderView } from "../api.ts";
import { applyTemplateById, openTerminalSession } from "../layout/workbench.ts";
import { toast } from "../state/store.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { wikiApi } from "../wiki/wikiApi.ts";
import type { WorktreeOption } from "../../../shared/src/api.ts";
import { t } from "../../../shared/src/i18n.ts";
import { useWorktree, WorktreeField } from "./WorktreeField.tsx";

interface Request {
  wiki: boolean;
  cwd?: string;
  nearPanelId?: string;
  groupId?: string; // in diesen Bereich öffnen (z. B. „+ Öffnen“ in einem leeren Bereich)
  // Wenn gesetzt, zeigt der Aufrufer die Sitzung selbst an (z. B. im eigenen Panel)
  onStarted?: (id: string) => void;
  resolve: (id: string | null) => void;
}

let current: Request | null = null;
const listeners = new Set<() => void>();
function set(r: Request | null) {
  current = r;
  for (const l of listeners) l();
}

// Öffnet den Dialog; startet die Sitzung und zeigt sie in einem Terminal-Panel.
export function newAiSession(opts: { wiki?: boolean; cwd?: string; nearPanelId?: string; groupId?: string; onStarted?: (id: string) => void } = {}): Promise<string | null> {
  return new Promise((resolve) => set({ wiki: opts.wiki ?? false, ...opts, resolve }));
}

export interface StartOptions {
  profile: ProfileView;
  provider: ProviderView | undefined;
  wiki: boolean;
  cwd: string;
  includeWiki: boolean;
  vaultPath: string;
  nearPanelId?: string;
  groupId?: string;
  worktree?: WorktreeOption;
  prompt?: string; // erste Nachricht (Übergabe)
  onStarted?: (id: string) => void;
}

// Startet die Sitzung und zeigt sie an (Dialog und Schnellstart); null = bei der Rückfrage zum Wiki abgebrochen
export async function startAiSession(opts: StartOptions): Promise<string | null> {
  const { profile, provider, cwd, includeWiki, vaultPath } = opts;
  const wikiAccess = opts.wiki || cwd === vaultPath || (includeWiki && (!!provider?.addDirArg || !!provider?.contextArg));
  if (wikiAccess) {
    const st = await wikiApi.status().catch(() => null);
    if (st?.git && st.backupEnabled && st.dirty.length > 0) {
      const shown = st.dirty.slice(0, 12);
      const ok = await confirmDialog({
        title: t("Ungesicherte Änderungen im Wiki"),
        text: (
          <>
            <p>{t("Vor der Sitzung werden diese Änderungen als Commit „Manuelle Änderung – Datum“ gesichert. So zeigt das Wiki-Panel danach nur, was die KI geändert hat.")}</p>
            <ul className="plain-list small">
              {shown.map((d) => (
                <li key={d.path}>
                  <code>{d.status}</code> {d.path}
                </li>
              ))}
              {st.dirty.length > shown.length && <li>{t("… und {n} weitere", { n: st.dirty.length - shown.length })}</li>}
            </ul>
          </>
        ),
        confirmLabel: t("Sichern und starten"),
      });
      if (!ok) return null;
    }
  }
  const r = await api.startAi({ profileId: profile.id, wiki: opts.wiki, ...(opts.wiki ? {} : { cwd, includeWiki, ...(opts.worktree ? { worktree: opts.worktree } : {}) }), ...(opts.prompt ? { prompt: opts.prompt } : {}) });
  for (const w of r.warnings) toast(w, "warn");
  if (profile.layoutTemplate) applyTemplateById(profile.layoutTemplate);
  if (opts.onStarted && !profile.layoutTemplate) opts.onStarted(r.id);
  else openTerminalSession(r.id, opts.nearPanelId, opts.groupId);
  return r.id;
}

export function NewAiSessionHost() {
  const req = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  if (!req) return null;
  return <NewAiSessionDialog key={String(req.wiki)} req={req} />;
}

function NewAiSessionDialog({ req }: { req: Request }) {
  const [profiles, setProfiles] = useState<ProfileView[] | null>(null);
  const [providers, setProviders] = useState<ProviderView[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [vaultExists, setVaultExists] = useState(true);
  const [profileId, setProfileId] = useState("");
  const [cwd, setCwd] = useState(req.cwd ?? "");
  const [includeWiki, setIncludeWiki] = useState(false);
  const [vaultPath, setVaultPath] = useState("");
  const [defaultCwd, setDefaultCwd] = useState("");
  const [busy, setBusy] = useState(false);
  const worktree = useWorktree(req.wiki ? "" : cwd);

  useEffect(() => {
    void Promise.all([api.profiles(), api.providers(), api.folders()]).then(([p, prov, f]) => {
      setProfiles(p.profiles);
      setProviders(prov.providers);
      setFolders(f.folders);
      setVaultExists(f.vaultExists);
      setVaultPath(f.vault);
      setDefaultCwd(f.defaultCwd);
      const first = p.profiles[0];
      if (first) {
        setProfileId(first.id);
        setIncludeWiki(first.includeWiki);
        if (!req.cwd) setCwd(first.defaultCwd || f.defaultCwd);
      }
    }, (err: Error) => toast(err.message, "error"));
  }, [req.cwd]);

  const profile = profiles?.find((p) => p.id === profileId);
  const provider = providers.find((p) => p.id === profile?.providerId);
  const close = (id: string | null) => {
    set(null);
    req.resolve(id);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    try {
      const id = await startAiSession({ profile, provider, wiki: req.wiki, cwd, includeWiki, vaultPath, nearPanelId: req.nearPanelId, groupId: req.groupId, worktree: worktree.option, onStarted: req.onStarted });
      if (id) close(id);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={() => close(null)}>
      <form className="dialog card" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && close(null)}>
        <h2 className="row">
          {req.wiki ? <BookOpen size={18} /> : <Bot size={18} />} {req.wiki ? t("Wiki-Sitzung") : t("Neue KI-Sitzung")}
        </h2>
        {profiles === null ? (
          <p className="muted">{t("Lade Profile …")}</p>
        ) : profiles.length === 0 ? (
          <p className="muted">{t("Noch kein Profil angelegt. Bitte zuerst im Panel „Profile“ ein Profil anlegen.")}</p>
        ) : (
          <>
            <label>
              {t("Profil")}
              <select
                value={profileId}
                onChange={(e) => {
                  setProfileId(e.target.value);
                  const p = profiles.find((x) => x.id === e.target.value);
                  if (p) {
                    setIncludeWiki(p.includeWiki);
                    if (!req.cwd) setCwd(p.defaultCwd || defaultCwd);
                  }
                }}
                autoFocus
              >
                {profiles.map((p) => {
                  const prov = providers.find((x) => x.id === p.providerId);
                  return (
                    <option key={p.id} value={p.id}>
                      {prov?.name ?? p.providerId} · {p.name}
                      {p.auth === "apikey" ? ` (${t("API-Schlüssel")})` : ""}
                    </option>
                  );
                })}
              </select>
            </label>
            {provider && !provider.installed && <p className="warn small">{t("„{befehl}“ ist nicht installiert.", { befehl: provider.command })} {provider.installHint}</p>}
            {req.wiki ? (
              <p className="muted small">{t("Startet direkt im Wiki (Vault).")}{!vaultExists && ` ${t("Der Vault ist noch nicht eingerichtet.")}`}</p>
            ) : (
              <>
                <label>
                  {t("Ordner")}
                  <input list="ai-folders" value={cwd} onChange={(e) => setCwd(e.target.value)} placeholder="/home/deck/projekte/…" />
                  <datalist id="ai-folders">
                    {folders.map((f) => (
                      <option key={f} value={f} />
                    ))}
                  </datalist>
                </label>
                {cwd === vaultPath && <p className="muted tiny">{t("Startet im Wiki; dort liegt auch die CLAUDE.md.")}</p>}
                <label className="switch">
                  <input type="checkbox" checked={includeWiki} onChange={(e) => setIncludeWiki(e.target.checked)} disabled={!vaultExists || cwd === vaultPath} />
                  <span>{provider && !provider.addDirArg && !provider.contextArg ? t("Wiki einbinden (dieser Anbieter kennt keinen Zusatzordner)") : t("Wiki einbinden")}</span>
                </label>
                <WorktreeField s={worktree} />
                {!vaultExists && <p className="muted tiny">{t("Der Vault-Ordner fehlt noch (Einstellung des Wiki-Pfads prüfen).")}</p>}
              </>
            )}
            {profile?.auth === "login" && provider?.loginHint && <p className="muted tiny">{t("Anmeldung: {hinweis}", { hinweis: provider.loginHint })}</p>}
          </>
        )}
        <div className="row end">
          <button type="button" className="ghost" onClick={() => close(null)}>
            {t("Abbrechen")}
          </button>
          <button type="submit" disabled={busy || !profile}>
            {busy ? t("Starte …") : t("Starten")}
          </button>
        </div>
      </form>
    </div>
  );
}
