// Aktuelles Layout als Vorlage speichern (Kopfzeile, Befehlspalette, Layout-Vorlagen)
import { t } from "../../../../shared/src/i18n.ts";
import { saveAsTemplate } from "../../layout/workbench.ts";
import { deviceKind } from "../../state/store.ts";
import { promptDialog } from "../../ui/dialogs.tsx";

export async function askSaveLayout(): Promise<void> {
  const name = await promptDialog({
    title: t("Aktuelles Layout als Vorlage speichern"),
    label: t("Name der Vorlage"),
    defaultValue: t("Mein Layout"),
    confirmLabel: t("Speichern"),
  });
  if (name) await saveAsTemplate(name, deviceKind(null) === "mobile" ? "mobile" : "desktop");
}
