// HTML-Datei gerendert anzeigen: abgeschotteter iframe (eigene Herkunft, keine
// Cookies, kein Zugriff auf AgentDeck), geladen über einen kurzlebigen Link,
// der nur für den Ordner der Datei gilt. reloadKey lädt neu (z. B. nach dem Speichern).
import { useEffect, useState } from "react";
import { type FileRef, filesApi, refKey } from "../files/fileApi.ts";
import { t } from "../../../shared/src/i18n.ts";
import { useSetting } from "../state/store.ts";

export const isHtml = (path: string) => /\.html?$/i.test(path);

export function HtmlView({ fileRef, reloadKey }: { fileRef: FileRef; reloadKey: string | number }) {
  const scripts = useSetting<boolean>("preview.htmlScripts");
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = refKey(fileRef);

  useEffect(() => {
    let alive = true;
    setError(null);
    filesApi.viewUrl(fileRef, scripts).then(
      (r) => alive && setUrl(`${r.url}?v=${encodeURIComponent(String(reloadKey))}`),
      (err: Error) => alive && setError(err.message),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, scripts, reloadKey]);

  if (error) return <p className="error pad">{error}</p>;
  if (!url) return <p className="muted pad">{t("Lade …")}</p>;
  return (
    <iframe
      className="html-view"
      title={t("HTML-Ansicht")}
      src={url}
      sandbox={scripts ? "allow-scripts allow-popups allow-popups-to-escape-sandbox" : "allow-popups allow-popups-to-escape-sandbox"}
      referrerPolicy="no-referrer"
    />
  );
}
