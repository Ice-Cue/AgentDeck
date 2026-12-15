// pi-Erweiterung von AgentDeck (in jedem pi-Profil unter extensions/ verknüpft):
// - Umschalt+Tab schaltet den Plan-Modus ein und aus, wie bei Claude Code. Die Denkstufe, die bei pi
//   sonst auf Umschalt+Tab liegt, legt AgentDeck in keybindings.json des Profils auf Alt+T.
//   Braucht die Erweiterung plan-mode (liefert /plan), die AgentDeck ebenfalls verknüpft.
// - Benachrichtigungen: meldet AgentDeck „fertig“ (agent_settled) und „wartet“ (Auswahl/Rückfrage in pi),
//   über server/src/cli/notify.ts (nur in AgentDeck-Sitzungen, sonst ohne Wirkung).
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const notifyScript = fileURLToPath(new URL("../../../../server/src/cli/notify.ts", import.meta.url));

function notify(kind, text) {
  if (!process.env.AGENTDECK_SESSION) return;
  try {
    const child = spawn(process.execPath, [notifyScript, "pi"], { stdio: ["pipe", "ignore", "ignore"], detached: true });
    child.on("error", () => {});
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify({ kind, text: String(text ?? "").slice(0, 2000) }));
    child.unref();
  } catch {
    // Benachrichtigung darf pi nie stören
  }
}

// Text der letzten Antwort aus den Nachrichten eines Laufs
function lastText(messages) {
  for (const m of [...(messages ?? [])].reverse()) {
    if (m?.role !== "assistant") continue;
    const c = m.content;
    const text = typeof c === "string" ? c : Array.isArray(c) ? c.filter((x) => x?.type === "text").map((x) => x.text).join(" ") : "";
    if (text.trim()) return text;
  }
  return "";
}

export default function (pi) {
  pi.registerShortcut("shift+tab", {
    description: "Plan-Modus ein/aus (AgentDeck)",
    handler: async () => {
      pi.sendUserMessage("/plan", { expandPromptTemplates: true });
    },
  });

  let last = "";
  pi.on("agent_end", async (event) => {
    last = lastText(event?.messages) || last;
  });
  pi.on("agent_settled", async (event) => {
    if (event?.aborted) return;
    notify("done", last);
    last = "";
  });
  pi.on("ui_prompt_start", async (event) => {
    notify("waiting", event?.title || "wartet auf deine Auswahl");
  });
}
