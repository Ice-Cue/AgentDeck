// restic und rclone für Kopien der Wiki-Sicherungen: feste Versionen direkt vom Projekt auf GitHub, Prüfsummen stehen
// hier im (signierten) Code. Neue Versionen kommen nur mit einem AgentDeck-Update. Entpackt wird mit python3 (gehört
// zur Installation), damit weder unzip noch bzip2 nötig sind.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { t } from "../../../shared/src/i18n.ts";

export class ToolError extends Error {}

const RESTIC = "0.20.0";
const RCLONE = "1.76.1";
const FILES: Record<string, { restic: string; rclone: string }> = {
  amd64: { restic: "0ccd9fa7885074a24603b051e01bf9bd8b5e45d6a1791e9d9887e9e9372107f7", rclone: "76e009a1d5d9325eeec3f9e0f6140c48f7b06a8cc66cec4d8ce8f1024ffa6c31" },
  arm64: { restic: "1188daded239bccb5952a01d2ad33e77a0d3dc34f9d9fc1e7fdda618d44938ef", rclone: "3eef4b7ed3f71f9d8c37ab63939caafb35f61441819bb91c53b4ce5c1181c698" },
};
const UNPACK = `import sys,bz2,zipfile,shutil
src,dst,kind=sys.argv[1:4]
if kind=="bz2":
  i=bz2.open(src,"rb")
else:
  z=zipfile.ZipFile(src); i=z.open(next(n for n in z.namelist() if n.endswith("/rclone")))
with i,open(dst,"wb") as o: shutil.copyfileobj(i,o)
`;

export interface Tools {
  restic: string;
  rclone: string;
}

async function get(url: string, sha256: string, dest: string): Promise<void> {
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(600_000) }).catch((err: Error) => {
    throw new ToolError(t("Download fehlgeschlagen: {url} ({status})", { url, status: err.message }));
  });
  if (!res.ok) throw new ToolError(t("Download fehlgeschlagen: {url} ({status})", { url, status: res.status }));
  const data = Buffer.from(await res.arrayBuffer());
  if (createHash("sha256").update(data).digest("hex") !== sha256) throw new ToolError(t("Die Prüfsumme von {url} stimmt nicht. Abbruch.", { url }));
  await writeFile(dest, data, { mode: 0o600 });
}

// Pfade der Programme; fehlende werden geholt
export async function ensureTools(home: string, onStep: (text: string) => void = () => {}): Promise<Tools> {
  const arch = process.arch === "x64" ? "amd64" : process.arch;
  const sums = FILES[arch];
  if (process.platform !== "linux" || !sums) throw new ToolError(t("Plattform {plattform} wird nicht unterstützt.", { plattform: `${process.platform}/${process.arch}` }));
  const dir = join(home, ".local", "share", "agentdeck-werkzeuge");
  const tools = { restic: join(dir, `restic-${RESTIC}`), rclone: join(dir, `rclone-${RCLONE}`) };
  if (existsSync(tools.restic) && existsSync(tools.rclone)) return tools;
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tmp = await mkdtemp(join(dir, ".neu-"));
  try {
    const one = async (name: string, url: string, sha: string, kind: string, dest: string) => {
      if (existsSync(dest)) return;
      onStep(t("Lade {programm} …", { programm: name }));
      const pack = join(tmp, `${name}.paket`);
      const bin = join(tmp, name);
      await get(url, sha, pack);
      await new Promise<void>((resolve, reject) => execFile("python3", ["-I", "-c", UNPACK, pack, bin, kind], { timeout: 120_000 }, (err, _o, stderr) => (err ? reject(new ToolError(`${name}: ${String(stderr).trim().split("\n").pop() || err.message}`)) : resolve())));
      await chmod(bin, 0o700);
      await rename(bin, dest);
    };
    await one("restic", `https://github.com/restic/restic/releases/download/v${RESTIC}/restic_${RESTIC}_linux_${arch}.bz2`, sums.restic, "bz2", tools.restic);
    await one("rclone", `https://github.com/rclone/rclone/releases/download/v${RCLONE}/rclone-v${RCLONE}-linux-${arch}.zip`, sums.rclone, "zip", tools.rclone);
    // ältere Versionen aufräumen
    for (const n of await readdir(dir)) if (/^(restic|rclone)-/.test(n) && ![tools.restic, tools.rclone].includes(join(dir, n))) await rm(join(dir, n), { force: true });
    return tools;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
