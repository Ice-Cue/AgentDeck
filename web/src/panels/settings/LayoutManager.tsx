// Layout-Vorlagen: anwenden, aktuelles Layout speichern, umbenennen, löschen,
// als Standard setzen, exportieren und importieren.
import { Star } from "lucide-react";
import { LayoutTemplate } from "../../../../shared/src/docs.ts";
import { t } from "../../../../shared/src/i18n.ts";
import { displayName } from "../../lang.ts";
import { applyTemplate, overwriteTemplate, resetLayout, saveAsTemplate } from "../../layout/workbench.ts";
import { defaultTemplateId, deviceKind, saveLayoutDefaults, saveLayouts, toast, useAppState } from "../../state/store.ts";
import { confirmDialog, promptDialog } from "../../ui/dialogs.tsx";
import { downloadJSON, pickJSONFile, uniqueId } from "../../ui/files.ts";

const NO_LAYOUTS: LayoutTemplate[] = [];

export async function askSaveLayout(): Promise<void> {
  const name = await promptDialog({
    title: t("Aktuelles Layout als Vorlage speichern"),
    label: t("Name der Vorlage"),
    defaultValue: t("Mein Layout"),
    confirmLabel: t("Speichern"),
  });
  if (name) await saveAsTemplate(name, deviceKind(null) === "mobile" ? "mobile" : "desktop");
}

export function LayoutManager() {
  const bundle = useAppState((s) => s.bundle);
  const layouts = bundle?.layouts ?? NO_LAYOUTS;
  const defaults = bundle?.layoutDefaults ?? {};
  const kind = deviceKind(bundle);
  const currentDefault = defaultTemplateId(bundle);

  const rename = async (tpl: LayoutTemplate) => {
    const name = await promptDialog({ title: t("Vorlage umbenennen"), label: t("Name"), defaultValue: tpl.name });
    if (name) await saveLayouts(layouts.map((x) => (x.id === tpl.id ? { ...x, name } : x)));
  };
  const overwrite = async (tpl: LayoutTemplate) => {
    const ok = await confirmDialog({
      title: t("„{name}“ mit dem aktuellen Layout überschreiben?", { name: tpl.name }),
      text: tpl.builtin ? t("Das Original lässt sich jederzeit wiederherstellen.") : undefined,
      confirmLabel: t("Überschreiben"),
    });
    if (ok && (await overwriteTemplate(tpl.id))) toast(t("Vorlage „{name}“ aktualisiert", { name: tpl.name }), "ok");
  };
  const restore = async (tpl: LayoutTemplate) => {
    const ok = await confirmDialog({ title: t("„{name}“ auf das Original zurücksetzen?", { name: tpl.name }), confirmLabel: t("Zurücksetzen") });
    // Ohne die Anpassung schickt der Server wieder die mitgelieferte Fassung
    if (ok) await saveLayouts(layouts.filter((x) => x.id !== tpl.id));
  };
  const remove = async (tpl: LayoutTemplate) => {
    if (!(await confirmDialog({ title: t("Vorlage „{name}“ löschen?", { name: tpl.name }), confirmLabel: t("Löschen"), danger: true }))) return;
    await saveLayouts(layouts.filter((x) => x.id !== tpl.id));
    if (defaults.desktop === tpl.id || defaults.mobile === tpl.id) {
      const next = { ...defaults };
      if (next.desktop === tpl.id) delete next.desktop;
      if (next.mobile === tpl.id) delete next.mobile;
      await saveLayoutDefaults(next);
    }
  };
  const importLayout = async () => {
    try {
      const data = await pickJSONFile();
      if (data === null) return;
      const parsed = LayoutTemplate.safeParse(data);
      if (!parsed.success) throw new Error(t("Keine gültige Vorlage: {fehler}", { fehler: `${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}` }));
      const tpl = { ...parsed.data, builtin: false, id: uniqueId(parsed.data.id, layouts.map((l) => l.id)) };
      if (await saveLayouts([...layouts, tpl])) toast(t("Vorlage „{name}“ importiert", { name: tpl.name }), "ok");
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="stack">
      <div className="row wrap">
        <button onClick={() => void askSaveLayout()}>{t("Aktuelles Layout speichern …")}</button>
        <button className="ghost" onClick={resetLayout}>
          {t("Layout zurücksetzen")}
        </button>
        <span className="grow" />
        <button className="ghost" onClick={importLayout}>
          {t("Importieren …")}
        </button>
      </div>
      <p className="muted small">
        {kind === "mobile"
          ? t("Der Stern markiert die Standardvorlage für Handys. Sie wird beim ersten Start und bei „Layout zurücksetzen“ geladen.")
          : t("Der Stern markiert die Standardvorlage für Desktop-Geräte. Sie wird beim ersten Start und bei „Layout zurücksetzen“ geladen.")}
      </p>
      <table className="table">
        <tbody>
          {layouts.map((tpl) => (
            <tr key={tpl.id}>
              <td>
                {displayName(tpl.name)}{" "}
                <span className="muted tiny">
                  {!tpl.builtin
                    ? `(${tpl.validity === "mobile" ? t("Handy") : t("Desktop")})`
                    : tpl.modified
                      ? t("({art}, mitgeliefert, angepasst)", { art: tpl.validity === "mobile" ? t("Handy") : t("Desktop") })
                      : t("({art}, mitgeliefert)", { art: tpl.validity === "mobile" ? t("Handy") : t("Desktop") })}
                </span>
              </td>
              <td className="actions">
                <button
                  className={`icon-btn ${tpl.id === currentDefault ? "on" : ""}`}
                  title={t("Als Standard setzen")}
                  onClick={() => void saveLayoutDefaults({ ...defaults, [tpl.validity]: tpl.id })}
                >
                  <Star size={15} />
                </button>
                <button className="ghost" onClick={() => applyTemplate(tpl)}>
                  {t("Anwenden")}
                </button>
                <button className="ghost" onClick={() => rename(tpl)}>
                  {t("Umbenennen")}
                </button>
                <button className="ghost" onClick={() => overwrite(tpl)} title={t("Mit dem aktuellen Layout überschreiben")}>
                  {t("Überschreiben")}
                </button>
                {tpl.builtin && tpl.modified && (
                  <button className="ghost" onClick={() => restore(tpl)}>
                    {t("Original")}
                  </button>
                )}
                <button className="ghost" onClick={() => downloadJSON(`layout-${tpl.id}.json`, { ...tpl, builtin: undefined, modified: undefined })}>
                  {t("Export")}
                </button>
                {!tpl.builtin && (
                  <button className="ghost danger-text" onClick={() => remove(tpl)}>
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
