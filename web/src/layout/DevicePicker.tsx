// Erster Start in einem Browser: Gerät wählen oder neu anlegen.
import { type FormEvent, useState } from "react";
import { t } from "../../../shared/src/i18n.ts";
import { chooseDevice, createDevice, guessDeviceKind, toast, useAppState } from "../state/store.ts";

export function DevicePicker() {
  const devices = useAppState((s) => s.bundle?.devices);
  const [kind, setKind] = useState(guessDeviceKind());
  const [name, setName] = useState(kind === "mobile" ? t("Handy") : t("PC"));
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await createDevice(name, kind);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <h1>{t("Welches Gerät ist das?")}</h1>
        <p className="muted small">
          {t("Layout, Bereichsleiste und Tastenkürzel werden pro Gerät gespeichert, z. B. „Büro-PC“ oder „Handy“.")}
        </p>
        <label>
          {t("Name")}
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus />
        </label>
        <label>
          {t("Art")}
          <select value={kind} onChange={(e) => setKind(e.target.value as "desktop" | "mobile")}>
            <option value="desktop">{t("Desktop (Docking-Layout)")}</option>
            <option value="mobile">{t("Handy")}</option>
          </select>
        </label>
        <button type="submit" disabled={busy || !name.trim()}>
          {t("Neues Gerät anlegen")}
        </button>
        {devices && devices.length > 0 && (
          <>
            <p className="muted small">{t("oder ein vorhandenes Gerät übernehmen:")}</p>
            {devices.map((d) => (
              <button key={d.id} type="button" className="ghost" onClick={() => void chooseDevice(d.id)}>
                {d.name} ({d.kind === "mobile" ? t("Handy") : t("Desktop")})
              </button>
            ))}
          </>
        )}
      </form>
    </div>
  );
}
