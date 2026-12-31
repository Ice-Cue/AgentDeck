// Kopien der Wiki-Sicherungen an anderen Orten (WebDAV, SFTP, S3): Liste, neues Ziel, Hochladen, Zurückholen.
import { ArchiveRestore, CloudUpload, KeyRound, Plus, Trash2 } from "lucide-react";
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { fmtDateTime, t } from "../../../shared/src/i18n.ts";
import type { WikiTargetInfo, WikiTargetInput, WikiTargetState, WikiTargetType } from "../../../shared/src/wiki.ts";
import { api } from "../api.ts";
import { formatBytes } from "../files/fileApi.ts";
import { toast } from "../state/store.ts";
import { choiceDialog, confirmDialog } from "../ui/dialogs.tsx";
import { wikiApi } from "./wikiApi.ts";

const TYPES: { id: WikiTargetType; label: string }[] = [
  { id: "webdav", label: "WebDAV (Nextcloud, ownCloud …)" },
  { id: "sftp", label: "SFTP" },
  { id: "s3", label: "S3" },
];

export function Targets({ onFetched }: { onFetched: () => void }) {
  const [state, setState] = useState<WikiTargetState | null>(null);
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState<{ name: string; password: string; fresh: boolean } | null>(null);
  // Zeitpunkt des Ergebnisses, das schon gemeldet ist (null = noch nichts geladen)
  const seen = useRef<number | null>(null);

  const showPassword = useCallback(async (id: string, name: string, fresh: boolean) => {
    try {
      setSecret({ name, password: (await wikiApi.targetPassword(id)).password, fresh });
    } catch (err) {
      toast((err as Error).message, "error");
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const next = await wikiApi.targets();
      setState(next);
      const at = next.last?.at ?? 0;
      if (seen.current !== null && next.last && at > seen.current) {
        const l = next.last;
        if (!l.ok) toast(l.error ?? t("Fehler"), "error");
        else if (l.what === "add") {
          setAdding(false);
          toast(t("Ziel eingerichtet."), "ok");
          const target = next.targets.find((x) => x.id === l.targetId);
          if (l.newPassword && target) await showPassword(target.id, target.name, true);
        } else if (l.what === "upload") toast(t("Sicherung übertragen."), "ok");
        else {
          toast(t("Sicherung geholt. Sie steht jetzt oben in der Liste."), "ok");
          onFetched();
        }
      }
      seen.current = at;
    } catch (err) {
      toast((err as Error).message, "error");
    }
  }, [onFetched, showPassword]);
  const loadRef = useRef(load);
  loadRef.current = load;
  const busy = state?.job != null;
  useEffect(() => {
    void loadRef.current();
    const timer = setInterval(() => document.visibilityState === "visible" && void loadRef.current(), busy ? 1500 : 30_000);
    return () => clearInterval(timer);
  }, [busy]);

  // gestartet: sofort „läuft“ zeigen, damit häufiger abgefragt wird
  const start = async (fn: () => Promise<unknown>, what: "add" | "upload" | "fetch", name: string): Promise<void> => {
    await fn();
    setState((s) => (s ? { ...s, job: { what, target: name, step: t("Verbinde …"), percent: null } } : s));
  };
  const guard = (p: Promise<unknown>) => void p.catch((err: Error) => toast(err.message, "error"));

  const restore = async (x: WikiTargetInfo) => {
    const { snapshots } = await wikiApi.targetSnapshots(x.id);
    if (!snapshots.length) return toast(t("Dort liegt noch keine Sicherung."));
    const pick = await choiceDialog({
      title: t("Sicherung von „{ziel}“ holen", { ziel: x.name }),
      text: t("Sie kommt in die Liste oben. Dort kannst du sie mit heute vergleichen und einzelne Dateien oder das ganze Wiki zurückholen."),
      choices: snapshots.slice(0, 40).map((s) => ({ id: s.id, label: fmtDateTime(s.time) })),
    });
    if (pick) await start(() => wikiApi.targetFetch(x.id, pick), "fetch", x.name);
  };
  const remove = async (x: WikiTargetInfo) => {
    const ok = await confirmDialog({
      title: t("Ziel „{ziel}“ entfernen?", { ziel: x.name }),
      text: t("AgentDeck vergisst Zugang und Sicherungs-Passwort. Die Sicherungen am Ziel bleiben liegen, lassen sich ohne das Passwort aber nicht mehr öffnen. Hast du es notiert?"),
      confirmLabel: t("Entfernen"),
      danger: true,
    });
    if (!ok) return;
    await wikiApi.targetDelete(x.id);
    await load();
  };

  if (!state) return null;
  return (
    <section className="stack">
      <div className="row wrap">
        <h3 className="grow">{t("Kopien an anderen Orten")}</h3>
        {!adding && (
          <button className="ghost" onClick={() => setAdding(true)}>
            <Plus size={15} /> {t("Ziel hinzufügen")}
          </button>
        )}
      </div>
      <p className="muted small">
        {t("Die Sicherungen oben liegen auf demselben Rechner. Ein Ziel woanders hilft auch, wenn dieser ausfällt. AgentDeck verschlüsselt alles vor dem Hochladen und überträgt nur, was neu ist.")}
      </p>
      {state.job && (
        <p className="notice">
          {state.job.target}: {state.job.step}
          {state.job.percent !== null && ` ${state.job.percent} %`}
        </p>
      )}
      {secret && <PasswordBox {...secret} onClose={() => setSecret(null)} />}
      {adding && <NewTarget busy={busy} onCancel={() => setAdding(false)} onAdd={(input) => start(() => wikiApi.targetAdd(input), "add", input.name)} />}
      {state.targets.length > 0 && (
        <ul className="plain-list">
          {state.targets.map((x) => (
            <li key={x.id}>
              <div className="row">
                <label className="row" title={t("Automatisch hochladen")}>
                  <input type="checkbox" checked={x.enabled} onChange={(e) => guard(wikiApi.targetEnabled(x.id, e.target.checked).then(load))} />
                  <strong>{x.name}</strong>
                </label>
                <span className={`badge ${x.lastError ? "warn" : x.upToDate ? "ok" : "muted"}`}>
                  {x.lastError ? t("Fehler") : x.upToDate ? t("aktuell") : x.lastOk ? t("neue Sicherung wartet") : t("noch nichts übertragen")}
                </span>
                <span className="grow" />
                <button className="icon-btn" title={t("Jetzt hochladen")} disabled={busy} onClick={() => guard(start(() => wikiApi.targetUpload(x.id), "upload", x.name))}>
                  <CloudUpload size={15} />
                </button>
                <button className="icon-btn" title={t("Sicherung von dort holen …")} disabled={busy} onClick={() => guard(restore(x))}>
                  <ArchiveRestore size={15} />
                </button>
                <button className="icon-btn" title={t("Sicherungs-Passwort anzeigen")} onClick={() => void showPassword(x.id, x.name, false)}>
                  <KeyRound size={15} />
                </button>
                <button className="icon-btn danger-text" title={t("Ziel entfernen")} disabled={busy} onClick={() => guard(remove(x))}>
                  <Trash2 size={15} />
                </button>
              </div>
              <div className="muted tiny ellipsis" title={x.where}>
                {x.where}
                {x.lastOk !== null && ` · ${t("zuletzt {zeit}, {menge} übertragen", { zeit: fmtDateTime(x.lastOk), menge: formatBytes(x.lastBytes ?? 0) })}`}
              </div>
              {x.lastError && <div className="error small">{x.lastError}</div>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PasswordBox({ name, password, fresh, onClose }: { name: string; password: string; fresh: boolean; onClose: () => void }) {
  return (
    <div className="card pad stack" role="alert">
      <strong>{t("Sicherungs-Passwort für „{ziel}“", { ziel: name })}</strong>
      <code className="target-password">{password}</code>
      <p className="small">
        {fresh && <strong>{t("Jetzt aufschreiben!")} </strong>}
        {t("Bewahre es außerhalb dieses Rechners auf, z. B. im Passwort-Manager. Fällt der Rechner aus, kommst du nur damit an die Sicherungen. Niemand kann es zurücksetzen.")}
      </p>
      <div className="row">
        <button className="ghost" onClick={() => void navigator.clipboard.writeText(password).then(() => toast(t("Kopiert"), "ok"), () => toast(t("Kopieren nicht möglich, bitte markieren."), "warn"))}>
          {t("Kopieren")}
        </button>
        <button onClick={onClose}>{fresh ? t("Ich habe es gesichert") : t("Schließen")}</button>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="target-field">
      <span>{label}</span>
      {children}
      {hint && <span className="muted tiny">{hint}</span>}
    </label>
  );
}

function NewTarget({ busy, onCancel, onAdd }: { busy: boolean; onCancel: () => void; onAdd: (i: WikiTargetInput) => Promise<void> }) {
  const [type, setType] = useState<WikiTargetType>("webdav");
  const [f, setF] = useState<Record<string, string>>({ path: "agentdeck-wiki", port: "22", vendor: "nextcloud", auth: "pass" });
  const [keys, setKeys] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  const v = (k: string) => f[k] ?? "";
  useEffect(() => {
    // nur Schlüssel ohne Passphrase: niemand ist da, der sie nachts eingibt
    void api.sshKeys().then((r) => setKeys(r.keys.filter((k) => k.hasPrivate && k.encrypted === false).map((k) => k.name)), () => {});
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setWorking(true);
    try {
      const input: WikiTargetInput = { name: v("name").trim() || TYPES.find((x) => x.id === type)!.label.split(" ")[0]!, type, path: v("path"), ...(v("repoPassword") ? { repoPassword: v("repoPassword").trim() } : {}) };
      if (type === "webdav") Object.assign(input, { url: v("url").trim(), vendor: v("vendor"), user: v("user"), pass: v("pass") });
      if (type === "s3") Object.assign(input, { endpoint: v("endpoint").trim(), region: v("region").trim(), accessKey: v("accessKey").trim(), secretKey: v("secretKey").trim() });
      if (type === "sftp") {
        const host = v("host").trim();
        const port = Number(v("port"));
        const { keys: found } = await wikiApi.targetScan(host, port);
        const ok = await confirmDialog({
          title: t("Ist das dein Server?"),
          text: (
            <>
              {t("{host} meldet sich mit diesen Fingerabdrücken. Vergleiche einen davon mit der Angabe deines Anbieters.", { host })}
              {found.map((k) => (
                <span key={k.fingerprint} className="mono small target-print">
                  {k.type}: {k.fingerprint}
                </span>
              ))}
            </>
          ),
          confirmLabel: t("Ja, verbinden"),
        });
        if (!ok) return;
        Object.assign(input, { host, port, user: v("user").trim(), hostKeys: found.map((k) => k.line), ...(v("auth") === "key" ? { keyName: v("keyName") || keys[0] } : { pass: v("pass") }) });
      }
      await onAdd(input);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setWorking(false);
    }
  };

  const text = (k: string, o: { placeholder?: string; required?: boolean; secret?: boolean } = {}) => (
    <input type={o.secret ? "password" : "text"} autoComplete={o.secret ? "new-password" : "off"} spellCheck={false} value={v(k)} onChange={set(k)} placeholder={o.placeholder} required={o.required ?? true} />
  );
  return (
    <form className="card pad stack target-form" onSubmit={(e) => void submit(e)}>
      <Field label={t("Art")}>
        <select value={type} onChange={(e) => setType(e.target.value as WikiTargetType)}>
          {TYPES.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("Name")}>{text("name", { required: false, placeholder: t("z. B. Storage Box") })}</Field>
      {type === "webdav" && (
        <>
          <Field label={t("Anbieter")}>
            <select value={v("vendor")} onChange={set("vendor")}>
              <option value="nextcloud">Nextcloud</option>
              <option value="owncloud">ownCloud</option>
              <option value="other">{t("Anderer")}</option>
            </select>
          </Field>
          <Field label={t("Adresse")} hint={v("url").startsWith("http://") ? t("Ohne https geht dein Passwort unverschlüsselt durchs Netz. Nur im eigenen Heimnetz verwenden.") : v("vendor") === "nextcloud" ? t("In Nextcloud unter Dateien → Einstellungen → WebDAV") : undefined}>
            {text("url", { placeholder: v("vendor") === "nextcloud" ? "https://cloud.example.com/remote.php/dav/files/name" : "https://…" })}
          </Field>
          <Field label={t("Benutzer")}>{text("user")}</Field>
          <Field label={t("Passwort")} hint={v("vendor") === "other" ? undefined : t("Am besten ein eigenes App-Passwort")}>
            {text("pass", { secret: true })}
          </Field>
        </>
      )}
      {type === "sftp" && (
        <>
          <Field label={t("Server")}>{text("host", { placeholder: "u12345.your-storagebox.de" })}</Field>
          <Field label={t("Port")} hint={t("Hetzner Storage Box: 23")}>
            <input type="number" min={1} max={65535} value={v("port")} onChange={set("port")} required />
          </Field>
          <Field label={t("Benutzer")}>{text("user")}</Field>
          <Field label={t("Anmelden mit")}>
            <select value={v("auth")} onChange={set("auth")}>
              <option value="pass">{t("Passwort")}</option>
              <option value="key" disabled={!keys.length}>
                {keys.length ? t("SSH-Schlüssel") : t("SSH-Schlüssel (keiner ohne Passphrase vorhanden)")}
              </option>
            </select>
          </Field>
          {v("auth") === "key" ? (
            <Field label={t("Schlüssel")} hint={t("Der öffentliche Teil muss auf dem Server eingetragen sein.")}>
              <select value={v("keyName") || keys[0]} onChange={set("keyName")}>
                {keys.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label={t("Passwort")}>{text("pass", { secret: true })}</Field>
          )}
        </>
      )}
      {type === "s3" && (
        <>
          <Field label={t("Endpunkt")} hint={t("Steht beim Anbieter, z. B. Hetzner, Backblaze, Cloudflare R2, MinIO oder AWS")}>
            {text("endpoint", { placeholder: "https://fsn1.your-objectstorage.com" })}
          </Field>
          <Field label={t("Region")}>{text("region", { required: false, placeholder: t("falls verlangt") })}</Field>
          <Field label={t("Zugriffsschlüssel")}>{text("accessKey")}</Field>
          <Field label={t("Geheimer Schlüssel")}>{text("secretKey", { secret: true })}</Field>
        </>
      )}
      <Field label={type === "s3" ? t("Bucket und Ordner") : t("Ordner am Ziel")} hint={type === "s3" ? t("Der Bucket muss schon bestehen, z. B. mein-bucket/wiki") : t("Wird angelegt, falls es ihn nicht gibt.")}>
        {text("path")}
      </Field>
      <details>
        <summary className="small">{t("Dort liegt schon eine Sicherung von mir")}</summary>
        <Field label={t("Sicherungs-Passwort")} hint={t("Nur ausfüllen, um eine vorhandene Sicherung wieder zu verbinden, z. B. nach einer Neuinstallation.")}>
          {text("repoPassword", { secret: true, required: false })}
        </Field>
      </details>
      <div className="row">
        <button type="submit" disabled={busy || working}>
          {busy || working ? t("Prüfe …") : t("Verbinden und einrichten")}
        </button>
        <button type="button" className="ghost" onClick={onCancel}>
          {t("Abbrechen")}
        </button>
      </div>
    </form>
  );
}
