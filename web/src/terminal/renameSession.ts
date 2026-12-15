// Sitzung umbenennen (Reiter, Sitzungen-Panel). Bei Claude-Sitzungen benennt der Server auch in Claude um (/rename),
// wenn die Einstellung an ist: bei leerer Eingabe per /rename, sonst direkt im Sitzungsverlauf von Claude.
import { api } from "../api.ts";
import { toast } from "../state/store.ts";
import { t } from "../../../shared/src/i18n.ts";

export async function renameSession(id: string, name: string): Promise<void> {
  const res = await api.renameTerminal(id, name);
  if (res.program === "live" || res.program === "gespeichert") toast(t("Auch in Claude umbenannt: „{name}“", { name }), "ok");
  else if (res.program === "nicht-gefunden") toast(t("Name nur in AgentDeck geändert: Die Claude-Sitzung dazu wurde nicht gefunden."), "warn");
}
