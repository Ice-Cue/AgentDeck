// Test der Release-Auswahl für AgentDeck Desktop: node --test tools/desktop-test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { pickDesktopRelease } from "../server/src/desktop.ts";

const dl = (tag: string, name: string) => ({ name, browser_download_url: `https://github.com/Ice-Cue/AgentDeck/releases/download/${tag}/${name}` });
const rel = (tag: string, extra: Record<string, unknown> = {}) => ({
  tag_name: tag,
  html_url: `https://github.com/Ice-Cue/AgentDeck/releases/tag/${tag}`,
  published_at: "2026-12-15T20:00:00Z",
  assets: [dl(tag, `AgentDeck_${tag.replace(/^desktop-v/, "")}_x64-setup.exe`), dl(tag, "AgentDeck-portable.exe")],
  ...extra,
});

test("neuestes Desktop-Release, AgentDeck-Tags und Vorabstände werden übergangen", () => {
  const r = pickDesktopRelease([rel("v0.3.3"), rel("desktop-v0.2.2"), rel("desktop-v0.2.10"), rel("desktop-v0.3.0", { prerelease: true }), rel("desktop-v0.4.0", { draft: true })]);
  assert.equal(r?.version, "0.2.10");
  assert.match(r!.setupUrl, /AgentDeck_0\.2\.10_x64-setup\.exe$/);
  assert.match(r!.portableUrl!, /AgentDeck-portable\.exe$/);
  assert.ok(r!.publishedAt);
});

test("Linux-Dateien (AppImage, deb) neben Windows; Release nur für Linux ist gültig", () => {
  const tag = "desktop-v0.3.0";
  const both = pickDesktopRelease([rel(tag, { assets: [...rel(tag).assets, dl(tag, "AgentDeck_0.3.0_amd64.AppImage"), dl(tag, "AgentDeck_0.3.0_amd64.deb")] })]);
  assert.match(both!.setupUrl!, /_x64-setup\.exe$/);
  assert.match(both!.appImageUrl!, /_amd64\.AppImage$/);
  assert.match(both!.debUrl!, /_amd64\.deb$/);
  const linuxOnly = pickDesktopRelease([rel(tag, { assets: [dl(tag, "AgentDeck_0.3.0_amd64.deb")] })]);
  assert.equal(linuxOnly?.version, "0.3.0");
  assert.equal(linuxOnly!.setupUrl, null);
  assert.equal(linuxOnly!.appImageUrl, null);
  assert.match(linuxOnly!.debUrl!, /_amd64\.deb$/);
  // alte Releases ohne Linux-Dateien: Felder leer
  const winOnly = pickDesktopRelease([rel("desktop-v0.2.2")]);
  assert.equal(winOnly!.appImageUrl, null);
  assert.equal(winOnly!.debUrl, null);
});

test("ohne Installationsdatei oder mit fremder Download-Adresse kein Release", () => {
  assert.equal(pickDesktopRelease([rel("desktop-v0.2.2", { assets: [dl("desktop-v0.2.2", "AgentDeck-portable.exe")] })]), null);
  assert.equal(pickDesktopRelease([rel("desktop-v0.3.0", { assets: [{ name: "AgentDeck_0.3.0_amd64.AppImage", browser_download_url: "https://evil.example/x.AppImage" }] })]), null);
  assert.equal(pickDesktopRelease([rel("desktop-v0.2.2", { assets: [{ name: "AgentDeck_0.2.2_x64-setup.exe", browser_download_url: "https://evil.example/x.exe" }] })]), null);
  assert.equal(pickDesktopRelease([]), null);
  assert.equal(pickDesktopRelease({ message: "Not Found" }), null);
});
