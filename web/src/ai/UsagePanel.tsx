// Panel „Kontingente“: wie viel jedes KI-Konto gerade verbraucht hat (Claude 5h/7d, Codex, Antigravity)
// und wie es den eigenen Modell-Servern der pi-Profile geht (z. B. Basalt mit Qwen).
import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { UsageEntry, UsageServer, UsageWindow } from "../../../shared/src/usage.ts";
import { api } from "../api.ts";
import { toast, useSetting } from "../state/store.ts";
import { fmtDate, fmtTime, t, tn } from "../../../shared/src/i18n.ts";

const REFRESH_MS = 60_000;

function ago(ms: number | null): string {
  if (!ms) return "";
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return t("gerade eben");
  if (min < 60) return t("vor {n} Min.", { n: min });
  const h = Math.round(min / 60);
  if (h < 48) return t("vor {n} Std.", { n: h });
  return tn(Math.round(h / 24), "vor 1 Tag", "vor {n} Tagen");
}

export function resetText(ms: number | null): string {
  if (!ms) return "";
  const left = ms - Date.now();
  const d = new Date(ms);
  const time = fmtTime(d, { hour: "2-digit", minute: "2-digit" });
  if (left <= 0) return t("zurückgesetzt");
  if (left < 24 * 3600_000) return t("neu um {zeit} (in {h} h {min} min)", { zeit: time, h: Math.floor(left / 3600_000), min: Math.round((left % 3600_000) / 60_000) });
  return t("neu am {datum} {zeit}", { datum: fmtDate(d, { weekday: "short", day: "2-digit", month: "2-digit" }), zeit: time });
}

// Langes Fenster (Woche, Monat): wie auf dem Server (auto-switch.ts isLongWindow)
const isLong = (w: UsageWindow) => (w.minutes != null ? w.minutes > 1440 : w.resetsAt !== null && w.resetsAt - Date.now() > 26 * 3600_000);

// Adresse im eigenen Netz (privat oder dieser Rechner)?
function localUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname.replace(/^\[|\]$/g, "");
    return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i.test(h) || h.endsWith(".local") || h.endsWith(".lan") || !h.includes(".");
  } catch {
    return false;
  }
}

// switchAt: Schwelle des Profilwechsels (Strich in der Leiste), null = Profilwechsel aus
function Bar({ w, switchAt }: { w: UsageWindow; switchAt: { short: number; long: number } | null }) {
  const pct = Math.round(w.usedPercent);
  const cls = pct >= 90 ? "crit" : pct >= 70 ? "warn" : "";
  const th = switchAt ? (isLong(w) ? switchAt.long : switchAt.short) : null;
  return (
    <div className="stack" title={resetText(w.resetsAt)}>
      <div className="usage-row">
        <span className="small">{w.label}</span>
        <div className="usage-bar">
          <span className={cls} ref={(el) => el?.style.setProperty("width", `${pct}%`)} />
          {th !== null && <i className="usage-mark" title={t("Profilwechsel ab {n} %", { n: th })} ref={(el) => el?.style.setProperty("left", `${th}%`)} />}
        </div>
        <span className="small">{pct} %</span>
      </div>
      {w.resetsAt && <span className="muted tiny">{resetText(w.resetsAt)}</span>}
    </div>
  );
}

function Server({ s }: { s: UsageServer }) {
  return (
    <div className="stack">
      <div className="row">
        <strong className="small grow">{s.name}</strong>
        {localUrl(s.url) && (
          <span className="badge muted" title={t("Eigener Server im lokalen Netz: kein Kontingent, nur der Zustand des Servers")}>
            {t("lokales Netz")}
          </span>
        )}
        <span className={`badge ${s.reachable ? "ok" : "warn"}`}>{s.reachable ? (s.state ?? t("erreichbar")) : (s.error ?? t("nicht erreichbar"))}</span>
      </div>
      <span className="muted tiny">
        {s.kind ? `${s.kind} · ` : ""}
        {s.url}
      </span>
      {s.reachable && (
        <span className="small">
          {[
            s.model,
            s.tokPerSec ? `${Math.round(s.tokPerSec)} t/s` : null,
            s.gpuUtil !== null ? `GPU ${Math.round(s.gpuUtil)} %` : null,
            s.vramUsedGiB !== null && s.vramTotalGiB !== null ? `VRAM ${s.vramUsedGiB}/${s.vramTotalGiB} GiB` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      )}
    </div>
  );
}

function Card({ e, switchAt }: { e: UsageEntry; switchAt: { short: number; long: number } | null }) {
  return (
    <section className="usage-card">
      <div className="row">
        <span className="color-dot" ref={(el) => el?.style.setProperty("background", e.color)} />
        <strong className="grow">{e.profileName}</strong>
        {e.plan && (
          <span className="badge muted" title={t("Tarif des Kontos, wie ihn das Werkzeug meldet (nur Codex gibt ihn an)")}>
            {e.plan}
          </span>
        )}
      </div>
      <span className="muted tiny">
        {e.providerName}
        {e.updatedAt && e.windows.length ? ` · ${t("Stand {wann}", { wann: ago(e.updatedAt) })}` : ""}
      </span>
      {e.windows.map((w) => (
        <Bar key={w.label} w={w} switchAt={e.providerId === "claude" || e.providerId === "codex" || e.providerId === "antigravity" ? switchAt : null} />
      ))}
      {e.servers.map((s) => (
        <Server key={s.url} s={s} />
      ))}
      {e.error && <p className="small danger-text">{e.error}</p>}
      {e.note && <p className="muted small">{e.note}</p>}
    </section>
  );
}

export function UsagePanel() {
  const [entries, setEntries] = useState<UsageEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const mode = useSetting<string>("ai.autoSwitch");
  const short = useSetting<number>("ai.autoSwitchThreshold");
  const long = useSetting<number>("ai.autoSwitchThresholdLong");
  const switchAt = mode && mode !== "off" ? { short, long } : null;
  const load = useCallback(async (refresh = false) => {
    setBusy(true);
    try {
      const r = await api.usage(refresh);
      setEntries(r.entries);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  return (
    <div className="panel-scroll stack">
      <div className="row">
        <span className="muted small grow">
          {t("Verbrauch je Konto und Zustand der eigenen Modell-Server. Claude meldet seine Werte während einer Sitzung, Codex ebenso; Antigravity und die Server fragt AgentDeck direkt ab.")}
          {switchAt && ` ${t("Der Strich zeigt, ab wann AgentDeck auf ein anderes Profil wechselt.")}`}
        </span>
        <button className="ghost" disabled={busy} onClick={() => void load(true)}>
          <RefreshCw size={14} /> {t("Neu laden")}
        </button>
      </div>
      {entries === null ? (
        <p className="muted">{t("Lade …")}</p>
      ) : entries.length === 0 ? (
        <p className="muted">{t("Noch keine Profile. Profile → Neues Profil.")}</p>
      ) : (
        <div className="usage-grid">
          {entries.map((e) => (
            <Card key={e.profileId} e={e} switchAt={switchAt} />
          ))}
        </div>
      )}
    </div>
  );
}
