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

test("ohne Installer oder mit fremder Download-Adresse kein Release", () => {
  assert.equal(pickDesktopRelease([rel("desktop-v0.2.2", { assets: [dl("desktop-v0.2.2", "AgentDeck-portable.exe")] })]), null);
  assert.equal(pickDesktopRelease([rel("desktop-v0.2.2", { assets: [{ name: "AgentDeck_0.2.2_x64-setup.exe", browser_download_url: "https://evil.example/x.exe" }] })]), null);
  assert.equal(pickDesktopRelease([]), null);
  assert.equal(pickDesktopRelease({ message: "Not Found" }), null);
});
