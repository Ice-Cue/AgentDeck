// Kontextmenü an einer Bildschirmposition (Rechtsklick oder Langdruck).
import type { LucideIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

export interface MenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  danger?: boolean;
  disabled?: boolean;
  hint?: string;
  /** zweite Angabe in derselben Zeile, gedämpft (z. B. Projekt) */
  detail?: string;
  /** Farbpunkt statt des Symbols (Profilfarbe) */
  color?: string;
  /** gerade gewählter Eintrag: hervorgehoben und beim Öffnen fokussiert */
  checked?: boolean;
  run: () => void;
  /** zusätzlicher Knopf rechts in der Zeile (z. B. „Tab schließen“) */
  action?: { label: string; icon: LucideIcon; run: () => void; /** erst nachfragen: der Knopf zeigt diesen Text, ein zweiter Klick führt aus */ confirm?: string };
}
export type MenuEntry = MenuItem | "-";

interface MenuRequest {
  x: number;
  y: number;
  title?: string;
  items: MenuEntry[];
  /** Knopf, der das Menü geöffnet hat: Ein Druck darauf schließt es nicht vorab, damit er selbst umschalten kann */
  anchor?: HTMLElement;
  className?: string;
  /** Klicks lassen das Menü offen (schließt bei Klick daneben oder Esc); liefert danach die neuen Einträge, null = schließen */
  refresh?: () => MenuEntry[] | null;
}

let current: MenuRequest | null = null;
const listeners = new Set<() => void>();
function set(m: MenuRequest | null) {
  current = m;
  for (const l of listeners) l();
}

// doppelte und randständige Trennlinien entfernen
function tidy(list: MenuEntry[]): MenuEntry[] {
  const items: MenuEntry[] = [];
  for (const it of list) {
    if (it === "-" && (items.length === 0 || items[items.length - 1] === "-")) continue;
    items.push(it);
  }
  while (items[items.length - 1] === "-") items.pop();
  return items;
}

export function showContextMenu(m: MenuRequest): void {
  set({ ...m, items: tidy(m.items) });
}

// Offen bleibendes Menü auf den neuen Stand bringen (nach einem Klick oder wenn sich die Daten geändert haben)
export function refreshContextMenu(): void {
  if (!current?.refresh) return;
  const items = current.refresh();
  set(items?.length ? { ...current, items: tidy(items) } : null);
}

export function closeContextMenu(): void {
  set(null);
}

export function contextMenuAnchor(): HTMLElement | undefined {
  return current?.anchor;
}

export function ContextMenuHost() {
  const m = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [armed, setArmed] = useState<string | null>(null); // Eintrag, dessen Zusatzknopf gerade nachfragt
  const shown = useRef<HTMLElement | string | null>(null);

  // im Fenster halten
  useLayoutEffect(() => {
    if (!m || !ref.current) {
      shown.current = null;
      setArmed(null);
      return;
    }
    const r = ref.current.getBoundingClientRect();
    setPos({ x: Math.max(4, Math.min(m.x, window.innerWidth - r.width - 4)), y: Math.max(4, Math.min(m.y, window.innerHeight - r.height - 4)) });
    // nur aufgefrischt: Fokus dort lassen, wo er ist (Menüzeile oder gerade geöffnetes Terminal)
    const key = m.refresh ? (m.anchor ?? m.title ?? "") : null;
    if (key !== null && shown.current === key) return;
    shown.current = key;
    (ref.current.querySelector<HTMLButtonElement>("button.checked") ?? ref.current.querySelector<HTMLButtonElement>("button:not(:disabled)"))?.focus();
  }, [m]);

  // „Beenden?“ ist breiter als das Symbol: am Fensterrand nachrücken
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (armed && r) setPos((p) => ({ ...p, x: Math.max(4, Math.min(p.x, window.innerWidth - r.width - 4)) }));
  }, [armed]);

  useEffect(() => {
    if (!m) return;
    const close = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      if (e.type === "pointerdown" && e.target instanceof Node && m.anchor?.contains(e.target)) return;
      set(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Beim offen bleibenden Menü kann der Fokus schon im Terminal sein: Esc darf dort nicht die KI abbrechen
        if (m.refresh) {
          e.preventDefault();
          e.stopPropagation();
        }
        set(null);
        return;
      }
      if (m.refresh && !ref.current?.contains(document.activeElement)) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const btns = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
        const i = btns.indexOf(document.activeElement as HTMLButtonElement);
        btns[(i + (e.key === "ArrowDown" ? 1 : btns.length - 1)) % btns.length]?.focus();
      }
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
    };
  }, [m]);

  if (!m) return null;
  return (
    <div ref={ref} className={`menu context-menu ${m.className ?? ""}`} role="menu" style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      {m.title && <div className="menu-title ellipsis">{m.title}</div>}
      {m.items.map((it, i) => {
        if (it === "-") return <hr key={`sep-${i}`} />;
        const pick = (run: () => void) => {
          setArmed(null);
          if (!m.refresh) set(null);
          run();
          if (m.refresh) refreshContextMenu();
        };
        const main = (
          <button
            key={it.id}
            role={it.checked === undefined ? "menuitem" : "menuitemradio"}
            aria-checked={it.checked}
            disabled={it.disabled}
            className={`${it.danger ? "danger-text" : ""} ${it.checked ? "checked" : ""}`.trim()}
            title={it.hint}
            onClick={() => pick(it.run)}
          >
            {it.color ? <span className="color-dot" style={{ background: it.color }} /> : it.icon && <it.icon size={15} />}
            <span>
              {it.label}
              {it.detail && <span className="muted small"> · {it.detail}</span>}
            </span>
          </button>
        );
        const action = it.action;
        if (!action) return main;
        const asking = action.confirm !== undefined && armed === it.id;
        const onAction = () => (action.confirm !== undefined && !asking ? setArmed(it.id) : pick(action.run));
        return (
          <div key={it.id} className="menu-row" role="none">
            {main}
            <button className={`menu-row-action ${asking ? "asking" : ""}`.trim()} role="menuitem" title={action.label} aria-label={`${asking ? action.confirm : action.label}: ${it.label}`} onClick={onAction}>
              {asking ? action.confirm : <action.icon size={16} />}
            </button>
          </div>
        );
      })}
    </div>
  );
}
