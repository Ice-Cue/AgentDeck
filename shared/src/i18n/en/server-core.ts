// Englische Texte: Bereich „server-core“. Schlüssel = deutscher Text genau wie im Code (siehe shared/src/i18n.ts).
export const serverCore: Record<string, string> = {
  // gpu/inputs.ts
  "Ungültiger Pfad „{pfad}“.": "Invalid path “{pfad}”.",
  "Datei „{pfad}“ gibt es im Projekt nicht.": "File “{pfad}” does not exist in the project.",
  "„{pfad}“ zeigt aus dem Projekt hinaus.": "“{pfad}” points outside the project.",
  "„{pfad}“ ist keine Datei.": "“{pfad}” is not a file.",
  "Eingabe nach Freigabe geändert: {grund}": "Input changed after approval: {grund}",
  // gpu/plan.ts
  "Bitte ein Einzelbild (frame) oder eine Animation (animation bzw. frameStart/frameEnd) angeben.":
    "Please specify a single frame (frame) or an animation (animation or frameStart/frameEnd).",
  "Entweder ein Einzelbild oder eine Animation, nicht beides.": "Either a single frame or an animation, not both.",
  "frameEnd liegt vor frameStart.": "frameEnd is before frameStart.",
  "Die Szene muss eine .blend-Datei sein.": "The scene must be a .blend file.",
  "Das Skript muss eine .py-Datei sein.": "The script must be a .py file.",
  "Der Workflow ist kein gültiges JSON.": "The workflow is not valid JSON.",
  "Der Workflow muss ein JSON-Objekt sein.": "The workflow must be a JSON object.",
  "Das ist ein Workflow im Format der Oberfläche. Bitte in ComfyUI im API-Format exportieren (Workflow → Export (API)).":
    "This is a workflow in UI format. Please export it from ComfyUI in API format (Workflow → Export (API)).",
  "Der Workflow enthält keine Knoten.": "The workflow contains no nodes.",
  "Knoten „{knoten}“ hat kein class_type/inputs – ist das wirklich das API-Format?":
    "Node “{knoten}” has no class_type/inputs – is this really the API format?",
  "Mehrere Knoten heißen „{name}“; bitte die Knoten-ID nehmen.": "Several nodes are called “{name}”; please use the node ID.",
  "Knoten „{knoten}“ gibt es im Workflow nicht.": "Node “{knoten}” does not exist in the workflow.",
  "Knoten „{knoten}“ ({typ}) hat keinen Eingang „{eingang}“.": "Node “{knoten}” ({typ}) has no input “{eingang}”.",
  "„{eingang}“ ist mit einem anderen Knoten verbunden und lässt sich nicht überschreiben.":
    "“{eingang}” is connected to another node and cannot be overridden.",
  "Eingabebild ohne Verweis im Workflow: {bilder}. Im Workflow muss der Dateiname (z. B. im Knoten „Load Image“) oder per --set <Knoten>.image=<Datei> stehen.":
    "Input image not referenced in the workflow: {bilder}. The workflow must contain the file name (e.g. in the “Load Image” node) or set it via --set <node>.image=<file>.",
  "Vom Worker liegt noch keine Modellliste vor; ob die Modelle vorhanden sind, ist ungeprüft.":
    "The worker has not reported a model list yet; whether the models are available has not been checked.",
  "Modell „{modell}“ (Knoten {knoten}, {eingang}) fehlt in der zuletzt gemeldeten Liste.":
    "Model “{modell}” (node {knoten}, {eingang}) is missing from the last reported list.",
  "Knotentyp „{typ}“ (Knoten {knoten}) ist in ComfyUI nicht bekannt.": "Node type “{typ}” (node {knoten}) is not known to ComfyUI.",
  // gpu/queue.ts
  "Auftrag nicht gefunden.": "Job not found.",
  "Der Auftrag wartet nicht (mehr) auf Freigabe.": "The job is not (or no longer) waiting for approval.",
  "In der Oberfläche abgebrochen.": "Cancelled in the interface.",
  "Der Auftrag ist schon beendet.": "The job has already finished.",
  "Abbruch angefordert.": "Cancellation requested.",
  "Nur freigegebene, noch nicht gestartete Aufträge lassen sich umsortieren.": "Only approved jobs that have not started yet can be reordered.",
  "Nur beendete Aufträge lassen sich entfernen.": "Only finished jobs can be removed.",
  "Der Auftrag läuft nicht.": "The job is not running.",
  "Der Auftrag gehört einem anderen Worker.": "The job belongs to another worker.",
  "… gekürzt": "… truncated",
  "Die Exportdatei enthält mehr als 100 Geräte.": "The export file contains more than 100 devices.",
  "Die Exportdatei enthält ein Gerät doppelt.": "The export file contains a device twice.",
  "Abo mit ungültigen Schlüsseln.": "Subscription with invalid keys.",
  "Nur eigene Aufträge lassen sich abbrechen.": "Only your own jobs can be cancelled.",
  "Der Workflow wurde nach der Freigabe geändert.": "The workflow was changed after approval.",
  "Der Worker hat sich seit über {min} Minuten nicht gemeldet (PC aus oder Token widerrufen).": "The worker has not reported for more than {min} minutes (PC off or token revoked).",
  "In der Oberfläche abgebrochen (Worker nicht erreichbar).": "Cancelled in the interface (worker not reachable).",
  "Das Token des Workers wurde widerrufen.": "The worker's token was revoked.",
  "Der Worker kennt den Auftrag nicht mehr (Neustart oder Absturz).": "The worker no longer knows the job (restart or crash).",
  "Token nicht gefunden oder schon widerrufen.": "Token not found or already revoked.",
  "Nur widerrufene Token lassen sich löschen.": "Only revoked tokens can be deleted.",
  // projects/history.ts
  "erster Commit": "first commit",
  "erste KI-Sitzung": "first AI session",
  "AgentDeck-Zeiterfassung": "AgentDeck time tracking",
  "Ordner angelegt": "folder created",
  // projects/publish.ts
  "{schritt} fehlgeschlagen.": "{schritt} failed.",
  "Für ein neues git-Repo braucht es eine Commit-Nachricht.": "A new git repo needs a commit message.",
  "Verdächtige Dateien (Schlüssel/Zugangsdaten?): {dateien}. Bitte in .gitignore eintragen oder ausdrücklich freigeben.":
    "Suspicious files (keys/credentials?): {dateien}. Please add them to .gitignore or allow them explicitly.",
  Vormerken: "Staging",
  "Es gibt noch keinen Commit. Bitte eine Commit-Nachricht angeben.": "There is no commit yet. Please enter a commit message.",
  "Das Projekt hat noch kein GitHub-Repo (Remote origin).": "The project has no GitHub repo yet (remote origin).",
  "Die GitHub-CLI (gh) ist für den Benutzer deck nicht angemeldet: im Terminal „gh auth login“.":
    "The GitHub CLI (gh) is not signed in for the user deck: run “gh auth login” in the terminal.",
  "Repo anlegen": "Create repo",
  // projects/stats.ts
  Konfiguration: "Configuration",
  // projects/store.ts
  "Ungültiger Archiv-Ordner „{ordner}“ (Einstellung projects.archiveFolder).": "Invalid archive folder “{ordner}” (setting projects.archiveFolder).",
  "Ungültiger Projektname.": "Invalid project name.",
  "Projekt „{name}“ gibt es nicht.": "Project “{name}” does not exist.",
  "„{name}“ ist kein Ordner.": "“{name}” is not a folder.",
  "{datei} hat ein ungültiges Format und wird ignoriert.": "{datei} has an invalid format and is ignored.",
  "{datei} ist kein gültiges JSON und wird ignoriert.": "{datei} is not valid JSON and is ignored.",
  "Vorlage „{vorlage}“ gibt es nicht.": "Template “{vorlage}” does not exist.",
  "Es gibt schon einen Ordner „{name}“.": "A folder “{name}” already exists.",
  "Dieser Name ist für das Archiv reserviert.": "This name is reserved for the archive.",
  "Im Archiv gibt es schon „{name}“. Bitte einen anderen Namen wählen oder das Projekt zurückholen.":
    "“{name}” already exists in the archive. Please choose another name or restore the project.",
  "Ungültiger Pfad in der Vorlage: {pfad}": "Invalid path in the template: {pfad}",
  "git init fehlgeschlagen: {fehler}": "git init failed: {fehler}",
  "Erster Commit fehlgeschlagen (git-Identität gesetzt?): {fehler}": "First commit failed (git identity set?): {fehler}",
  "In „{projekt}“ läuft noch eine Sitzung. Bitte zuerst beenden.": "A session is still running in “{projekt}”. Please end it first.",
  "In „{projekt}“ laufen noch {n} Sitzungen. Bitte zuerst beenden.": "{n} sessions are still running in “{projekt}”. Please end them first.",
  "Das Archiv selbst lässt sich nicht archivieren.": "The archive itself cannot be archived.",
  "Im Archiv gibt es schon „{name}“. Bitte dort zuerst umbenennen.": "“{name}” already exists in the archive. Please rename it there first.",
  "Im Projektordner gibt es schon „{name}“.": "“{name}” already exists in the projects folder.",
  "Nur Buchstaben, Ziffern, - und _ (höchstens 64 Zeichen, Anfang Buchstabe oder Ziffer).":
    "Only letters, digits, - and _ (at most 64 characters, starting with a letter or digit).",
  "Der Archiv-Ordner lässt sich so nicht umbenennen.": "The archive folder cannot be renamed this way.",
  "„{name}“ gibt es schon im Archiv.": "“{name}” already exists in the archive.",
  "{datei} konnte nicht ergänzt werden; die Statistik findet ältere KI-Verläufe evtl. nicht mehr.":
    "{datei} could not be updated; the statistics may no longer find older AI histories.",
  "{datei}: {schluessel} wird ignoriert (nur in der Oberfläche einstellbar).": "{datei}: {schluessel} is ignored (can only be set in the interface).",
  "{datei} ist beschädigt; bitte zuerst im Editor reparieren.": "{datei} is damaged; please repair it in the editor first.",
  "Eingegebene Einstellungen": "Entered settings",
  // terminals/manager.ts
  "Ordner {ordner} existiert nicht.": "Folder {ordner} does not exist.",
  "{ordner} ist kein Ordner.": "{ordner} is not a folder.",
  "Ordner {ordner} liegt außerhalb von {basis}.": "Folder {ordner} is outside {basis}.",
  "Der tmux-Dienst läuft nicht. Auf dem Server: systemctl --user -M deck@ start agentdeck-tmux":
    "The tmux service is not running. On the server: systemctl --user -M deck@ start agentdeck-tmux",
  "Ungültiger Variablenname {name}": "Invalid variable name {name}",
  "Sitzung konnte nicht gestartet werden: {fehler}": "Session could not be started: {fehler}",
  "KI-Sitzungen über restartAi neu starten.": "Restart AI sessions via restartAi.",
  "Laufende Sitzungen erst beenden.": "End running sessions first.",
  "Sitzung läuft nicht.": "Session is not running.",
  // auch in routes-ai.ts (gleiche Übersetzung)
  "Sitzung nicht gefunden.": "Session not found.",
  "Die Sitzung läuft noch.": "The session is still running.",
  // update.ts
  "Der Update-Helfer auf dem Docker-Host ist zu alt für Zweig und Version: im Ordner docker/ einmal ./update.sh und danach sudo ./host/install-host-helper.sh ausführen.":
    "The update helper on the Docker host is too old for branch and version: in the docker/ folder run ./update.sh once and then sudo ./host/install-host-helper.sh.",
  "Prüfung fehlgeschlagen.": "Check failed.",
  "Der Update-Helfer auf dem Docker-Host ist nicht eingerichtet (im Ordner docker/: sudo ./host/install-host-helper.sh).":
    "The update helper on the Docker host is not set up (in the docker/ folder: sudo ./host/install-host-helper.sh).",
  "Der Update-Helfer ist nicht installiert (install.sh erneut ausführen).": "The update helper is not installed (run install.sh again).",
  "Ein Update läuft bereits.": "An update is already running.",
  "Ungültiger Zweig.": "Invalid branch.",
  "Version {version} lässt sich hier nicht einspielen (nicht auf GitHub oder älter als {mindest}).":
    "Version {version} cannot be installed here (not on GitHub or older than {mindest}).",
  "Es liegt keine neue, signierte Version vor.": "No new signed version is available.",
  // wiki/vault-git.ts
  "Die Änderung enthält einen privaten Schlüssel und wird nicht angezeigt.": "The change contains a private key and is not shown.",
  "Für diese Sitzung gibt es keinen Startzustand.": "There is no starting state for this session.",
  "Leer": "Blank",
  "Nur README, .gitignore und .gitattributes.": "Only README, .gitignore and .gitattributes.",
  "Statische Webseite": "Static website",
  "public/ mit index.html, style.css und main.js, ohne Build-Schritt.": "public/ with index.html, style.css and main.js, no build step.",
  "package.json (ESM) mit src/index.js und einem Test über node --test.": "package.json (ESM) with src/index.js and a test via node --test.",
  "Paket-Ordner, Test mit unittest, .venv wird ignoriert.": "Package folder, test with unittest, .venv is ignored.",
  "WordPress-Plugin": "WordPress plugin",
  "Plugin-Ordner mit Hauptdatei und readme.txt (Autor aus der git-Einstellung).": "Plugin folder with main file and readme.txt (author from the git settings).",
  "Blender-Projekt": "Blender project",
  "Ordner für .blend-Dateien, Skripte und Renderings; Renderings und Sicherungsdateien werden ignoriert.": "Folders for .blend files, scripts and renders; renders and backup files are ignored.",
  "ComfyUI-Projekt": "ComfyUI project",
  "Ordner für Workflows (JSON), Eingabebilder und Ergebnisse; Ergebnisse werden ignoriert.": "Folders for workflows (JSON), input images and results; results are ignored.",
  "GitHub nicht erreichbar: {fehler}": "GitHub not reachable: {fehler}",
  "Die MAC-Adresse des PCs ist unbekannt. Trage sie unter Einstellungen → GPU-Aufträge ein oder starte den Worker einmal in aktueller Version.": "The PC's MAC address is unknown. Enter it under Settings → GPU jobs or start the current version of the worker once.",
  "Das Startsignal ließ sich nicht senden: {fehler}": "Could not send the wake signal: {fehler}",
  "Das Herunterfahren ist schon angefordert.": "The shutdown has already been requested.",
  "Es ist kein Herunterfahren angefordert.": "No shutdown has been requested.",
  "Der PC läuft noch: Das Herunterfahren wurde am PC abgebrochen oder von einem Programm verhindert.": "The PC is still running: the shutdown was cancelled on the PC or prevented by a program.",
};
