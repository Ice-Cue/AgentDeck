// Teile der Oberfläche erst bei Bedarf laden (eigene Datei im Build statt alles in der Startdatei).
// Nach dem Start lädt prefetchParts() sie im Leerlauf vor: Bereiche öffnen dann ohne Wartezeit, und eine offene
// Seite hat nach einem Update schon alles, was es unter dem alten Dateinamen nicht mehr gibt.
import { Component, type ComponentType, type FunctionComponent, lazy, type ReactNode, Suspense } from "react";
import { RefreshCw } from "lucide-react";
import { t } from "../../../shared/src/i18n.ts";

const loaders: (() => Promise<unknown>)[] = [];

// Fehlt die Datei (Update eingespielt, Seite noch alt) oder die Verbindung, hilft Neuladen; der Rest läuft weiter
class PartBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="pad stack" role="alert">
        <p className="muted">{t("Dieser Teil ließ sich nicht laden. Vielleicht wurde AgentDeck gerade aktualisiert oder die Verbindung war weg.")}</p>
        <div>
          <button onClick={() => window.location.reload()}>
            <RefreshCw size={14} /> {t("Neu laden")}
          </button>
        </div>
      </div>
    );
  }
}

export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>): FunctionComponent<P> {
  let pending: Promise<{ default: ComponentType<P> }> | null = null;
  const once = () =>
    (pending ??= load()
      // kurzer Aussetzer (Handy, VPN): einmal wiederholen
      .catch(() => new Promise((r) => setTimeout(r, 1000)).then(load))
      .then((c) => ({ default: c }))
      .catch((err: unknown) => {
        pending = null;
        throw err;
      }));
  loaders.push(once);
  const Part = lazy(once) as unknown as ComponentType<P>;
  return function LazyPart(props: P) {
    return (
      <PartBoundary>
        <Suspense fallback={<p className="muted pad">{t("Lade …")}</p>}>
          <Part {...props} />
        </Suspense>
      </PartBoundary>
    );
  };
}

let prefetched = false;
// Einmal nach dem Start: nacheinander, damit Terminals und Eingaben Vorrang behalten
export function prefetchParts(): void {
  if (prefetched) return;
  prefetched = true;
  const idle = () => new Promise<void>((r) => ("requestIdleCallback" in window ? window.requestIdleCallback(() => r(), { timeout: 3000 }) : setTimeout(r, 300)));
  setTimeout(() => {
    void (async () => {
      for (const load of loaders) {
        await idle();
        await load().catch(() => {});
      }
    })();
  }, 2500);
}
