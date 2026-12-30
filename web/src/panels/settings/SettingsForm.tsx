// Automatisch aus dem Einstellungs-Schema erzeugtes Formular.
import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import {
  levelAllowed,
  resolveSetting,
  type SettingDef,
  type SettingValue,
  checkSettingValue,
} from "../../../../shared/src/settings.ts";
import { t } from "../../../../shared/src/i18n.ts";
import { profileLabel, useProfiles } from "../../ai/profileList.ts";
import { displayName } from "../../lang.ts";
import { formatShortcut } from "../../keymap/keys.ts";
import { settingLayers, toast, updateSettings, useAppState } from "../../state/store.ts";
import { ShortcutCapture } from "./ShortcutCapture.tsx";

export type EditLevel = "global" | "device";

const originLabel = (o: "standard" | "global" | "device" | "project") =>
  ({ standard: t("Standard"), global: t("Alle Geräte"), device: t("Dieses Gerät"), project: t("Projekt") })[o];

export function levelFor(def: SettingDef, wanted: EditLevel): EditLevel {
  return levelAllowed(def, wanted) ? wanted : "global";
}

function useOptions(def: SettingDef): { value: string; label: string }[] {
  const themes = useAppState((s) => s.bundle?.themes);
  const layouts = useAppState((s) => s.bundle?.layouts);
  const { profiles, providers } = useProfiles({ enabled: def.optionsFrom === "profiles", fresh: true });
  if (def.optionsFrom === "profiles") {
    return [...(def.options ?? []).map((o) => ({ value: o.value, label: t(o.label) })), ...profiles.map((p) => ({ value: p.id, label: profileLabel(p, providers) }))];
  }
  if (def.optionsFrom === "layouts") {
    return [...(def.options ?? []).map((o) => ({ value: o.value, label: t(o.label) })), ...(layouts ?? []).map((l) => ({ value: l.id, label: displayName(l.name) }))];
  }
  if (def.optionsFrom !== "themes") return def.options ?? [];
  const base = def.key === "ui.theme.light" ? "light" : def.key === "ui.theme.dark" ? "dark" : undefined;
  return (themes ?? []).filter((t) => !base || t.base === base).map((t) => ({ value: t.id, label: displayName(t.name) }));
}

export function Control({ def, value, onChange }: { def: SettingDef; value: SettingValue; onChange: (v: SettingValue) => void }) {
  const options = useOptions(def);
  const [draft, setDraft] = useState(String(Array.isArray(value) ? value.join("\n") : value));
  useEffect(() => setDraft(String(Array.isArray(value) ? value.join("\n") : value)), [value]);

  const commit = (v: SettingValue) => {
    const problem = checkSettingValue(def, v, options.map((o) => o.value));
    if (problem) {
      toast(`${t(def.label)}: ${problem}`, "warn");
      setDraft(String(Array.isArray(value) ? value.join("\n") : value));
      return;
    }
    if (JSON.stringify(v) !== JSON.stringify(value)) onChange(v);
  };

  switch (def.type) {
    case "bool":
      return (
        <label className="switch">
          <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          <span>{value ? t("An") : t("Aus")}</span>
        </label>
      );
    case "select":
      return (
        <select value={String(value)} onChange={(e) => commit(e.target.value)}>
          {!options.some((o) => o.value === value) && <option value={String(value)}>{t("{wert} (fehlt)", { wert: String(value) })}</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {def.optionsFrom ? o.label : t(o.label)}
            </option>
          ))}
        </select>
      );
    case "number": {
      // Haken „unbegrenzt“: gesetzt = Sonderwert, Feld gesperrt; weggenommen = Standardwert (bzw. letzte Eingabe)
      const unl = def.unlimited;
      const isUnlimited = !!unl && value === unl.value;
      const fallback = () => {
        const n = Number(draft);
        return Number.isFinite(n) && n !== unl?.value && !checkSettingValue({ ...def, unlimited: undefined }, n) ? n : (def.default as number);
      };
      return (
        <span className="row">
          <input
            type="number"
            className="num"
            min={def.min}
            max={def.max}
            step={def.step ?? 1}
            value={isUnlimited ? "" : draft}
            disabled={isUnlimited}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => !isUnlimited && commit(Number(draft))}
            onKeyDown={(e) => e.key === "Enter" && !isUnlimited && commit(Number(draft))}
          />
          {def.unit && <span className="muted">{t(def.unit)}</span>}
          {unl && (
            <label className="switch">
              <input type="checkbox" checked={isUnlimited} onChange={(e) => onChange(e.target.checked ? unl.value : fallback())} />
              <span>{t(unl.label)}</span>
            </label>
          )}
        </span>
      );
    }
    case "color":
      return <input type="color" value={String(value)} onChange={(e) => commit(e.target.value)} />;
    case "list":
      return (
        <textarea
          rows={Math.min(8, Math.max(3, draft.split("\n").length))}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => commit(draft.split("\n").map((l) => l.trim()).filter(Boolean))}
          placeholder={t("Ein Eintrag pro Zeile")}
        />
      );
    case "shortcut":
      return <ShortcutCapture value={String(value)} onCapture={(s) => commit(s)} label={formatShortcut(String(value))} />;
    default:
      return (
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => commit(draft)}
          onKeyDown={(e) => e.key === "Enter" && commit(draft)}
        />
      );
  }
}

export function SettingRow({ def, editLevel, expertBadge }: { def: SettingDef; editLevel: EditLevel; expertBadge?: boolean }) {
  const settings = useAppState((s) => s.bundle?.settings);
  const layers = { global: settings?.global ?? {}, device: settings?.device ?? {} };
  const resolved = resolveSetting(def.key, layers);
  const level = levelFor(def, editLevel);
  const setHere = layers[level][def.key] !== undefined;

  return (
    <div className={`setting-row ${resolved.origin !== "standard" ? "modified" : ""}`}>
      <div className="setting-text">
        <div className="setting-label">
          {t(def.label)}
          {resolved.origin !== "standard" && <span className="badge">{originLabel(resolved.origin)}</span>}
          {def.restartRequired && <span className="badge warn">{t("Neustart nötig")}</span>}
          {expertBadge && <span className="badge">{t("Expert")}</span>}
        </div>
        <div className="muted small">{t(def.description)}</div>
        <div className="muted tiny">
          <code>{def.key}</code> ·{" "}
          {def.scope === "global" ? t("gilt für alle Geräte") : def.scope === "device" ? t("gilt global oder je Gerät") : t("gilt global, je Gerät oder je Projekt")}
          {level !== editLevel && ` · ${t("wird global gespeichert")}`}
        </div>
      </div>
      <div className="setting-control">
        <Control def={def} value={resolved.value} onChange={(v) => void updateSettings(level, { [def.key]: v })} />
        <button
          className="icon-btn"
          title={setHere ? (level === "global" ? t("Auf dieser Ebene zurücksetzen (alle Geräte)") : t("Auf dieser Ebene zurücksetzen (dieses Gerät)")) : t("Kein eigener Wert auf dieser Ebene")}
          disabled={!setHere}
          onClick={() => void updateSettings(level, { [def.key]: undefined })}
        >
          <RotateCcw size={15} />
        </button>
      </div>
    </div>
  );
}

export function resetGroup(defs: SettingDef[], editLevel: EditLevel): void {
  const byLevel: Record<EditLevel, Record<string, undefined>> = { global: {}, device: {} };
  const layers = settingLayers();
  for (const d of defs) {
    const level = levelFor(d, editLevel);
    if (layers[level]?.[d.key] !== undefined) byLevel[level][d.key] = undefined;
  }
  if (Object.keys(byLevel.global).length) void updateSettings("global", byLevel.global);
  if (Object.keys(byLevel.device).length) void updateSettings("device", byLevel.device);
}
