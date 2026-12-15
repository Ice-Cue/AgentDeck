// „Fehler melden“: öffnet die GitHub-Seite für ein neues Issue, vorausgefüllt mit Titel, Beschreibung und
// technischen Angaben (Issue-Formulare .github/ISSUE_TEMPLATE/fehler.yml und idee.yml, Felder per Adresse).
// AgentDeck selbst lädt nichts hoch und braucht keinen GitHub-Zugang: Abgeschickt wird auf GitHub, dort
// sieht man genau, was öffentlich wird. Bilder und Videos zieht man auf der GitHub-Seite selbst hinein.
import { Bug, ExternalLink } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { t } from "../../../shared/src/i18n.ts";
import { getState, useSetting } from "../state/store.ts";
import { recentErrors } from "./errorLog.ts";
import { useUpdateStatus } from "./Updates.tsx";

const REPO_RE = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const DEFAULT_REPO = "Ice-Cue/AgentDeck";
const URL_MAX = 7500; // GitHub nimmt lange Adressen nicht immer an

let open = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export function openBugReport(): void {
  open = true;
  emit();
}

export function BugReportHost() {
  const isOpen = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
  );
  return isOpen ? <BugReportDialog /> : null;
}

// Eigene Adresse und IP-Adressen aus Fehlertexten entfernen (die Meldung kann öffentlich sein)
export function scrubError(line: string, host: string): string {
  let s = line;
  if (host) s = s.split(host).join("<host>");
  return s
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, "<ip>")
    .replace(/\b[0-9a-f]{1,4}(?::[0-9a-f]{0,4}){3,7}\b/gi, "<ip>")
    .replace(/\/home\/[^\s/]+/g, "/home/<user>");
}

// Adresse der GitHub-Seite; zu lang: technische Angaben von hinten kürzen
export function issueUrl(repo: string, kind: "bug" | "idee", title: string, text: string, ctx: string, variante = ""): string {
  // Mit Issue-Formular (fehler.yml/idee.yml im Repo) füllt GitHub die Felder beschreibung und technik.
  // Fehlt das Formular (anderes Repo, ältere Stände), nimmt GitHub stattdessen body: deshalb beides.
  const build = (c: string, body = text.trim()) => {
    const q = new URLSearchParams({ template: kind === "idee" ? "idee.yml" : "fehler.yml", title });
    if (body) q.set("beschreibung", body);
    if (c) q.set("technik", c);
    // Auswahlfeld „Installation“ im Formular fehler.yml (Wert muss genau einer Option entsprechen)
    if (variante && kind === "bug") q.set("variante", variante);
    const plain = [body, c ? `<details><summary>Technische Angaben / Technical details</summary>\n\n\`\`\`\n${c.replace(/```/g, "ˋˋˋ")}\n\`\`\`\n\n</details>` : ""]
      .filter(Boolean)
      .join("\n\n");
    if (plain) q.set("body", plain);
    return `https://github.com/${repo}/issues/new?${q.toString()}`;
  };
  let url = build(ctx);
  for (let cut = ctx.length - 500; url.length > URL_MAX && cut > 0; cut -= 500) url = build(`${ctx.slice(0, cut)}\n… (gekürzt)`);
  if (url.length > URL_MAX) url = build("");
  // sehr lange Beschreibung (z. B. viele Umlaute): von hinten kürzen, den Rest ergänzt man auf GitHub
  for (let cut = text.trim().length - 250; url.length > URL_MAX && cut > 0; cut -= 250) url = build("", `${text.trim().slice(0, cut)} …`);
  return url;
}

function BugReportDialog() {
  const update = useUpdateStatus();
  const repoSetting = useSetting<string>("bugs.repo");
  const repo = REPO_RE.test(String(repoSetting ?? "").trim()) ? String(repoSetting).trim() : DEFAULT_REPO;
  const [kind, setKind] = useState<"bug" | "idee">("bug");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [withContext, setWithContext] = useState(true);
  const [withErrors, setWithErrors] = useState(true);

  const close = () => {
    open = false;
    emit();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const context = (): string => {
    const lines: string[] = [];
    if (withContext) {
      const sys = getState().system;
      lines.push(
        `AgentDeck: ${sys?.version ?? "?"}${sys?.revision ? ` (${sys.revision})` : ""}${update?.deployedBranch ? `, branch ${update.deployedBranch}` : ""}${update ? `, ${update.mode === "docker" ? "Docker" : "VM"}` : ""}`,
        `Browser: ${navigator.userAgent}`,
        `Screen: ${screen.width}×${screen.height}, window ${innerWidth}×${innerHeight}, pixel ratio ${devicePixelRatio}, touch: ${navigator.maxTouchPoints > 0 ? "yes" : "no"}`,
        `Language: ${navigator.language}`,
      );
    }
    if (withErrors) {
      const errs = recentErrors().map((l) => scrubError(l, location.host));
      lines.push(errs.length ? `Recent browser errors:\n${errs.join("\n")}` : "Recent browser errors: none");
    }
    return lines.join("\n");
  };

  const send = () => {
    const variante = update?.mode === "docker" ? "Docker" : update ? "VM (install.sh)" : "";
    window.open(issueUrl(repo, kind, title.trim(), text, context(), variante), "_blank", "noopener,noreferrer");
    close();
  };

  return (
    <div className="overlay" onMouseDown={close}>
      <div className="dialog card wide stack bug-report" role="dialog" aria-label={t("Fehler melden")} onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="row">
          <Bug size={18} /> <span className="grow">{t("Fehler melden")}</span>
        </h2>
        <div className="row">
          <label className="row">
            <input type="radio" checked={kind === "bug"} onChange={() => setKind("bug")} /> {t("Fehler")}
          </label>
          <label className="row">
            <input type="radio" checked={kind === "idee"} onChange={() => setKind("idee")} /> {t("Idee / Wunsch")}
          </label>
        </div>
        <label className="stack">
          <span>{t("Titel")}</span>
          <input value={title} maxLength={200} autoFocus onChange={(e) => setTitle(e.target.value)} placeholder={t("Kurz: was ist passiert?")} />
        </label>
        <label className="stack">
          <span>{t("Beschreibung")}</span>
          <textarea
            rows={6}
            value={text}
            maxLength={5000}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("Was hast du gemacht, was ist passiert, was hättest du erwartet?")}
          />
        </label>
        <details>
          <summary className="small">{t("Technische Angaben (werden ins Formular übernommen)")}</summary>
          <label className="row small">
            <input type="checkbox" checked={withContext} onChange={(e) => setWithContext(e.target.checked)} /> {t("Version, Browser, Gerät")}
          </label>
          <label className="row small">
            <input type="checkbox" checked={withErrors} onChange={(e) => setWithErrors(e.target.checked)} /> {t("Letzte Fehler im Browser")}
          </label>
          <pre className="publish-log">{context() || t("(nichts)")}</pre>
        </details>
        <p className="muted small">
          {t(
            "Es öffnet sich die GitHub-Seite von {repo} in einem neuen Tab (Anmeldung bei GitHub nötig). Dort kannst du alles prüfen, Bilder oder Videos hineinziehen und absenden. Achtung: Meldungen in einem öffentlichen Repo sind für alle sichtbar.",
            { repo },
          )}
        </p>
        <div className="row end">
          <button type="button" className="ghost" onClick={close}>
            {t("Abbrechen")}
          </button>
          <button type="button" disabled={!title.trim()} onClick={send}>
            <ExternalLink size={14} /> {t("Auf GitHub öffnen")}
          </button>
        </div>
      </div>
    </div>
  );
}
