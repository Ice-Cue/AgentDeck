// Minimaler Service-Worker, damit sich AgentDeck als App installieren lässt.
// Bewusst ohne Zwischenspeicher: Alles kommt immer frisch vom Server (Sitzungen,
// Dateien und Freigaben sollen nie veraltet angezeigt werden). Ohne Verbindung
// zeigt die Seite einen kurzen Hinweis statt der Browser-Fehlerseite.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  // nur Seitenaufrufe abfangen; API, WebSocket und Dateien laufen unverändert
  if (req.mode !== "navigate") return;
  event.respondWith(
    fetch(req).catch(
      () =>
        new Response(
          '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AgentDeck</title>' +
            '<body style="background:#14171c;color:#e6e9ee;font-family:system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;text-align:center">' +
            "<div><h2>AgentDeck nicht erreichbar</h2><p>Keine Verbindung zum Server (WLAN/VPN?).</p><p><a style=\"color:#5aa9ff\" href=\"/\">Erneut versuchen</a></p></div>",
          { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
        ),
    ),
  );
});

// Push-Meldungen (Benachrichtigungen „KI fertig“ / „KI wartet“): Inhalt ist für dieses Gerät verschlüsselt
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "AgentDeck", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "AgentDeck", {
      body: data.body || "",
      tag: data.tag || "agentdeck",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/" },
    }),
  );
});

// Klick auf die Meldung: offenes AgentDeck nach vorne holen und die Sitzung öffnen, sonst neu öffnen
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  const terminal = url.searchParams.get("terminal");
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const client = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (client) {
        if (terminal) client.postMessage({ type: "open-terminal", terminal });
        return client.focus();
      }
      return self.clients.openWindow(url.href);
    }),
  );
});
