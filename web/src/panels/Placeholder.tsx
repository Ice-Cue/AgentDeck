import { t } from "../../../shared/src/i18n.ts";
import type { PanelMeta } from "../../../shared/src/panels.ts";
import { iconFor } from "../ui/icons.ts";

export function Placeholder({ meta }: { meta: PanelMeta }) {
  const Icon = iconFor(meta.icon);
  return (
    <div className="placeholder">
      <Icon size={36} strokeWidth={1.5} />
      <h3>{t(meta.title)}</h3>
      <p className="muted">{meta.phase ? t("Kommt in Phase {phase}.", { phase: meta.phase }) : t("Noch nicht umgesetzt.")}</p>
    </div>
  );
}
