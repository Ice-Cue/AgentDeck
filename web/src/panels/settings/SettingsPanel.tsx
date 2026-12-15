// Einstellungs-Panel. Jeder Punkt links ist eine Gruppe aus dem Schema (shared/src/settings.ts):
// zuerst die Einstellungen der Gruppe, nach Zwischenüberschrift (Feld „section“) geordnet, dazu
// eingebettete Ansichten (Leisten, Themes, Layout-Vorlagen, Freigaben, Netzlaufwerke, Konto,
// Geräte, Export/Import, JSON, System). So steht Zusammengehöriges an einer Stelle.
import { type ComponentType, lazy, Suspense, useEffect, useMemo, useState } from "react";
import { type SettingDef, SETTING_GROUPS, SETTING_SECTIONS, SETTINGS } from "../../../../shared/src/settings.ts";
import { t } from "../../../../shared/src/i18n.ts";
import { AccountView } from "./AccountView.tsx";
import { AutoModeView } from "./AutoModeView.tsx";
import { BarsEditor } from "./BarsEditor.tsx";
import { DevicesView } from "./DevicesView.tsx";
import { DesktopAppView } from "../../ui/Desktop.tsx";
import { FirewallView } from "./FirewallView.tsx";
import { NotificationsView } from "./NotificationsView.tsx";
import { ImportExport } from "./ImportExport.tsx";
import { KeymapEditor } from "./KeymapEditor.tsx";
import { LayoutManager } from "./LayoutManager.tsx";
import { NetworkDrivesView } from "./NetworkDrivesView.tsx";
import { type EditLevel, resetGroup, SettingRow } from "./SettingsForm.tsx";
import { SystemView } from "./SystemView.tsx";
import { ThemeEditor } from "./ThemeEditor.tsx";
import { openPanel } from "../../layout/workbench.ts";

const JsonSettings = lazy(() => import("./JsonSettings.tsx"));
function JsonView() {
  return (
    <Suspense fallback={<p className="muted">{t("Editor wird geladen …")}</p>}>
      <JsonSettings />
    </Suspense>
  );
}

// Eingebettete Ansichten je Gruppe. title = Zwischenüberschrift (null, wenn die Ansicht eine eigene hat);
// at: "start" vor den Einstellungen, "end" danach, sonst nach der genannten Zwischenüberschrift.
interface GroupView {
  title: string | null;
  at: "start" | "end" | string;
  view: ComponentType;
}
const GROUP_VIEWS: Record<string, GroupView[]> = {
  darstellung: [
    { title: t("Leisten bearbeiten (Bereichsleiste, Zusatztasten, Kopfzeile)"), at: "end", view: BarsEditor },
    { title: t("Themes bearbeiten"), at: "end", view: ThemeEditor },
  ],
  layout: [{ title: t("Layout-Vorlagen"), at: "end", view: LayoutManager }],
  ki: [{ title: null, at: "end", view: AutoModeView }],
  dateien: [{ title: null, at: "Windows-Laufwerksbuchstaben", view: NetworkDrivesView }],
  benachrichtigungen: [{ title: null, at: "end", view: NotificationsView }],
  firewall: [{ title: null, at: "end", view: FirewallView }],
  system: [{ title: null, at: "end", view: SystemView }],
  tastenkuerzel: [{ title: null, at: "end", view: KeymapEditor }],
  konto: [
    { title: null, at: "start", view: AccountView },
    { title: t("Geräte"), at: "end", view: DevicesView },
    { title: t("Desktop-App (Windows)"), at: "end", view: DesktopAppView },
  ],
  daten: [
    { title: t("Export / Import"), at: "end", view: ImportExport },
    { title: t("JSON (alle Einstellungen als Text)"), at: "end", view: JsonView },
  ],
};

// Einstellungen einer Gruppe nach Zwischenüberschrift (Reihenfolge aus SETTING_SECTIONS, ohne Überschrift zuerst)
function bySection(defs: SettingDef[]): [string, SettingDef[]][] {
  const map = new Map<string, SettingDef[]>();
  for (const d of defs) {
    const k = d.section ?? "";
    map.set(k, [...(map.get(k) ?? []), d]);
  }
  const rank = (k: string) => (k === "" ? -1 : SETTING_SECTIONS.indexOf(k) === -1 ? 999 : SETTING_SECTIONS.indexOf(k));
  return [...map.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
}

function ViewBlock({ v }: { v: GroupView }) {
  const View = v.view;
  return (
    <div className="settings-section">
      {v.title && <h3 className="settings-section-title">{v.title}</h3>}
      <View />
    </div>
  );
}

// Einstellungen auf einer bestimmten Gruppe öffnen (z. B. aus der Kopfzeile „Neustart ausstehend“)
let pendingTab: string | null = null;
export function openSettingsTab(id: string): void {
  pendingTab = id;
  openPanel("settings");
  window.dispatchEvent(new CustomEvent("agentdeck:settings-tab", { detail: id }));
}

export function SettingsPanel() {
  const [tab, setTab] = useState(() => {
    const first = pendingTab ?? SETTING_GROUPS[0]!.id;
    pendingTab = null;
    return first;
  });
  useEffect(() => {
    const on = (e: Event) => {
      pendingTab = null;
      setTab((e as CustomEvent<string>).detail);
      setQuery("");
    };
    window.addEventListener("agentdeck:settings-tab", on);
    return () => window.removeEventListener("agentdeck:settings-tab", on);
  }, []);
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState<EditLevel>("device");

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    // in beiden Sprachen suchen (deutscher Schema-Text und Übersetzung)
    return SETTINGS.filter((s) => `${s.label} ${s.description} ${t(s.label)} ${t(s.description)} ${s.key}`.toLowerCase().includes(q));
  }, [query]);

  const groupDefs = SETTINGS.filter((s) => s.group === tab);
  const views = GROUP_VIEWS[tab] ?? [];
  const sections = bySection(groupDefs);

  return (
    <div className="settings-panel">
      <aside className="settings-nav">
        <input placeholder={t("Einstellungen suchen …")} value={query} onChange={(e) => setQuery(e.target.value)} />
        {SETTING_GROUPS.map((g) => (
          <button
            key={g.id}
            className={`nav-item ${tab === g.id && !matches ? "active" : ""}`}
            onClick={() => {
              setTab(g.id);
              setQuery("");
            }}
          >
            {t(g.label)}
          </button>
        ))}
      </aside>
      <section className="settings-body">
        {(matches || groupDefs.length > 0) && (
          <div className="row level-switch">
            <span className="muted small">{t("Änderungen gelten für")}</span>
            <div className="segmented">
              <button className={level === "device" ? "on" : ""} onClick={() => setLevel("device")}>
                {t("Dieses Gerät")}
              </button>
              <button className={level === "global" ? "on" : ""} onClick={() => setLevel("global")}>
                {t("Alle Geräte")}
              </button>
            </div>
            <span className="grow" />
            {!matches && (
              <button className="ghost" onClick={() => resetGroup(groupDefs, level)}>
                {t("Gruppe zurücksetzen")}
              </button>
            )}
          </div>
        )}

        {matches ? (
          <>
            {matches.length === 0 && <p className="muted">{t("Keine Einstellung gefunden.")}</p>}
            {matches.map((d) => (
              <SettingRow key={d.key} def={d} editLevel={level} />
            ))}
          </>
        ) : (
          <>
            {views
              .filter((v) => v.at === "start")
              .map((v, i) => (
                <ViewBlock key={`s${i}`} v={v} />
              ))}
            {sections.map(([section, defs]) => (
              <div key={section || "-"}>
                <div className="settings-section">
                  {section && <h3 className="settings-section-title">{t(section)}</h3>}
                  {defs.map((d) => (
                    <SettingRow key={d.key} def={d} editLevel={level} />
                  ))}
                </div>
                {views
                  .filter((v) => section && v.at === section)
                  .map((v, i) => (
                    <ViewBlock key={`a${i}`} v={v} />
                  ))}
              </div>
            ))}
            {views
              .filter((v) => v.at === "end")
              .map((v, i) => (
                <ViewBlock key={`e${i}`} v={v} />
              ))}
          </>
        )}
      </section>
    </div>
  );
}
