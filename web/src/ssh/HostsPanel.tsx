// Panel „SSH-Hosts“: Hosts verwalten und testen. Verwaltete Hosts schreibt der Server
// nach ~/.ssh/agentdeck_hosts (Include in ~/.ssh/config); Hosts aus ~/.ssh/config
// lassen sich übernehmen, ihre Verbindung bleibt dort.
import { CheckCircle2, Import, KeyRound, Pencil, Plus, RefreshCw, ShieldCheck, SquareTerminal, Trash2, Wifi, XCircle } from "lucide-react";
import { type FormEvent, useCallback, useState } from "react";
import { HOST_ID_RE, type SshHost, type SshHostInfo, type SshHostsResponse, type SshKeyInfo, type SshTestResult } from "../../../shared/src/ssh.ts";
import { api } from "../api.ts";
import { openTerminalSession } from "../layout/workbench.ts";
import { toast } from "../state/store.ts";
import { choiceDialog, confirmDialog } from "../ui/dialogs.tsx";
import { useSshReload } from "./useSsh.ts";
import { t, tn } from "../../../shared/src/i18n.ts";

const strip = (h: SshHostInfo): SshHost => {
  const { effective: _e, configError: _c, ...rest } = h;
  return rest;
};

export function HostsPanel() {
  const [data, setData] = useState<SshHostsResponse | null>(null);
  const [keys, setKeys] = useState<SshKeyInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tests, setTests] = useState<Record<string, SshTestResult | "läuft">>({});
  const [edit, setEdit] = useState<{ host: SshHost; isNew: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const [h, k] = await Promise.all([api.sshHosts(), api.sshKeys().catch(() => null)]);
      setData(h);
      if (k) setKeys(k.keys);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  useSshReload(() => void load());

  const save = async (hosts: SshHost[]) => {
    const res = await api.sshSaveHosts(hosts);
    setData(res);
  };
  const current = () => (data?.hosts ?? []).map(strip);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const test = async (id: string) => {
    setTests((cur) => ({ ...cur, [id]: "läuft" }));
    try {
      const r = await api.sshTest(id);
      setTests((cur) => ({ ...cur, [id]: r }));
    } catch (err) {
      setTests((cur) => ({ ...cur, [id]: { ok: false, reason: "other", message: (err as Error).message, output: "" } }));
    }
  };

  const adopt = (id: string) =>
    run(async () => {
      await save([...current(), { id, label: "", managed: false, hostName: "", user: "", folders: [], note: "" }]);
      toast(t("„{name}“ übernommen. Die Verbindung bleibt in ~/.ssh/config.", { name: id }), "info");
    });

  const remove = async (h: SshHostInfo) => {
    const ok = await confirmDialog({
      title: t("„{name}“ entfernen?", { name: h.id }),
      text: h.managed
        ? t("Der Eintrag verschwindet aus AgentDeck und aus ~/.ssh/agentdeck_hosts. known_hosts und Schlüssel bleiben.")
        : t("Der Host verschwindet nur aus AgentDeck; der Eintrag in ~/.ssh/config bleibt."),
      confirmLabel: t("Entfernen"),
      danger: true,
    });
    if (ok) await run(() => save(current().filter((x) => x.id !== h.id)));
  };

  const copyId = async (h: SshHostInfo) => {
    const usable = keys.filter((k) => k.hasPrivate);
    if (!usable.length) return toast(t("Es gibt noch keinen Schlüssel. Bitte im Panel „SSH-Schlüssel“ einen erzeugen."), "warn");
    const preferred = h.identityFile ?? usable[0]!.name;
    const key = await choiceDialog({
      title: t("Schlüssel auf „{name}“ eintragen", { name: h.id }),
      text: t("ssh-copy-id fragt im Terminal nach dem Passwort des Hosts (einmalig)."),
      choices: usable.map((k) => ({ id: k.name, label: `${k.name} (${k.type})`, primary: k.name === preferred })),
    });
    if (!key) return;
    await run(async () => openTerminalSession((await api.sshCopyId(h.id, key)).terminalId));
  };

  return (
    <div className="panel-scroll stack">
      <div className="row wrap">
        <button
          onClick={() => setEdit({ isNew: true, host: { id: "", label: "", managed: true, hostName: "", user: "root", folders: [], note: "" } })}
        >
          <Plus size={15} /> {t("Neuer Host")}
        </button>
        <span className="grow" />
        <button className="icon-btn" title={t("Neu laden")} onClick={() => void load()}>
          <RefreshCw size={15} />
        </button>
      </div>
      {error && <p className="error">{error}</p>}

      <table className="table">
        <tbody>
          {data?.hosts.map((h) => {
            const probe = tests[h.id];
            const eff = h.effective;
            return (
              <tr key={h.id}>
                <td>
                  <strong>{h.label || h.id}</strong> {h.label && <span className="muted small">({h.id})</span>}{" "}
                  <span className="badge muted" title={h.managed ? t("Verbindung von AgentDeck verwaltet") : t("Verbindung aus ~/.ssh/config")}>
                    {h.managed ? "AgentDeck" : "~/.ssh/config"}
                  </span>
                  {eff && (
                    <div className="tiny mono muted">
                      {eff.user}@{eff.hostName}
                      {eff.port !== 22 ? `:${eff.port}` : ""}
                      {eff.proxyJump ? " " + t("über {host}", { host: eff.proxyJump }) : ""}
                      {h.managed && h.identityFile ? " · " + t("Schlüssel {datei}", { datei: h.identityFile }) : ""}
                    </div>
                  )}
                  {h.folders.length > 0 && <div className="tiny muted">{t("Ordner: {liste}", { liste: h.folders.join(", ") })}</div>}
                  {h.note && <div className="tiny muted">{h.note}</div>}
                  {h.configError && <div className="error tiny">{h.configError}</div>}
                  {probe && <TestView id={h.id} result={probe} onRetest={() => void test(h.id)} />}
                </td>
                <td className="actions">
                  <button className="icon-btn" title={t("Verbindung testen")} disabled={probe === "läuft"} onClick={() => void test(h.id)}>
                    <Wifi size={15} />
                  </button>
                  <button className="icon-btn" title={t("Shell auf dem Host öffnen")} onClick={() => void run(async () => openTerminalSession((await api.sshShell(h.id)).terminalId))}>
                    <SquareTerminal size={15} />
                  </button>
                  <button className="icon-btn" title={t("Schlüssel eintragen (ssh-copy-id)")} onClick={() => void copyId(h)}>
                    <KeyRound size={15} />
                  </button>
                  <button className="icon-btn" title={t("Bearbeiten")} onClick={() => setEdit({ isNew: false, host: strip(h) })}>
                    <Pencil size={15} />
                  </button>
                  <button className="icon-btn" title={t("Entfernen")} onClick={() => void remove(h)}>
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {data && data.hosts.length === 0 && <p className="muted">{t("Noch keine Hosts. Neu anlegen oder unten aus ~/.ssh/config übernehmen.")}</p>}

      {data && data.discovered.length > 0 && (
        <div className="stack">
          <strong className="small">{t("In ~/.ssh/config gefunden")}</strong>
          <table className="table">
            <tbody>
              {data.discovered.map((d) => (
                <tr key={d.id}>
                  <td>
                    <strong>{d.id}</strong>
                    {d.aliases.length > 0 && <span className="muted small"> ({d.aliases.join(", ")})</span>}
                    <div className="tiny mono muted">
                      {d.user ? `${d.user}@` : ""}
                      {d.hostName || d.id}
                    </div>
                  </td>
                  <td className="actions">
                    <button className="ghost" onClick={() => void adopt(d.id)}>
                      <Import size={15} /> {t("Übernehmen")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && (
        <p className="muted tiny">
          {data.includeActive
            ? t("Von AgentDeck angelegte Hosts stehen in {datei} und sind über ~/.ssh/config eingebunden. So funktioniert „ssh <name>“ auch in jedem Terminal.", { datei: data.includeFile })
            : t("Von AgentDeck angelegte Hosts stehen in {datei} (wird beim ersten neuen Host in ~/.ssh/config eingebunden). So funktioniert „ssh <name>“ auch in jedem Terminal.", { datei: data.includeFile })}
        </p>
      )}
      {edit && (
        <HostDialog
          host={edit.host}
          isNew={edit.isNew}
          keys={keys}
          taken={new Set([...(data?.hosts.map((h) => h.id) ?? []), ...(data?.discovered.flatMap((d) => [d.id, ...d.aliases]) ?? [])])}
          onClose={() => setEdit(null)}
          onSave={async (h) => {
            const list = current();
            await save(edit.isNew ? [...list, h] : list.map((x) => (x.id === h.id ? h : x)));
            setEdit(null);
            if (edit.isNew) void test(h.id);
          }}
        />
      )}
    </div>
  );
}

function TestView({ id, result, onRetest }: { id: string; result: SshTestResult | "läuft"; onRetest: () => void }) {
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  if (result === "läuft") return <div className="small muted">{t("Teste …")}</div>;
  if (result.ok)
    return (
      <div className="small row">
        <CheckCircle2 size={14} className="ok-text" /> {t("Verbunden ({n} ms)", { n: result.ms })} <span className="muted tiny mono">{result.output.replace(/\n/g, " · ")}</span>
      </div>
    );
  const trust = async () => {
    setBusy(true);
    try {
      const r = await api.sshTrust(id, [...chosen]);
      toast(tn(r.added, "1 Schlüssel in known_hosts eingetragen.", "{n} Schlüssel in known_hosts eingetragen."), "info");
      onRetest();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="notice warn small stack">
      <span className="row">
        <XCircle size={14} /> {result.message}
      </span>
      {result.reason === "unknown-host" &&
        (result.scan.length ? (
          <>
            {result.scan.map((s) => (
              <label key={s.fingerprint} className="row tiny mono">
                <input
                  type="checkbox"
                  checked={chosen.has(s.fingerprint)}
                  onChange={(e) => {
                    const n = new Set(chosen);
                    if (e.target.checked) n.add(s.fingerprint);
                    else n.delete(s.fingerprint);
                    setChosen(n);
                  }}
                />
                {s.type} {s.fingerprint}
              </label>
            ))}
            <div className="row">
              <button disabled={!chosen.size || busy} onClick={() => void trust()}>
                <ShieldCheck size={15} /> {t("Geprüft, vertrauen")}
              </button>
            </div>
          </>
        ) : (
          <span className="muted">{t("Die Schlüssel ließen sich nicht abfragen (Sprung-Host?). Bitte einmal im Terminal mit „ssh {id}“ verbinden.", { id })}</span>
        ))}
      {"output" in result && result.output && <pre className="tiny mono pre-wrap">{result.output}</pre>}
    </div>
  );
}

function HostDialog({
  host,
  isNew,
  keys,
  taken,
  onClose,
  onSave,
}: {
  host: SshHost;
  isNew: boolean;
  keys: SshKeyInfo[];
  taken: Set<string>;
  onClose: () => void;
  onSave: (h: SshHost) => Promise<void>;
}) {
  const [h, setH] = useState<SshHost>(host);
  const [folders, setFolders] = useState(host.folders.join("\n"));
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof SshHost>(k: K, v: SshHost[K]) => setH((x) => ({ ...x, [k]: v }));
  const idError = !HOST_ID_RE.test(h.id) ? t("Nur Buchstaben, Ziffern, Punkt, Minus, Unterstrich.") : isNew && taken.has(h.id) ? t("Diesen Namen gibt es schon.") : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (idError) return;
    setBusy(true);
    try {
      const next: SshHost = { ...h, folders: folders.split("\n").map((f) => f.trim()).filter(Boolean) };
      if (!next.port) delete next.port;
      if (!next.identityFile) delete next.identityFile;
      if (!next.proxyJump) delete next.proxyJump;
      if (!next.defaultCwd) delete next.defaultCwd;
      await onSave(next);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <form className="dialog card wide stack" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <h2>{isNew ? t("Neuer Host") : t("Host „{name}“", { name: host.id })}</h2>
        <div className="row wrap">
          <label className="stack grow">
            {t("Name (für „ssh <name>“)")}
            <input value={h.id} disabled={!isNew} onChange={(e) => set("id", e.target.value.trim())} autoFocus={isNew} placeholder={t("z. B. server1")} />
            {isNew && idError && <span className="error small">{idError}</span>}
          </label>
          <label className="stack grow">
            {t("Anzeigename (optional)")}
            <input value={h.label} onChange={(e) => set("label", e.target.value)} maxLength={80} />
          </label>
        </div>
        {h.managed ? (
          <>
            <div className="row wrap">
              <label className="stack grow">
                {t("Adresse (HostName)")}
                <input value={h.hostName} onChange={(e) => set("hostName", e.target.value.trim())} placeholder={t("IP oder Domain")} required />
              </label>
              <label className="stack">
                Port
                <input type="number" min={1} max={65535} value={h.port ?? ""} placeholder="22" onChange={(e) => set("port", e.target.value ? Number(e.target.value) : undefined)} />
              </label>
              <label className="stack">
                {t("Benutzer")}
                <input value={h.user} onChange={(e) => set("user", e.target.value.trim())} />
              </label>
            </div>
            <div className="row wrap">
              <label className="stack grow">
                {t("Schlüssel")}
                <select value={h.identityFile ?? ""} onChange={(e) => set("identityFile", e.target.value || undefined)}>
                  <option value="">{t("automatisch (ssh-agent / Standard)")}</option>
                  {keys.map((k) => (
                    <option key={k.name} value={k.name}>
                      {k.name} ({k.type})
                    </option>
                  ))}
                </select>
              </label>
              <label className="stack grow">
                {t("Sprung-Host (ProxyJump, optional)")}
                <input value={h.proxyJump ?? ""} onChange={(e) => set("proxyJump", e.target.value.trim() || undefined)} placeholder={t("z. B. server1")} />
              </label>
            </div>
          </>
        ) : (
          <p className="muted small">{t("Adresse, Benutzer und Schlüssel kommen aus ~/.ssh/config und werden dort geändert.")}</p>
        )}
        <label className="stack">
          {t("Ordner auf dem Host für den Explorer (einer je Zeile)")}
          <textarea rows={3} value={folders} onChange={(e) => setFolders(e.target.value)} placeholder={"/srv/app\n/var/www"} />
        </label>
        <label className="stack">
          {t("Startordner für Sitzungen (optional)")}
          <input value={h.defaultCwd ?? ""} onChange={(e) => set("defaultCwd", e.target.value.trim() || undefined)} placeholder="~" />
        </label>
        <label className="stack">
          {t("Notiz")}
          <input value={h.note} onChange={(e) => set("note", e.target.value)} maxLength={1000} />
        </label>
        <div className="row end">
          <button type="button" className="ghost" onClick={onClose}>
            {t("Abbrechen")}
          </button>
          <button type="submit" disabled={busy || (isNew && !!idError)}>
            {t("Speichern")}
          </button>
        </div>
      </form>
    </div>
  );
}
