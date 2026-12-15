// Geräte: Jedes Gerät hat eigenes Layout, eigene Leiste, Kürzel und Geräte-Einstellungen.
import { fmtDateTime, t } from "../../../../shared/src/i18n.ts";
import { api } from "../../api.ts";
import { chooseDevice, loadState, toast, useAppState } from "../../state/store.ts";
import { confirmDialog, promptDialog } from "../../ui/dialogs.tsx";

export function DevicesView() {
  const bundle = useAppState((s) => s.bundle);
  const devices = bundle?.devices ?? [];
  const current = bundle?.device?.id;

  const rename = async (id: string, name: string) => {
    const next = await promptDialog({ title: t("Gerät umbenennen"), label: t("Name"), defaultValue: name });
    if (!next) return;
    try {
      await api.updateDevice(id, { name: next });
      await loadState();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };
  const setKind = async (id: string, kind: "desktop" | "mobile") => {
    await api.updateDevice(id, { kind }).catch((err: Error) => toast(err.message, "error"));
    await loadState();
  };
  const remove = async (id: string, name: string) => {
    const ok = await confirmDialog({
      title: t("Gerät „{name}“ löschen?", { name }),
      text: t("Layout, Bereichsleiste, Kürzel und Geräte-Einstellungen dieses Geräts werden gelöscht."),
      confirmLabel: t("Löschen"),
      danger: true,
    });
    if (!ok) return;
    await api.deleteDevice(id).catch((err: Error) => toast(err.message, "error"));
    await loadState();
  };

  return (
    <div className="stack">
      <p className="muted small">
        {t("Dieser Browser ist als „{name}“ angemeldet. Die Zuordnung steht nur im Browser; nach dem Löschen der Browserdaten fragt AgentDeck erneut.", {
          name: bundle?.device?.name ?? "?",
        })}
      </p>
      <table className="table">
        <tbody>
          {devices.map((d) => (
            <tr key={d.id}>
              <td>
                {d.name} {d.id === current && <span className="badge">{t("dieser Browser")}</span>}
                <div className="muted tiny">{t("zuletzt aktiv {zeit}", { zeit: fmtDateTime(d.lastSeen, { dateStyle: "medium", timeStyle: "medium" }) })}</div>
              </td>
              <td>
                <select value={d.kind} onChange={(e) => void setKind(d.id, e.target.value as "desktop" | "mobile")}>
                  <option value="desktop">{t("Desktop")}</option>
                  <option value="mobile">{t("Handy")}</option>
                </select>
              </td>
              <td className="actions">
                <button className="ghost" onClick={() => rename(d.id, d.name)}>
                  {t("Umbenennen")}
                </button>
                {d.id !== current && (
                  <button className="ghost" onClick={() => void chooseDevice(d.id)}>
                    {t("Diesen Browser zuordnen")}
                  </button>
                )}
                {d.id !== current && (
                  <button className="ghost danger-text" onClick={() => remove(d.id, d.name)}>
                    {t("Löschen")}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
