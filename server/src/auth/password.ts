// Passwort-Hashing mit argon2id aus dem in Node eingebauten crypto-Modul.
// Format wie bei der Referenzimplementierung (PHC-String):
// $argon2id$v=19$m=65536,t=3,p=1$<salz>$<hash>
import { t } from "../../../shared/src/i18n.ts";
import { argon2, randomBytes, timingSafeEqual } from "node:crypto";

interface Params {
  memory: number; // KiB
  passes: number;
  parallelism: number;
}

const DEFAULT_PARAMS: Params = { memory: 65536, passes: 3, parallelism: 1 };
const TAG_LENGTH = 32;
const MIN_LENGTH = 12;

function derive(password: string, salt: Buffer, p: Params, tagLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      "argon2id",
      { message: password, nonce: salt, parallelism: p.parallelism, tagLength, memory: p.memory, passes: p.passes },
      (err, key) => (err ? reject(err) : resolve(Buffer.from(key))),
    );
  });
}

const b64 = (b: Buffer) => b.toString("base64").replace(/=+$/, "");

export function checkPasswordStrength(password: string): string | null {
  if (password.length < MIN_LENGTH) return t("Das Passwort muss mindestens {n} Zeichen haben.", { n: MIN_LENGTH });
  if (password.length > 1024) return t("Das Passwort ist zu lang.");
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const p = DEFAULT_PARAMS;
  const hash = await derive(password, salt, p, TAG_LENGTH);
  return `$argon2id$v=19$m=${p.memory},t=${p.passes},p=${p.parallelism}$${b64(salt)}$${b64(hash)}`;
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(encoded);
  if (!m) return false;
  const p: Params = { memory: Number(m[1]), passes: Number(m[2]), parallelism: Number(m[3]) };
  const salt = Buffer.from(m[4]!, "base64");
  const expected = Buffer.from(m[5]!, "base64");
  const actual = await derive(password, salt, p, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
