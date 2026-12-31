// Anbieter-Vorlagen, Kontoprofile und API-Schlüssel.
//
// API-Schlüssel liegen als einzelne Dateien (Rechte 600) in <daten>/secrets/ und
// verlassen den Server nie; der Browser sieht nur eine maskierte Form. Eine
// zusätzliche Verschlüsselung mit einem Schlüssel auf demselben Server brächte
// kaum Schutz und wird bewusst nicht vorgetäuscht.
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import builtinProviders from "../../../shared/defaults/providers.json" with { type: "json" };
import { type Profile, ProfileList, type Provider, ProviderList } from "../../../shared/src/docs.ts";
import { parseWithFallback } from "../../../shared/src/validate.ts";
import { LANGS, t } from "../../../shared/src/i18n.ts";

const BUILTIN = ProviderList.parse(builtinProviders);

type Shortcuts = NonNullable<Provider["shortcuts"]>;
// Gruppe und Beschreibung übersetzen, Tasten bleiben (die Oberfläche beschriftet sie selbst)
function localizeShortcuts(list: Shortcuts, lang?: (typeof LANGS)[number]): Shortcuts {
  return list.map((s) => ({ ...s, group: t(s.group, undefined, lang), label: t(s.label, undefined, lang) }));
}
function sameShortcuts(a: Provider["shortcuts"], b: Provider["shortcuts"]): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export class AiStoreError extends Error {}

export interface ProfileView extends Profile {
  apiKeyMasked: string | null;
}

function mask(key: string): string {
  const k = key.trim();
  if (k.length <= 8) return "••••";
  // nur das Ende zeigen: der Anfang (z. B. sk-ant-api03-…) verrät mit dem Ende zu viel vom Schlüssel
  return `…${k.slice(-4)}`;
}

export class AiStore {
  private readonly dir: string;
  private readonly secretsDir: string;

  constructor(dataDir: string) {
    this.dir = join(dataDir, "config");
    this.secretsDir = join(dataDir, "secrets");
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    mkdirSync(this.secretsDir, { recursive: true, mode: 0o700 });
  }

  private read(file: string): unknown {
    try {
      return JSON.parse(readFileSync(join(this.dir, file), "utf8"));
    } catch {
      return undefined;
    }
  }

  private write(file: string, data: unknown): void {
    const target = join(this.dir, file);
    const tmp = `${target}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
    renameSync(tmp, target);
  }

  // ---------- Anbieter: mitgelieferte Vorlagen, anpassbar wie Layouts ----------
  providers(warnings: string[] = []): Provider[] {
    const raw = this.read("providers.json");
    const stored = raw === undefined ? [] : parseWithFallback(ProviderList, raw, "providers.json");
    if (raw !== undefined) warnings.push(...(stored as { warnings: string[] }).warnings);
    const list = raw === undefined ? [] : (stored as { value: Provider[] }).value;
    const byId = new Map(list.map((p) => [p.id, p]));
    const builtins = BUILTIN.map((b) => {
      const o = byId.get(b.id);
      // Fortsetzen-Angaben und Tastenkürzel der Vorlage gelten auch für angepasste Einträge, solange sie keine eigenen haben
      return o
        ? {
            resumeArgs: b.resumeArgs,
            forkArgs: b.forkArgs,
            resumeWithoutDirs: b.resumeWithoutDirs,
            forkSameFolder: b.forkSameFolder,
            promptArgs: b.promptArgs,
            sessionsDir: b.sessionsDir,
            profileHome: b.profileHome,
            shortcuts: b.shortcuts,
            shortcutsHelp: b.shortcutsHelp,
            ...o,
            builtin: true,
            modified: true,
          }
        : b;
    });
    const own = list.filter((p) => !BUILTIN.some((b) => b.id === p.id)).map((p) => ({ ...p, builtin: false, modified: false }));
    return [...builtins, ...own];
  }

  provider(id: string): Provider | undefined {
    return this.providers().find((p) => p.id === id);
  }

  // Mitgelieferte, unveränderte Anbieter: Name und Hinweise in der Sprache der Anfrage (gespeichert bleibt Deutsch)
  localizeProvider(p: Provider): Provider {
    if (!p.builtin) return p;
    // Tastenkürzel der Vorlage auch bei angepassten Anbietern übersetzen (stammen dann aus der Vorlage)
    const orig = BUILTIN.find((b) => b.id === p.id);
    const kb: Partial<Provider> = {};
    if (orig?.shortcuts && sameShortcuts(p.shortcuts, orig.shortcuts)) kb.shortcuts = localizeShortcuts(orig.shortcuts);
    if (orig?.shortcutsHelp && p.shortcutsHelp === orig.shortcutsHelp) kb.shortcutsHelp = t(orig.shortcutsHelp);
    if (p.modified) return { ...p, ...kb };
    return {
      ...p,
      ...kb,
      name: t(p.name),
      ...(p.installHint ? { installHint: t(p.installHint) } : {}),
      ...(p.loginHint ? { loginHint: t(p.loginHint) } : {}),
    };
  }

  setProviders(input: unknown): void {
    const parsed = ProviderList.safeParse(input);
    if (!parsed.success) throw new AiStoreError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    const strip = ({ builtin: _b, modified: _m, ...p }: Provider) => p;
    // übersetzte Texte der Vorlage (aus localizeProvider) zählen nicht als Änderung
    const unlocalize = (p: Provider): Provider => {
      const orig = BUILTIN.find((b) => b.id === p.id);
      if (!orig) return p;
      const back = <K extends "name" | "installHint" | "loginHint">(k: K) =>
        orig[k] && LANGS.some((l) => p[k] === t(orig[k]!, undefined, l)) ? { [k]: orig[k] } : {};
      const kb: Partial<Provider> = {};
      if (orig.shortcuts && LANGS.some((l) => sameShortcuts(p.shortcuts, localizeShortcuts(orig.shortcuts!, l)))) kb.shortcuts = orig.shortcuts;
      if (orig.shortcutsHelp && LANGS.some((l) => p.shortcutsHelp === t(orig.shortcutsHelp!, undefined, l))) kb.shortcutsHelp = orig.shortcutsHelp;
      return { ...p, ...back("name"), ...back("installHint"), ...back("loginHint"), ...kb };
    };
    // Unveränderte Kürzel der Vorlage nicht mitspeichern: so kommen neue Kürzel mit Updates auch bei angepassten Anbietern an
    const dropTemplateShortcuts = (p: Provider): Provider => {
      const orig = BUILTIN.find((b) => b.id === p.id);
      if (!orig) return p;
      const { shortcuts, shortcutsHelp, ...rest } = p;
      return {
        ...rest,
        ...(shortcuts && !sameShortcuts(shortcuts, orig.shortcuts) ? { shortcuts } : {}),
        ...(shortcutsHelp && shortcutsHelp !== orig.shortcutsHelp ? { shortcutsHelp } : {}),
      };
    };
    const toStore = parsed.data
      .map(unlocalize)
      .filter((p) => {
        const orig = BUILTIN.find((b) => b.id === p.id);
        return !orig || JSON.stringify(strip(p)) !== JSON.stringify(strip(orig));
      })
      .map(strip)
      .map(dropTemplateShortcuts);
    this.write("providers.json", toStore);
  }

  // ---------- Profile ----------
  profiles(warnings: string[] = []): ProfileView[] {
    const raw = this.read("profiles.json");
    let list: Profile[] = [];
    if (raw !== undefined) {
      const r = parseWithFallback(ProfileList, raw, "profiles.json");
      warnings.push(...r.warnings);
      list = r.value;
    }
    return list.map((p) => ({ ...p, apiKeyMasked: this.maskedKey(p.id) }));
  }

  profile(id: string): Profile | undefined {
    return this.profiles().find((p) => p.id === id);
  }

  // check: zusätzliche Prüfung vor dem Schreiben (wirft bei Fehler; dann bleibt profiles.json unverändert)
  saveProfile(input: unknown, check?: (p: Profile) => void): Profile {
    const parsed = ProfileList.element.safeParse(input);
    if (!parsed.success) throw new AiStoreError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    const p = parsed.data;
    if (!this.provider(p.providerId)) throw new AiStoreError(t("Unbekannter Anbieter."));
    check?.(p);
    const list: Profile[] = this.profiles().map(({ apiKeyMasked: _m, ...rest }) => rest);
    const i = list.findIndex((x) => x.id === p.id);
    if (i >= 0) list[i] = p;
    else list.push(p);
    // Zwei Profile dürfen sich keinen Config-Ordner teilen
    const dirs = list.map((x) => x.configDir);
    if (new Set(dirs).size !== dirs.length) throw new AiStoreError(t("Ein anderes Profil nutzt diesen Config-Ordner bereits."));
    this.write("profiles.json", list);
    return p;
  }

  deleteProfile(id: string): Profile | undefined {
    const list: Profile[] = this.profiles().map(({ apiKeyMasked: _m, ...rest }) => rest);
    const p = list.find((x) => x.id === id);
    this.write(
      "profiles.json",
      list.filter((x) => x.id !== id),
    );
    return p;
  }

  // ---------- API-Schlüssel ----------
  private keyFile(profileId: string): string {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(profileId)) throw new AiStoreError(t("Ungültige Profil-ID"));
    return join(this.secretsDir, `${profileId}.key`);
  }

  setApiKey(profileId: string, key: string): void {
    const k = key.trim();
    if (k.length < 8 || k.length > 500 || /\s/.test(k)) throw new AiStoreError(t("Der Schlüssel sieht ungültig aus."));
    const file = this.keyFile(profileId);
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, k, { mode: 0o600 });
    renameSync(tmp, file);
  }

  deleteApiKey(profileId: string): void {
    rmSync(this.keyFile(profileId), { force: true });
  }

  // Nur für den Start einer Sitzung auf dem Server
  apiKey(profileId: string): string | null {
    try {
      const file = this.keyFile(profileId);
      if ((statSync(file).mode & 0o077) !== 0) return null; // falsche Rechte: lieber nicht benutzen
      return readFileSync(file, "utf8").trim() || null;
    } catch {
      return null;
    }
  }

  private maskedKey(profileId: string): string | null {
    const k = this.apiKey(profileId);
    return k ? mask(k) : null;
  }
}
