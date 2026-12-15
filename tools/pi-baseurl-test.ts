// Test: gespeicherter API-Schlüssel nur an Adressen aus der Modell-Datei (server/src/ai/pi.ts): node --test tools/pi-baseurl-test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrlsIn, normBaseUrl } from "../server/src/ai/pi.ts";

test("Adressen aus der Modell-Datei, verschachtelt und normalisiert", () => {
  const content = JSON.stringify({ providers: { lokal: { baseUrl: "http://192.168.1.50:8080/v1/" }, or: { baseUrl: "https://OpenRouter.ai/api/v1" } } });
  const urls = baseUrlsIn(content);
  assert.ok(urls.has(normBaseUrl("http://192.168.1.50:8080/v1")));
  assert.ok(urls.has(normBaseUrl("https://openrouter.ai/api/v1/")));
  assert.ok(!urls.has(normBaseUrl("https://angreifer.example")));
});

test("kaputte Datei: keine Adresse erlaubt", () => {
  assert.equal(baseUrlsIn("{kaputt").size, 0);
});
