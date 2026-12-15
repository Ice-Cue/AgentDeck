// Einstiegspunkt des AgentDeck-Servers.
import { buildApp, isLoopback, VERSION } from "./app.ts";
import { configPathFromEnv, loadConfig } from "./config.ts";

// Alles, was der Dienst anlegt, ist nur für den App-Benutzer lesbar.
process.umask(0o077);

if (process.getuid?.() === 0) {
  console.error("AgentDeck darf nicht als root laufen. Bitte über den systemd-Dienst (Benutzer deck) starten.");
  process.exit(1);
}

const loaded = loadConfig(configPathFromEnv());
const app = await buildApp(loaded);
const { bind, port } = loaded.config.server;

for (const w of loaded.warnings) app.log.warn(w);
if (bind === "0.0.0.0" || bind === "::") {
  app.log.warn(
    `Achtung: AgentDeck lauscht auf ${bind}, also auf allen Netzwerkschnittstellen. ` +
      "Den Zugriff per Firewall auf den Reverse-Proxy beschränken.",
  );
}
if (!isLoopback(bind) && !loaded.config.auth.cookieSecure) {
  app.log.warn("auth.cookieSecure ist aus, obwohl AgentDeck im Netz erreichbar ist. Nur für Tests verwenden!");
}

const shutdown = async (signal: string) => {
  app.log.info(`${signal} empfangen, AgentDeck wird beendet`);
  await app.close();
  process.exit(0);
};
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

await app.listen({ host: bind, port });
app.log.info(`AgentDeck ${VERSION} bereit auf ${bind}:${port}`);
