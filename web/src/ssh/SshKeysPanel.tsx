// Panel „SSH-Schlüssel“: Schlüssel in ~/.ssh des App-Benutzers, ssh-agent.
// Private Schlüssel zeigt AgentDeck nie an. Passphrasen tippt der Mensch im Terminal.
import { Copy, KeyRound, Play, Plus, RefreshCw, Trash2, Unplug, Upload } from "lucide-react";
import { type FormEvent, useCallback, useState } from "react";
import type { SshKeyInfo, SshKeysResponse } from "../../../shared/src/ssh.ts";
import { KEY_NAME_RE } from "../../../shared/src/ssh.ts";
import { api } from "../api.ts";
import { openTerminalSession } from "../layout/workbench.ts";
import { toast } from "../state/store.ts";
import { confirmDialog } from "../ui/dialogs.tsx";
import { copyText, useSshReload } from "./useSsh.ts";
import { t, tn } from "../../../shared/src/i18n.ts";

const LIFETIMES: { label: string; minutes: number }[] = [
  { label: t("unbegrenzt"), minutes: 0 },
  { label: t("1 Stunde"), minutes: 60 },
  { label: t("8 Stunden"), minutes: 480 },
  { label: t("24 Stunden"), minutes: 1440 },
];

export function SshKeysPanel() {
  const [data, setData] = useState<SshKeysResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lifetime, setLifetime] = useState(0);
  const [newOpen, setNewOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.sshKeys());
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  useSshReload(() => void load());

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      if (done) toast(done, "info");
      await load();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const addToAgent = (k: SshKeyInfo) =>
    run(async () => {
      const r = await api.sshAgentAdd(k.name, lifetime || undefined);
      if (r.terminalId) {
        openTerminalSession(r.terminalId);
        toast(t("Bitte die Passphrase im Terminal eingeben."), "info");
      } else toast(t("{name} ist im ssh-agent.", { name: k.name }), "info");
    });

  const trash = async (k: SshKeyInfo) => {
    const ok = await confirmDialog({
      title: t("Schlüssel „{name}“ löschen?", { name: k.name }),
      text: t("Beide Dateien werden nach {ordner} verschoben (nicht endgültig gelöscht) und aus dem ssh-agent entfernt. Server, auf denen der öffentliche Schlüssel eingetragen ist, behalten ihn.", { ordner: "~/.ssh/papierkorb/" }),
      confirmLabel: t("Löschen"),
      danger: true,
    });
    if (ok) await run(async () => toast(t("Verschoben nach {ziel}", { ziel: (await api.sshTrashKey(k.name)).movedTo }), "info"));
  };

  const copyPub = async (k: SshKeyInfo) => {
    if (await copyText(k.publicKey)) toast(t("Öffentlicher Schlüssel kopiert."), "info");
    else toast(t("Kopieren nicht möglich (Browser-Erlaubnis). Der Schlüssel steht im Tooltip."), "warn");
  };

  const agent = data?.agent;
  return (
    <div className="panel-scroll stack">
      <div className="row wrap">
        <button onClick={() => setNewOpen(true)}>
          <Plus size={15} /> {t("Neuer Schlüssel")}
        </button>
        <label className="row small" title={t("Wie lange ein Schlüssel nach dem Laden im ssh-agent bleibt")}>
          {t("Im Agent:")}
          <select value={lifetime} onChange={(e) => setLifetime(Number(e.target.value))}>
            {LIFETIMES.map((l) => (
              <option key={l.minutes} value={l.minutes}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <span className="grow" />
        <button className="icon-btn" title={t("Neu laden")} onClick={() => void load()}>
          <RefreshCw size={15} />
        </button>
      </div>
      {error && <p className="error">{error}</p>}

      {agent && (
        <div className={`notice ${agent.running ? "" : "warn"} row wrap`}>
          <KeyRound size={15} />
          {agent.running ? (
            <span className="grow">
              {t("ssh-agent läuft")} · {agent.keys.length ? tn(agent.keys.length, "1 Schlüssel geladen", "{n} Schlüssel geladen") : t("kein Schlüssel geladen")}
            </span>
          ) : (
            <span className="grow">{agent.error ? t("ssh-agent läuft nicht ({fehler}).", { fehler: agent.error }) : t("ssh-agent läuft nicht.")}</span>
          )}
          {agent.running && agent.keys.length > 0 && (
            <button className="ghost" onClick={() => void run(() => api.sshAgentClear(), t("Alle Schlüssel aus dem ssh-agent entfernt."))}>
              <Unplug size={15} /> {t("Alle entladen")}
            </button>
          )}
          {!agent.running && (
            <button onClick={() => void run(() => api.sshAgentStart(), t("ssh-agent gestartet."))}>
              <Play size={15} /> {t("Starten")}
            </button>
          )}
        </div>
      )}

      {data && data.keys.length === 0 && <p className="muted">{t("Noch keine Schlüssel in {ordner}.", { ordner: data.dir })}</p>}
      <table className="table">
        <tbody>
          {data?.keys.map((k) => (
            <tr key={k.name}>
              <td>
                <strong>{k.name}</strong>{" "}
                <span className="badge muted">
                  {k.type}
                  {k.type === "RSA" ? ` ${k.bits}` : ""}
                </span>{" "}
                {k.inAgent && <span className="badge ok">{t("im Agent")}</span>}{" "}
                {!k.hasPrivate ? (
                  <span className="badge warn" title={t("Nur der öffentliche Teil liegt hier")}>{t("nur öffentlich")}</span>
                ) : k.encrypted === false ? (
                  <span className="badge warn" title={t("Wer die Datei bekommt, kann den Schlüssel sofort benutzen")}>{t("ohne Passphrase")}</span>
                ) : k.encrypted ? (
                  <span className="badge muted">{t("mit Passphrase")}</span>
                ) : null}
                <div className="tiny mono muted" title={k.publicKey}>
                  {k.fingerprint}
                </div>
                <div className="tiny muted">
                  {k.comment}
                  {k.usedBy.length > 0 && " · " + t("benutzt von {liste}", { liste: k.usedBy.join(", ") })}
                </div>
              </td>
              <td className="actions">
                <button className="icon-btn" title={t("Öffentlichen Schlüssel kopieren")} onClick={() => void copyPub(k)}>
                  <Copy size={15} />
                </button>
                {k.hasPrivate &&
                  (k.inAgent ? (
                    <button className="icon-btn" title={t("Aus dem ssh-agent entfernen")} onClick={() => void run(() => api.sshAgentRemove(k.name), t("{name} aus dem Agent entfernt.", { name: k.name }))}>
                      <Unplug size={15} />
                    </button>
                  ) : (
                    <button className="icon-btn" title={t("In den ssh-agent laden")} disabled={!agent?.running} onClick={() => void addToAgent(k)}>
                      <Upload size={15} />
                    </button>
                  ))}
                <button className="icon-btn" title={t("Löschen (in den Papierkorb)")} onClick={() => void trash(k)}>
                  <Trash2 size={15} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted tiny">
        {t("Schlüssel liegen in {ordner} des Benutzers auf der VM. Den öffentlichen Teil auf einen Server bringen: Panel „SSH-Hosts“ → „Schlüssel eintragen“ (ssh-copy-id).", { ordner: data?.dir ?? "~/.ssh" })}
      </p>
      {newOpen && <NewKeyDialog taken={new Set(data?.keys.map((k) => k.name) ?? [])} onClose={() => setNewOpen(false)} />}
    </div>
  );
}

function NewKeyDialog({ taken, onClose }: { taken: Set<string>; onClose: () => void }) {
  const [name, setName] = useState("id_ed25519_agentdeck");
  const [type, setType] = useState<"ed25519" | "rsa" | "ecdsa">("ed25519");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const nameError = !KEY_NAME_RE.test(name) ? t("Nur Buchstaben, Ziffern, Punkt, Minus, Unterstrich.") : taken.has(name) ? t("Diesen Namen gibt es schon.") : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (nameError) return;
    setBusy(true);
    try {
      const r = await api.sshNewKey({ name, type, comment: comment.trim() });
      openTerminalSession(r.terminalId);
      toast(t("Die Passphrase im Terminal eingeben (zweimal)."), "info");
      onClose();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <form className="dialog card" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <h2>{t("Neuer SSH-Schlüssel")}</h2>
        <label className="stack">
          {t("Name der Datei in ~/.ssh")}
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          {nameError && <span className="error small">{nameError}</span>}
        </label>
        <label className="stack">
          {t("Typ")}
          <select value={type} onChange={(e) => setType(e.target.value as typeof type)}>
            <option value="ed25519">{t("Ed25519 (empfohlen)")}</option>
            <option value="rsa">{t("RSA 4096 (für alte Server)")}</option>
            <option value="ecdsa">ECDSA P-521</option>
          </select>
        </label>
        <label className="stack">
          {t("Kommentar (optional)")}
          <input value={comment} placeholder={`deck@agentdeck-${name}`} onChange={(e) => setComment(e.target.value)} maxLength={200} />
        </label>
        <p className="muted small">{t("Es öffnet sich ein Terminal. Dort die Passphrase eingeben; AgentDeck speichert sie nicht.")}</p>
        <div className="row end">
          <button type="button" className="ghost" onClick={onClose}>
            {t("Abbrechen")}
          </button>
          <button type="submit" disabled={busy || !!nameError}>
            {t("Erzeugen")}
          </button>
        </div>
      </form>
    </div>
  );
}
