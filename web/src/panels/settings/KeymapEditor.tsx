// Tastenkürzel ändern: Taste drücken zum Zuweisen, Konflikte und Browser-/Terminal-Kollisionen anzeigen.
import { RotateCcw, X } from "lucide-react";
import { useMemo, useState } from "react";
import { t } from "../../../../shared/src/i18n.ts";
import { DEFAULT_KEYMAP, effectiveKeymap, findConflicts, formatShortcut, shortcutWarning } from "../../keymap/keys.ts";
import { allActions } from "../../registry/actions.ts";
import { keymapOverrides, saveDeviceDoc, useAppState } from "../../state/store.ts";
import { confirmDialog } from "../../ui/dialogs.tsx";
import { ShortcutCapture } from "./ShortcutCapture.tsx";

export function KeymapEditor() {
  const [filter, setFilter] = useState("");
  const bundle = useAppState((s) => s.bundle);
  const overrides = useMemo(() => keymapOverrides(bundle), [bundle]);
  const keymap = useMemo(() => effectiveKeymap(overrides), [overrides]);
  const conflicts = useMemo(() => findConflicts(keymap), [keymap]);
  const conflictKeys = new Set(conflicts.map((c) => c.shortcut));
  const [onlyBound, setOnlyBound] = useState(false);
  const actions = useMemo(() => allActions(), [bundle]);

  const save = (next: Record<string, string[]>) => void saveDeviceDoc("keymap", { bindings: next });
  const setKeys = (id: string, keys: string[]) => {
    const next = { ...overrides };
    const def = DEFAULT_KEYMAP[id] ?? [];
    if (JSON.stringify(keys) === JSON.stringify(def)) delete next[id];
    else next[id] = keys;
    save(next);
  };

  const q = filter.toLowerCase();
  const visible = actions.filter(
    (a) =>
      (!q || `${a.category} ${a.title} ${a.id} ${(keymap[a.id] ?? []).join(" ")}`.toLowerCase().includes(q)) &&
      (!onlyBound || (keymap[a.id]?.length ?? 0) > 0),
  );
  const titleOf = (id: string) => actions.find((a) => a.id === id)?.title ?? id;

  return (
    <div className="stack">
      <p className="muted small">
        {t("Kürzel gelten für dieses Gerät. Im Terminal gehen Strg+Buchstabe, Alt+Taste, Tab und Esc an die Shell; dort greifen nur Kürzel mit Strg+Umschalt, Strg+Alt oder Funktionstasten. Strg+Umschalt+C/V bleiben Kopieren/Einfügen im Terminal.")}
      </p>
      {conflicts.length > 0 && (
        <div className="notice warn">
          <strong>{t("Konflikte:")}</strong>
          <ul>
            {conflicts.map((c) => (
              <li key={c.shortcut}>
                {formatShortcut(c.shortcut)}: {c.actions.map(titleOf).join(", ")}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="row">
        <input placeholder={t("Aktion oder Kürzel suchen …")} value={filter} onChange={(e) => setFilter(e.target.value)} />
        <label className="switch">
          <input type="checkbox" checked={onlyBound} onChange={(e) => setOnlyBound(e.target.checked)} />
          <span>{t("Nur belegte anzeigen")}</span>
        </label>
        <span className="grow" />
        <button
          className="ghost"
          disabled={Object.keys(overrides).length === 0}
          onClick={async () => {
            if (await confirmDialog({ title: t("Alle Tastenkürzel zurücksetzen?"), confirmLabel: t("Zurücksetzen") })) save({});
          }}
        >
          {t("Alle auf Standard")}
        </button>
      </div>
      <table className="table">
        <tbody>
          {visible.map((a) => {
            const keys = keymap[a.id] ?? [];
            const custom = a.id in overrides;
            return (
              <tr key={a.id}>
                <td>
                  <div>{a.title}</div>
                  <div className="muted tiny">
                    {a.category} · <code>{a.id}</code>
                  </div>
                </td>
                <td>
                  <div className="chips">
                    {keys.map((k) => {
                      const warning = shortcutWarning(k);
                      return (
                        <span key={k} className={`chip ${conflictKeys.has(k) ? "error" : warning ? "warn" : ""}`} title={warning ?? undefined}>
                          <kbd>{formatShortcut(k)}</kbd>
                          <button className="chip-x" title={t("Kürzel entfernen")} onClick={() => setKeys(a.id, keys.filter((x) => x !== k))}>
                            <X size={12} />
                          </button>
                        </span>
                      );
                    })}
                    {keys.length < 4 && (
                      <ShortcutCapture label={t("+ Kürzel")} onCapture={(s) => !keys.includes(s) && setKeys(a.id, [...keys, s])} />
                    )}
                  </div>
                  {keys.map((k) => shortcutWarning(k) && (
                    <div key={k} className="tiny warn">
                      {formatShortcut(k)}: {shortcutWarning(k)}
                    </div>
                  ))}
                </td>
                <td className="narrow">
                  {custom && (
                    <button className="icon-btn" title={t("Auf Standard zurücksetzen")} onClick={() => setKeys(a.id, DEFAULT_KEYMAP[a.id] ?? [])}>
                      <RotateCcw size={15} />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
