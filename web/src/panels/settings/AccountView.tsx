// Einstellungen → Konto & Geräte: Passwort der Oberfläche ändern und andere Geräte abmelden.
// Das alte Passwort wird geprüft (zählt wie ein Anmeldeversuch); dieses Gerät bleibt angemeldet.
import { type FormEvent, useState } from "react";
import { t, tn } from "../../../../shared/src/i18n.ts";
import { api } from "../../api.ts";
import { toast } from "../../state/store.ts";
import { confirmDialog } from "../../ui/dialogs.tsx";

const MIN_LENGTH = 12;

export function AccountView() {
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);

  const mismatch = pw2.length > 0 && pw !== pw2;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return toast(t("Die Eingaben stimmen nicht überein."), "warn");
    if (pw.length < MIN_LENGTH) return toast(t("Das Passwort muss mindestens {n} Zeichen haben.", { n: MIN_LENGTH }), "warn");
    setBusy(true);
    try {
      const r = await api.changePassword(current, pw);
      toast(tn(r.sessions, "Passwort geändert. 1 anderes Gerät abgemeldet.", "Passwort geändert. {n} andere Geräte abgemeldet."), "ok");
      setCurrent("");
      setPw("");
      setPw2("");
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const logoutOthers = async () => {
    const ok = await confirmDialog({
      title: t("Alle anderen Geräte abmelden?"),
      text: t("Alle anderen Browser und Handys müssen sich danach neu anmelden. Dieses Gerät bleibt angemeldet; laufende Terminal-Sitzungen laufen weiter."),
      confirmLabel: t("Abmelden"),
      danger: true,
    });
    if (!ok) return;
    try {
      const r = await api.logoutOthers();
      toast(tn(r.sessions, "1 anderes Gerät abgemeldet.", "{n} andere Geräte abgemeldet."), "ok");
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="stack form-narrow">
      <h3>{t("Konto")}</h3>

      <h4>{t("Passwort ändern")}</h4>
      <form className="stack" onSubmit={submit}>
        {/* Benutzername für Passwort-Manager (es gibt nur ein Konto) */}
        <input type="text" name="username" autoComplete="username" value="agentdeck" readOnly hidden />
        <label>
          {t("Aktuelles Passwort")}
          <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} maxLength={1024} />
        </label>
        <label>
          {t("Neues Passwort (mind. {n} Zeichen)", { n: MIN_LENGTH })}
          <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} maxLength={1024} />
        </label>
        <label>
          {t("Neues Passwort wiederholen")}
          <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} maxLength={1024} />
        </label>
        {mismatch && <p className="warn small">{t("Die Eingaben stimmen nicht überein.")}</p>}
        <div className="row">
          <button type="submit" disabled={busy || !current || pw.length < MIN_LENGTH || pw !== pw2}>
            {busy ? t("Ändere …") : t("Passwort ändern")}
          </button>
        </div>
        <p className="muted small">
          {t("Danach sind alle anderen Geräte abgemeldet; dieses bleibt angemeldet. Falsche Eingaben des aktuellen Passworts zählen wie Fehlversuche bei der Anmeldung.")}{" "}
          {t("Auf dem Server geht es weiterhin mit diesem Befehl:")} <code>agentdeck-admin set-password</code>
        </p>
      </form>

      <h4>{t("Geräte abmelden")}</h4>
      <div className="row">
        <button className="ghost danger-text" onClick={() => void logoutOthers()}>
          {t("Alle anderen Geräte abmelden")}
        </button>
      </div>
    </div>
  );
}
