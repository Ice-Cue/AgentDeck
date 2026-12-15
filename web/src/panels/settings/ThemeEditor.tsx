// Themes: auswählen, duplizieren, bearbeiten, exportieren, importieren.
import { useState } from "react";
import { Theme, type ThemeTokens } from "../../../../shared/src/docs.ts";
import { t } from "../../../../shared/src/i18n.ts";
import { displayName } from "../../lang.ts";
import { saveThemes, toast, updateSettings, useAppState, useSetting } from "../../state/store.ts";
import { applyTheme } from "../../theme/theme.ts";
import { confirmDialog, promptDialog } from "../../ui/dialogs.tsx";
import { downloadJSON, pickJSONFile, slugify, uniqueId } from "../../ui/files.ts";

const NO_THEMES: Theme[] = [];

const COLOR_LABELS: Record<keyof ThemeTokens["colors"], string> = {
  bg: t("Hintergrund"),
  surface: t("Fläche"),
  surface2: t("Fläche 2"),
  border: t("Rahmen"),
  text: t("Text"),
  muted: t("Gedämpfter Text"),
  accent: t("Akzent"),
  accentText: t("Text auf Akzent"),
  ok: t("OK"),
  warn: t("Warnung"),
  error: t("Fehler"),
  selection: t("Auswahl"),
};

export function ThemeEditor() {
  const themes = useAppState((s) => s.bundle?.themes ?? NO_THEMES);
  const darkId = useSetting<string>("ui.theme.dark");
  const lightId = useSetting<string>("ui.theme.light");
  const [editing, setEditing] = useState<Theme | null>(null);

  const duplicate = async (th: Theme) => {
    const name = await promptDialog({ title: t("Theme duplizieren"), label: t("Name"), defaultValue: t("{name} (Kopie)", { name: th.name }) });
    if (!name) return;
    const copy: Theme = { ...structuredClone(th), id: uniqueId(slugify(name, "theme"), themes.map((x) => x.id)), name, builtin: false };
    if (await saveThemes([...themes, copy])) setEditing(copy);
  };

  const remove = async (th: Theme) => {
    if (!(await confirmDialog({ title: t("Theme „{name}“ löschen?", { name: th.name }), confirmLabel: t("Löschen"), danger: true }))) return;
    await saveThemes(themes.filter((x) => x.id !== th.id));
    if (darkId === th.id) void updateSettings("device", { "ui.theme.dark": undefined });
    if (lightId === th.id) void updateSettings("device", { "ui.theme.light": undefined });
  };

  const importTheme = async () => {
    try {
      const data = await pickJSONFile();
      if (data === null) return;
      const parsed = Theme.safeParse(data);
      if (!parsed.success) throw new Error(t("Kein gültiges Theme: {fehler}", { fehler: `${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}` }));
      const th = { ...parsed.data, builtin: false, id: uniqueId(parsed.data.id, themes.map((x) => x.id)) };
      if (await saveThemes([...themes, th])) toast(t("Theme „{name}“ importiert", { name: th.name }), "ok");
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  if (editing) return <ThemeForm theme={editing} onDone={() => setEditing(null)} />;

  return (
    <div className="stack">
      <p className="muted small">
        {t("Welches Theme im Hell- und im Dunkelmodus gilt, stellst du unter „Darstellung → Farben und Theme“ ein. Mitgelieferte Themes lassen sich duplizieren und dann anpassen.")}
      </p>
      <div className="row">
        <span className="grow" />
        <button className="ghost" onClick={importTheme}>
          {t("Importieren …")}
        </button>
      </div>
      <table className="table">
        <tbody>
          {themes.map((th) => (
            <tr key={th.id}>
              <td>
                <span className="swatches">
                  {(["bg", "surface", "accent", "text"] as const).map((c) => (
                    <span key={c} className="swatch" ref={(el) => el?.style.setProperty("background", th.tokens.colors[c])} />
                  ))}
                </span>{" "}
                {displayName(th.name)} <span className="muted tiny">
                  {th.builtin
                    ? t("({art}, mitgeliefert)", { art: th.base === "dark" ? t("dunkel") : t("hell") })
                    : `(${th.base === "dark" ? t("dunkel") : t("hell")})`}
                </span>
                {(th.id === darkId || th.id === lightId) && <span className="badge">{t("aktiv")}</span>}
              </td>
              <td className="actions">
                <button
                  className="ghost"
                  onClick={() => void updateSettings("device", { [th.base === "dark" ? "ui.theme.dark" : "ui.theme.light"]: th.id, "ui.colorMode": th.base })}
                >
                  {t("Verwenden")}
                </button>
                <button className="ghost" onClick={() => duplicate(th)}>
                  {t("Duplizieren")}
                </button>
                {!th.builtin && (
                  <button className="ghost" onClick={() => setEditing(th)}>
                    {t("Bearbeiten")}
                  </button>
                )}
                <button className="ghost" onClick={() => downloadJSON(`theme-${th.id}.json`, { ...th, builtin: undefined })}>
                  {t("Export")}
                </button>
                {!th.builtin && (
                  <button className="ghost danger-text" onClick={() => remove(th)}>
                    {t("Löschen")}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ThemeForm({ theme, onDone }: { theme: Theme; onDone: () => void }) {
  const themes = useAppState((s) => s.bundle?.themes ?? NO_THEMES);
  const [th, setT] = useState<Theme>(() => structuredClone(theme));
  const set = (fn: (d: Theme) => void) =>
    setT((prev) => {
      const next = structuredClone(prev);
      fn(next);
      applyTheme(next); // Vorschau
      return next;
    });

  const save = async () => {
    const parsed = Theme.safeParse(th);
    if (!parsed.success) return toast(t("Ungültig: {fehler}", { fehler: `${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}` }), "error");
    if (await saveThemes(themes.map((x) => (x.id === th.id ? parsed.data : x)))) {
      toast(t("Theme gespeichert"), "ok");
      onDone();
    }
  };
  const cancel = () => {
    window.dispatchEvent(new Event("agentdeck:reapply-theme"));
    onDone();
  };

  return (
    <div className="stack">
      <div className="row">
        <label className="grow">
          {t("Name")}
          <input value={th.name} maxLength={60} onChange={(e) => set((d) => void (d.name = e.target.value))} />
        </label>
        <label>
          {t("Grundlage")}
          <select value={th.base} onChange={(e) => set((d) => void (d.base = e.target.value as Theme["base"]))}>
            <option value="dark">{t("Dunkel")}</option>
            <option value="light">{t("Hell")}</option>
          </select>
        </label>
      </div>
      <h3>{t("Farben")}</h3>
      <div className="grid-2">
        {(Object.keys(COLOR_LABELS) as (keyof ThemeTokens["colors"])[]).map((k) => (
          <label key={k} className="row">
            <input type="color" value={th.tokens.colors[k]} onChange={(e) => set((d) => void (d.tokens.colors[k] = e.target.value))} />
            <span>{COLOR_LABELS[k]}</span>
          </label>
        ))}
      </div>
      <h3>{t("Schriften")}</h3>
      {(["ui", "editor", "terminal"] as const).map((k) => (
        <div key={k} className="row">
          <label className="grow">
            {k === "ui" ? t("Oberfläche") : k === "editor" ? t("Editor") : t("Terminal")}
            <input value={th.tokens.fonts[k]} onChange={(e) => set((d) => void (d.tokens.fonts[k] = e.target.value))} />
          </label>
          <label>
            {t("Größe (px)")}
            <input
              type="number"
              className="num"
              min={k === "ui" ? 8 : 6}
              max={k === "ui" ? 24 : 32}
              value={th.tokens.sizes[k]}
              onChange={(e) => set((d) => void (d.tokens.sizes[k] = Number(e.target.value)))}
            />
          </label>
          <label>
            {t("Zeilenhöhe")}
            <input
              type="number"
              className="num"
              step={0.05}
              min={k === "terminal" ? 1 : 0.8}
              max={k === "terminal" ? 2 : 2.2}
              title={k === "terminal" ? t("Im Terminal mindestens 1 (Grenze von xterm.js). Für kleinere Schrift am Handy: Größe verringern.") : undefined}
              value={th.tokens.lineHeight[k]}
              onChange={(e) => set((d) => void (d.tokens.lineHeight[k] = Number(e.target.value)))}
            />
          </label>
        </div>
      ))}
      <h3>{t("Abstände")}</h3>
      <div className="row">
        <label>
          {t("Dichte")}
          <select value={th.tokens.density} onChange={(e) => set((d) => void (d.tokens.density = e.target.value as ThemeTokens["density"]))}>
            <option value="kompakt">{t("Kompakt")}</option>
            <option value="normal">{t("Normal")}</option>
            <option value="luftig">{t("Luftig")}</option>
          </select>
        </label>
        <label>
          {t("Eckenradius (px)")}
          <input
            type="number"
            className="num"
            min={0}
            max={16}
            value={th.tokens.radius}
            onChange={(e) => set((d) => void (d.tokens.radius = Number(e.target.value)))}
          />
        </label>
      </div>
      <div className="row end">
        <button className="ghost" onClick={cancel}>
          {t("Abbrechen")}
        </button>
        <button onClick={save}>{t("Speichern")}</button>
      </div>
    </div>
  );
}
