// Übersetzten Text mit Hervorhebungen anzeigen: Platzhalter wie {befehl} im (schon übersetzten) Satz werden
// durch JSX ersetzt, z. B. <code>…</code> oder <strong>…</strong>. So bleibt der Satz als Ganzes übersetzbar
// und die Formatierung trotzdem erhalten.
//   rich(t("Prüfen mit {befehl}."), { befehl: <code>cmdkey /list</code> })
import { Fragment, type ReactNode } from "react";

export function rich(text: string, parts: Record<string, ReactNode>): ReactNode {
  return text.split(/(\{\w+\})/).map((s, i) => {
    const k = s.slice(1, -1);
    return /^\{\w+\}$/.test(s) && k in parts ? <Fragment key={i}>{parts[k]}</Fragment> : s;
  });
}
