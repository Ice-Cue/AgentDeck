// Einfache modale Dialoge (Eingabe, Bestätigung) als Promise.
import { t } from "../../../shared/src/i18n.ts";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DialogQueue } from "./dialogQueue.ts";

export interface Choice {
  id: string;
  label: string;
  danger?: boolean;
  primary?: boolean;
}

interface DialogRequest {
  kind: "prompt" | "confirm" | "choice";
  choices?: Choice[];
  maxLength?: number;
  title: string;
  text?: ReactNode;
  label?: string;
  defaultValue?: string;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (v: string | boolean | null) => void;
}

// Mehrere Dialoge gleichzeitig: nacheinander zeigen (siehe dialogQueue.ts)
const queue = new DialogQueue<DialogRequest>();
const set = (d: DialogRequest) => queue.open(d);

// Mehrere Antworten zur Auswahl; null = abgebrochen
export function choiceDialog(opts: { title: string; text?: ReactNode; choices: Choice[] }): Promise<string | null> {
  return new Promise((resolve) => set({ kind: "choice", ...opts, resolve: (v) => resolve(typeof v === "string" ? v : null) }));
}

export function promptDialog(opts: { title: string; label: string; defaultValue?: string; text?: ReactNode; confirmLabel?: string; maxLength?: number }): Promise<string | null> {
  return new Promise((resolve) => set({ kind: "prompt", ...opts, resolve: (v) => resolve(typeof v === "string" ? v : null) }));
}

export function confirmDialog(opts: { title: string; text?: ReactNode; confirmLabel?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => set({ kind: "confirm", ...opts, resolve: (v) => resolve(v === true) }));
}

export function DialogHost() {
  const d = useSyncExternalStore(
    (l) => queue.subscribe(l),
    () => queue.shown,
  );
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (d) {
      setValue(d.defaultValue ?? "");
      window.setTimeout(() => input.current?.select(), 0);
    }
  }, [d]);
  if (!d) return null;

  const finish = (v: string | boolean | null) => {
    queue.done();
    d.resolve(v);
  };
  return (
    <div className="overlay" onMouseDown={() => finish(null)}>
      <form
        className="dialog card"
        role="dialog"
        aria-label={d.title}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") finish(null);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (d.kind === "choice") return;
          finish(d.kind === "prompt" ? value.trim() || null : true);
        }}
      >
        <h2>{d.title}</h2>
        {d.text && <div className="muted">{d.text}</div>}
        {d.kind === "prompt" && (
          <label>
            {d.label}
            <input ref={input} value={value} onChange={(e) => setValue(e.target.value)} maxLength={d.maxLength ?? 60} />
          </label>
        )}
        <div className="row end wrap">
          <button type="button" className="ghost" onClick={() => finish(null)}>
            {t("Abbrechen")}
          </button>
          {d.kind === "choice" ? (
            d.choices?.map((c) => (
              <button key={c.id} type="button" className={c.danger ? "danger" : c.primary ? "" : "ghost"} autoFocus={c.primary} onClick={() => finish(c.id)}>
                {c.label}
              </button>
            ))
          ) : (
            <button type="submit" className={d.danger ? "danger" : ""} autoFocus={d.kind === "confirm"}>
              {d.confirmLabel ?? t("OK")}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
