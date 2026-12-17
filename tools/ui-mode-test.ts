// Tests für den Schalter Basic/Expert: einmalige Umstellung vorhandener Geräte, Sichtbarkeit im Formular,
// entfernte Einstellungen. Aufruf: node --test tools/ui-mode-test.ts
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { ConfigStore } from "../server/src/config-store.ts";
import { sanitizeSettings, SETTINGS, SETTINGS_BY_KEY, settingVisible, type SettingViewContext } from "../shared/src/settings.ts";

const dir = mkdtempSync(join(tmpdir(), "adtest-uimode-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("vorhandene Geräte werden einmalig auf Expert gestellt, neue starten in Basic", () => {
  const store = new ConfigStore(dir);
  const a = store.createDevice("PC", "desktop");
  const b = store.createDevice("Handy", "mobile");
  store.setDeviceSettings(b.id, { "ui.mode": "basic", "ui.colorMode": "light" });
  assert.equal(store.migrateUiMode(), 1);
  assert.equal(store.getDeviceSettings(a.id)["ui.mode"], "expert");
  // eigener Wert bleibt, andere Werte bleiben
  assert.deepEqual(store.getDeviceSettings(b.id), { "ui.mode": "basic", "ui.colorMode": "light" });
  // zweiter Lauf ändert nichts, auch nicht an später auf Basic gestellten Geräten
  store.setDeviceSettings(a.id, { "ui.mode": "basic" });
  const c = store.createDevice("Laptop", "desktop");
  assert.equal(store.migrateUiMode(), 0);
  assert.equal(store.getDeviceSettings(a.id)["ui.mode"], "basic");
  assert.equal(store.getDeviceSettings(c.id)["ui.mode"], undefined);
});

test("frische Installation: keine Geräte, Merkdatei verhindert spätere Umstellung", () => {
  const fresh = mkdtempSync(join(tmpdir(), "adtest-uimode-neu-"));
  try {
    const store = new ConfigStore(fresh);
    assert.equal(store.migrateUiMode(), 0);
    const d = store.createDevice("PC", "desktop");
    assert.equal(store.migrateUiMode(), 0);
    assert.equal(store.getDeviceSettings(d.id)["ui.mode"], undefined);
    assert.match(readFileSync(join(fresh, "config", "ui-mode.migrated"), "utf8"), /^\d{4}-/);
  } finally {
    rmSync(fresh, { recursive: true, force: true });
  }
});

test("entfernte Einstellungen werden still übergangen", () => {
  const r = sanitizeSettings({ "layout.saveDelayMs": 900, "gpu.offlineSeconds": 60, "tmux.mouse": true }, "global", "x");
  assert.deepEqual(r.values, { "tmux.mouse": true });
  assert.deepEqual(r.warnings, []);
  // gespeicherte Datei mit altem Schlüssel blockiert das Speichern nicht
  const store = new ConfigStore(dir);
  writeFileSync(join(dir, "config", "settings.json"), JSON.stringify({ "files.watchMaxEntries": 5000 }));
  assert.deepEqual(store.getGlobalSettings(), {});
});

test("Sichtbarkeit: Basic, Bedingungen, Handy, Firewall", () => {
  const values: Record<string, unknown> = { "notify.enabled": true, "ui.sash.color": "grau", "firewall.autoOpen": true };
  const ctx = (o: Partial<SettingViewContext>): SettingViewContext => ({
    expert: false,
    mobile: false,
    firewall: false,
    value: (k) => (k in values ? (values[k] as never) : SETTINGS_BY_KEY.get(k)!.default),
    ...o,
  });
  const vis = (key: string, o: Partial<SettingViewContext> = {}) => settingVisible(SETTINGS_BY_KEY.get(key)!, ctx(o));
  assert.equal(vis("ui.language"), true);
  assert.equal(vis("tmux.historyLimit"), false);
  assert.equal(vis("tmux.historyLimit", { expert: true }), true);
  assert.equal(vis("ui.sash.customColor", { expert: true }), false);
  values["ui.sash.color"] = "eigene";
  assert.equal(vis("ui.sash.customColor", { expert: true }), true);
  assert.equal(vis("notify.onDone"), true);
  values["notify.enabled"] = false;
  assert.equal(vis("notify.onDone"), false);
  assert.equal(vis("ui.mobileLayout"), false);
  assert.equal(vis("ui.mobileLayout", { mobile: true }), true);
  assert.equal(vis("ui.mobileLayout", { expert: true }), true);
  assert.equal(vis("firewall.autoOpen", { expert: true }), false);
  assert.equal(vis("firewall.autoOpen", { expert: true, firewall: true }), true);
  assert.equal(vis("notify.muted", { expert: true }), false);
  // jede Einstellung hat eine bekannte Gruppe; Basic bleibt deutlich kleiner als Expert
  const basic = SETTINGS.filter((s) => s.basic).length;
  assert.ok(basic > 20 && basic < SETTINGS.length / 2, `${basic} von ${SETTINGS.length}`);
});
