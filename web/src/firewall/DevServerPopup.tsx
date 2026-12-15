// Popup unten rechts, solange ein Test-Server läuft: Port, Programm, Zustand, Link, Beenden.
// Abschaltbar (firewall.serverPopup). „Schließen“ blendet es aus, bis ein weiterer Server startet.
import { ExternalLink, Server, Square, X } from "lucide-react";
import { useState } from "react";
import { useSetting } from "../state/store.ts";
import { killServer, STATE_LABEL, useDevServers } from "./useDevServers.tsx";
import { t, tn } from "../../../shared/src/i18n.ts";

const base = (path: string) => path.split("/").filter(Boolean).pop() ?? path;

export function DevServerPopupHost() {
  const enabled = useSetting<boolean>("firewall.serverPopup");
  const { info, reload } = useDevServers(enabled ? 5000 : null);
  // beim Schließen gesehene Ports; ein neuer Port zeigt das Popup wieder
  const [dismissed, setDismissed] = useState<Set<number>>(new Set());
  const [killing, setKilling] = useState<number | null>(null);

  if (!enabled || !info) return null;
  const servers = info.listeners.filter((l) => l.state !== "eigener-dienst" && l.state !== "ausserhalb" && l.state !== "ausgenommen");
  if (servers.length === 0 || servers.every((l) => dismissed.has(l.port))) return null;
  const host = info.addresses?.[0] ?? location.hostname;

  return (
    <div className="devserver-popup card" role="status" aria-label={t("Laufende Server")}>
      <div className="row">
        <Server size={16} />
        <strong className="grow">{tn(servers.length, "Server läuft", "{n} Server laufen")}</strong>
        <button className="icon-btn" title={t("Ausblenden (bis ein weiterer Server startet)")} onClick={() => setDismissed(new Set(servers.map((l) => l.port)))}>
          <X size={15} />
        </button>
      </div>
      {servers.map((l) => {
        const st = STATE_LABEL[l.state];
        // ohne Firewall in der VM ist ein Server auf allen Adressen direkt erreichbar
        const reachable = l.state === "offen" || (!info.installed && l.reachable);
        return (
          <div key={l.port} className="devserver-row">
            <div className="row">
              <code>{l.port}</code>
              <span className="grow ellipsis small" title={`${l.command}\n${l.cwd}`}>
                {l.command.split(" ")[0] || "?"}
                {l.cwd && <span className="muted"> · {base(l.cwd)}</span>}
              </span>
              <span className={`badge ${st.cls}`} title={st.hint}>
                {st.text}
              </span>
            </div>
            <div className="row devserver-actions">
              {reachable && (
                <a className="link-btn small" href={`http://${host}:${l.port}/`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={13} /> {host}:{l.port}
                </a>
              )}
              {l.state === "nur-lokal" && <span className="muted tiny grow">{t("mit --host 0.0.0.0 starten")}</span>}
              <span className="grow" />
              {l.pid !== null && (
                <button
                  className="ghost danger small"
                  disabled={killing === l.port}
                  onClick={async () => {
                    setKilling(l.port);
                    await killServer(l);
                    setKilling(null);
                    void reload();
                  }}
                >
                  <Square size={13} /> {killing === l.port ? t("Beende …") : t("Beenden")}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
