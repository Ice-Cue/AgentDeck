// Schnellstart: KI-Sitzung mit dem Lieblings-Profil (Einstellung ai.quickProfile) ohne Dialog starten.
import { t } from "../../../shared/src/i18n.ts";
import { api } from "../api.ts";
import { closeContextMenu, contextMenuAnchor, showContextMenu } from "../files/ContextMenu.tsx";
import { getSetting, settingLayers, toast, updateSettings } from "../state/store.ts";
import { startAiSession } from "./NewAiSession.tsx";
import { loadProfiles, profileLabel } from "./profileList.ts";

const KEY = "ai.quickProfile";
let busy = false;

async function start(profileId: string, groupId?: string): Promise<void> {
  if (busy) return; // Doppelklick startet nur eine Sitzung
  busy = true;
  try {
    const [{ profiles, providers }, f] = await Promise.all([loadProfiles(), api.folders()]);
    const profile = profiles.find((p) => p.id === profileId);
    if (!profile) throw new Error(t("Profil nicht gefunden."));
    await startAiSession({
      profile,
      provider: providers.find((p) => p.id === profile.providerId),
      wiki: false,
      cwd: profile.defaultCwd || f.defaultCwd,
      includeWiki: profile.includeWiki && f.vaultExists,
      vaultPath: f.vault,
      groupId,
    });
  } catch (err) {
    toast((err as Error).message, "error");
  } finally {
    busy = false;
  }
}

// Liste der Profile unter dem Knopf; die Wahl wird als Lieblings-KI gemerkt
async function pickFavorite(el: HTMLElement, then?: (id: string) => void): Promise<void> {
  if (contextMenuAnchor() === el) return closeContextMenu();
  try {
    const { profiles, providers } = await loadProfiles();
    if (!profiles.length) return toast(t("Noch kein Profil angelegt. Bitte zuerst im Panel „Profile“ ein Profil anlegen."), "warn");
    const favorite = getSetting<string>(KEY);
    const r = el.getBoundingClientRect();
    showContextMenu({
      x: r.left,
      y: r.bottom + 4,
      title: t("Lieblings-KI für den Schnellstart"),
      anchor: el,
      className: "pick-menu",
      items: profiles.map((p) => ({
        id: p.id,
        label: profileLabel(p, providers),
        color: p.color,
        checked: p.id === favorite,
        run: () => {
          // hat dieses Gerät einen eigenen Favoriten, dort ändern, sonst für alle Geräte
          const level = settingLayers().device?.[KEY] !== undefined ? "device" : "global";
          void updateSettings(level, { [KEY]: p.id }).then((ok) => {
            if (ok) then?.(p.id);
          });
        },
      })),
    });
  } catch (err) {
    toast((err as Error).message, "error");
  }
}

export function chooseQuickProfile(el: HTMLElement): void {
  void pickFavorite(el);
}

// Ohne (noch vorhandenen) Favoriten erst wählen, dann starten
export async function quickStart(el: HTMLElement, groupId?: string): Promise<void> {
  const favorite = getSetting<string>(KEY);
  const known = favorite ? await loadProfiles().then((l) => l.profiles.some((p) => p.id === favorite), () => true) : false;
  if (known) await start(favorite, groupId);
  else await pickFavorite(el, (id) => void start(id, groupId));
}
