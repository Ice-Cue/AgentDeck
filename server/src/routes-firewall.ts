// Firewall der VM: Zustand für Einstellungen → Firewall (Ports von Test-Servern).
// Geändert wird nur über die Einstellungen firewall.*; das Öffnen selbst macht der Root-Helfer.
import { networkInterfaces } from "node:os";
import type { FastifyInstance } from "fastify";
import { FirewallError, type FirewallPorts } from "./firewall/ports.ts";

function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal) out.push(a.address);
  }
  return out;
}

export function registerFirewallRoutes(app: FastifyInstance, deps: { firewall: FirewallPorts }): void {
  app.get("/api/firewall", async () => ({ ...deps.firewall.info(), addresses: lanAddresses() }));

  // Server auf einem Port beenden (Knopf in Einstellungen → Firewall)
  app.post("/api/firewall/kill", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
    const port = (request.body as { port?: unknown })?.port;
    try {
      const r = await deps.firewall.kill(typeof port === "number" ? port : Number.NaN);
      request.log.info(`Firewall-Ansicht: Server auf Port ${String(port)} beendet`);
      return { ok: true, ...r };
    } catch (err) {
      if (err instanceof FirewallError) return reply.code(400).send({ error: err.message });
      throw err;
    }
  });
}
