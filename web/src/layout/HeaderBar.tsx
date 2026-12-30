// Kopfzeile: Statusanzeigen (einzeln ein-/ausblendbar und sortierbar),
// Layout-Wahl, Hell/Dunkel, Abmelden.
import { Bell, BellOff, Command, LayoutTemplate, Lock, LockOpen, LogOut, Monitor, Moon, Pin, PinOff, Search, Sun } from "lucide-react";
import { HEADER_STATUS_IDS } from "../../../shared/src/docs.ts";
import { fmtDateTime, t } from "../../../shared/src/i18n.ts";
import { useTerminals } from "../terminal/useTerminals.ts";
import { hasWikiAccess } from "../wiki/useWikiActivity.ts";
import { useGpu } from "../gpu/useGpu.ts";
import { openPanel } from "./workbench.ts";
import { effectiveHeader, setState, updateSettings, useAppState, useSetting } from "../state/store.ts";
import type { ColorMode } from "../theme/theme.ts";
import { askSaveLayout } from "../panels/settings/saveLayout.ts";
import { openSettingsTab } from "../panels/settings/settingsTab.ts";
import { closeContextMenu, contextMenuAnchor, type MenuEntry, showContextMenu } from "../files/ContextMenu.tsx";
import { displayName } from "../lang.ts";
import { abbreviate } from "./ActivityBar.tsx";
import { SystemLoad } from "./SystemLoad.tsx";
import { applyTemplateById, resetLayout, toggleLayoutLock, toggleNotifyMute } from "./workbench.ts";

export const STATUS_LABELS: Record<(typeof HEADER_STATUS_IDS)[number], string> = {
  verbindung: t("Verbindung"),
  "ki-aktiv": t("KI aktiv"),
  worker: t("GPU-Worker"),
  freigaben: t("Offene Freigaben"),
  neustart: t("Neustart ausstehend"),
  auslastung: t("Systemauslastung (immer in der Mitte)"),
};

const LIVE_TEXT = { verbinde: t("Verbinde …"), verbunden: t("Verbunden"), getrennt: t("Getrennt"), abgemeldet: t("Abgemeldet") } as const;

function StatusItem({ id }: { id: (typeof HEADER_STATUS_IDS)[number] }) {
  const live = useAppState((s) => s.live);
  const { terminals } = useTerminals();
  const reboot = useAppState((s) => s.system?.rebootRequired ?? false);
  const gpu = useGpu();
  switch (id) {
    case "verbindung":
      return (
        <span className={`pill ${live.status}`} title={live.detail}>
          {LIVE_TEXT[live.status]}
          {live.status === "getrennt" && live.detail ? ` · ${live.detail}` : ""}
        </span>
      );
    case "neustart":
      return reboot ? (
        <button
          className="pill warn"
          title={t("Ein Systemupdate verlangt einen Neustart der VM. Laufende Terminal-Sitzungen enden dabei.\nKlick: System & Updates öffnen (dort neu starten, mit Rückfrage)")}
          onClick={() => openSettingsTab("system")}
        >
          {t("Neustart ausstehend")}
        </button>
      ) : null;
    case "ki-aktiv": {
      const active = terminals.filter((term) => term.kind === "ai" && term.endedAt === null);
      if (active.length === 0) return null;
      const wiki = active.filter(hasWikiAccess);
      return (
        <>
          <span className="pill ki" title={active.map((term) => term.title).join(", ")}>
            {t("KI aktiv: {n}", { n: active.length })}
          </span>
          {wiki.length > 0 && (
            <button
              className="pill warn"
              title={t("KI arbeitet im Wiki – bitte nicht über Windows bearbeiten.\n{sitzungen}\nKlick: Änderungen der Sitzung ansehen", { sitzungen: wiki.map((term) => term.title).join("\n") })}
              onClick={() => {
                openPanel("wiki");
                window.setTimeout(() => window.dispatchEvent(new CustomEvent("agentdeck:wiki-tab", { detail: "sitzungen" })), 50);
              }}
            >
              {t("KI im Wiki")}
            </button>
          )}
        </>
      );
    }
    case "worker": {
      const w = gpu.data?.worker;
      // erst anzeigen, wenn ein Worker eingerichtet ist (Token vorhanden)
      if (!gpu.data || (!w?.lastSeen && !gpu.data.tokens.some((tok) => tok.revokedAt === null))) return null;
      const title = w?.online
        ? (w.hostname ? t("GPU-Worker online ({host})", { host: w.hostname }) : t("GPU-Worker online")) + (w.currentJob ? ` · ${t("arbeitet")}` : "")
        : w?.lastSeen
          ? t("GPU-Worker offline, zuletzt {zeit}", { zeit: fmtDateTime(w.lastSeen, { dateStyle: "short", timeStyle: "medium" }) })
          : t("Noch kein GPU-Worker gemeldet");
      return (
        <button className={`pill ${w?.online ? "verbunden" : "muted"}`} title={title} onClick={() => openPanel("gpu")}>
          {w?.online ? (w.currentJob ? t("GPU arbeitet") : t("GPU online")) : t("GPU offline")}
        </button>
      );
    }
    case "freigaben": {
      const n = gpu.data?.pending ?? 0;
      if (!n) return null;
      return (
        <button className="pill warn blink" title={t("GPU-Aufträge warten auf Freigabe")} onClick={() => openPanel("gpu")}>
          {t("Freigaben: {n}", { n })}
        </button>
      );
    }
    default:
      return null;
  }
}

// Layout-Vorlagen: Ist eine festgelegt (layout.headerTemplate), wendet ein Klick sie direkt an, Rechtsklick öffnet die Auswahl
function LayoutButton() {
  const layouts = useAppState((s) => s.bundle?.layouts);
  const pinnedId = useSetting<string>("layout.headerTemplate");
  const pinned = layouts?.find((l) => l.id === pinnedId); // gelöschte Vorlage: wieder die Auswahl
  const pin = (id: string) => void updateSettings("device", { "layout.headerTemplate": id });
  const openMenu = (el: HTMLElement) => {
    if (contextMenuAnchor() === el) return closeContextMenu();
    const r = el.getBoundingClientRect();
    const items: MenuEntry[] = (layouts ?? []).map((l) => ({
      id: l.id,
      label: displayName(l.name),
      detail: l.validity === "mobile" ? t("Handy") : undefined,
      checked: l.id === pinned?.id,
      run: () => applyTemplateById(l.id),
      action:
        l.id === pinned?.id
          ? { label: t("Vom Knopf lösen"), icon: PinOff, run: () => pin("") }
          : { label: t("Auf den Knopf legen (ein Klick wendet die Vorlage an)"), icon: Pin, run: () => pin(l.id) },
    }));
    items.push("-", { id: "save", label: t("Aktuelles Layout speichern …"), run: () => void askSaveLayout() }, { id: "reset", label: t("Layout zurücksetzen"), run: () => resetLayout() });
    showContextMenu({ x: r.left, y: r.bottom + 4, title: t("Layout-Vorlagen"), items, anchor: el, className: "pick-menu" });
  };
  return (
    <button
      className="icon-btn layout-btn"
      title={pinned ? t("Layout „{name}“ anwenden · Rechtsklick: Auswahl", { name: displayName(pinned.name) }) : t("Layout-Vorlagen")}
      onClick={(e) => (pinned ? applyTemplateById(pinned.id) : openMenu(e.currentTarget))}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu(e.currentTarget);
      }}
    >
      <LayoutTemplate size={17} />
      {pinned && <span className="mini">{abbreviate(displayName(pinned.name))}</span>}
    </button>
  );
}

const MODE_NEXT: Record<ColorMode, ColorMode> = { dark: "light", light: "auto", auto: "dark" };
const MODE_TITLE: Record<ColorMode, string> = { dark: t("Dunkel"), light: t("Hell"), auto: t("Wie das System") };

export function HeaderBar({ onLogout }: { onLogout: () => void }) {
  const bundle = useAppState((s) => s.bundle);
  const items = effectiveHeader(bundle);
  const mode = useSetting<ColorMode>("ui.colorMode");
  const locked = useSetting<boolean>("layout.locked");
  const muted = useSetting<boolean>("notify.muted");
  const ModeIcon = mode === "dark" ? Moon : mode === "light" ? Sun : Monitor;

  return (
    <header className="topbar">
      <div className="topbar-side">
        <strong className="brand">AgentDeck</strong>
        {bundle?.device && <span className="muted small">{bundle.device.name}</span>}
        {items.filter((i) => i.visible).map((i) => <StatusItem key={i.id} id={i.id} />)}
      </div>
      {items.some((i) => i.id === "auslastung" && i.visible) && <SystemLoad />}
      <div className="topbar-side end">
        <button className="icon-btn" title={t("Suche (in Wiki, Projekten und Dateien)")} onClick={() => openPanel("search")}>
          <Search size={17} />
        </button>
        <button
          className={`icon-btn ${locked ? "on" : ""}`}
          title={locked ? t("Layout gesperrt: Größe fest, Bereiche nicht schließbar (klicken zum Entsperren)") : t("Layout sperren: Größe fest, Bereiche nicht schließbar")}
          aria-pressed={locked}
          onClick={() => toggleLayoutLock()}
        >
          {locked ? <Lock size={17} /> : <LockOpen size={17} />}
        </button>
        <button
          className={`icon-btn ${muted ? "on" : ""}`}
          title={muted ? t("Benachrichtigungen stumm (klicken zum Einschalten)") : t("Benachrichtigungen stummschalten")}
          aria-pressed={muted}
          onClick={() => toggleNotifyMute()}
        >
          {muted ? <BellOff size={17} /> : <Bell size={17} />}
        </button>
        <LayoutButton />
        <button
          className="icon-btn"
          title={t("Darstellung: {modus} (klicken zum Wechseln)", { modus: MODE_TITLE[mode] })}
          onClick={() => void updateSettings("device", { "ui.colorMode": MODE_NEXT[mode] })}
        >
          <ModeIcon size={17} />
        </button>
        <button className="icon-btn" title={t("Befehlspalette")} onClick={() => setState({ paletteOpen: true })}>
          <Command size={17} />
        </button>
        <button className="icon-btn" title={t("Abmelden")} onClick={onLogout}>
          <LogOut size={17} />
        </button>
      </div>
    </header>
  );
}
