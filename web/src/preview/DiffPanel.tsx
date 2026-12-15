// Panel "diff": Änderungen einer Datei gegenüber git (HEAD) oder ein Textvergleich
// (z. B. eigene Fassung gegen die Fassung auf der Platte bei einem Speicherkonflikt).
import { createTwoFilesPatch } from "diff";
import type { IDockviewPanelProps } from "dockview-react";
import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { t } from "../../../shared/src/i18n.ts";
import { baseName, type FileRef, filesApi, refKey } from "../files/fileApi.ts";
import { useWatchParent } from "../files/hooks.ts";
import { diffText } from "../files/open.ts";
import { wikiApi } from "../wiki/wikiApi.ts";

type Params = { mode?: "git" | "text" | "wiki"; ref?: FileRef; textId?: string; session?: string; commit?: string; path?: string };

export function DiffPanel({ api: panel, params }: IDockviewPanelProps<Params>) {
  const [diff, setDiff] = useState<string | null>(null);
  const [info, setInfo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ref = params.mode === "git" ? (params.ref ?? null) : null;

  const load = useCallback(async () => {
    setError(null);
    if (params.mode === "text" && params.textId) {
      const td = diffText(params.textId);
      if (!td) {
        setDiff(null);
        setInfo(t("Der Vergleich ist nach dem Neuladen der Seite nicht mehr verfügbar."));
        return;
      }
      panel.setTitle(t("Änderungen · {name}", { name: td.title }));
      setDiff(createTwoFilesPatch(td.leftLabel, td.rightLabel, td.left, td.right, "", "", { context: 3 }));
      setInfo(`${td.leftLabel} ↔ ${td.rightLabel}`);
      return;
    }
    if (params.mode === "wiki" && params.path) {
      panel.setTitle(t("Änderungen · {name}", { name: baseName(params.path) }));
      try {
        const r = await wikiApi.diff({ path: params.path, ...(params.commit ? { commit: params.commit } : { session: params.session ?? "" }) });
        setDiff(r.diff);
        setInfo(params.commit ? t("Wiki · Commit {commit} · {pfad}", { commit: params.commit.slice(0, 7), pfad: params.path }) : t("Wiki · seit Start der KI-Sitzung · {pfad}", { pfad: params.path }));
      } catch (err) {
        setError((err as Error).message);
      }
      return;
    }
    if (ref) {
      panel.setTitle(t("Änderungen · {name}", { name: baseName(ref.path) || ref.root }));
      try {
        const r = await filesApi.gitdiff(ref);
        if (!r.repo) {
          setDiff("");
          setInfo(t("Liegt in keinem git-Projekt."));
        } else {
          setDiff(r.diff);
          setInfo(r.untracked ? t("Neue Datei (noch nicht in git) · {repo}", { repo: r.repo }) : t("gegenüber dem letzten Commit · {repo}", { repo: r.repo }));
        }
      } catch (err) {
        setError((err as Error).message);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.mode, params.textId, params.session, params.commit, params.path, ref ? refKey(ref) : "", panel]);

  useEffect(() => {
    void load();
  }, [load]);
  useWatchParent(ref, () => void load());

  return (
    <div className="preview">
      <div className="preview-bar">
        <span className="ellipsis grow small">{info}</span>
        {(params.mode === "git" || (params.mode === "wiki" && !params.commit)) && (
          <button className="icon-btn" title={t("Neu laden")} onClick={() => void load()}>
            <RefreshCw size={15} />
          </button>
        )}
      </div>
      <div className="preview-body">
        {error && <p className="error pad">{error}</p>}
        {diff === "" && !error && <p className="muted pad">{t("Keine Änderungen.")}</p>}
        {diff && <UnifiedDiff text={diff} />}
      </div>
    </div>
  );
}

export function UnifiedDiff({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="code-view diff-view">
      {lines.map((l, i) => {
        const cls = l.startsWith("+++") || l.startsWith("---") || l.startsWith("diff ") || l.startsWith("index ") || l.startsWith("===")
          ? "diff-meta"
          : l.startsWith("@@")
            ? "diff-hunk"
            : l.startsWith("+")
              ? "diff-add"
              : l.startsWith("-")
                ? "diff-del"
                : "";
        return (
          <div key={i} className={`code-line ${cls}`}>
            <span className="code-text">{l || "​"}</span>
          </div>
        );
      })}
    </div>
  );
}
