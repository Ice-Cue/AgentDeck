// Einstellungs-Panel. Jeder Punkt links ist eine Gruppe aus dem Schema (shared/src/settings.ts):
// zuerst die Einstellungen der Gruppe, nach Zwischenüberschrift (Feld „section“) geordnet, dazu
// eingebettete Ansichten (Leisten, Themes, Layout-Vorlagen, Freigaben, Netzlaufwerke, Konto,
// Geräte, Export/Import, JSON, System). So steht Zusammengehöriges an einer Stelle.
// Oben links der Schalter Basic/Expert (Einstellung ui.mode des Geräts): Basic zeigt nur Einstellungen und
// Ansichten mit der Marke „basic“; Bedingungen (showIf, nur Handy, nur mit Firewall) gelten in beiden Modi.
import { type ComponentType, lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  resolveSetting,
  type SettingDef,
  SETTING_GROUPS,
  SETTING_SECTIONS,
  settingApplies,
  SETTINGS,
  type SettingViewContext,
} from "../../../../shared/src/settings.ts";
import { t, tn } from "../../../../shared/src/i18n.ts";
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
import { Snapshots } from "../../wiki/Snapshots.tsx";
import { RotateCcw } from "lucide-react";
import { SETTINGS_TAB, type SettingsTarget } from "./settingsTab.ts";
import { onPanelTab } from "../../ui/panelTab.ts";
import { openPanel, resetActivityBar } from "../../layout/workbench.ts";
import { useDevServers } from "../../firewall/useDevServers.tsx";
import { setUiMode, settingLayers, useAppState, useExpert, useSetting } from "../../state/store.ts";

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
// basic: auch im Modus „Basic“ zeigen; needs: nur mit installierter Firewall.
interface GroupView {
  title: string | null;
  at: "start" | "end" | string;
  view: ComponentType;
  basic?: true;
  needs?: "firewall";
}
// Knopf direkt unter Position und Beschriftung der Bereichsleiste
function ResetBarButton() {
  return (
    <div className="row wrap">
      <span className="muted small grow">{t("Setzt die Bereichsleiste dieses Geräts auf die mitgelieferte Leiste mit Untermenüs zurück.")}</span>
      <button className="ghost" onClick={() => void resetActivityBar()}>
        <RotateCcw size={15} /> {t("Standardleiste wiederherstellen")}
      </button>
    </div>
  );
}

const GROUP_VIEWS: Record<string, GroupView[]> = {
  darstellung: [
    { title: null, at: "Bereichsleiste", view: ResetBarButton, basic: true },
    { title: t("Leisten bearbeiten (Bereichsleiste, Zusatztasten, Kopfzeile)"), at: "end", view: BarsEditor, basic: true },
    { title: t("Themes bearbeiten"), at: "end", view: ThemeEditor },
    { title: t("Layout-Vorlagen"), at: "end", view: LayoutManager },
  ],
  ki: [{ title: null, at: "end", view: AutoModeView }],
  dateien: [{ title: null, at: "Windows-Laufwerksbuchstaben", view: NetworkDrivesView }],
  projekte: [{ title: null, at: "Wiki-Sicherungen", view: Snapshots, basic: true }],
  benachrichtigungen: [{ title: null, at: "end", view: NotificationsView, basic: true }],
  system: [
    { title: null, at: "start", view: SystemView, basic: true },
    { title: null, at: "Firewall", view: FirewallView, needs: "firewall" },
  ],
  tastenkuerzel: [{ title: null, at: "end", view: KeymapEditor }],
  konto: [
    { title: null, at: "start", view: AccountView, basic: true },
    { title: t("Geräte"), at: "end", view: DevicesView, basic: true },
    { title: t("Desktop-App"), at: "end", view: DesktopAppView, basic: true },
    { title: t("Export / Import"), at: "end", view: ImportExport, basic: true },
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

// Umschalter Basic | Expert (gilt für dieses Gerät)
export function ModeSwitch() {
  const expert = useExpert();
  return (
    <div className="mode-switch" title={t("Basic zeigt nur die wichtigsten Einstellungen und Bereiche, Expert alles. Gilt für dieses Gerät.")}>
      <div className="segmented">
        <button className={!expert ? "on" : ""} onClick={() => setUiMode("basic")}>
          {t("Basic")}
        </button>
        <button className={expert ? "on" : ""} onClick={() => setUiMode("expert")}>
          {t("Expert")}
        </button>
      </div>
    </div>
  );
}

export function SettingsPanel() {
  const [tab, setTab] = useState(SETTING_GROUPS[0]!.id);
  const [target, setTarget] = useState<SettingsTarget | null>(null);
  useEffect(
    () =>
      onPanelTab<SettingsTarget>(SETTINGS_TAB, (to) => {
        setTab(to.group);
        setQuery("");
        setTarget(to);
      }),
    [],
  );
  // aus einem anderen Bereich geöffnet: zur genannten Zwischenüberschrift springen (Gruppe ist jetzt gezeichnet)
  const body = useRef<HTMLElement>(null);
  useEffect(() => {
    if (target?.section) body.current?.querySelector(`[data-section="${CSS.escape(target.section)}"]`)?.scrollIntoView({ block: "start" });
  }, [target]);
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState<EditLevel>("device");

  const expert = useExpert();
  const settings = useAppState((s) => s.bundle?.settings);
  const deviceKind = useAppState((s) => s.bundle?.device?.kind);
  const mobileSetting = useSetting<string>("ui.mobileLayout");
  // Firewall nur zeigen, wenn sie installiert ist (install.sh --with-firewall)
  const { info: firewall } = useDevServers(null);

  const ctx: SettingViewContext = useMemo(() => {
    const layers = settingLayers();
    return {
      expert,
      mobile: mobileSetting === "on" || (mobileSetting !== "off" && deviceKind === "mobile"),
      firewall: firewall?.installed === true,
      value: (key) => resolveSetting(key, layers).value,
    };
    // settings: neu rechnen, wenn sich Werte ändern (showIf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expert, mobileSetting, deviceKind, firewall?.installed, settings]);

  const viewShown = (v: GroupView) => (expert || v.basic === true) && (v.needs !== "firewall" || ctx.firewall);
  const applies = (d: SettingDef) => settingApplies(d, ctx);
  const shown = (d: SettingDef) => applies(d) && (expert || d.basic === true);

  // Gruppen mit sichtbarem Inhalt
  const groups = SETTING_GROUPS.filter(
    (g) => SETTINGS.some((d) => d.group === g.id && shown(d)) || (GROUP_VIEWS[g.id] ?? []).some(viewShown),
  );
  const current = groups.some((g) => g.id === tab) ? tab : (groups[0]?.id ?? SETTING_GROUPS[0]!.id);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    // in beiden Sprachen suchen (deutscher Schema-Text und Übersetzung); in Basic auch Expert-Einstellungen
    return SETTINGS.filter(
      (s) => applies(s) && `${s.label} ${s.description} ${t(s.label)} ${t(s.description)} ${s.key}`.toLowerCase().includes(q),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, ctx]);

  const groupDefs = SETTINGS.filter((s) => s.group === current && shown(s));
  const views = (GROUP_VIEWS[current] ?? []).filter(viewShown);
  const sections = bySection(groupDefs);

  // In Basic: wie viel in dieser Gruppe nur im Modus Expert steht
  const hiddenDefs = expert ? [] : SETTINGS.filter((s) => s.group === current && applies(s) && s.basic !== true);
  const hiddenViews = expert ? 0 : (GROUP_VIEWS[current] ?? []).filter((v) => !v.basic && (v.needs !== "firewall" || ctx.firewall)).length;
  const layers = { global: settings?.global ?? {}, device: settings?.device ?? {} };
  const hiddenModified = hiddenDefs.filter((d) => resolveSetting(d.key, layers).origin !== "standard").length;

  return (
    <div className="settings-panel">
      <aside className="settings-nav">
        <ModeSwitch />
        <input placeholder={t("Einstellungen suchen …")} value={query} onChange={(e) => setQuery(e.target.value)} />
        {groups.map((g) => (
          <button
            key={g.id}
            className={`nav-item ${current === g.id && !matches ? "active" : ""}`}
            onClick={() => {
              setTab(g.id);
              setQuery("");
            }}
          >
            {t(g.label)}
          </button>
        ))}
      </aside>
      <section className="settings-body" ref={body}>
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
              <SettingRow key={d.key} def={d} editLevel={level} expertBadge={!expert && d.basic !== true} />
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
              <div key={section || "-"} data-section={section}>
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
            {(hiddenDefs.length > 0 || hiddenViews > 0) && (
              <p className="muted small expert-hint">
                {hiddenDefs.length > 0
                  ? tn(hiddenDefs.length, "Eine weitere Einstellung gibt es im Modus Expert.", "{n} weitere Einstellungen gibt es im Modus Expert.")
                  : t("Weitere Bereiche gibt es im Modus Expert.")}
                {hiddenModified > 0 && ` ${tn(hiddenModified, "Davon ist eine geändert.", "Davon sind {n} geändert.")}`}{" "}
                <button className="link" onClick={() => setUiMode("expert")}>
                  {t("Expert einschalten")}
                </button>
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
