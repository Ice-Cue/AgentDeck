// Einstellungen → KI-Sitzungen → Freigaben (Auto-Modus): Zeilen für autoMode.environment der
// Claude-Profile pflegen. Gemeinsame Liste + Zusatz je Profil, Vorschau der
// Änderungen, Speichern nur mit Passwort. Für die PC-Profile ein Block zum Kopieren.
import { ArrowDownToLine, Copy, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AUTOMODE_SNIPPETS,
  type AutoModeConfig,
  type AutoModeResponse,
  effectiveLines,
  type SaveAutoModeResponse,
} from "../../../../shared/src/automode.ts";
import { t, tn } from "../../../../shared/src/i18n.ts";
import { ApiRequestError } from "../../api.ts";
import { copyText } from "../../files/fileActions.ts";
import { toast } from "../../state/store.ts";
import { rich } from "../../ui/rich.tsx";

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const data = (await r.json().catch(() => ({}))) as unknown;
  if (!r.ok) throw new ApiRequestError(r.status, data as { error?: string });
  return data as T;
}

const clean = (lines: string[]) => lines.map((l) => l.replace(/[\r\n]+/g, " ").trim()).filter(Boolean);

function LineList({ lines, onChange, placeholder }: { lines: string[]; onChange: (l: string[]) => void; placeholder: string }) {
  const set = (i: number, v: string) => onChange(lines.map((l, j) => (j === i ? v : l)));
  return (
    <div className="stack automode-lines">
      {lines.length === 0 && <p className="muted small">{placeholder}</p>}
      {lines.map((l, i) => (
        <div key={i} className="row automode-line">
          <textarea className="grow" rows={Math.min(6, Math.max(1, Math.ceil(l.length / 90)))} value={l} onChange={(e) => set(i, e.target.value)} />
          <button className="icon-btn danger-text" title={t("Zeile entfernen")} onClick={() => onChange(lines.filter((_, j) => j !== i))}>
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <div className="row">
        <button className="ghost" onClick={() => onChange([...lines, ""])}>
          <Plus size={14} /> {t("Zeile")}
        </button>
        <select
          value=""
          onChange={(e) => {
            const s = AUTOMODE_SNIPPETS[Number(e.target.value)];
            if (s) onChange([...lines, s.text]);
          }}
        >
          <option value="">{t("Baustein einfügen …")}</option>
          {AUTOMODE_SNIPPETS.map((s, i) => (
            <option key={s.label} value={i}>
              {t(s.label)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function AutoModeView() {
  const [info, setInfo] = useState<AutoModeResponse | null>(null);
  const [cfg, setCfg] = useState<AutoModeConfig>({ shared: [], profiles: {} });
  const [saved, setSaved] = useState<string>("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SaveAutoModeResponse | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await call<AutoModeResponse>("GET", "/api/automode");
      const c: AutoModeConfig = { shared: r.shared, profiles: Object.fromEntries(r.profiles.map((p) => [p.id, p.settings])) };
      setInfo(r);
      setCfg(c);
      setSaved(JSON.stringify(c));
    } catch (err) {
      toast((err as Error).message, "error");
    }
  }, []);
  useEffect(() => void load(), [load]);

  const cleaned: AutoModeConfig = useMemo(
    () => ({
      shared: clean(cfg.shared),
      profiles: Object.fromEntries(Object.entries(cfg.profiles).map(([id, p]) => [id, { useShared: p.useShared, extra: clean(p.extra) }])),
    }),
    [cfg],
  );

  // Vorschau: was sich je Profil gegenüber heute ändert
  const preview = useMemo(
    () =>
      (info?.profiles ?? []).map((p) => {
        const next = effectiveLines(cleaned.shared, cleaned.profiles[p.id]);
        const cur = p.current ?? [];
        return { p, next, added: next.filter((l) => !cur.includes(l)), removed: cur.filter((l) => !next.includes(l)) };
      }),
    [info, cleaned],
  );

  if (!info) return <p className="muted">{t("Lade …")}</p>;

  const dirty = JSON.stringify(cfg) !== saved || !info.configured;
  const setProfile = (id: string, patch: Partial<AutoModeConfig["profiles"][string]>) =>
    setCfg((c) => ({ ...c, profiles: { ...c.profiles, [id]: { useShared: true, extra: [], ...c.profiles[id], ...patch } } }));
  const takeOver = (lines: string[]) =>
    setCfg((c) => ({ ...c, shared: [...c.shared, ...lines.filter((l) => !c.shared.includes(l))] }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await call<SaveAutoModeResponse>("PUT", "/api/automode", { config: cleaned, password });
      setPassword("");
      setResult(r);
      const errors = r.written.filter((w) => w.error);
      toast(
        errors.length
          ? tn(errors.length, "Gespeichert, aber 1 Profil nicht beschrieben.", "Gespeichert, aber {n} Profile nicht beschrieben.")
          : t("Freigaben gespeichert. Gilt ab der nächsten neu gestarteten Sitzung."),
        errors.length ? "warn" : "ok",
      );
      await load();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const pcBlock = JSON.stringify({ autoMode: { environment: effectiveLines(cleaned.shared, undefined) } }, null, 2);

  return (
    <div className="stack automode-view">
      <h3>{t("Freigaben (Auto-Modus)")}</h3>
      <p className="muted small">
        {rich(t("Diese Zeilen landen in den Claude-Profilen unter {schluessel}. Die Sicherheitsprüfung des Auto-Modus liest sie und lässt dort genannte Server, Domains und Abläufe ohne Blockieren durch. Nur du trägst hier etwas ein; Claude-Sitzungen kommen an diese Seite nicht heran, Speichern verlangt dein Passwort. Änderungen gelten ab der nächsten neu gestarteten Sitzung."), { schluessel: <code>autoMode.environment</code> })}
      </p>
      {!info.configured && (
        <p className="warn small">
          {t("Noch nicht eingerichtet: AgentDeck ändert die Profile erst, wenn du hier einmal speicherst. Übernimm vorher die Zeilen, die heute schon in einem Profil stehen, sonst gehen sie beim Speichern verloren.")}
        </p>
      )}

      <h4>{t("Für alle Claude-Profile")}</h4>
      <LineList lines={cfg.shared} onChange={(shared) => setCfg((c) => ({ ...c, shared }))} placeholder={t("Noch keine gemeinsamen Zeilen.")} />
      {info.profiles.some((p) => p.current?.length) && (
        <div className="row wrap">
          <span className="muted small">{t("Aus Profil übernehmen:")}</span>
          {info.profiles
            .filter((p) => p.current?.length)
            .map((p) => (
              <button key={p.id} className="ghost" title={t("Fehlende Zeilen aus {datei} anhängen", { datei: `${p.configDir}/settings.json` })} onClick={() => takeOver(p.current ?? [])}>
                <ArrowDownToLine size={14} /> {p.name} ({p.current!.length})
              </button>
            ))}
        </div>
      )}

      <h4>{t("Je Profil")}</h4>
      {info.profiles.length === 0 && <p className="muted small">{t("Keine Claude-Profile angelegt.")}</p>}
      {info.profiles.map((p) => {
        const s = cfg.profiles[p.id] ?? { useShared: true, extra: [] };
        const pv = preview.find((x) => x.p.id === p.id)!;
        return (
          <fieldset key={p.id} className="stack automode-profile">
            <legend>
              {p.name} <span className="muted small">{p.configDir}</span>
            </legend>
            {p.error && <p className="warn small">{p.error} {t("Diese Datei wird nicht verändert.")}</p>}
            <label className="row">
              <input type="checkbox" checked={s.useShared} onChange={(e) => setProfile(p.id, { useShared: e.target.checked })} />
              {t("Gemeinsame Liste verwenden")}
            </label>
            <LineList lines={s.extra} onChange={(extra) => setProfile(p.id, { extra })} placeholder={t("Keine zusätzlichen Zeilen nur für dieses Profil.")} />
            <details>
              <summary className="small">
                {tn(pv.next.length, "Vorschau: 1 Zeile", "Vorschau: {n} Zeilen")}
                {" · "}
                {pv.added.length || pv.removed.length
                  ? t("{neu} neu, {weg} entfallen", { neu: pv.added.length, weg: pv.removed.length })
                  : t("unverändert")}
              </summary>
              <ul className="automode-diff small">
                {pv.removed.map((l) => (
                  <li key={`-${l}`} className="danger-text">
                    − {l}
                  </li>
                ))}
                {pv.added.map((l) => (
                  <li key={`+${l}`} className="ok-text">
                    + {l}
                  </li>
                ))}
                {pv.next
                  .filter((l) => !pv.added.includes(l))
                  .map((l) => (
                    <li key={`=${l}`} className="muted">
                      {l}
                    </li>
                  ))}
              </ul>
            </details>
          </fieldset>
        );
      })}

      <form className="row wrap" onSubmit={submit}>
        <input type="password" autoComplete="current-password" placeholder={t("Dein AgentDeck-Passwort")} value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="submit" disabled={busy || !password || !dirty}>
          {busy ? t("Speichere …") : t("Speichern und in Profile schreiben")}
        </button>
        {!dirty && <span className="muted small">{t("Keine Änderungen.")}</span>}
      </form>
      {result && (
        <div className="stack small">
          {result.written.map((w) => (
            <span key={w.id} className={w.error ? "warn" : "muted"}>
              {w.name}: {w.error ?? (w.changed ? t("geschrieben") : t("unverändert"))}
            </span>
          ))}
          <span className="muted">{t("Sicherung: {pfad}", { pfad: result.backupDir })}</span>
        </div>
      )}

      <h4>{t("Profile auf dem Windows-PC")}</h4>
      <p className="muted small">
        {rich(t("An die PC-Profile kommt AgentDeck nicht heran. Den Block in {datei} einsetzen (vorhandenen {automode}-Eintrag ersetzen) und Claude dort neu starten. Enthält die gemeinsame Liste."), {
          datei: <code>{"C:\\Users\\<Name>\\.claude-<n>\\settings.json"}</code>,
          automode: <code>autoMode</code>,
        })}
      </p>
      <pre className="meta-raw prewrap">{pcBlock}</pre>
      <div className="row">
        <button className="ghost" onClick={() => void copyText(pcBlock, t("Block"))}>
          <Copy size={14} /> {t("Block kopieren")}
        </button>
      </div>
    </div>
  );
}
