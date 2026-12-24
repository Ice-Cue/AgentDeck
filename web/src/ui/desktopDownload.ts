// Herunterladen in der Desktop-App: Fenster „Speichern unter“ statt stillem Ablegen im Download-Ordner.
// WebView2 (Windows) kann das über showSaveFilePicker; der Inhalt wird direkt auf die Platte geschrieben,
// also ohne Größengrenze und ohne ihn im Speicher zu sammeln. Wo es das nicht gibt (WebKitGTK unter Linux),
// lädt die App wie bisher in den Download-Ordner, mit Meldung. Browser haben ihre eigene Anzeige: unverändert.
import { formatBytes } from "../files/fileApi.ts";
import { t } from "../../../shared/src/i18n.ts";
import { toast } from "../state/store.ts";
import { inDesktopApp } from "./desktop-env.ts";

type SaveHandle = FileSystemFileHandle & { remove?: () => Promise<void> };
type SavePicker = (opts: { suggestedName?: string }) => Promise<SaveHandle>;

const started = (name: string) => toast(t("Download gestartet: {name} – liegt gleich in deinem Download-Ordner.", { name }), "ok");

export function installDesktopDownload(): void {
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[download]");
    if (!a || e.defaultPrevented || !inDesktopApp()) return;
    const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
    const url = new URL(a.href, location.href);
    if (!picker || url.origin !== location.origin || url.protocol === "blob:") return started(a.download);
    e.preventDefault();
    void saveAs(picker, url.href, a.download);
  });
}

async function saveAs(picker: SavePicker, url: string, name: string): Promise<void> {
  let handle: SaveHandle;
  try {
    handle = await picker.call(window, { suggestedName: name });
  } catch (err) {
    if ((err as Error).name === "AbortError") return; // im Fenster abgebrochen
    // Fenster nicht erlaubt oder Name abgelehnt: wie bisher in den Download-Ordner
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click(); // nicht im Dokument, landet also nicht wieder hier
    return started(name);
  }
  const abort = new AbortController();
  const bar = progress(handle.name, () => abort.abort());
  try {
    const res = await fetch(url, { credentials: "same-origin", signal: abort.signal });
    if (!res.ok || !res.body) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error ?? `HTTP ${res.status}`);
    }
    const total = Number(res.headers.get("content-length")) || 0;
    let done = 0;
    const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(chunk, ctl) {
        done += chunk.length;
        bar.update(done, total);
        ctl.enqueue(chunk);
      },
    });
    // Geschrieben wird in eine Zwischendatei; erst am Ende ersetzt sie die gewählte Datei
    await res.body.pipeThrough(count).pipeTo(await handle.createWritable(), { signal: abort.signal });
    toast(t("Gespeichert: {name}", { name: handle.name }), "ok");
  } catch (err) {
    // Das Fenster legt die gewählte Datei leer an: nur diese leere Hülle wieder entfernen
    const size = await handle.getFile().then((f) => f.size, () => -1);
    if (size === 0) await handle.remove?.().catch(() => {});
    if (abort.signal.aborted) toast(t("Download abgebrochen: {name}", { name: handle.name }));
    else toast(t("Speichern fehlgeschlagen: {fehler}", { fehler: (err as Error).message }), "error");
  } finally {
    bar.remove();
  }
}

// Kleine Fortschrittsanzeige unten links, eine Zeile je Download
function progress(name: string, onCancel: () => void) {
  let host = document.querySelector<HTMLDivElement>(".download-progress");
  if (!host) {
    host = document.createElement("div");
    host.className = "download-progress";
    document.body.append(host);
  }
  const row = document.createElement("div");
  row.className = "card row";
  const label = document.createElement("span");
  label.className = "ellipsis grow small";
  label.textContent = name;
  const amount = document.createElement("span");
  amount.className = "muted small";
  const cancel = document.createElement("button");
  cancel.className = "ghost";
  cancel.textContent = t("Abbrechen");
  cancel.onclick = onCancel;
  row.append(label, amount, cancel);
  host.append(row);
  let last = 0;
  return {
    update(done: number, total: number) {
      const now = Date.now();
      if (now - last < 200) return;
      last = now;
      amount.textContent = total ? `${Math.floor((done / total) * 100)} % · ${formatBytes(done)} / ${formatBytes(total)}` : formatBytes(done);
    },
    remove() {
      row.remove();
      if (!host.childElementCount) host.remove();
    },
  };
}
