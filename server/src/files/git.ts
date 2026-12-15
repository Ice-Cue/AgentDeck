// Branch und Zahl der Änderungen eines git-Projekts (für den Explorer).
import { t } from "../../../shared/src/i18n.ts";
import { execFile } from "node:child_process";
import type { GitInfo } from "../../../shared/src/api.ts";

function git(cwd: string, args: string[]): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    execFile("git", ["-C", cwd, ...args], { timeout: 10_000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) =>
      resolve({ ok: !err, out: stdout }),
    );
  });
}

export async function gitInfo(dir: string): Promise<GitInfo | null> {
  // --no-optional-locks: der Explorer soll nie eine index.lock anlegen, während die KI arbeitet
  const st = await git(dir, ["--no-optional-locks", "status", "--porcelain=v1", "--branch", "--untracked-files=normal"]);
  if (!st.ok) return null;
  const lines = st.out.split("\n").filter(Boolean);
  const head = lines[0]?.startsWith("## ") ? lines.shift()!.slice(3) : "";
  let branch = head;
  let ahead = 0;
  let behind = 0;
  const m = /^(.*?)(?:\.\.\.\S+)?(?: \[(.*)\])?$/.exec(head);
  if (m) {
    branch = m[1] ?? head;
    for (const part of (m[2] ?? "").split(", ")) {
      const a = /^ahead (\d+)$/.exec(part);
      const b = /^behind (\d+)$/.exec(part);
      if (a) ahead = Number(a[1]);
      if (b) behind = Number(b[1]);
    }
  }
  if (branch.startsWith("No commits yet on ")) branch = branch.slice("No commits yet on ".length);
  if (branch.startsWith("HEAD (no branch)")) branch = t("(losgelöst)");
  return { branch, changes: lines.length, ahead, behind };
}

// Begrenzte Parallelität, damit viele Projekte den Server nicht blockieren
export async function gitInfoMany(dirs: string[], parallel = 4): Promise<(GitInfo | null)[]> {
  const out: (GitInfo | null)[] = new Array(dirs.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < dirs.length) {
      const i = next++;
      out[i] = await gitInfo(dirs[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, dirs.length) }, worker));
  return out;
}
