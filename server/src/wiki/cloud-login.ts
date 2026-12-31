// Anmeldung bei Google Drive, Dropbox und OneDrive für rclone, ohne rclone auf dem PC: „rclone authorize“ läuft hier und
// wartet auf 127.0.0.1:53682. Der Mensch öffnet den Link des Anbieters in seinem Browser; dieser leitet danach auf genau
// diese Adresse um, die es auf dem PC nicht gibt. Die Adresszeile (mit Einmal-Code) fügt er in AgentDeck ein, und
// AgentDeck reicht sie an rclone weiter. Den Code tauscht rclone selbst gegen den Zugang (state wird dabei geprüft).
import { type ChildProcess, spawn } from "node:child_process";
import { t } from "../../../shared/src/i18n.ts";
import type { WikiCloudType } from "../../../shared/src/wiki.ts";

export class LoginError extends Error {}

const LOCAL = "http://127.0.0.1:53682";
const LIMIT = 15 * 60_000;
// möglichst wenig Rechte: bei Google nur selbst angelegte Dateien, bei OneDrive nur die eigenen
const SCOPES: Record<WikiCloudType, Record<string, string>> = {
  drive: { RCLONE_DRIVE_SCOPE: "drive.file" },
  dropbox: {},
  onedrive: { RCLONE_ONEDRIVE_ACCESS_SCOPES: "Files.Read Files.ReadWrite offline_access" },
};

export interface CloudAccess {
  type: WikiCloudType;
  clientId: string;
  clientSecret: string;
  conf: Record<string, string>; // für die rclone-Konfiguration (token, bei OneDrive auch das Laufwerk)
}

export class CloudLogin {
  private child: ChildProcess | null = null;
  private out = "";
  private err = "";
  private closed: Promise<void> = Promise.resolve();
  private want: { type: WikiCloudType; clientId: string; clientSecret: string } | null = null;
  private timer: NodeJS.Timeout | null = null;
  access: CloudAccess | null = null; // fertig angemeldet, wartet auf „Einrichten“

  cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.child?.kill();
    this.child = null;
    this.want = null;
  }

  // Startet die Anmeldung; Rückgabe: Link zum Anbieter
  async start(rclone: string, baseEnv: NodeJS.ProcessEnv, type: WikiCloudType, clientId: string, clientSecret: string): Promise<string> {
    this.cancel();
    await this.closed; // Port wieder frei
    this.access = null;
    const p = type.toUpperCase();
    const env = { ...baseEnv, ...SCOPES[type], ...(clientId ? { [`RCLONE_${p}_CLIENT_ID`]: clientId, [`RCLONE_${p}_CLIENT_SECRET`]: clientSecret } : {}) };
    this.out = "";
    this.err = "";
    const child = spawn(rclone, ["authorize", type, "--auth-no-open-browser"], { env, stdio: ["ignore", "pipe", "pipe"] });
    this.child = child;
    this.want = { type, clientId, clientSecret };
    child.stdout.setEncoding("utf8").on("data", (d: string) => (this.out += d));
    child.stderr.setEncoding("utf8").on("data", (d: string) => (this.err += d));
    let ended = false;
    this.closed = new Promise((r) => {
      const end = () => {
        ended = true;
        r();
      };
      child.on("close", end);
      child.on("error", (e) => {
        this.err += e.message;
        end();
      });
    });
    this.timer = setTimeout(() => this.cancel(), LIMIT);
    this.timer.unref();
    const until = Date.now() + 15_000;
    while (Date.now() < until && !ended) {
      const local = /http:\/\/127\.0\.0\.1:53682\/auth\?state=[^\s"]+/.exec(this.err + this.out)?.[0];
      if (local) {
        const url = await fetch(local, { redirect: "manual", signal: AbortSignal.timeout(5000) }).then((r) => r.headers.get("location"), () => null);
        if (url?.startsWith("https://") || (url && process.env.AGENTDECK_TEST_OAUTH)) return url;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    const why = this.reason();
    this.cancel();
    throw new LoginError(/address already in use/i.test(why) ? t("Der Anmelde-Dienst (Port 53682) ist belegt. Läuft gerade eine andere rclone-Anmeldung?") : t("Die Anmeldung ließ sich nicht starten: {fehler}", { fehler: why }));
  }

  // Eingefügte Adresszeile an rclone weiterreichen und auf den Zugang warten
  async finish(pasted: string): Promise<CloudAccess> {
    const want = this.want;
    if (!want || !this.child) throw new LoginError(t("Die Anmeldung ist abgelaufen. Bitte den Link neu holen."));
    let url: URL;
    try {
      url = new URL(pasted.trim());
    } catch {
      throw new LoginError(t("Das ist keine Adresse. Bitte die ganze Adresszeile kopieren, sie beginnt mit http://127.0.0.1:53682 oder http://localhost:53682."));
    }
    if (url.port !== "53682" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/" || !(url.searchParams.has("code") || url.searchParams.has("error")))
      throw new LoginError(t("Das ist noch nicht die richtige Adresse. Melde dich zuerst an; danach zeigt der Browser eine Seite, die nicht lädt. Deren Adresse (http://127.0.0.1:53682/… oder http://localhost:53682/…) brauchen wir."));
    const res = await fetch(`${LOCAL}/?${url.searchParams}`, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    // Keine Antwort heißt noch nichts: rclone beendet seinen Server gleich nach der Annahme und kappt dabei manchmal
    // die Verbindung. Es zählt, ob es den Zugang ausgibt.
    let wait: NodeJS.Timeout | undefined;
    await Promise.race([this.closed, new Promise((r) => (wait = setTimeout(r, res ? 45_000 : 20_000)))]);
    clearTimeout(wait);
    const token = /--->\s*(\{[^\n]*\})\s*<---/.exec(this.out)?.[1];
    const why = this.reason();
    this.cancel();
    if (!token) {
      if (!res && !why) throw new LoginError(t("Die Anmeldung ist abgelaufen. Bitte den Link neu holen."));
      if (/state|expir|invalid_grant|code doesn/i.test(why)) throw new LoginError(t("Diese Adresse ist abgelaufen oder gehört zu einem älteren Link. Bitte den Link neu holen."));
      if (/invalid_client/i.test(why)) throw new LoginError(t("Client-ID oder Client-Secret stimmen nicht."));
      throw new LoginError(t("Anmeldung nicht abgeschlossen: {fehler}", { fehler: why }));
    }
    const conf: Record<string, string> = { token };
    if (want.type === "onedrive") {
      // rclone braucht zusätzlich Kennung und Art des Laufwerks
      const access = (JSON.parse(token) as { access_token?: string }).access_token ?? "";
      const d = await fetch("https://graph.microsoft.com/v1.0/me/drive", { headers: { Authorization: `Bearer ${access}` }, signal: AbortSignal.timeout(20_000) })
        .then((r) => (r.ok ? (r.json() as Promise<{ id?: string; driveType?: string }>) : null))
        .catch(() => null);
      if (!d?.id || !d.driveType) throw new LoginError(t("Angemeldet, aber zu diesem Konto wurde kein OneDrive gefunden."));
      conf.drive_id = d.id;
      conf.drive_type = d.driveType;
    }
    if (want.type === "drive") Object.assign(conf, { scope: "drive.file", use_trash: "false" });
    return (this.access = { ...want, conf });
  }

  private reason(): string {
    const lines = this.err.split("\n").filter((l) => /Fatal|ERROR|Error:|Failed/.test(l));
    return (lines.pop() ?? this.err.trim().split("\n").pop() ?? "").replace(/^\S+ \S+ \w+: /, "").replace(/^Fatal error: /, "").slice(0, 300);
  }
}
