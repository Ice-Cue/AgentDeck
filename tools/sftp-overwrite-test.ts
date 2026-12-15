// Test „Datei per SFTP überschreiben“ (server/src/files/sftp.ts, writeAtomic): node --test tools/sftp-overwrite-test.ts
// Mit nachgebildetem SFTP-Server. Scheitert das Ersetzen, muss die Originaldatei erhalten bleiben
// (früher: Original gelöscht, dann scheiterte rename, und die neue Fassung wurde auch gelöscht).
import assert from "node:assert/strict";
import { Readable, Writable } from "node:stream";
import { test } from "node:test";
import { SftpTarget } from "../server/src/files/sftp.ts";

type Mode = "ok" | "eacces" | "unsupported";
function fakeSftp(ext: Mode, opts: { failRenameOfUpload?: boolean } = {}) {
  const files = new Map<string, Buffer>([["/d/datei.txt", Buffer.from("ORIGINAL")]]);
  const err = (code: number, message: string) => Object.assign(new Error(message), { code });
  const sftp = {
    stat: (p: string, cb: (e: unknown, s?: unknown) => void) => (files.has(p) ? cb(null, { mode: 0o100644 }) : cb(err(2, "No such file"))),
    lstat: (p: string, cb: (e: unknown, s?: unknown) => void) => (files.has(p) ? cb(null, {}) : cb(err(2, "No such file"))),
    chmod: (_p: string, _m: number, cb: (e: unknown) => void) => cb(null),
    unlink: (p: string, cb: (e: unknown) => void) => (files.delete(p) ? cb(null) : cb(err(2, "No such file"))),
    createWriteStream: (p: string) => {
      const chunks: Buffer[] = [];
      return new Writable({
        write(c, _e, done) {
          chunks.push(c as Buffer);
          done();
        },
        final(done) {
          files.set(p, Buffer.concat(chunks));
          done();
        },
      });
    },
    // einfaches SFTP-rename überschreibt nie
    rename: (a: string, b: string, cb: (e: unknown) => void) => {
      if (opts.failRenameOfUpload && a.includes(".upload-")) return cb(err(4, "Failure"));
      if (!files.has(a) || files.has(b)) return cb(err(4, "Failure"));
      files.set(b, files.get(a)!);
      files.delete(a);
      cb(null);
    },
    ext_openssh_rename: (a: string, b: string, cb: (e: unknown) => void) => {
      if (ext === "unsupported") throw new Error("Server does not support this extended request");
      if (ext === "eacces") return cb(err(3, "Permission denied"));
      files.set(b, files.get(a)!);
      files.delete(a);
      cb(null);
    },
  };
  return { sftp, files };
}

const write = (sftp: unknown) =>
  (SftpTarget.prototype.writeAtomic as (this: unknown, ...a: unknown[]) => Promise<number>).call({ sftp: async () => sftp }, "/d/datei.txt", Readable.from([Buffer.from("NEU")]), {
    overwrite: true,
    maxBytes: 1024,
  });
const leftovers = (files: Map<string, Buffer>) => [...files.keys()].filter((k) => k !== "/d/datei.txt");

test("Erweiterung vorhanden: ersetzt atomar", async () => {
  const { sftp, files } = fakeSftp("ok");
  await write(sftp);
  assert.equal(files.get("/d/datei.txt")!.toString(), "NEU");
  assert.deepEqual(leftovers(files), []);
});

test("anderer Fehler beim atomaren Ersetzen: Abbruch, Original bleibt", async () => {
  const { sftp, files } = fakeSftp("eacces");
  await assert.rejects(write(sftp));
  assert.equal(files.get("/d/datei.txt")?.toString(), "ORIGINAL");
  assert.deepEqual(leftovers(files), []);
});

test("ohne Erweiterung und rename scheitert: Original wird zurückgeholt", async () => {
  const { sftp, files } = fakeSftp("unsupported", { failRenameOfUpload: true });
  await assert.rejects(write(sftp));
  assert.equal(files.get("/d/datei.txt")?.toString(), "ORIGINAL");
  assert.deepEqual(leftovers(files), []);
});

test("ohne Erweiterung, alles klappt: neue Fassung, keine Reste", async () => {
  const { sftp, files } = fakeSftp("unsupported");
  await write(sftp);
  assert.equal(files.get("/d/datei.txt")!.toString(), "NEU");
  assert.deepEqual(leftovers(files), []);
});
