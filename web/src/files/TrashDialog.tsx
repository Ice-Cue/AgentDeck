// Papierkorb eines Stammordners: gelöschte Dateien und Ordner anzeigen und wiederherstellen.
// Geöffnet über das Kontextmenü im Explorer („Papierkorb …“). Endgültig gelöscht wird nach
// editor.trashRetentionDays automatisch (täglicher Aufräumlauf).
import { File, Folder, RotateCcw } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { fmtDateTime, t, tn } from "../../../shared/src/i18n.ts";
import { toast } from "../state/store.ts";
import { filesApi, type TrashItem } from "./fileApi.ts";

let current: { root: string; label: string } | null = null;
const listeners = new Set<() => void>();
export function openTrash(root: string, label: string): void {
  current = { root, label };
  for (const l of listeners) l();
}
function close(): void {
  current = null;
  for (const l of listeners) l();
}

// Explorer neu laden lassen (Ordner, in den etwas zurückkam)
export function notifyDirChanged(root: string, path: string): void {
  window.dispatchEvent(new CustomEvent("agentdeck:dir-changed", { detail: { root, path } }));
}

export function TrashHost() {
  const cur = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  return cur ? <TrashDialog key={cur.root} root={cur.root} label={cur.label} /> : null;
}

function TrashDialog({ root, label }: { root: string; label: string }) {
  const [items, setItems] = useState<TrashItem[] | null>(null);
  const [folder, setFolder] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const load = () =>
    filesApi.trashList(root).then(
      (r) => {
        setItems(r.items);
        setFolder(r.trash);
      },
      (err: Error) => {
        toast(err.message, "error");
        setItems([]);
      },
    );
  useEffect(() => {
    void load();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);

  const restore = async (it: TrashItem) => {
    setBusy(it.id);
    try {
      const r = await filesApi.trashRestore(root, it.id);
      toast(r.renamed ? t("Wiederhergestellt als {pfad} (der ursprüngliche Name war vergeben)", { pfad: r.path }) : t("Wiederhergestellt: {pfad}", { pfad: r.path }), "ok");
      const parent = r.path.includes("/") ? r.path.slice(0, r.path.lastIndexOf("/")) : "";
      notifyDirChanged(root, parent);
      notifyDirChanged(root, "");
      setItems((list) => (list ?? []).filter((x) => x.id !== it.id));
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const q = filter.trim().toLowerCase();
  const shown = (items ?? []).filter((it) => !q || it.path.toLowerCase().includes(q));

  return (
    <div className="overlay" onMouseDown={close}>
      <div className="dialog card wide trash-dialog" role="dialog" aria-label={t("Papierkorb")} onMouseDown={(e) => e.stopPropagation()}>
        <h3>{t("Papierkorb · {stammordner}", { stammordner: label })}</h3>
        <p className="muted small">
          {t("Gelöschte Dateien und Ordner liegen im Ordner {ordner} des Stammordners. „Wiederherstellen“ legt sie an ihren ursprünglichen Platz zurück; ist der Name dort inzwischen vergeben, bekommt die Datei einen Zusatz.", {
            ordner: folder || "…",
          })}
        </p>
        {items === null ? (
          <p className="muted">{t("Lade …")}</p>
        ) : items.length === 0 ? (
          <p className="muted">{t("Der Papierkorb ist leer.")}</p>
        ) : (
          <>
            {items.length > 8 && <input placeholder={t("Filtern …")} value={filter} onChange={(e) => setFilter(e.target.value)} />}
            <p className="muted tiny">{tn(items.length, "1 Eintrag", "{n} Einträge")}</p>
            <ul className="trash-list">
              {shown.map((it) => (
                <li key={it.id} className="row">
                  {it.isDir ? <Folder size={14} /> : <File size={14} />}
                  <span className="grow ellipsis" title={it.path}>
                    {it.path}
                  </span>
                  <span className="muted tiny">{it.deletedAt ? fmtDateTime(it.deletedAt) : ""}</span>
                  <button type="button" className="ghost" disabled={busy !== null} onClick={() => void restore(it)}>
                    <RotateCcw size={14} /> {t("Wiederherstellen")}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="row end">
          <button type="button" onClick={close}>
            {t("Schließen")}
          </button>
        </div>
      </div>
    </div>
  );
}
