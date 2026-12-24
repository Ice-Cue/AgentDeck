// Desktop-App: Downloads landen dort ohne jede Anzeige im Download-Ordner, der Knopf wirkte wie kaputt.
// Deshalb zeigt AgentDeck bei jedem Download-Link (<a download>) selbst eine Meldung. Browser haben
// ihre eigene Anzeige und bekommen keine.
import { t } from "../../../shared/src/i18n.ts";
import { toast } from "../state/store.ts";
import { inDesktopApp } from "./desktop-env.ts";

export function installDownloadNote(): void {
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[download]");
    if (!a || e.defaultPrevented || !inDesktopApp()) return;
    toast(t("Download gestartet: {name} – liegt gleich in deinem Download-Ordner.", { name: a.download }), "ok");
  });
}
