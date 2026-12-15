// Projekt zu GitHub hochladen: Stand anzeigen, Änderungen committen, pushen und bei Bedarf
// ein neues GitHub-Repo anlegen (über die gh-CLI des Benutzers deck). Nur auf ausdrücklichen Klick.
import { execFile } from "node:child_process";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import type { ProjectGitStatus, PublishRequest, PublishResult } from "../../../shared/src/projects.ts";
import { t } from "../../../shared/src/i18n.ts";
import { gitInfo } from "../files/git.ts";

function run(cmd: string, args: string[], cwd: string, timeout = 60_000): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      // nie interaktiv nach Zugangsdaten fragen
      { cwd, timeout, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", NO_COLOR: "1" } },
      (e, stdout, stderr) => resolve({ ok: !e, out: String(stdout), err: String(stderr) || (e ? e.message : "") }),
    );
  });
}

// Dateien, die nach Schlüsseln oder Zugangsdaten aussehen: nie stillschweigend committen
const SENSITIVE = [
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
  /\.(pem|key|p12|pfx|jks|keystore|kdbx|ppk|gpg|asc)$/i,
  /(^|\/)\.env(\..+)?$/i,
  /(^|\/)\.(netrc|git-credentials|npmrc|pypirc)$/i,
  /(^|[\/._-])(credentials?|secrets?|passwor[dt]s?|passwd|tokens?|apikeys?|api_keys?|schluessel|schlüssel|private[_-]?key)([._-]|$)/i,
  /(^|\/)\.ssh\//i,
];
export const isSensitive = (path: string) => SENSITIVE.some((r) => r.test(path)) && !/\.example$|\.sample$|\.template$/i.test(path);

const stripCreds = (url: string) => url.replace(/^(https?:\/\/)[^@/]+@/, "$1");

// https-Adresse zum Anzeigen (auch aus git@github.com:user/repo.git)
export function webUrl(remote: string | null): string | null {
  if (!remote) return null;
  const ssh = /^git@([^:]+):(.+?)(\.git)?$/.exec(remote);
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`;
  const https = /^https?:\/\/(.+?)(\.git)?$/.exec(stripCreds(remote));
  return https ? `https://${https[1]}` : null;
}

let ghCache: { at: number; user: string | null; available: boolean } | null = null;
async function ghState(cwd: string): Promise<{ available: boolean; user: string | null }> {
  if (ghCache && Date.now() - ghCache.at < 10 * 60_000) return ghCache;
  const r = await run("gh", ["api", "user", "--jq", ".login"], cwd, 15_000);
  ghCache = { at: Date.now(), available: r.ok, user: r.ok ? r.out.trim() || null : null };
  return ghCache;
}

export async function gitStatus(dir: string, name: string): Promise<ProjectGitStatus> {
  const isGit = await lstat(join(dir, ".git")).then(() => true, () => false);
  const gh = await ghState(dir);
  if (!isGit) {
    // ohne git: alle Dateien wären neu – verdächtige trotzdem melden
    const files = await run("find", [".", "-type", "f", "-not", "-path", "./node_modules/*", "-not", "-path", "./.git/*"], dir, 15_000);
    const sensitive = files.out.split("\n").map((p) => p.replace(/^\.\//, "")).filter((p) => p && isSensitive(p)).slice(0, 50);
    return { isGit, branch: null, remote: null, remoteUrl: null, upstream: false, hasCommits: false, ahead: 0, behind: 0, changes: [], changesTotal: 0, sensitive, gh, suggestedName: name };
  }
  const [info, remote, upstream, head, st] = await Promise.all([
    gitInfo(dir),
    run("git", ["--no-optional-locks", "remote", "get-url", "origin"], dir),
    run("git", ["--no-optional-locks", "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], dir),
    run("git", ["--no-optional-locks", "rev-parse", "--verify", "HEAD"], dir),
    run("git", ["--no-optional-locks", "status", "--porcelain=v1", "-uall"], dir),
  ]);
  const lines = st.out.split("\n").filter(Boolean);
  const r = remote.ok ? stripCreds(remote.out.trim()) : null;
  return {
    isGit,
    branch: info?.branch ?? null,
    remote: r,
    remoteUrl: webUrl(r),
    upstream: upstream.ok,
    hasCommits: head.ok,
    ahead: info?.ahead ?? 0,
    behind: info?.behind ?? 0,
    changes: lines.slice(0, 200).map((l) => ({ status: l.slice(0, 2).trim() || "?", path: l.slice(3) })),
    changesTotal: lines.length,
    // bei Umbenennungen („R  alt -> neu“) beide Namen prüfen, sonst rutschte eine Umbenennung nach .env durch
    sensitive: lines
      .flatMap((l) => l.slice(3).split(" -> "))
      .map((p) => p.replace(/^"|"$/g, ""))
      .filter(isSensitive)
      .slice(0, 50),
    gh,
    suggestedName: name,
  };
}

export async function publish(dir: string, name: string, req: PublishRequest): Promise<PublishResult> {
  const log: string[] = [];
  const step = async (label: string, cmd: string, args: string[], timeout?: number) => {
    log.push(`$ ${[cmd, ...args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a))].join(" ")}`);
    const r = await run(cmd, args, dir, timeout);
    const text = (r.out + (r.err ? `\n${r.err}` : "")).trim();
    if (text) log.push(text);
    if (!r.ok) throw new PublishError(t("{schritt} fehlgeschlagen.", { schritt: label }), log);
    return r;
  };
  try {
    let s = await gitStatus(dir, name);
    if (!s.isGit) {
      if (!req.message) throw new PublishError(t("Für ein neues git-Repo braucht es eine Commit-Nachricht."), log);
      await step("git init", "git", ["init", "-q", "-b", "main"]);
      s = await gitStatus(dir, name);
    }
    if (req.message && (s.changesTotal > 0 || !s.hasCommits)) {
      if (s.sensitive.length && !req.allowSensitive)
        throw new PublishError(
          t("Verdächtige Dateien (Schlüssel/Zugangsdaten?): {dateien}. Bitte in .gitignore eintragen oder ausdrücklich freigeben.", { dateien: s.sensitive.join(", ") }),
          log,
        );
      await step(t("Vormerken"), "git", ["add", "-A"]);
      await step("Commit", "git", ["commit", "-q", "-m", req.message]);
    } else if (!s.hasCommits) {
      throw new PublishError(t("Es gibt noch keinen Commit. Bitte eine Commit-Nachricht angeben."), log);
    }

    if (!s.remote) {
      if (!req.create) throw new PublishError(t("Das Projekt hat noch kein GitHub-Repo (Remote origin)."), log);
      if (!s.gh.available) throw new PublishError(t("Die GitHub-CLI (gh) ist für den Benutzer deck nicht angemeldet: im Terminal „gh auth login“."), log);
      const repoName = req.create.name;
      await step(
        t("Repo anlegen"),
        "gh",
        ["repo", "create", repoName, req.create.visibility === "public" ? "--public" : "--private", "--source", ".", "--remote", "origin", "--push"],
        120_000,
      );
    } else if (s.upstream) {
      await step("Push", "git", ["push"], 120_000);
    } else {
      await step("Push", "git", ["push", "-u", "origin", "HEAD"], 120_000);
    }
    const after = await gitStatus(dir, name);
    return { ok: true, log: log.join("\n"), remoteUrl: after.remoteUrl };
  } catch (err) {
    if (err instanceof PublishError) return { ok: false, error: err.message, log: err.log.join("\n"), remoteUrl: null };
    throw err;
  }
}

class PublishError extends Error {
  readonly log: string[];
  constructor(msg: string, log: string[]) {
    super(msg);
    this.log = log;
  }
}
