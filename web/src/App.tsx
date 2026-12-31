// Einstieg: Anmeldung, Geräteauswahl, dann die Arbeitsoberfläche.
import { AttentionPopupHost } from "./ai/AttentionPopup.tsx";
import { BugReportHost } from "./ui/BugReport.tsx";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { SessionInfo } from "../../shared/src/api.ts";
import { t, tn } from "../../shared/src/i18n.ts";
import { ApiRequestError, api } from "./api.ts";
import { installKeymap } from "./keymap/listener.ts";
import { ActivityBar } from "./layout/ActivityBar.tsx";
import { DevicePicker } from "./layout/DevicePicker.tsx";
import { HeaderBar } from "./layout/HeaderBar.tsx";
import { Workbench } from "./layout/Workbench.tsx";
import { BottomNav } from "./layout/BottomNav.tsx";
import { LiveConnection } from "./live.ts";
import { CommandPalette } from "./palette/CommandPalette.tsx";
import { FilePopupHost } from "./files/FilePopup.tsx";
import { PanelWindow } from "./panels/PanelWindow.tsx";
import { PasteSheetHost } from "./terminal/PasteSheet.tsx";
import { TerminalTextHost } from "./terminal/TextSheet.tsx";
import { ApprovalPopupHost } from "./gpu/ApprovalPopup.tsx";
import { DevServerPopupHost } from "./firewall/DevServerPopup.tsx";
import { askSaveLayout } from "./panels/settings/saveLayout.ts";
import { setUiHooks } from "./registry/actions.ts";
import { currentTheme, getSetting, getState, loadState, setState, toast, useAppState, useSetting } from "./state/store.ts";
import { applyTheme, type ColorMode, effectiveMode, onSystemModeChange } from "./theme/theme.ts";
import { DialogHost } from "./ui/dialogs.tsx";
import { prefetchParts } from "./ui/lazyPart.tsx";
import { TrashHost } from "./files/TrashDialog.tsx";
import { AboutHost } from "./ui/About.tsx";
import { ProjectInfoHost } from "./projects/ProjectInfo.tsx";
import { PublishHost } from "./projects/Publish.tsx";
import { UpdateNotice } from "./ui/UpdateNotice.tsx";
import { ChangelogHost } from "./ui/Changelog.tsx";
import { UpdateBanner, UpdatesHost } from "./ui/Updates.tsx";
import { DesktopUpdateNotice } from "./ui/Desktop.tsx";
import { ContextMenuHost } from "./files/ContextMenu.tsx";
import { ProviderShortcutsHost } from "./ai/ProviderShortcuts.tsx";
import { NewAiSessionHost } from "./ai/NewAiSession.tsx";
import { ForkHandoffHost } from "./ai/ForkHandoff.tsx";
import { WorktreesHost } from "./projects/Worktrees.tsx";
import { NewGpuJobHost } from "./gpu/NewGpuJob.tsx";

export function App() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setSession(await api.session());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Server nicht erreichbar."));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <>
      <ThemeSync />
      <SashSync />
      {!session ? (
        <div className="center muted">{error ?? t("Lade …")}</div>
      ) : !session.authenticated ? (
        <Login passwordSet={session.passwordSet} unlimited={session.sessionUnlimited === true} onDone={refresh} />
      ) : (
        <>
          <Shell onLoggedOut={refresh} />
          <UpdateBanner />
          <DesktopUpdateNotice />
        </>
      )}
      <WorktreesHost />
      <ForkHandoffHost />
      <NewAiSessionHost />
      <NewGpuJobHost />
      <AboutHost />
      <ProjectInfoHost />
      <PublishHost />
      <UpdateNotice />
      <ChangelogHost />
      <UpdatesHost />
      <BugReportHost />
      {/* Rückfragen (confirm/prompt) zuletzt, damit sie über jedem anderen Fenster liegen */}
      <DialogHost />
      <TrashHost />
      <ContextMenuHost />
      <ProviderShortcutsHost />
      <Toasts />
    </>
  );
}

// Wendet das Theme an: Hell/Dunkel-Modus (auch "wie das System") und gewähltes Theme je Modus.
function ThemeSync() {
  const bundle = useAppState((s) => s.bundle);
  const mode = useSetting<ColorMode>("ui.colorMode");
  const darkId = useSetting<string>("ui.theme.dark");
  const lightId = useSetting<string>("ui.theme.light");
  const [systemTick, setSystemTick] = useState(0);

  useEffect(() => onSystemModeChange(() => setSystemTick((n) => n + 1)), []);
  useEffect(() => {
    const apply = () => {
      const m = effectiveMode(getSetting<ColorMode>("ui.colorMode"));
      const b = getState().bundle;
      const id = m === "dark" ? getSetting<string>("ui.theme.dark") : getSetting<string>("ui.theme.light");
      const theme = currentTheme(b, id) ?? b?.themes.find((th) => th.base === m);
      if (theme) applyTheme(theme);
      else document.documentElement.dataset.theme = m; // vor dem Laden: Grundfarben aus CSS
    };
    apply();
    window.addEventListener("agentdeck:reapply-theme", apply);
    return () => window.removeEventListener("agentdeck:reapply-theme", apply);
  }, [bundle, mode, darkId, lightId, systemTick]);
  return null;
}

// Trennbalken zwischen den Bereichen: Farbe und Dicke aus den Einstellungen als CSS-Variablen
function SashSync() {
  const color = useSetting<string>("ui.sash.color");
  const custom = useSetting<string>("ui.sash.customColor");
  const width = useSetting<number>("ui.sash.width");
  useEffect(() => {
    const s = document.documentElement.style;
    if (color === "akzent") s.setProperty("--sash-color", "var(--c-accent)");
    else if (color === "eigene") s.setProperty("--sash-color", custom);
    else s.removeProperty("--sash-color"); // dezent grau aus styles.css
    s.setProperty("--sash-width", `${Math.min(8, Math.max(1, width))}px`);
  }, [color, custom, width]);
  return null;
}

// Haken „Angemeldet bleiben“ merkt sich das Gerät für die nächste Anmeldung
const REMEMBER_KEY = "agentdeck.login.remember";

function Login({ passwordSet, unlimited, onDone }: { passwordSet: boolean; unlimited: boolean; onDone: () => Promise<void> }) {
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(() => {
    try {
      return localStorage.getItem(REMEMBER_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.login(password, remember);
      try {
        localStorage.setItem(REMEMBER_KEY, remember ? "1" : "0");
      } catch {
        /* privater Modus: nur nicht merken */
      }
      setPassword("");
      await onDone();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("Anmeldung fehlgeschlagen."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <img src="/icon.svg" alt="" width={48} height={48} />
        <h1>AgentDeck</h1>
        {!passwordSet && (
          <p className="warn">
            {t("Es ist noch kein Passwort eingerichtet. Auf dem Server ausführen:")} <code>agentdeck-admin set-password</code>
          </p>
        )}
        <label>
          {t("Passwort")}
          <input
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
          />
        </label>
        <label
          className="switch"
          title={
            unlimited
              ? t("In den Einstellungen ist die Anmeldedauer auf „unbegrenzt“ gestellt.")
              : t("Dieses Gerät bleibt angemeldet, bis du dich abmeldest oder es unter „Geräte“ abmeldest. Nur auf eigenen Geräten verwenden.")
          }
        >
          <input
            type="checkbox"
            checked={unlimited || remember}
            disabled={busy || unlimited}
            onChange={(e) => setRemember(e.target.checked)}
          />
          <span>{t("Angemeldet bleiben (unbegrenzt)")}</span>
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={busy || password.length === 0}>
          {busy ? t("Prüfe …") : t("Anmelden")}
        </button>
      </form>
    </div>
  );
}

function Shell({ onLoggedOut }: { onLoggedOut: () => Promise<void> }) {
  const bundle = useAppState((s) => s.bundle);
  const loadError = useAppState((s) => s.loadError);
  const barVisible = useAppState((s) => s.activityBarVisible);
  const position = useSetting<string>("ui.activityBar.position");
  // Handy-Ansicht: Gerät als „Handy“ angelegt (Einstellung ui.mobileLayout kann das übersteuern)
  const mobileSetting = useSetting<string>("ui.mobileLayout");
  const mobile = mobileSetting === "on" || (mobileSetting !== "off" && bundle?.device?.kind === "mobile");
  const topInsetExtra = useSetting<number>("ui.topInsetExtra");

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    await onLoggedOut();
  }, [onLoggedOut]);

  useEffect(() => {
    void loadState();
    api.system().then(
      (system) => setState({ system }),
      () => void onLoggedOut(),
    );
    prefetchParts();
    setUiHooks({ saveLayoutAs: () => void askSaveLayout(), logout: () => void logout() });
    const removeKeys = installKeymap();
    const conn = new LiveConnection(
      (status, detail) => {
        setState({ live: detail === undefined ? { status } : { status, detail } });
        // nach einem Neustart der VM bzw. des Dienstes Systemzustand neu holen („Neustart ausstehend“)
        if (status === "verbunden") api.system().then((system) => setState({ system }), () => {});
        if (status === "abgemeldet") void onLoggedOut();
      },
      (ev) => {
        // Firewall: geöffnete/geschlossene Ports melden (Einstellung firewall.notify)
        if (ev.type === "firewall-changed" && getSetting<boolean>("firewall.notify")) {
          if (ev.opened.length) toast(t("Firewall: Port {ports} für LAN/VPN geöffnet", { ports: ev.opened.join(", ") }), "ok");
          if (ev.closed.length) toast(t("Firewall: Port {ports} wieder geschlossen", { ports: ev.closed.join(", ") }), "info");
        }
        window.dispatchEvent(new CustomEvent("agentdeck:event", { detail: ev }));
      },
    );
    conn.start();
    return () => {
      conn.stop();
      removeKeys();
    };
  }, [onLoggedOut, logout]);

  if (!bundle) return <div className="center muted">{loadError ?? t("Lade Einstellungen …")}</div>;
  if (!bundle.device) return <DevicePicker />;

  return (
    <div
      className={`shell ${mobile ? "is-mobile" : ""}`}
      ref={(el) => el?.style.setProperty("--top-extra", `${Number(topInsetExtra) || 0}px`)}
    >
      <HeaderBar onLogout={() => void logout()} />
      {bundle.warnings.length > 0 && (
        <details className="notice warn config-warnings">
          <summary>{tn(bundle.warnings.length, "1 Hinweis zur Konfiguration", "{n} Hinweise zur Konfiguration")}</summary>
          <ul>
            {bundle.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </details>
      )}
      {mobile ? (
        <>
          <div className="main mobile">
            <Workbench key={`${bundle.device.id}-m`} mobile />
          </div>
          <BottomNav />
        </>
      ) : (
        <div className={`main pos-${position}`}>
          {barVisible && <ActivityBar />}
          <Workbench key={bundle.device.id} />
        </div>
      )}
      <CommandPalette />
      <FilePopupHost />
      <PanelWindow />
      <TerminalTextHost />
      <PasteSheetHost />
      <div className="popup-stack">
        <AttentionPopupHost />
        <DevServerPopupHost />
        <ApprovalPopupHost />
      </div>
    </div>
  );
}

function Toasts() {
  const toasts = useAppState((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((item) => (
        <div key={item.id} className={`toast ${item.kind}`}>
          {item.text}
        </div>
      ))}
    </div>
  );
}
