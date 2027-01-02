// Netzlaufwerke (Samba): Zustand und Passwort anzeigen, Passwort ändern.
// AgentDeck selbst hat keine Root-Rechte. Zum Ändern wird ein Auftrag in
// <data>/requests abgelegt; die path-Unit agentdeck-samba-passwd startet einen
// Root-Helfer, der nur smbpasswd für das konfigurierte Konto aufruft und das
// Ergebnis nach /var/lib/agentdeck-helper schreibt. Der Auftrag (mit Passwort) wird sofort gelöscht.
// Samba kennt nur einen Hash. Zum Anzeigen legen Helfer und install.sh das Passwort in CRED ab (root:deck 0640).
// Die Kommandozeile der KI-Sitzungen darf die Route nicht (CLI_ROUTES in app.ts).
import { randomBytes } from "node:crypto";
import { t } from "../../shared/src/i18n.ts";
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { HELPER_DIR } from "./firewall/ports.ts";

const SHARES = "/etc/samba/agentdeck-shares.conf";
const CRED = "/etc/agentdeck/samba-user.cred";

interface Share {
  name: string;
  path: string;
}

function readShares(file: string): { user: string | null; shares: Share[] } | null {
  if (!existsSync(file)) return null;
  const text = readFileSync(file, "utf8");
  const shares: Share[] = [];
  let user: string | null = null;
  let current: Share | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const sec = /^\[([^\]]+)\]$/.exec(line);
    if (sec) {
      current = { name: sec[1]!, path: "" };
      shares.push(current);
      continue;
    }
    const kv = /^([a-z ]+?)\s*=\s*(.*)$/.exec(line);
    if (!kv || !current) continue;
    if (kv[1] === "path") current.path = kv[2]!;
    // erster Name = Konto für Menschen (dahinter das Konto des Melde-Dienstes)
    if (kv[1] === "valid users") user = kv[2]!.trim().split(/\s+/)[0] ?? null;
  }
  return { user, shares };
}

// Abgelegtes Passwort; null, wenn es keins gibt oder es zu einem anderen Konto gehört
function savedPassword(file: string, user: string | null): string | null {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return null;
  }
  const m = /^username = (.*)\npassword = (.+)\n?$/.exec(text);
  return m && user && m[1] === user ? m[2]! : null;
}

function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal) out.push(a.address);
  }
  return out;
}

export function registerSambaRoutes(app: FastifyInstance, deps: { dataDir: string; sharesFile?: string; credFile?: string }): void {
  const sharesFile = deps.sharesFile ?? SHARES;
  const credFile = deps.credFile ?? CRED;
  const dir = join(deps.dataDir, "requests");
  const req = join(dir, "samba-password.req");
  const res = join(HELPER_DIR, "samba-password.result");

  app.get("/api/samba", async () => {
    const s = readShares(sharesFile);
    if (!s) return { enabled: false };
    return { enabled: true, user: s.user, shares: s.shares, addresses: lanAddresses(), helper: existsSync(dir), passwordSaved: savedPassword(credFile, s.user) !== null };
  });

  // erst auf Klick, damit das Passwort nicht bei jedem Öffnen der Einstellungen mitgeschickt wird
  app.get("/api/samba/password", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
    const pw = savedPassword(credFile, readShares(sharesFile)?.user ?? null);
    if (pw === null) return reply.code(404).send({ error: t("Das Passwort ist nicht gespeichert. Einmal neu setzen, dann lässt es sich anzeigen.") });
    request.log.info("Samba-Passwort angezeigt");
    return reply.header("Cache-Control", "no-store").send({ password: pw });
  });

  let sambaBusy = false;
  app.post("/api/samba/password", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (request, reply) => {
    const pw = (request.body as { password?: unknown })?.password;
    if (typeof pw !== "string" || pw.length < 12 || pw.length > 128) return reply.code(400).send({ error: t("Das Passwort braucht 12 bis 128 Zeichen.") });
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u001f\u007f]/.test(pw)) return reply.code(400).send({ error: t("Das Passwort darf keine Steuerzeichen enthalten.") });
    if (!readShares(sharesFile)) return reply.code(409).send({ error: t("Netzlaufwerke sind nicht eingerichtet (install.sh --with-samba).") });
    if (!existsSync(dir)) return reply.code(409).send({ error: t("Der Helfer ist nicht installiert. Bitte install.sh erneut ausführen.") });

    // nur eine Änderung gleichzeitig: Auftrag und Ergebnis haben feste Namen (zwei Aufrufe stießen sich sonst)
    if (sambaBusy) return reply.code(409).send({ error: t("Eine Passwortänderung läuft bereits.") });
    sambaBusy = true;
    try {
    const start = Date.now();
    const tmp = `${req}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
    writeFileSync(tmp, `${pw}\n`, { mode: 0o600 });
    renameSync(tmp, req);

    // Auf das Ergebnis des Root-Helfers warten (höchstens 15 s)
    for (let i = 0; i < 75; i++) {
      await new Promise((r) => setTimeout(r, 200));
      if (!existsSync(res)) continue;
      try {
        const r = JSON.parse(readFileSync(res, "utf8")) as { ok: boolean; message: string; time: number };
        // ältere Rückmeldung (der Ordner gehört root, AgentDeck kann sie nicht löschen)
        if (r.time < start) continue;
        if (r.ok) request.log.info("Samba-Passwort geändert");
        return r.ok ? { ok: true, message: r.message } : reply.code(400).send({ error: r.message });
      } catch {
        /* Datei wird gerade geschrieben */
      }
    }
    rmSync(req, { force: true });
    return reply.code(504).send({ error: t("Der Helfer hat nicht geantwortet (agentdeck-samba-passwd.path aktiv?).") });
    } finally {
      sambaBusy = false;
    }
  });
}
