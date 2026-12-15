// Speicherort des Passwort-Hashes: <daten>/auth.json, Rechte 600.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const AuthFile = z.object({
  version: z.literal(1),
  passwordHash: z.string().startsWith("$argon2id$"),
  updatedAt: z.number(),
});

export class Credentials {
  private readonly file: string;

  constructor(dataDir: string) {
    this.file = join(dataDir, "auth.json");
  }

  getHash(): string | null {
    try {
      const parsed = AuthFile.safeParse(JSON.parse(readFileSync(this.file, "utf8")));
      return parsed.success ? parsed.data.passwordHash : null;
    } catch {
      return null;
    }
  }

  isSet(): boolean {
    return this.getHash() !== null;
  }

  setHash(passwordHash: string): void {
    const tmp = `${this.file}.${process.pid}.tmp`;
    const content: z.infer<typeof AuthFile> = { version: 1, passwordHash, updatedAt: Date.now() };
    writeFileSync(tmp, JSON.stringify(content, null, 2) + "\n", { mode: 0o600 });
    renameSync(tmp, this.file);
  }
}
