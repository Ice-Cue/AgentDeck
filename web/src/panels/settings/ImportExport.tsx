// Gesamtexport/-import aller Einstellungen, Layouts, Keymaps, Themes (ohne Geheimnisse).
import { useState } from "react";
import { t, tn } from "../../../../shared/src/i18n.ts";
import { api } from "../../api.ts";
import { restoreLayout } from "../../layout/workbench.ts";
import { runAction } from "../../registry/actions.ts";
import { loadState, toast } from "../../state/store.ts";
import { confirmDialog } from "../../ui/dialogs.tsx";
import { pickJSONFile } from "../../ui/files.ts";

export function ImportExport() {
  const [warnings, setWarnings] = useState<string[]>([]);

  const doImport = async () => {
    try {
      const data = await pickJSONFile();
      if (data === null) return;
      const ok = await confirmDialog({
        title: t("Einstellungen importieren?"),
        text: t("Alle Einstellungen, Layout-Vorlagen, Themes und Geräte werden durch den Inhalt der Datei ersetzt. Vorher am besten exportieren."),
        confirmLabel: t("Importieren"),
        danger: true,
      });
      if (!ok) return;
      const r = await api.importAll(data);
      setWarnings(r.warnings);
      await loadState();
      restoreLayout();
      toast(r.warnings.length ? tn(r.warnings.length, "Importiert mit 1 Hinweis", "Importiert mit {n} Hinweisen") : t("Importiert"), r.warnings.length ? "warn" : "ok");
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="stack">
      <p className="muted small">
        {t("Eine Datei mit allen Einstellungen, Layout-Vorlagen, Themes, Geräten samt Layout, Bereichsleiste und Tastenkürzeln, etwa für ein Backup oder den Umzug auf ein neues System. Passwörter, API-Schlüssel und SSH-Schlüssel sind nie enthalten. Beim Import wird nur geprüft und gespeichert, nichts ausgeführt.")}
      </p>
      <div className="row">
        <button onClick={() => runAction("settings.export")}>{t("Exportieren")}</button>
        <button className="ghost" onClick={doImport}>
          {t("Importieren …")}
        </button>
      </div>
      {warnings.length > 0 && (
        <div className="notice warn">
          <strong>{t("Hinweise zum Import:")}</strong>
          <ul>
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
