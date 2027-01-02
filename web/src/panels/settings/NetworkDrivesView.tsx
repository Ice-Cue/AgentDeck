// Einstellungen → Dateien & Explorer → Netzlaufwerke: Samba-Freigaben anzeigen, Befehle für Windows,
// Passwort ändern (über den Root-Helfer auf dem Server).
import { Copy, Eye, EyeOff } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { t } from "../../../../shared/src/i18n.ts";
import { ApiRequestError } from "../../api.ts";
import { copyText } from "../../files/fileActions.ts";
import { toast, useSetting } from "../../state/store.ts";
import { rich } from "../../ui/rich.tsx";

interface SambaInfo {
  enabled: boolean;
  user?: string | null;
  shares?: { name: string; path: string }[];
  addresses?: string[];
  helper?: boolean;
  passwordSaved?: boolean;
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const data = (await r.json().catch(() => ({}))) as unknown;
  if (!r.ok) throw new ApiRequestError(r.status, data as { error?: string });
  return data as T;
}

export function NetworkDrivesView() {
  const [info, setInfo] = useState<SambaInfo | null>(null);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const driveWiki = useSetting<string>("files.windowsDriveWiki");
  const driveProjects = useSetting<string>("files.windowsDriveProjects");

  useEffect(() => {
    call<SambaInfo>("GET", "/api/samba").then(setInfo, (err: Error) => toast(err.message, "error"));
  }, []);

  if (!info) return <p className="muted">{t("Lade …")}</p>;
  if (!info.enabled) {
    return (
      <div className="stack">
        <h3>{t("Netzlaufwerke")}</h3>
        <p className="muted">
          {t("Auf dem Server sind keine Freigaben eingerichtet.")} {t("Einrichten mit diesem Befehl (siehe README):")} <code>install.sh --with-samba</code>
        </p>
      </div>
    );
  }

  const host = info.addresses?.[0] ?? t("<VM-IP>");
  const driveFor = (share: string) => (share === "wiki" ? driveWiki : share === "projekte" ? driveProjects : "");
  const user = info.user ?? "deck-smb";
  // Erst das Passwort per cmdkey in Windows speichern, dann alle Laufwerke ohne /user: verbinden.
  // /persistent:yes merkt sich nur Laufwerk und Benutzer, nicht das Passwort: Mit /user: im net use waren die
  // Laufwerke nach jedem Neustart getrennt. Ohne /user: gibt es auch keinen Systemfehler 1219 (eine Anmeldung je Server).
  const commands = [
    `cmdkey /add:${host} /user:${user} /pass`,
    ...(info.shares ?? []).map((s) => `net use ${driveFor(s.name) || "*"} \\\\${host}\\${s.name} /persistent:yes`),
  ].join("\n");

  const withPassword = async (fn: (password: string) => unknown) => {
    try {
      await fn((await call<{ password: string }>("GET", "/api/samba/password")).password);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return toast(t("Die Eingaben stimmen nicht überein."), "warn");
    setBusy(true);
    try {
      const r = await call<{ ok: true; message: string }>("POST", "/api/samba/password", { password: pw });
      toast(t("{meldung} Jetzt in Windows die gespeicherten Anmeldedaten anpassen.", { meldung: r.message }), "ok");
      setPw("");
      setPw2("");
      setShown(null);
      setInfo(await call<SambaInfo>("GET", "/api/samba"));
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack form-narrow">
      <h3>{t("Netzlaufwerke")}</h3>
      <table className="table">
        <tbody>
          <tr>
            <td className="narrow muted">{t("Benutzer")}</td>
            <td>
              <code>{info.user ?? "?"}</code>
            </td>
          </tr>
          <tr>
            <td className="narrow muted">{t("Passwort")}</td>
            <td>
              {info.passwordSaved ? (
                <div className="row">
                  <code>{shown ?? "••••••••••••"}</code>
                  <button className="icon-btn" title={shown === null ? t("Passwort anzeigen") : t("Passwort verbergen")} onClick={() => (shown === null ? void withPassword(setShown) : setShown(null))}>
                    {shown === null ? <Eye size={15} /> : <EyeOff size={15} />}
                  </button>
                  <button className="icon-btn" title={t("Passwort kopieren")} onClick={() => void withPassword((p) => copyText(p, t("Passwort")))}>
                    <Copy size={15} />
                  </button>
                </div>
              ) : (
                <span className="muted small">{t("Nicht gespeichert. Unten einmal neu setzen (es darf auch das bisherige sein), dann lässt es sich hier anzeigen.")}</span>
              )}
            </td>
          </tr>
          {(info.shares ?? []).map((s) => (
            <tr key={s.name}>
              <td className="narrow muted">{driveFor(s.name) || s.name}</td>
              <td>
                <code>
                  \\{host}\{s.name}
                </code>{" "}
                <span className="muted small">→ {s.path}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        {t("Die Laufwerksbuchstaben stellst du unter „Dateien & Explorer“ ein (für „Windows-Pfad kopieren“). Zugriff nur aus LAN und WireGuard, nur SMB3.")}
      </p>

      <h4>{t("Unter Windows verbinden")}</h4>
      <pre className="meta-raw prewrap">{commands}</pre>
      <div className="row">
        <button className="ghost" onClick={() => void copyText(commands, t("Befehle"))}>
          <Copy size={14} /> {t("Befehle kopieren")}
        </button>
      </div>
      <p className="muted small">
        {rich(t("In PowerShell oder der Eingabeaufforderung ausführen, {nicht} „Als Administrator“ (solche Laufwerke sieht der Explorer nicht). {cmdkey} fragt einmal nach dem Samba-Passwort und speichert es in der Windows-Anmeldeinformationsverwaltung. Danach verbindet Windows die Laufwerke nach jedem Neustart selbst. Prüfen mit {befehl}."), {
          nicht: <strong>{t("nicht")}</strong>,
          cmdkey: <code>cmdkey</code>,
          befehl: <code>cmdkey /list:{host}</code>,
        })}
      </p>
      <p className="muted small">
        {rich(t("Sind die Laufwerke schon verbunden (z. B. noch mit {user}), vorher trennen: {trennen} für jedes Laufwerk. Kommt {fehler}, besteht noch eine alte Verbindung zum Server: mit {netuse} anzeigen und trennen. Sind die Laufwerke nach dem Anmelden kurz „getrennt“ und verbinden sich erst beim Anklicken, wartet Windows nicht auf das Netzwerk (Gruppenrichtlinie „Beim Neustart des Computers und bei der Anmeldung immer auf das Netzwerk warten“)."), {
          user: <code>/user:</code>,
          trennen: <code>net use X: /delete</code>,
          fehler: <em>{t("Systemfehler 1219")}</em>,
          netuse: <code>net use</code>,
        })}
      </p>

      <h4>{t("Passwort ändern")}</h4>
      {info.helper === false ? (
        <p className="warn small">{t("Der Helfer zum Ändern fehlt noch. Bitte install.sh einmal erneut ausführen.")}</p>
      ) : (
        <form className="stack" onSubmit={submit}>
          <label>
            {t("Neues Passwort (mind. {n} Zeichen)", { n: 12 })}
            <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={12} maxLength={128} />
          </label>
          <label>
            {t("Wiederholen")}
            <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} minLength={12} maxLength={128} />
          </label>
          <div className="row">
            <button type="submit" disabled={busy || pw.length < 12 || !pw2}>
              {busy ? t("Ändere …") : t("Passwort ändern")}
            </button>
          </div>
          <p className="muted small">{t("AgentDeck speichert das Passwort lesbar auf dem Server, damit es sich oben anzeigen lässt. Nimm deshalb keines, das du auch woanders benutzt.")}</p>
          <p className="muted small">
            {rich(t("Danach in Windows das gespeicherte Passwort erneuern: {befehl} noch einmal ausführen (überschreibt den alten Eintrag), oder unter {pfad} den Eintrag {host} bearbeiten."), {
              befehl: <code>{`cmdkey /add:${host} /user:${user} /pass`}</code>,
              pfad: <em>{t("Anmeldeinformationsverwaltung → Windows-Anmeldeinformationen")}</em>,
              host: <code>{host}</code>,
            })}
          </p>
        </form>
      )}
    </div>
  );
}
