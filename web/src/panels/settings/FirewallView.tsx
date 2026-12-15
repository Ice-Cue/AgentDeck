// Einstellungen → Firewall: Zustand der automatischen Port-Freigabe und erkannte Server.
// Die Einstellungen selbst (firewall.*) stehen darüber im aus dem Schema erzeugten Formular.
import { ExternalLink, RefreshCw, Square } from "lucide-react";
import { useState } from "react";
import type { FirewallListener } from "../../../../shared/src/firewall.ts";
import { fmtTime, t } from "../../../../shared/src/i18n.ts";
import { killServer, STATE_LABEL, useDevServers } from "../../firewall/useDevServers.tsx";
import { rich } from "../../ui/rich.tsx";

export function FirewallView() {
  const { info, error, reload: load } = useDevServers(4000);
  const [killing, setKilling] = useState<number | null>(null);

  const kill = async (l: FirewallListener) => {
    setKilling(l.port);
    await killServer(l);
    setKilling(null);
    void load();
  };

  if (error && !info) return <p className="warn small">{t("Zustand nicht abrufbar: {fehler}", { fehler: error })}</p>;
  if (!info) return <p className="muted">{t("Lade …")}</p>;

  const host = info.addresses?.[0] ?? t("<VM-IP>");
  const helper = info.helper;
  let status: { text: string; cls: string };
  if (!info.installed) status = { text: t("Nicht eingerichtet: Firewall und Helfer fehlen (install.sh --with-firewall)."), cls: "warn" };
  else if (!helper) status = { text: t("Warte auf den Helfer (agentdeck-firewall-ports.path) …"), cls: "muted" };
  else if (!helper.active) status = { text: t("Firewall der VM ist nicht aktiv – alle Ports sind ohnehin erreichbar. {meldung}", { meldung: helper.message }), cls: "warn" };
  else if (!helper.ok) status = { text: helper.message || t("Der Helfer meldet einen Fehler."), cls: "warn" };
  else status = { text: helper.ports.length
        ? t("Aktiv. Offen für LAN und WireGuard: {ports}", { ports: helper.ports.join(", ") })
        : t("Aktiv. Zurzeit ist kein zusätzlicher Port offen."), cls: "ok" };

  return (
    <div className="stack firewall-view">
      <div className="row">
        <h3 className="grow">{t("Zustand")}</h3>
        <button className="ghost" onClick={() => void load()} title={t("Neu laden")}>
          <RefreshCw size={14} />
        </button>
      </div>
      <p className={`small ${status.cls}`}>{status.text}</p>
      {helper && helper.time > 0 && <p className="muted small">{t("Letzte Rückmeldung des Helfers: {zeit}", { zeit: fmtTime(helper.time) })}</p>}

      <h4>{t("Server von AgentDeck")}</h4>
      {info.listeners.length === 0 ? (
        <p className="muted small">
          {rich(t("Kein Server im Bereich {von}–{bis}. Startet ein Terminal oder eine KI-Sitzung einen (z. B. {beispiel1} oder {beispiel2}), erscheint er hier und der Port wird geöffnet.", { von: info.range[0], bis: info.range[1] }), {
            beispiel1: <code>npm run dev -- --host</code>,
            beispiel2: <code>python3 -m http.server 8000</code>,
          })}
        </p>
      ) : (
        <table className="table">
          <tbody>
            {info.listeners.map((l) => {
              const st = STATE_LABEL[l.state];
              return (
                <tr key={l.port}>
                  <td className="narrow">
                    <code>{l.port}</code>
                  </td>
                  <td>
                    <div>
                      {l.command || "?"}
                      <span className={`badge ${st.cls}`}>{st.text}</span>
                    </div>
                    <div className="muted small">
                      {l.cwd && <>{l.cwd} · </>}
                      {t("lauscht auf {adressen}", { adressen: l.addresses.join(", ") })}
                    </div>
                    {st.hint && <div className="muted small">{st.hint}</div>}
                  </td>
                  <td className="actions">
                    {l.state === "offen" && (
                      <a className="link-btn" href={`http://${host}:${l.port}/`} target="_blank" rel="noopener noreferrer" title={t("Im Browser öffnen")}>
                        <ExternalLink size={14} /> {host}:{l.port}
                      </a>
                    )}
                    {l.state !== "eigener-dienst" && l.pid !== null && (
                      <button className="ghost danger" disabled={killing === l.port} onClick={() => void kill(l)} title={t("Server beenden")}>
                        <Square size={14} /> {killing === l.port ? t("Beende …") : t("Beenden")}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {info.alwaysOpen.length > 0 && (
        <p className="muted small">
          {t("Immer offen:")} <code>{info.alwaysOpen.join(", ")}</code>
        </p>
      )}
      <p className="muted small">
        {t("Geöffnet wird nur für LAN und WireGuard, nie ins Internet. Liegt vor der VM eine weitere Firewall (Proxmox), muss sie den Bereich {von}–{bis} aus LAN und WireGuard einmalig durchlassen. SSH, SMB und der Port von AgentDeck ({port}) werden nie automatisch geöffnet.", {
          von: info.range[0],
          bis: info.range[1],
          port: info.ownPort,
        })}
      </p>
    </div>
  );
}
