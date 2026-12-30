// Kopfzeile, Mitte: CPU, Arbeitsspeicher und Festplatte des Rechners, auf dem AgentDeck läuft.
// Fragt nur ab, solange die Anzeige eingeblendet und die Seite sichtbar ist.
import { Cpu, HardDrive, MemoryStick } from "lucide-react";
import { useEffect, useState } from "react";
import type { DiskPlace, SystemLoad as Load } from "../../../shared/src/api.ts";
import { fmtNum, t } from "../../../shared/src/i18n.ts";
import { api } from "../api.ts";
import { openPanel } from "./workbench.ts";

const POLL_MS = 5000;
const PLACE_LABELS: Record<DiskPlace, string> = {
  system: t("System"),
  daten: t("AgentDeck-Daten"),
  projekte: t("Projekte"),
  wiki: t("Wiki"),
};

const gb = (bytes: number) => fmtNum(bytes / 1024 ** 3, { maximumFractionDigits: bytes < 100 * 1024 ** 3 ? 1 : 0 });
const level = (p: number, warn: number, crit: number) => (p >= crit ? "crit" : p >= warn ? "warn" : "");

export function SystemLoad() {
  const [load, setLoad] = useState<Load | null>(null);

  useEffect(() => {
    let stopped = false;
    let busy = false;
    const refresh = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const next = await api.systemLoad();
        if (!stopped) setLoad(next);
      } catch {
        if (!stopped) setLoad(null); // keine veralteten Werte zeigen
      } finally {
        busy = false;
      }
    };
    const onVisible = () => void refresh();
    void refresh();
    const timer = window.setInterval(onVisible, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // mehrere Datenträger: in der Kopfzeile der vollste, alle im Tooltip
  const disk = load?.disks.reduce<Load["disks"][number] | null>((a, b) => (a && a.percent >= b.percent ? a : b), null) ?? null;
  // immer mindestens zwei Stellen breit (Ziffern-Leerzeichen): nichts springt, und die Anzeige steht genau mittig
  const pct = (p: number | undefined) => `${(p === undefined ? "–" : String(Math.round(p))).padStart(2, "\u2007")} %`;
  const title = load
    ? [
        t("Auslastung des Rechners, auf dem AgentDeck läuft"),
        t("CPU: {p} % ({n} Kerne)", { p: Math.round(load.cpu.percent), n: load.cpu.cores }),
        t("Arbeitsspeicher: {used} von {total} GB belegt", { used: gb(load.memory.used), total: gb(load.memory.total) }),
        ...load.disks.map((d) =>
          t("Festplatte ({orte}): {used} von {total} GB belegt ({p} %)", {
            orte: d.places.map((p) => PLACE_LABELS[p]).join(", "),
            used: gb(d.used),
            total: gb(d.total),
            p: Math.round(d.percent),
          }),
        ),
      ].join("\n")
    : t("Auslastung nicht verfügbar");

  return (
    <div className="sysload" title={title}>
      <span className={level(load?.cpu.percent ?? 0, 80, 95)}>
        <Cpu size={14} /> {t("CPU")} <b>{pct(load?.cpu.percent)}</b>
      </span>
      <span className={level(load?.memory.percent ?? 0, 80, 92)}>
        <MemoryStick size={14} /> {t("RAM")} <b>{pct(load?.memory.percent)}</b>
      </span>
      <button className={`sysload-disk ${level(disk?.percent ?? 0, 80, 92)}`} title={`${title}\n${t("Klick: Speicherplatz ansehen und aufräumen")}`} onClick={() => openPanel("storage")}>
        <HardDrive size={14} /> {t("HD")} <b>{pct(disk?.percent)}</b>
      </button>
    </div>
  );
}
