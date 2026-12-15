// Mehrfachauswahl in Rastern (Galerie, Anhänge): Klick mit Strg/Cmd schaltet um, Umschalt wählt einen Bereich,
// Ziehen mit der Maus zieht einen Auswahlrahmen über mehrere Reihen (mit Strg/Umschalt: zur Auswahl hinzu).
// Die Elemente im Raster brauchen das Attribut data-sel-id. Am Rand des Scroll-Bereichs wird beim Ziehen gescrollt.
import { type MouseEvent as ReactMouseEvent, type RefObject, useCallback, useEffect, useRef, useState } from "react";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function useBoxSelect(gridRef: RefObject<HTMLElement | null>, scrollRef: RefObject<HTMLElement | null>, ids: string[], enabled: boolean) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [box, setBox] = useState<Box | null>(null);
  const anchor = useRef<string | null>(null);
  // nach einem Rahmen-Ziehen den folgenden Klick nicht als Klick werten
  const suppressClick = useRef(false);

  // nicht mehr vorhandene Einträge aus der Auswahl nehmen
  useEffect(() => {
    setSelected((s) => {
      const keep = new Set([...s].filter((id) => ids.includes(id)));
      return keep.size === s.size ? s : keep;
    });
  }, [ids]);

  const clear = useCallback(() => {
    setSelected(new Set());
    anchor.current = null;
  }, []);

  // Klick auf ein Element im Auswahlmodus (oder mit Strg/Umschalt): true = Klick wurde verbraucht
  const click = useCallback(
    (id: string, e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }, force = false): boolean => {
      if (suppressClick.current) {
        suppressClick.current = false;
        return true;
      }
      if (!enabled && !force && !e.ctrlKey && !e.metaKey && !e.shiftKey) return false;
      if (e.shiftKey && anchor.current && ids.includes(anchor.current)) {
        const a = ids.indexOf(anchor.current);
        const b = ids.indexOf(id);
        const range = ids.slice(Math.min(a, b), Math.max(a, b) + 1);
        setSelected((s) => new Set([...(e.ctrlKey || e.metaKey ? s : []), ...range]));
        return true;
      }
      setSelected((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      });
      anchor.current = id;
      return true;
    },
    [enabled, ids],
  );

  // Rahmen ziehen: im Auswahlmodus überall im Raster, sonst nur auf freier Fläche
  const onMouseDown = useCallback(
    (e: ReactMouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (target.closest("button, a, input, select, textarea")) return;
      const onItem = !!target.closest("[data-sel-id]");
      if (onItem && !enabled) return; // außerhalb des Auswahlmodus: Elemente bleiben ziehbar (z. B. ins Terminal)
      const grid = gridRef.current;
      if (!grid) return;
      if (onItem) e.preventDefault(); // kein natives Ziehen des Bildes
      const startX = e.clientX;
      const startY = e.clientY;
      const scroller = scrollRef.current;
      const startScroll = scroller?.scrollTop ?? 0;
      const base = e.ctrlKey || e.metaKey || e.shiftKey ? new Set(selected) : new Set<string>();
      let moved = false;
      let lastY = startY;
      let lastX = startX;

      const update = () => {
        const scrollDelta = (scroller?.scrollTop ?? 0) - startScroll;
        const top = Math.min(startY - scrollDelta, lastY);
        const bottom = Math.max(startY - scrollDelta, lastY);
        const left = Math.min(startX, lastX);
        const right = Math.max(startX, lastX);
        setBox({ x: left, y: top, w: right - left, h: bottom - top });
        const next = new Set(base);
        for (const el of grid.querySelectorAll<HTMLElement>("[data-sel-id]")) {
          const r = el.getBoundingClientRect();
          if (r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom) next.add(el.dataset.selId!);
        }
        setSelected(next);
      };
      let raf = 0;
      const autoScroll = () => {
        if (!scroller) return;
        const r = scroller.getBoundingClientRect();
        const edge = 40;
        const dy = lastY < r.top + edge ? -12 : lastY > r.bottom - edge ? 12 : 0;
        if (dy) {
          scroller.scrollTop += dy;
          update();
        }
        raf = requestAnimationFrame(autoScroll);
      };
      const move = (ev: MouseEvent) => {
        lastX = ev.clientX;
        lastY = ev.clientY;
        if (!moved && Math.hypot(lastX - startX, lastY - startY) < 5) return;
        if (!moved) {
          moved = true;
          raf = requestAnimationFrame(autoScroll);
        }
        update();
      };
      const up = () => {
        window.removeEventListener("mousemove", move);
        window.removeEventListener("mouseup", up);
        cancelAnimationFrame(raf);
        setBox(null);
        if (moved) suppressClick.current = true;
        else if (!onItem && !(e.ctrlKey || e.metaKey || e.shiftKey)) setSelected(new Set()); // Klick ins Leere hebt die Auswahl auf
        // der Klick nach dem Ziehen kommt sofort; danach wieder normal
        window.setTimeout(() => (suppressClick.current = false), 0);
      };
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", up);
    },
    [enabled, gridRef, scrollRef, selected],
  );

  return { selected, setSelected, clear, click, onMouseDown, box };
}
