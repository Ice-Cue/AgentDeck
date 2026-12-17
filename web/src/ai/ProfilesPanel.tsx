// Panel "profiles": Kontoprofile (nach Ziel und Anbieter gruppiert) und Anbieter-Vorlagen.
import { Bot, Download, KeyRound, LogIn, Pencil, Plus, RotateCcw, Server, Trash2 } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { type Profile, Provider } from "../../../shared/src/docs.ts";
import type { ServerEvent } from "../../../shared/src/api.ts";
import { api, type InstallJob, type ProfileView, type ProviderView } from "../api.ts";
import { toast, useAppState, useExpert } from "../state/store.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { slugify, uniqueId } from "../ui/files.ts";
import { openTerminalSession } from "../layout/workbench.ts";
import { newAiSession } from "./NewAiSession.tsx";
import { ModelsForm, modelsIssues } from "./ModelsForm.tsx";
import { t } from "../../../shared/src/i18n.ts";
import { rich } from "../ui/rich.tsx";

const LF = "\n";

export function ProfilesPanel() {
  const [profiles, setProfiles] = useState<ProfileView[]>([]);
  const [providers, setProviders] = useState<ProviderView[]>([]);
  const [root, setRoot] = useState("");
  const [editing, setEditing] = useState<Profile | "neu" | null>(null);
  const [editingProvider, setEditingProvider] = useState<Provider | "neu" | null>(null);
  const [editingModels, setEditingModels] = useState<ProfileView | null>(null);
  const [tab, setTab] = useState<"profile" | "anbieter" | "regeln">("profile");
  const [job, setJob] = useState<InstallJob | null>(null);

  // Aktion "Gemeinsame Regeln bearbeiten" öffnet diesen Reiter
  useEffect(() => {
    const on = (e: Event) => {
      const wanted = (e as CustomEvent<string>).detail;
      if (wanted === "regeln" || wanted === "profile" || wanted === "anbieter") setTab(wanted);
    };
    window.addEventListener("agentdeck:profiles-tab", on);
    return () => window.removeEventListener("agentdeck:profiles-tab", on);
  }, []);

  const reload = useCallback(async () => {
    try {
      const [p, prov] = await Promise.all([api.profiles(), api.providers()]);
      setProfiles(p.profiles);
      setRoot(p.profilesRoot);
      setProviders(prov.providers);
      setJob(prov.job);
      for (const w of [...p.warnings, ...prov.warnings]) toast(w, "warn");
    } catch (err) {
      toast((err as Error).message, "error");
    }
  }, []);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    void reload();
  }, [reload]);

  // Fortschritt einer Installation live verfolgen
  useEffect(() => {
    const on = (e: Event) => {
      const ev = (e as CustomEvent<ServerEvent>).detail;
      if (ev.type !== "cli-install") return;
      void api.installJob().then((r) => {
        setJob(r.job);
        if (r.job && !r.job.running) void reloadRef.current();
      });
    };
    window.addEventListener("agentdeck:event", on);
    return () => window.removeEventListener("agentdeck:event", on);
  }, []);

  if (editing) {
    return (
      <div className="panel-scroll">
        <ProfileForm
          initial={editing === "neu" ? null : editing}
          providers={providers}
          profiles={profiles}
          root={root}
          onDone={async () => {
            setEditing(null);
            await reload();
          }}
        />
      </div>
    );
  }
  if (editingModels) {
    return (
      <div className="panel-scroll">
        <ModelsEditor profile={editingModels} provider={providers.find((x) => x.id === editingModels.providerId)} onDone={() => setEditingModels(null)} />
      </div>
    );
  }
  if (editingProvider) {
    return (
      <div className="panel-scroll">
        <ProviderForm
          initial={editingProvider === "neu" ? null : editingProvider}
          providers={providers}
          onDone={async () => {
            setEditingProvider(null);
            await reload();
          }}
        />
      </div>
    );
  }

  // Anmeldung (z. B. ChatGPT-Konto per Gerätecode) in eigenem Terminal
  const login = async (p: ProfileView) => {
    try {
      const r = await api.loginAi(p.id);
      for (const w of r.warnings) toast(w, "warn");
      openTerminalSession(r.id);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const remove = async (p: ProfileView) => {
    if (!(await confirmDialog({ title: t("Profil „{name}“ löschen?", { name: p.name }), confirmLabel: t("Löschen"), danger: true }))) return;
    const configDir = await confirmDialog({
      title: t("Config-Ordner ebenfalls löschen?"),
      text: t("{ordner} enthält Login, Verlauf und Einstellungen dieses Kontos. „Abbrechen“ lässt den Ordner stehen.", { ordner: p.configDir }),
      confirmLabel: t("Ordner löschen"),
      danger: true,
    });
    const key = p.apiKeyMasked
      ? await confirmDialog({ title: t("Gespeicherten API-Schlüssel löschen?"), confirmLabel: t("Schlüssel löschen"), danger: true })
      : false;
    try {
      await api.deleteProfile(p.id, { configDir, key });
      toast(t("Profil „{name}“ gelöscht", { name: p.name }), "ok");
      await reload();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="panel-scroll stack">
      <div className="segmented">
        <button className={tab === "profile" ? "on" : ""} onClick={() => setTab("profile")}>
          {t("Profile")}
        </button>
        <button className={tab === "anbieter" ? "on" : ""} onClick={() => setTab("anbieter")}>
          {t("Anbieter")}
        </button>
        <button className={tab === "regeln" ? "on" : ""} onClick={() => setTab("regeln")}>
          {t("Gemeinsame Regeln")}
        </button>
      </div>

      {tab === "regeln" ? (
        <SharedRules />
      ) : tab === "profile" ? (
        <>
          <div className="row">
            <button onClick={() => setEditing("neu")}>
              <Plus size={15} /> {t("Neues Profil")}
            </button>
            <span className="muted small grow">{t("Jedes Profil hat einen eigenen Config-Ordner, also eigenen Login, Verlauf und Einstellungen. Mehrere Profile laufen gleichzeitig.")}</span>
          </div>
          {profiles.length === 0 && <p className="muted">{t("Noch keine Profile.")}</p>}
          {providers
            .filter((prov) => profiles.some((p) => p.providerId === prov.id))
            .map((prov) => (
              <section key={prov.id} className="stack">
                <h3>
                  {t("Lokal · {name}", { name: prov.name })} {!prov.installed && <span className="badge warn">{t("nicht installiert")}</span>}
                </h3>
                <table className="table">
                  <tbody>
                    {profiles
                      .filter((p) => p.providerId === prov.id)
                      .map((p) => (
                        <tr key={p.id}>
                          <td>
                            <span className="color-dot" ref={(el) => el?.style.setProperty("background", p.color)} /> <strong>{p.name}</strong>
                            <div className="muted tiny">
                              {p.auth === "apikey" ? t("API-Schlüssel {schluessel}", { schluessel: p.apiKeyMasked ?? t("(fehlt)") }) : t("Login im Terminal")} · {p.configDir}
                              {p.includeWiki ? ` · ${t("Wiki standardmäßig eingebunden")}` : ""}
                            </div>
                          </td>
                          <td className="actions">
                            {p.auth === "login" && prov.loginArgs && (
                              <button className="icon-btn" title={t("Anmelden (öffnet ein Terminal mit Link und Code)")} disabled={!prov.installed} onClick={() => void login(p)}>
                                <LogIn size={15} />
                              </button>
                            )}
                            {prov.modelsFile && (
                              <button className="icon-btn" title={t("Modelle und eigene Endpunkte ({datei})", { datei: prov.modelsFile })} onClick={() => setEditingModels(p)}>
                                <Server size={15} />
                              </button>
                            )}
                            <button className="icon-btn" title={t("KI-Sitzung starten")} onClick={() => void newAiSession()}>
                              <Bot size={15} />
                            </button>
                            <button
                              className="icon-btn"
                              title={t("Bearbeiten")}
                              onClick={() => {
                                // Nur das gespeicherte Profil bearbeiten; apiKeyMasked ist reine Anzeige und
                                // würde beim Speichern als unbekanntes Feld abgelehnt
                                const { apiKeyMasked: _m, ...stored } = p;
                                setEditing(stored);
                              }}
                            >
                              <Pencil size={15} />
                            </button>
                            <button className="icon-btn danger-text" title={t("Löschen")} onClick={() => void remove(p)}>
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </section>
            ))}
          <p className="muted tiny">{t("Profile für SSH-Hosts folgen in Phase 14.")}</p>
        </>
      ) : (
        <>
          <div className="row">
            <button onClick={() => setEditingProvider("neu")}>
              <Plus size={15} /> {t("Anbieter hinzufügen")}
            </button>
            <span className="muted small grow">
              {t("Installiert wird pro Benutzer (ohne Root-Rechte) und nur über geprüfte offizielle Wege. Update-Kanal unter Einstellungen → KI-Sitzungen.")}
            </span>
          </div>
          {job && (
            <div className={`notice ${job.running || job.ok ? "" : "warn"}`}>
              <strong>
                {(() => {
                  const params = {
                    name: providers.find((p) => p.id === job.provider)?.name ?? job.provider,
                    status: job.running ? t("läuft …") : job.ok ? t("fertig") : t("fehlgeschlagen"),
                  };
                  return job.action === "install" ? t("Installation von {name}: {status}", params) : t("Entfernen von {name}: {status}", params);
                })()}
              </strong>
              <pre className="install-log">{job.log.join(LF)}</pre>
            </div>
          )}
          <table className="table">
            <tbody>
              {providers.map((p) => (
                <tr key={p.id} className={p.enabled ? "" : "muted"}>
                  <td>
                    <span className="color-dot" ref={(el) => el?.style.setProperty("background", p.color)} /> <strong>{p.name}</strong>{" "}
                    {p.verified ? <span className="badge">{t("geprüft")}</span> : <span className="badge warn">{t("nicht geprüft")}</span>}
                    {!p.enabled && <span className="badge">{t("deaktiviert")}</span>}
                    <div className="muted tiny">
                      <code>{p.command}</code> · {p.installed ? t("installiert") : t("nicht installiert")}
                      {p.configDirEnv ? ` · ${p.configDirEnv}` : ` · ${t("keine Config-Variable")}`}
                      {p.imageRefFormat ? ` · ${t("Bilder als {format}", { format: p.imageRefFormat })}` : ` · ${t("keine Bilder per Pfad")}`}
                      {p.modified ? ` · ${t("angepasst")}` : ""}
                    </div>
                  </td>
                  <td className="actions">
                    {p.installable ? (
                      <>
                        <button
                          className="ghost"
                          disabled={job?.running}
                          onClick={async () => {
                            try {
                              await api.installProvider(p.id, "install");
                            } catch (err) {
                              toast((err as Error).message, "error");
                            }
                          }}
                        >
                          <Download size={14} /> {p.installed ? t("Aktualisieren") : t("Installieren")}
                        </button>
                        {p.installed && (
                          <button
                            className="ghost danger-text"
                            disabled={job?.running}
                            onClick={async () => {
                              const ok = await confirmDialog({
                                title: t("{name} entfernen?", { name: p.name }),
                                text: t("Die Config-Ordner der Profile (Login, Verlauf) bleiben erhalten."),
                                confirmLabel: t("Entfernen"),
                                danger: true,
                              });
                              if (ok) await api.installProvider(p.id, "uninstall").catch((err: Error) => toast(err.message, "error"));
                            }}
                          >
                            {t("Entfernen")}
                          </button>
                        )}
                      </>
                    ) : (
                      !p.installed && <span className="muted tiny">{t("Installationsweg noch nicht geprüft")}</span>
                    )}
                    <button className="icon-btn" title={t("Bearbeiten")} onClick={() => setEditingProvider(p)}>
                      <Pencil size={15} />
                    </button>
                    {p.builtin && p.modified && (
                      <button
                        className="icon-btn"
                        title={t("Original wiederherstellen")}
                        onClick={async () => {
                          await api.putProviders(providers.filter((x) => x.id !== p.id));
                          await reload();
                        }}
                      >
                        <RotateCcw size={15} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

function ProfileForm({ initial, providers, profiles, root, onDone }: { initial: Profile | null; providers: ProviderView[]; profiles: ProfileView[]; root: string; onDone: () => Promise<void> }) {
  const expert = useExpert();
  const layouts = useAppState((s) => s.bundle?.layouts);
  const firstProvider = providers.find((p) => p.enabled) ?? providers[0];
  const [p, setP] = useState<Profile>(
    initial ?? {
      id: "",
      name: "",
      providerId: firstProvider?.id ?? "claude",
      color: firstProvider?.color ?? "#5aa9ff",
      target: "local",
      auth: "login",
      configDir: "",
      includeWiki: false,
    },
  );
  const [dirTouched, setDirTouched] = useState(!!initial);
  const [key, setKey] = useState("");
  const masked = initial ? profiles.find((x) => x.id === initial.id)?.apiKeyMasked ?? null : null;
  const provider = providers.find((x) => x.id === p.providerId);
  const autoDir = `${root}/${p.providerId}/${slugify(p.name, "profil")}`;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // Anzeigefelder (z. B. apiKeyMasked) nie mitschicken, der Server prüft streng
    const { apiKeyMasked: _masked, ...stored } = p as Profile & { apiKeyMasked?: unknown };
    const profile: Profile = {
      ...stored,
      id: initial?.id ?? uniqueId(`${p.providerId}-${slugify(p.name, "profil")}`, profiles.map((x) => x.id)),
      configDir: dirTouched && p.configDir ? p.configDir : autoDir,
      ...(p.defaultCwd ? {} : { defaultCwd: undefined }),
      ...(p.layoutTemplate ? {} : { layoutTemplate: undefined }),
    };
    try {
      const r = await api.putProfile(JSON.parse(JSON.stringify(profile)) as Profile);
      for (const w of r.warnings ?? []) toast(w, "warn");
      if (profile.auth === "apikey" && key.trim()) await api.setApiKey(profile.id, key.trim());
      toast(t("Profil „{name}“ gespeichert", { name: profile.name }), "ok");
      await onDone();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <form className="stack form-narrow" onSubmit={submit}>
      <h2>{initial ? t("Profil „{name}“ bearbeiten", { name: initial.name }) : t("Neues Profil")}</h2>
      <label>
        {t("Name")}
        <input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} required maxLength={60} autoFocus placeholder={t("z. B. privat, firma")} />
      </label>
      <div className="row">
        <label className="grow">
          {t("Anbieter")}
          <select
            value={p.providerId}
            disabled={!!initial}
            onChange={(e) => {
              const prov = providers.find((x) => x.id === e.target.value);
              setP({ ...p, providerId: e.target.value, color: prov?.color ?? p.color, auth: prov?.apiKeyEnv ? p.auth : "login" });
            }}
          >
            {providers.map((x) => (
              <option key={x.id} value={x.id} disabled={!x.enabled}>
                {x.name}
                {x.enabled ? "" : ` (${t("deaktiviert")})`}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Farbe")}
          <input type="color" value={p.color} onChange={(e) => setP({ ...p, color: e.target.value })} />
        </label>
      </div>
      <label>
        {t("Anmeldeart")}
        <select value={p.auth} onChange={(e) => setP({ ...p, auth: e.target.value as Profile["auth"] })}>
          <option value="login">{t("Login im Terminal (AgentDeck speichert nichts)")}</option>
          <option value="apikey" disabled={!provider?.apiKeyEnv}>
            {t("API-Schlüssel")}
            {provider?.apiKeyEnv ? ` (${provider.apiKeyEnv})` : ` (${t("nicht unterstützt")})`}
          </option>
        </select>
      </label>
      {p.auth === "login" && provider?.loginHint && <p className="muted small">{provider.loginHint}</p>}
      {p.auth === "apikey" && (
        <label>
          {t("API-Schlüssel")} {masked && <span className="muted tiny">{t("(gespeichert: {schluessel}; leer lassen = behalten)", { schluessel: masked })}</span>}
          <span className="row">
            <input type="password" className="grow" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" placeholder={masked ? t("neuen Schlüssel eingeben zum Ersetzen") : t("Schlüssel einfügen")} />
            {masked && initial && (
              <button
                type="button"
                className="ghost danger-text"
                onClick={async () => {
                  if (await confirmDialog({ title: t("API-Schlüssel löschen?"), confirmLabel: t("Löschen"), danger: true })) {
                    await api.deleteApiKey(initial.id);
                    toast(t("Schlüssel gelöscht"), "ok");
                    await onDone();
                  }
                }}
              >
                <KeyRound size={14} /> {t("Löschen")}
              </button>
            )}
          </span>
          <span className="muted tiny">{t("Liegt als Datei mit Rechten 600 auf dem Server und wird nie wieder angezeigt. Eine zusätzliche Verschlüsselung mit einem Schlüssel auf demselben Server brächte kaum Schutz.")}</span>
        </label>
      )}
      <label className="switch">
        <input type="checkbox" checked={p.includeWiki} onChange={(e) => setP({ ...p, includeWiki: e.target.checked })} />
        <span>{t("Wiki standardmäßig einbinden")}</span>
      </label>
      {/* in Basic zugeklappt: Ordner und Layout-Vorlage braucht man selten */}
      <details className="profile-advanced" open={expert || undefined}>
        <summary>{t("Erweitert")}</summary>
        <label>
          {t("Config-Ordner")}
          <input
            value={dirTouched ? p.configDir : autoDir}
            onChange={(e) => {
              setDirTouched(true);
              setP({ ...p, configDir: e.target.value });
            }}
            disabled={!!initial}
          />
          <span className="muted tiny">{provider?.configDirEnv ? t("Wird als {variable} übergeben.", { variable: provider.configDirEnv }) : t("Dieser Anbieter kennt keine Config-Variable.")}</span>
        </label>
        <label>
          {t("Standard-Arbeitsordner")} <span className="muted tiny">{t("(leer = Projektordner)")}</span>
          <input value={p.defaultCwd ?? ""} onChange={(e) => setP({ ...p, defaultCwd: e.target.value })} placeholder="/home/deck/projekte" />
        </label>
        <label>
          {t("Layout-Vorlage beim Start einer Sitzung")}
          <select value={p.layoutTemplate ?? ""} onChange={(e) => setP({ ...p, layoutTemplate: e.target.value || undefined })}>
            <option value="">{t("– aktuelles Layout behalten –")}</option>
            {(layouts ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      </details>
      <div className="row end">
        <button type="button" className="ghost" onClick={() => void onDone()}>
          {t("Abbrechen")}
        </button>
        <button type="submit">{t("Speichern")}</button>
      </div>
    </form>
  );
}

// Gemeinsame Regeldatei aller Profile (bis zum Editor in Phase 6 als einfaches Textfeld)
function SharedRules() {
  const [content, setContent] = useState<string | null>(null);
  const [path, setPath] = useState("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    api.sharedRules().then(
      (r) => {
        setContent(r.content);
        setPath(r.path);
      },
      (err: Error) => toast(err.message, "error"),
    );
  }, []);
  if (content === null) return <p className="muted">{t("Lade …")}</p>;
  return (
    <div className="stack">
      <p className="muted small">
        {t(
          "Gilt für alle Profile: wird in jedem Profil-Ordner als Anweisungsdatei des Anbieters verknüpft (bei Claude Code als {datei}). Projekt- und Wiki-Regeln stehen zusätzlich in der {datei} des jeweiligen Ordners.",
          { datei: "CLAUDE.md" },
        )}{" "}
        {t("Datei:")} <code>{path}</code>
      </p>
      <textarea
        className="rules-editor"
        value={content}
        spellCheck={false}
        onChange={(e) => {
          setContent(e.target.value);
          setDirty(true);
        }}
      />
      <div className="row end">
        <button
          disabled={!dirty}
          onClick={async () => {
            try {
              const r = await api.putSharedRules(content);
              for (const w of r.warnings) toast(w, "warn");
              setDirty(false);
              toast(t("Gemeinsame Regeln gespeichert. Gilt für neu gestartete Sitzungen."), "ok");
            } catch (err) {
              toast((err as Error).message, "error");
            }
          }}
        >
          {t("Speichern")}
        </button>
      </div>
    </div>
  );
}

// Modell-Datei eines Profils (pi: models.json mit eigenen Endpunkten). Der Profil-Ordner ist im
// Explorer gesperrt, darum ein eigener Editor: "Einfach" als Formular (Assistent), "JSON" für alles
// andere. Gespeichert wird nur gültiges JSON ohne offene Punkte.
function ModelsEditor({ profile, provider, onDone }: { profile: ProfileView; provider: ProviderView | undefined; onDone: () => void }) {
  const [content, setContent] = useState<string | null>(null);
  const [path, setPath] = useState("");
  const [exists, setExists] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [view, setView] = useState<"einfach" | "json">("einfach");
  useEffect(() => {
    api.profileModels(profile.id).then(
      (r) => {
        // Neue Datei: im Formular leer beginnen statt mit dem Platzhalter-Server der Vorlage
        setContent(r.exists ? r.content : `${JSON.stringify({ $schema: "https://pi.dev/schemas/models.schema.json", providers: {} }, null, 2)}\n`);
        setPath(r.path);
        setExists(r.exists);
        setDirty(false);
      },
      (err: Error) => toast(err.message, "error"),
    );
  }, [profile.id]);
  if (content === null) return <p className="muted">{t("Lade …")}</p>;
  let jsonError = "";
  try {
    JSON.parse(content);
  } catch (err) {
    jsonError = (err as Error).message;
  }
  const issues = jsonError ? [] : modelsIssues(content);
  const change = (c: string) => {
    setContent(c);
    setDirty(true);
  };
  const close = async () => {
    if (dirty && !(await confirmDialog({ title: t("Ungespeicherte Änderungen verwerfen?"), confirmLabel: t("Verwerfen"), danger: true }))) return;
    onDone();
  };
  return (
    <div className="stack">
      <h2>
        {t("Modelle · {anbieter} · {profil}", { anbieter: provider?.name ?? profile.providerId, profil: profile.name })}
      </h2>
      <div className="segmented">
        <button className={view === "einfach" ? "on" : ""} onClick={() => setView("einfach")}>
          {t("Einfach")}
        </button>
        <button className={view === "json" ? "on" : ""} onClick={() => setView("json")}>
          JSON
        </button>
      </div>
      {view === "einfach" ? (
        <ModelsForm content={content} onChange={change} profile={profile} />
      ) : (
        <>
          <p className="muted small">
            {rich(
              t(
                "Für Fortgeschrittene: dieselbe Datei als JSON (Aufbau laut pi-Dokumentation „models.json“). Je Server ein Eintrag unter {providers} mit {baseUrl}, {api} (meist {oc}), {apiKey} ({pikey} = Schlüssel aus dem Profil) und {models}.",
              ),
              {
                providers: <code>providers</code>,
                baseUrl: <code>baseUrl</code>,
                api: <code>api</code>,
                oc: <code>openai-completions</code>,
                apiKey: <code>apiKey</code>,
                pikey: <code>"$PI_API_KEY"</code>,
                models: <code>models</code>,
              },
            )}
          </p>
          <textarea className="rules-editor" value={content} spellCheck={false} onChange={(e) => change(e.target.value)} />
          {jsonError && <p className="danger-text small">{t("JSON-Fehler: {fehler}", { fehler: jsonError })}</p>}
        </>
      )}
      {issues.length > 0 && (
        <div className="notice warn small">
          {t("Vor dem Speichern noch klären:")}
          <ul>
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="muted tiny">
        {t("Datei:")} <code>{path}</code>
        {!exists && ` ${t("(noch nicht angelegt)")}`}
      </p>
      <div className="row end">
        <button type="button" className="ghost" onClick={() => void close()}>
          {t("Schließen")}
        </button>
        <button
          disabled={!dirty || !!jsonError || issues.length > 0}
          onClick={async () => {
            try {
              await api.putProfileModels(profile.id, content);
              setDirty(false);
              setExists(true);
              toast(t("Modelle gespeichert. In laufenden Sitzungen lädt /model die Datei neu."), "ok");
            } catch (err) {
              toast((err as Error).message, "error");
            }
          }}
        >
          {t("Speichern")}
        </button>
      </div>
    </div>
  );
}

// Formularfelder für Anbieter (aus dem Schema, als Daten beschrieben)
const PROVIDER_FIELDS: { key: keyof Provider; label: string; hint?: string; type?: "bool" | "color" | "list" }[] = [
  { key: "name", label: t("Name") },
  { key: "command", label: t("Befehl"), hint: t("Programmname ohne Pfad, z. B. claude") },
  { key: "args", label: t("Zusätzliche Argumente"), hint: t("eines pro Zeile"), type: "list" },
  { key: "configDirEnv", label: t("Config-Variable"), hint: t("z. B. CLAUDE_CONFIG_DIR") },
  { key: "apiKeyEnv", label: t("Variable für API-Schlüssel"), hint: t("z. B. ANTHROPIC_API_KEY") },
  { key: "addDirArg", label: t("Option für Zusatzordner"), hint: t("z. B. --add-dir (für „Wiki einbinden“)") },
  { key: "contextArg", label: t("Option für Zusatzanweisungen"), hint: t("nur ohne Zusatzordner, z. B. --append-system-prompt; „Wiki einbinden“ gibt darüber Wiki-Ordner und Regeln mit") },
  { key: "instructionsFile", label: t("Anweisungsdatei"), hint: t("z. B. CLAUDE.md") },
  { key: "imageRefFormat", label: t("Bildverweis"), hint: t("{pfad} oder @{pfad}; leer = keine Bilder") },
  { key: "modelsFile", label: t("Modell-Datei im Profil-Ordner"), hint: t("z. B. models.json; beim Profil bearbeitbar") },
  { key: "installHint", label: t("Installationshinweis") },
  { key: "loginHint", label: t("Login-Hinweis") },
  { key: "color", label: t("Farbe"), type: "color" },
  { key: "enabled", label: t("Aktiv"), type: "bool" },
  { key: "homeFallback", label: t("HOME pro Profil umbiegen (nur wenn keine Config-Variable)"), hint: t("Achtung: Das Tool sieht dann ein anderes Home; SSH-Schlüssel, git-Einstellungen usw. fehlen dort."), type: "bool" },
];

function ProviderForm({ initial, providers, onDone }: { initial: Provider | null; providers: ProviderView[]; onDone: () => Promise<void> }) {
  const [p, setP] = useState<Provider>(initial ?? { id: "", name: "", command: "", color: "#888888", enabled: true });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const id = initial?.id ?? uniqueId(slugify(p.name, "anbieter"), providers.map((x) => x.id));
    const cleaned = Object.fromEntries(Object.entries({ ...p, id }).filter(([, v]) => v !== "" && v !== undefined && !(Array.isArray(v) && v.length === 0)));
    const parsed = Provider.safeParse(cleaned);
    if (!parsed.success) return toast(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"), "error");
    const list: Provider[] = providers.map(({ installed: _i, installable: _j, ...x }) => x);
    const next = initial ? list.map((x) => (x.id === id ? { ...parsed.data, builtin: x.builtin } : x)) : [...list, parsed.data];
    try {
      await api.putProviders(next);
      toast(t("Anbieter gespeichert"), "ok");
      await onDone();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <form className="stack form-narrow" onSubmit={submit}>
      <h2>{initial ? t("Anbieter „{name}“ bearbeiten", { name: initial.name }) : t("Neuer Anbieter")}</h2>
      {PROVIDER_FIELDS.map((f) => {
        const v = p[f.key];
        if (f.type === "bool") {
          return (
            <label key={f.key} className="switch">
              <input type="checkbox" checked={v === true} onChange={(e) => setP({ ...p, [f.key]: e.target.checked })} />
              <span>
                {f.label}
                {f.hint && <span className="muted tiny"> · {f.hint}</span>}
              </span>
            </label>
          );
        }
        if (f.type === "color") {
          return (
            <label key={f.key} className="row">
              <input type="color" value={String(v ?? "#888888")} onChange={(e) => setP({ ...p, [f.key]: e.target.value })} /> {f.label}
            </label>
          );
        }
        if (f.type === "list") {
          return (
            <label key={f.key}>
              {f.label} {f.hint && <span className="muted tiny">({f.hint})</span>}
              <textarea rows={2} value={((v as string[] | undefined) ?? []).join("\n")} onChange={(e) => setP({ ...p, [f.key]: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} />
            </label>
          );
        }
        return (
          <label key={f.key}>
            {f.label} {f.hint && <span className="muted tiny">({f.hint})</span>}
            <input value={String(v ?? "")} onChange={(e) => setP({ ...p, [f.key]: e.target.value })} disabled={f.key === "command" && !!initial?.builtin} />
          </label>
        );
      })}
      <div className="row end">
        <button type="button" className="ghost" onClick={() => void onDone()}>
          {t("Abbrechen")}
        </button>
        <button type="submit">{t("Speichern")}</button>
      </div>
    </form>
  );
}
