// „Eigene Arbeitskopie“ in den Dialogen Neue KI-Sitzung, Abzweigen und Übergeben (git worktree je Sitzung).
import { useEffect, useState } from "react";
import type { WorktreeOption } from "../../../shared/src/api.ts";
import type { FolderInfo } from "../../../shared/src/projects.ts";
import { t, tn } from "../../../shared/src/i18n.ts";
import { api } from "../api.ts";

export interface WorktreeState {
  info: FolderInfo | null;
  on: boolean;
  name: string;
  carry: boolean;
  setOn: (v: boolean) => void;
  setName: (v: string) => void;
  setCarry: (v: boolean) => void;
  // für die Anfrage; undefined = ohne Arbeitskopie
  option: WorktreeOption | undefined;
}

// preferOn: ohne eigene Wahl eingeschaltet (Abzweigen), sonst gilt die Einstellung ai.worktreeDefault
export function useWorktree(cwd: string, opts: { preferOn?: boolean; carry?: boolean } = {}): WorktreeState {
  const [info, setInfo] = useState<{ cwd: string; info: FolderInfo } | null>(null);
  const [choice, setChoice] = useState<boolean | null>(null);
  const [name, setName] = useState("");
  const [carry, setCarry] = useState(opts.carry ?? false);
  useEffect(() => {
    if (!cwd) return;
    let alive = true;
    // Ordner wird getippt: kurz warten
    const timer = window.setTimeout(() => {
      api.folderInfo(cwd).then(
        (r) => alive && setInfo({ cwd, info: r }),
        () => alive && setInfo(null),
      );
    }, 200);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [cwd]);
  const cur = info?.cwd === cwd ? info.info : null;
  const on = !!cur?.canCopy && (choice ?? (opts.preferOn || (cur.copyByDefault && !cur.copy)));
  return {
    info: cur,
    on,
    name,
    carry,
    setOn: setChoice,
    setName,
    setCarry,
    option: on ? { ...(name.trim() ? { name: name.trim() } : {}), ...(carry && cur?.changes ? { carry: true } : {}) } : undefined,
  };
}

export function WorktreeField({ s }: { s: WorktreeState }) {
  if (!s.info?.canCopy) return null;
  const n = s.info.changes;
  return (
    <>
      <label className="switch">
        <input type="checkbox" checked={s.on} onChange={(e) => s.setOn(e.target.checked)} />
        <span>{t("Eigene Arbeitskopie (eigener Ordner und Branch)")}</span>
      </label>
      {s.on && (
        <>
          <label>
            {t("Name der Arbeitskopie (optional)")}
            <input value={s.name} onChange={(e) => s.setName(e.target.value)} maxLength={40} placeholder={t("z. B. neue-suche")} />
          </label>
          {n > 0 && (
            <label className="switch">
              <input type="checkbox" checked={s.carry} onChange={(e) => s.setCarry(e.target.checked)} />
              <span>{tn(n, "Nicht eingecheckte Änderung mitnehmen (1 Datei)", "Nicht eingecheckte Änderungen mitnehmen ({n} Dateien)")}</span>
            </label>
          )}
          <p className="muted tiny">
            {t("Die Sitzung stört andere im selben Projekt nicht. Das Ergebnis übernimmst du später unter „Arbeitskopien“. Pakete wie node_modules sind in der Kopie nicht dabei.")}
          </p>
        </>
      )}
    </>
  );
}
