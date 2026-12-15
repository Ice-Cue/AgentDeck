// Alle englischen Texte. Jeder Bereich hat seine eigene Datei (damit parallele Arbeit nicht kollidiert).
// Neue Datei = hier importieren und unten eintragen.
import { common } from "./common.ts";
import { webSettings } from "./web-settings.ts";
import { webAiTerminal } from "./web-ai-terminal.ts";
import { webFilesEditor } from "./web-files-editor.ts";
import { webProjectsWiki } from "./web-projects-wiki.ts";
import { webUi } from "./web-ui.ts";
import { settings } from "./settings.ts";
import { serverRoutes } from "./server-routes.ts";
import { serverCore } from "./server-core.ts";
import { serverAi } from "./server-ai.ts";

export const EN: Readonly<Record<string, string>> = Object.assign(
  Object.create(null) as Record<string, string>,
  common,
  webSettings,
  webAiTerminal,
  webFilesEditor,
  webProjectsWiki,
  webUi,
  settings,
  serverRoutes,
  serverCore,
  serverAi,
);
