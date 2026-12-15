// Web Push ohne Fremdbibliothek: VAPID (RFC 8292, JWT mit ES256) und Verschlüsselung der Nachricht
// (RFC 8291, aes128gcm). Der Inhalt ist Ende-zu-Ende verschlüsselt; der Push-Dienst von Apple, Google oder
// Mozilla sieht nur, dass eine Nachricht zugestellt wird.
import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign, type KeyObject } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { t } from "../../../shared/src/i18n.ts";

export interface PushSubscriptionData {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export class PushError extends Error {
  readonly gone: boolean; // Abo gibt es nicht mehr (404/410): löschen
  constructor(message: string, gone = false) {
    super(message);
    this.gone = gone;
  }
}

const b64u = (b: Buffer) => b.toString("base64url");
const fromB64u = (s: string) => Buffer.from(s, "base64url");

// Nur bekannte Push-Dienste (keine beliebigen Adressen vom Browser annehmen)
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/, /^push\.services\.mozilla\.com$/];
export function validEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && PUSH_HOSTS.some((rx) => rx.test(u.hostname));
  } catch {
    return false;
  }
}

export class Vapid {
  private readonly key: KeyObject;
  readonly publicKey: string; // base64url, unkomprimierter Punkt (65 Byte) für applicationServerKey

  constructor(file: string) {
    if (!existsSync(file)) {
      const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify(privateKey.export({ format: "jwk" })), { mode: 0o600 });
      renameSync(tmp, file);
    }
    const jwk = JSON.parse(readFileSync(file, "utf8")) as { x: string; y: string };
    this.key = createPrivateKey({ key: jwk as never, format: "jwk" });
    this.publicKey = b64u(Buffer.concat([Buffer.from([4]), fromB64u(jwk.x), fromB64u(jwk.y)]));
  }

  // Authorization-Kopfzeile für einen Push-Dienst (Gültigkeit 12 Stunden). subject: Kontakt des Absenders als
  // https-URL oder mailto: – Apple lehnt Platzhalter wie *.invalid ab („BadJwtToken“), darum die eigene Adresse
  // von AgentDeck (die kennt der Push-Dienst ohnehin aus dem Abo).
  header(endpoint: string, subject: string): string {
    const aud = new URL(endpoint).origin;
    const head = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
    const body = b64u(Buffer.from(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
    const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key: this.key, dsaEncoding: "ieee-p1363" });
    return `vapid t=${head}.${body}.${b64u(sig)}, k=${this.publicKey}`;
  }
}

// RFC 8291: Nachricht für ein Abo verschlüsseln (ein einziger Datensatz)
export function encryptPayload(sub: PushSubscriptionData, payload: Buffer): Buffer {
  const uaPublic = fromB64u(sub.keys.p256dh);
  const authSecret = fromB64u(sub.keys.auth);
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new PushError(t("Ungültige Schlüssel im Abo."));
  const ecdh = createECDH("prime256v1");
  const asPublic = ecdh.generateKeys();
  const shared = ecdh.computeSecret(uaPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", shared, authSecret, keyInfo, 32));
  const salt = randomBytes(16);
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, body]);
}

export async function sendPush(vapid: Vapid, subject: string, sub: PushSubscriptionData, data: unknown, opts: { ttl?: number; urgency?: "high" | "normal" } = {}): Promise<void> {
  if (!validEndpoint(sub.endpoint)) throw new PushError(t("Unbekannter Push-Dienst."), true);
  const body = encryptPayload(sub, Buffer.from(JSON.stringify(data)));
  let res: Response;
  try {
    res = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        Authorization: vapid.header(sub.endpoint, subject),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(opts.ttl ?? 3600),
        Urgency: opts.urgency ?? "high",
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw new PushError(t("Push-Dienst nicht erreichbar: {fehler}", { fehler: (err as Error).message }));
  }
  if (res.status === 404 || res.status === 410) throw new PushError(t("Abo abgelaufen."), true);
  if (!res.ok) throw new PushError(t("Push-Dienst antwortet mit {status}: {antwort}", { status: res.status, antwort: (await res.text().catch(() => "")).slice(0, 200) }));
}
