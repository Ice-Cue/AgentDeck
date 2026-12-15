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
  run: () => void;
}
export type MenuEntry = MenuItem | "-";

interface MenuRequest {
  x: number;
  y: number;
  title?: string;
  items: MenuEntry[];
}

let current: MenuRequest | null = null;
const listeners = new Set<() => void>();
function set(m: MenuRequest | null) {
  current = m;
  for (const l of listeners) l();
}

export function showContextMenu(m: MenuRequest): void {
  // doppelte und randständige Trennlinien entfernen
  const items: MenuEntry[] = [];
  for (const it of m.items) {
    if (it === "-" && (items.length === 0 || items[items.length - 1] === "-")) continue;
    items.push(it);
  }
  while (items[items.length - 1] === "-") items.pop();
  set({ ...m, items });
}

export function closeContextMenu(): void {
  set(null);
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

  // im Fenster halten
  useLayoutEffect(() => {
    if (!m || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({ x: Math.max(4, Math.min(m.x, window.innerWidth - r.width - 4)), y: Math.max(4, Math.min(m.y, window.innerHeight - r.height - 4)) });
    ref.current.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [m]);

  useEffect(() => {
    if (!m) return;
    const close = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      set(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") set(null);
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
    <div ref={ref} className="menu context-menu" role="menu" style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      {m.title && <div className="menu-title ellipsis">{m.title}</div>}
      {m.items.map((it, i) =>
        it === "-" ? (
          <hr key={`sep-${i}`} />
        ) : (
          <button
            key={it.id}
            role="menuitem"
            disabled={it.disabled}
            className={it.danger ? "danger-text" : ""}
            title={it.hint}
            onClick={() => {
              set(null);
              it.run();
            }}
          >
            {it.icon && <it.icon size={15} />}
            <span>{it.label}</span>
          </button>
        ),
      )}
    </div>
  );
}
