// Englische Texte: Bereich „settings“. Schlüssel = deutscher Text genau wie im Code (siehe shared/src/i18n.ts).
// Enthält: Einstellungs-Schema (shared/src/settings.ts), Laufzeit-Meldungen aus shared/src/*.ts und
// deutsche Konstanten-Listen aus shared/src, die erst bei der Anzeige mit t(…) übersetzt werden
// (PANELS in panels.ts, GPU_STATUS_LABEL/GPU_KIND_LABEL in gpu.ts, AUTOMODE_SNIPPETS[].label in automode.ts).
export const settings: Record<string, string> = {
  // ── Einstellungs-Schema: Gruppen ──
  "Darstellung & Layout": "Appearance & layout",
  "Dateien, Editor & Vorschau": "Files, editor & preview",
  "Projekte & Wiki": "Projects & wiki",
  "System, Updates & Firewall": "System, updates & firewall",
  "Konto, Geräte & Sicherung": "Account, devices & backup",
  "Basic oder Expert": "Basic or Expert",
  "„Basic“ zeigt nur die wichtigsten Einstellungen, Bereiche und Einträge der Bereichsleiste. „Expert“ zeigt alles. Gilt je Gerät.": "“Basic” shows only the most important settings, panels and activity bar entries. “Expert” shows everything. Applies per device.",
  // Untermenüs der mitgelieferten Bereichsleiste (shared/defaults/ui.json)
  "Arbeiten": "Work",
  "Layouts": "Layouts",
  "Darstellung": "Appearance",
  "Layout": "Layout",
  "Terminal": "Terminal",
  "KI-Sitzungen": "AI sessions",
  "Dateien & Explorer": "Files & explorer",
  "Editor & Vorschau": "Editor & preview",
  "Projekte": "Projects",
  "Wiki": "Wiki",
  "GPU-Aufträge": "GPU jobs",
  "Benachrichtigungen": "Notifications",
  "Firewall": "Firewall",
  "System & Updates": "System & updates",
  "Tastenkürzel": "Keyboard shortcuts",
  "Konto & Geräte": "Account & devices",
  "Sichern & JSON": "Backup & JSON",

  // ── Zwischenüberschriften ──
  "Sprache": "Language",
  "Farben und Theme": "Colors and theme",
  "Bereichsleiste": "Activity bar",
  "Editor und Vorschau": "Editor and preview",
  "Handy": "Phone",
  "Verhalten": "Behavior",
  "Bedienung": "Controls",
  "Shell und tmux": "Shell and tmux",
  "Sitzungen": "Sessions",
  "Gedächtnis und Regeln": "Memory and rules",
  "Anhänge (Bilder, PDFs, Archive)": "Attachments (images, PDFs, archives)",
  "Explorer": "Explorer",
  "Papierkorb": "Trash",
  "Windows-Laufwerksbuchstaben": "Windows drive letters",
  "Vorschau": "Preview",
  "Editor": "Editor",
  "Anmeldung": "Sign-in",

  // ── Einheiten ──
  "px": "px",
  "ms": "ms",
  "Zeilen": "lines",
  "s": "s",
  "%": "%",
  "MB": "MB",
  "Tage": "days",
  "Einträge": "entries",
  "h": "h",

  // ── Häufige Optionen ──
  "Deutsch": "Deutsch",
  "English": "English",
  "Dunkel": "Dark",
  "Hell": "Light",
  "System": "System",
  "Links": "Left",
  "Rechts": "Right",
  "Oben": "Top",
  "Unten": "Bottom",
  "Nur Symbole": "Icons only",
  "Symbol und Text": "Icon and text",
  "Automatisch (Gerätetyp)": "Automatic (device type)",
  "Immer": "Always",
  "Nie": "Never",
  "Automatisch": "Automatic",
  "Aus": "Off",
  "Nachfragen": "Ask",
  "In der Handy-Ansicht": "In phone view",

  // ── Darstellung ──
  "Sprache der Oberfläche. Global gesetzt gilt sie auch für Meldungen des Servers ohne Gerät (z. B. Benachrichtigungen). Nach dem Wechsel lädt die Seite neu.":
    "Language of the interface. Set globally, it also applies to server messages without a device (e.g. notifications). The page reloads after switching.",
  "Hell- oder Dunkelmodus": "Light or dark mode",
  "„System“ folgt der Einstellung des Betriebssystems und wechselt automatisch mit.":
    "“System” follows the operating system setting and switches automatically.",
  "Theme im Dunkelmodus": "Theme in dark mode",
  "Farben, Schriften und Abstände im Dunkelmodus. Eigene Themes unter „Darstellung“.":
    "Colors, fonts and spacing in dark mode. Custom themes under “Appearance”.",
  "Theme im Hellmodus": "Theme in light mode",
  "Farben, Schriften und Abstände im Hellmodus.": "Colors, fonts and spacing in light mode.",
  "Position der Bereichsleiste": "Activity bar position",
  "Wo die Leiste mit den Bereichen und Layouts sitzt.": "Where the bar with areas and layouts sits.",
  "Beschriftung der Bereichsleiste": "Activity bar labels",
  "Nur Symbole oder Symbol mit Text.": "Icons only or icon with text.",
  "Zusätzlicher Abstand oben (iPhone)": "Extra top spacing (iPhone)",
  "Pixel zwischen Statusleiste und Kopfzeile. Hilft, wenn iOS seinen Unschärfe-Effekt noch über die Kopfzeile legt.":
    "Pixels between the status bar and the header. Helps when iOS still lays its blur effect over the header.",
  "Handy-Ansicht": "Phone view",
  "Ein Panel im Vollbild mit Navigation unten (die ersten 5 Einträge der Bereichsleiste und „Mehr“). „Automatisch“: bei Geräten vom Typ Handy.":
    "One panel in full screen with navigation at the bottom (the first 5 activity bar entries and “More”). “Automatic”: on devices of type phone.",
  "Vorschau folgt Editor": "Preview follows editor",
  "Die Vorschau zeigt automatisch die Datei, die im Editor aktiv ist.":
    "The preview automatically shows the file that is active in the editor.",
  "Explorer folgt aktiver Datei": "Explorer follows active file",
  "Der Explorer klappt den Ordner der aktiven Datei auf und markiert sie.":
    "The explorer expands the folder of the active file and highlights it.",

  // ── Layout ──
  "Letztes Layout wiederherstellen": "Restore last layout",
  "Beim Öffnen den zuletzt benutzten Zustand dieses Geräts laden statt der Standardvorlage.":
    "On opening, load the last used state of this device instead of the default template.",
  "Layout-Knopf in der Kopfzeile": "Layout button in the header",
  "Diese Vorlage wendet der Layout-Knopf oben rechts mit einem Klick an; ein Rechtsklick öffnet die Auswahl aller Vorlagen. Festlegen geht auch dort über die Stecknadel. Ohne Vorlage öffnet der Klick die Auswahl.":
    "The layout button at the top right applies this template with one click; a right-click opens the list of all templates. You can also set it there with the pin. Without a template, a click opens the list.",
  "Auswahl öffnen": "Open the list",
  "Layout sperren": "Lock layout",
  "Benachrichtigungen stummschalten": "Mute notifications",
  "Schaltet alle Meldungen „fertig“ und „wartet“ vorübergehend ab (Popup und Push auf allen Geräten), ohne die Hooks auszutragen. Schalter auch oben rechts neben dem Schloss (Glocke).":
    "Temporarily turns off all “done” and “waiting” notifications (popup and push on all devices) without removing the hooks. Also switchable at the top right next to the lock (bell).",
  "Bereiche behalten ihre Größe und lassen sich nicht schließen, einklappen oder lösen. Tabs darin lassen sich weiter öffnen und schließen. Schalter auch oben rechts neben der Suche (Schloss).":
    "Areas keep their size and cannot be closed, collapsed or detached. Tabs inside them can still be opened and closed. Also switchable at the top right next to search (lock).",
  "Verzögerung beim Speichern des Layouts": "Layout save delay",
  "Wartezeit nach einer Änderung, bevor das Layout gespeichert wird.":
    "Waiting time after a change before the layout is saved.",

  // ── Terminal ──
  "Schrift": "Font",
  "Schriftliste für Terminals, z. B. \"JetBrains Mono\", monospace. Leer = Schrift aus dem Theme.":
    "Font list for terminals, e.g. \"JetBrains Mono\", monospace. Empty = font from the theme.",
  "Schriftgröße": "Font size",
  "0 = Größe aus dem Theme. Gilt nur für dieses Gerät, z. B. am Handy kleiner als am PC.":
    "0 = size from the theme. Applies only to this device, e.g. smaller on the phone than on the PC.",
  "Zeilenhöhe": "Line height",
  "0 = Zeilenhöhe aus dem Theme, sonst 1 bis 2 (z. B. 1.2). Unter 1 geht im Terminal nicht; für kleinere Schrift am Handy die Schriftgröße verringern.":
    "0 = line height from the theme, otherwise 1 to 2 (e.g. 1.2). Below 1 is not possible in the terminal; for smaller text on the phone, reduce the font size.",
  "Cursorform": "Cursor shape",
  "Form des Cursors im Terminal.": "Shape of the cursor in the terminal.",
  "Block": "Block",
  "Unterstrich": "Underline",
  "Strich": "Bar",
  "Cursor blinkt": "Cursor blinks",
  "Scrollback im Browser": "Scrollback in the browser",
  "Zeilen, die das Terminal-Panel selbst puffert. Den Verlauf der Sitzung hält tmux (siehe „Verlauf in tmux“).":
    "Lines the terminal panel buffers itself. The session history is kept by tmux (see “History in tmux”).",
  "Kopieren bei Markierung": "Copy on select",
  "Markierter Text wird sofort in die Zwischenablage kopiert.": "Selected text is copied to the clipboard immediately.",
  "Strg+V fügt ein": "Ctrl+V pastes",
  "Aus: Strg+V geht an das Programm im Terminal (dann Strg+Umschalt+V zum Einfügen).":
    "Off: Ctrl+V goes to the program in the terminal (then Ctrl+Shift+V to paste).",
  "Belegung der Zusatz-Tastenleiste": "Extra keys layout",
  "Reihenfolge der Tasten (Beschriftung je Zeile); mit „-“ davor ausgeblendet. Leer = Standard. Bequemer unter „Leisten bearbeiten“ (weiter unten) per Ziehen.":
    "Order of the keys (one label per line); hidden with a leading “-”. Empty = default. Easier under “Edit bars” (further down) by dragging.",
  "Leeres Terminal verbindet sich selbst": "Empty terminal connects by itself",
  "Ein neu geöffnetes, leeres Terminal-Panel hängt sich an die zuletzt auf diesem Gerät benutzte Sitzung, wenn sie noch läuft. Nach „Trennen“ bleibt die Auswahl stehen.":
    "A newly opened, empty terminal panel attaches to the session last used on this device if it is still running. After “Detach” the selection stays.",
  "Zusatz-Tastenleiste": "Extra keys",
  "Leiste mit Esc, Tab, Umschalt+Tab, Strg+C, Pfeilen, Enter und Bild unter dem Terminal. „Automatisch“ zeigt sie auf Handys und Touch-Geräten.":
    "Bar with Esc, Tab, Shift+Tab, Ctrl+C, arrows, Enter and image below the terminal. “Automatic” shows it on phones and touch devices.",
  "Längste Wartezeit beim Neuverbinden": "Longest wait when reconnecting",
  "Nach einem Verbindungsabbruch wird mit wachsendem Abstand bis zu dieser Zeit neu verbunden.":
    "After a connection loss, reconnecting happens at growing intervals up to this time.",
  "Shell": "Shell",
  "Shell für „Neue Shell“. Sie wird als Login-Shell gestartet.": "Shell for “New shell”. It is started as a login shell.",
  "Startordner": "Start folder",
  "Ordner für neue Shells. Leer = Projektordner.": "Folder for new shells. Empty = project folder.",
  "Verlauf in tmux": "History in tmux",
  "Zeilen, die jede Terminal-Sitzung auf dem Server aufbewahrt. Gilt für neue Fenster/Sitzungen.":
    "Lines each terminal session keeps on the server. Applies to new windows/sessions.",
  "Umbenennen auch in Claude": "Also rename in Claude",
  "Benennst du eine Claude-Sitzung um (Rechtsklick auf den Reiter oder unter Sitzungen), bekommt auch die Unterhaltung in Claude den Namen (erscheint in /resume). Ist Claudes Eingabezeile leer, per /rename (dann auch sofort in Claudes Anzeige), sonst direkt im Sitzungsverlauf.":
    "When you rename a Claude session (right-click on the tab or under Sessions), the conversation in Claude gets the name too (shows up in /resume). If Claude's input line is empty, via /rename (then also immediately in Claude's display), otherwise directly in the session history.",
  "Ziel für Fehlermeldungen (GitHub-Repo)": "Target for bug reports (GitHub repo)",
  "Wohin „Fehler melden“ führt, als besitzer/repo. AgentDeck öffnet dort die GitHub-Seite für ein neues Issue, vorausgefüllt; abgeschickt wird auf GitHub. Das Repo braucht die Issue-Formulare fehler.yml und idee.yml (wie im AgentDeck-Repo), sonst erscheint ein leeres Formular. Standard ist das AgentDeck-Repo selbst.":
    "Where “Report bug” leads, as owner/repo. AgentDeck opens the GitHub page for a new issue there, pre-filled; it is submitted on GitHub. The repo needs the issue forms fehler.yml and idee.yml (as in the AgentDeck repo), otherwise an empty form appears. Default is the AgentDeck repo itself.",
  "Maus in tmux": "Mouse in tmux",
  "An: Mausrad blättert im Verlauf der Sitzung. Text markieren dann mit gedrückter Umschalttaste.":
    "On: the mouse wheel scrolls through the session history. Select text then while holding Shift.",
  "Markierfarbe": "Selection color",
  "Hintergrund der Markierung beim Markieren mit der Maus. Gilt für alle Geräte und sofort auch in laufenden Sitzungen.":
    "Background of the selection when selecting with the mouse. Applies to all devices and immediately in running sessions too.",
  "Schriftfarbe in der Markierung": "Text color in the selection",
  "Textfarbe innerhalb der Markierung. Auf einen guten Kontrast zur Markierfarbe achten.":
    "Text color inside the selection. Make sure it contrasts well with the selection color.",

  // ── KI-Sitzungen ──
  "Warnung bei offenen git-Änderungen": "Warn about uncommitted git changes",
  "Vor einer KI-Sitzung in einem git-Projekt anzeigen, wenn es nicht eingecheckte Änderungen gibt (es wird nichts automatisch committet).":
    "Before an AI session in a git project, show whether there are uncommitted changes (nothing is committed automatically).",
  "Lieblings-KI für den Schnellstart": "Favorite AI for quick start",
  "Dieses Profil startet der Blitz-Knopf rechts in der Tab-Leiste sofort, ohne Dialog, im Standard-Ordner des Profils bzw. im Startordner für KI-Sitzungen. Ein Rechtsklick auf den Knopf wechselt das Profil. Ohne Auswahl fragt der Knopf beim ersten Klick.":
    "The lightning button on the right of the tab bar starts this profile right away, without a dialog, in the profile's default folder or the start folder for AI sessions. Right-click the button to change the profile. If nothing is selected, the button asks on the first click.",
  "Nicht gewählt": "Not selected",
  "Startordner für KI-Sitzungen": "Start folder for AI sessions",
  "Wo neue KI-Sitzungen standardmäßig starten. Ein Standard-Ordner im Profil hat Vorrang; im Dialog lässt sich der Ordner jederzeit ändern.":
    "Where new AI sessions start by default. A default folder in the profile takes precedence; the folder can be changed in the dialog at any time.",
  "Wiki (Obsidian-Vault)": "Wiki (Obsidian vault)",
  "Projektordner": "Project folder",
  "Update-Kanal von Claude Code": "Claude Code update channel",
  "„stable“ ist rund eine Woche alt und lässt Versionen mit großen Fehlern aus; „latest“ bringt jede Version sofort.":
    "“stable” is about a week old and skips versions with major bugs; “latest” brings every version immediately.",
  "stable": "stable",
  "latest": "latest",
  "Gemeinsames Gedächtnis aller KI-Werkzeuge": "Shared memory for all AI tools",
  "Alle Profile und Werkzeuge (Claude Code, Codex, pi, Antigravity) teilen ein Gedächtnis. Claude Code bekommt den Ordner als autoMemoryDirectory, die anderen lesen laut gemeinsamen Regeln MEMORY.md und dürfen dort schreiben. Aus = jedes Werkzeug behält sein eigenes Gedächtnis.":
    "All profiles and tools (Claude Code, Codex, pi, Antigravity) share one memory. Claude Code gets the folder as autoMemoryDirectory; the others read MEMORY.md according to the shared rules and may write there. Off = each tool keeps its own memory.",
  "Ordner des gemeinsamen Gedächtnisses": "Shared memory folder",
  "Leer = <Vault>/.claude-gedaechtnis (liegt so im Wiki und wird mitgesichert). Wird beim Start einer Sitzung angelegt, samt MEMORY.md.":
    "Empty = <Vault>/.claude-gedaechtnis (so it lives in the wiki and is backed up with it). Created when a session starts, including MEMORY.md.",
  "Gemeinsamer Sitzungsverlauf aller Profile eines Anbieters (Claude, Codex, Antigravity)":
    "Shared session history for all profiles of a provider (Claude, Codex, Antigravity)",
  "Alle Profile (Konten) eines Anbieters legen ihre Gespräche in einem gemeinsamen Ordner ab (<Profil-Stammordner>/claude-sitzungen, codex-sitzungen bzw. antigravity-sitzungen). So zeigt /resume in jedem Profil alle Sitzungen, und ein Gespräch lässt sich mit einem anderen Konto fortsetzen (Voraussetzung für den automatischen Profilwechsel). Eingerichtet wird das beim nächsten Start einer Sitzung, sobald im Profil keine Sitzung mehr läuft. Vorhandene Verläufe werden übernommen, der alte Ordner bleibt als projects.vor-teilung-<Datum> (Claude) bzw. sessions.vor-teilung-<Datum> (Codex) liegen. Aus = neue Profile behalten ihren eigenen Verlauf; bereits verknüpfte bleiben verknüpft.":
    "All profiles (accounts) of a provider store their conversations in a shared folder (<profile root folder>/claude-sitzungen, codex-sitzungen or antigravity-sitzungen). That way /resume shows all sessions in every profile, and a conversation can be continued with another account (required for automatic profile switching). It is set up the next time a session starts, as soon as no session is running in the profile. Existing histories are taken over; the old folder remains as projects.vor-teilung-<date> (Claude) or sessions.vor-teilung-<date> (Codex). Off = new profiles keep their own history; already linked ones stay linked.",
  "Gespräche anderer Claude-Konten ohne Rückfrage übernehmen": "Take over conversations of other Claude accounts without asking",
  "Setzt ein Claude-Profil ein Gespräch fort, das mit einem anderen Konto begonnen wurde (Profilwechsel, /resume im gemeinsamen Verlauf), fragt Claude Code sonst „This session belongs to another account“. An = das Gespräch geht ohne diese Frage mit dem Konto des Profils weiter, wie bei „Copy to … and continue“ (Sitzungs-ID und Verlauf bleiben gleich). Gilt ab dem nächsten Start einer Sitzung.":
    "When a Claude profile continues a conversation that was started with another account (profile switch, /resume in the shared history), Claude Code otherwise asks “This session belongs to another account”. On = the conversation continues with the profile's account without that question, like “Copy to … and continue” (session ID and history stay the same). Applies from the next session start.",
  "Projektregeln für alle Werkzeuge (CLAUDE.md / AGENTS.md / GEMINI.md)": "Project rules for all tools (CLAUDE.md / AGENTS.md / GEMINI.md)",
  "Startet eine KI-Sitzung in Wiki oder Projekt und fehlt dort die Anweisungsdatei des Werkzeugs, findet es trotzdem die vorhandene: Codex liest CLAUDE.md über einen Eintrag in seiner config.toml, pi liest CLAUDE.md von sich aus. Für die übrigen (z. B. Antigravity) legt AgentDeck eine kleine Datei mit einem Verweis an (bei Claude Code als Import @AGENTS.md); sie landet in git-Projekten nicht in Commits. Keine Verknüpfungen, damit Windows die Dateien über die Samba-Freigabe normal kopieren kann.":
    "If an AI session starts in the wiki or a project and the tool's instructions file is missing, the tool still finds the existing one: Codex reads CLAUDE.md through an entry in its config.toml, pi reads CLAUDE.md on its own. For the others (e.g. Antigravity) AgentDeck creates a small file pointing to it (for Claude Code as the import @AGENTS.md); in git projects it does not end up in commits. No symlinks, so Windows can copy the files normally over the Samba share.",
  "Benachrichtigen, wenn eine KI fertig ist oder wartet": "Notify when an AI is done or waiting",
  "Claude Code, Codex und pi melden sich über Hooks, die AgentDeck in die Profile einträgt (beim nächsten Start einer Sitzung). Antigravity erkennt AgentDeck an der Stille im Terminal. Die Meldung erscheint als Popup in AgentDeck und als Push auf Geräten, auf denen Push eingerichtet ist und AgentDeck gerade nicht offen ist. Wer die Sitzung gerade vor sich hat und dort tippt, bekommt keine Meldung.":
    "Claude Code, Codex and pi report via hooks that AgentDeck adds to the profiles (the next time a session starts). AgentDeck detects Antigravity by silence in the terminal. The notification appears as a popup in AgentDeck and as a push notification on devices where push is set up and AgentDeck is not currently open. Whoever has the session in front of them and is typing there gets no notification.",
  "Bei „fertig“": "On “done”",
  "Meldung, wenn die KI eine Antwort abgeschlossen hat.": "Notify when the AI has finished a reply.",
  "Bei „wartet auf dich“": "On “waiting for you”",
  "Meldung, wenn die KI eine Freigabe, Auswahl oder Antwort von dir braucht.":
    "Notify when the AI needs an approval, choice or answer from you.",
  "Stille-Erkennung (Antigravity)": "Silence detection (Antigravity)",
  "Antigravity hat keinen Hook: AgentDeck meldet „wartet“, wenn die Sitzung nach deiner letzten Eingabe noch gearbeitet hat und dann so lange still ist.":
    "Antigravity has no hook: AgentDeck reports “waiting” when the session kept working after your last input and then stays silent for this long.",
  "Popup in AgentDeck (dieses Gerät)": "Popup in AgentDeck (this device)",
  "Meldung unten rechts mit Knopf „Zur Sitzung“. Ist die Seite im Hintergrund und kein Push eingerichtet, zeigt der Browser eine Systemmeldung (nach Erlaubnis).":
    "Notification at the bottom right with a “Go to session” button. If the page is in the background and push is not set up, the browser shows a system notification (after permission).",
  "Kontingente von Claude erfassen (Statuszeile)": "Track Claude quotas (status line)",
  "Claude Code meldet seine Kontingente (5 Stunden, 7 Tage) nur an die Statuszeile. AgentDeck trägt dafür in den Claude-Profilen ein eigenes Statuszeilen-Skript ein, das die Werte für das Panel „Kontingente“ merkt und die bisherige Statuszeile des Profils unverändert weiter anzeigt. Aus = die bisherige Statuszeile wird beim nächsten Sitzungsstart wiederhergestellt.":
    "Claude Code reports its quotas (5 hours, 7 days) only to the status line. For this, AgentDeck adds its own status line script to the Claude profiles, which records the values for the “Quotas” panel and keeps showing the profile's previous status line unchanged. Off = the previous status line is restored the next time a session starts.",
  "Profil wechseln, wenn ein Kontingent knapp wird": "Switch profile when a quota runs low",
  "pi: Rückfrage vor Befehlen und Dateiänderungen": "pi: ask before commands and file changes",
  "pi fragt von sich aus nie nach, bevor es Befehle ausführt oder Dateien ändert, auch nicht bei ssh zu anderen Servern. AgentDeck legt dafür in jedes pi-Profil die Erweiterung „agentdeck-freigabe“: Lesen und reine Lesebefehle (ls, cat, git status …) bleiben frei, alles andere zeigt eine Auswahl mit „Ja“, „Ja, für diese Sitzung“ und „Nein“. In der Sitzung lässt sich der Modus mit /freigabe umschalten. Gilt ab dem nächsten Start einer pi-Sitzung.":
    "On its own, pi never asks before running commands or changing files, not even for ssh to other servers. AgentDeck therefore adds the extension “agentdeck-freigabe” to every pi profile: reading and pure read commands (ls, cat, git status …) stay free, everything else shows a choice of “Yes”, “Yes, for this session” and “No”. Inside a session, /freigabe switches the mode. Applies from the next start of a pi session.",
  "Befehle und Dateiänderungen fragen": "Ask for commands and file changes",
  "Dateiänderungen frei, Befehle fragen": "File changes allowed, ask for commands",
  "Aus (pi fragt nie)": "Off (pi never asks)",
  "Hat das Konto einer laufenden Sitzung ein Kontingent fast verbraucht (5 Stunden, Woche oder Monat), setzt AgentDeck das Gespräch mit einem anderen Profil desselben Anbieters fort, dessen Kontingente noch frei sind (z. B. claude1 → claude2). Der Verlauf bleibt vollständig erhalten. Gewechselt wird nur, wenn die KI gerade fertig ist und seitdem nichts eingegeben wurde, nie mitten in einer Antwort. Geht für Claude, Codex und Antigravity (jedes Antigravity-Profil hat sein eigenes Google-Konto); pi hat kein Abo-Kontingent. Voraussetzung: gemeinsamer Sitzungsverlauf (KI-Sitzungen → Gedächtnis und Regeln); die nötigen Hooks trägt AgentDeck beim nächsten Sitzungsstart ein. „Nachfragen“ zeigt in der Sitzung eine Leiste mit Knopf. Hinweis: Die Anbieter erlauben nur die übliche Nutzung durch eine Person. Weitere Konten zu nutzen, um Kontingentgrenzen zu umgehen, kann gegen ihre Nutzungsbedingungen verstoßen und zur Sperre der Konten führen. Nur mit eigenen Konten und auf eigene Verantwortung.":
    "If the account of a running session has almost used up a quota (5 hours, week or month), AgentDeck continues the conversation with another profile of the same provider that still has quota left (e.g. claude1 → claude2). The history is fully preserved. It only switches when the AI has just finished and nothing has been typed since, never in the middle of a reply. Works for Claude, Codex and Antigravity (each Antigravity profile has its own Google account); pi has no subscription quota. Requirement: shared session history (AI sessions → Memory and rules); AgentDeck adds the necessary hooks the next time a session starts. “Ask” shows a bar with a button in the session. Note: the providers only allow ordinary use by one person. Using further accounts to get around quota limits may violate their terms of use and can get the accounts suspended. Only with your own accounts and at your own risk.",
  "Schwelle für kurze Fenster (5 Stunden, Tag)": "Threshold for short windows (5 hours, day)",
  "Ab diesem Verbrauch eines kurzen Kontingentfensters wird das Profil gewechselt.":
    "The profile is switched once this much of a short quota window is used.",
  "Schwelle für lange Fenster (Woche, Monat)": "Threshold for long windows (week, month)",
  "Ab diesem Verbrauch eines Wochen- oder Monatskontingents wird das Profil gewechselt. Das Konto bleibt dann bis zum Zurücksetzen dieses Fensters außen vor.":
    "The profile is switched once this much of a weekly or monthly quota is used. The account is then left out until this window resets.",
  "Wiki-Erinnerung nach Commits (Claude Code)": "Wiki reminder after commits (Claude Code)",
  "Trägt in Claude-Profilen einen Stop-Hook ein (Skript .claude/scripts/wiki-reminder.mjs im Vault): Wurde in einer Projekt-Sitzung committet, die Wiki-Seite des Projekts seitdem aber nicht geändert, erinnert er Claude einmal je Commit-Stand daran, das Wiki nachzuziehen. Aus = Eintrag wird beim nächsten Start entfernt.":
    "Adds a stop hook to Claude profiles (script .claude/scripts/wiki-reminder.mjs in the vault): if something was committed in a project session but the project's wiki page has not changed since, it reminds Claude once per commit state to update the wiki. Off = the entry is removed on the next start.",
  "Ordner für Profil-Konfigurationen": "Folder for profile configurations",
  "Hier entstehen die Config-Ordner der Profile (je Anbieter und Profil). Leer = ~/.ai-profiles.":
    "The profiles' config folders are created here (per provider and profile). Empty = ~/.ai-profiles.",
  "Name des Anhang-Ordners": "Attachment folder name",
  "Versteckter Unterordner im Arbeitsordner der Sitzung, in dem eingefügte Bilder, PDFs und Archive landen.":
    "Hidden subfolder in the session's working folder where pasted images, PDFs and archives end up.",
  "Größtes Bild": "Largest image",
  "Größere Bilder werden abgelehnt.": "Larger images are rejected.",
  "Größte Datei (Archiv, PDF, sonstige)": "Largest file (archive, PDF, other)",
  "Archive (zip, rar, 7z, tar, gz, bz2, xz, zst, zim), PDF-Dokumente und sonstige Dateien, die man ins Terminal zieht oder per Büroklammer anhängt. Größere bitte über den Explorer hochladen.": "Archives (zip, rar, 7z, tar, gz, bz2, xz, zst, zim), PDF documents and other files that you drop into the terminal or attach with the paper clip. Please upload larger ones via the explorer.",
  "Bildinfos entfernen": "Remove image metadata",
  "Beim Hochladen Exif (u. a. Aufnahmeort/GPS, Gerät, Zeit), XMP, IPTC und Kommentare aus JPEG, PNG und WebP entfernen. Das Bild selbst bleibt unverändert, die Drehung bleibt erhalten; Prompt/Seed von ComfyUI in PNG bleiben.":
    "On upload, remove Exif (including location/GPS, device, time), XMP, IPTC and comments from JPEG, PNG and WebP. The image itself stays unchanged and the rotation is kept; ComfyUI prompt/seed in PNG are kept.",
  "Anhänge aufbewahren": "Keep attachments",
  "Ältere Anhänge löscht ein täglicher Timer. 0 = nie löschen.": "A daily timer deletes older attachments. 0 = never delete.",

  // ── Dateien & Explorer ──
  "Weitere Stammordner": "Additional root folders",
  "Zusätzliche Ordner im Explorer (absolute Pfade unter dem Home-Ordner des App-Benutzers). Wiki und Projektordner sind immer da.":
    "Additional folders in the explorer (absolute paths under the app user's home folder). Wiki and project folder are always there.",
  "Ausgeblendete Namen": "Hidden names",
  "Dateien und Ordner mit diesen Namen blendet der Explorer aus (Platzhalter * und ? erlaubt). Im Explorer lassen sie sich einblenden.":
    "Files and folders with these names are hidden by the explorer (wildcards * and ? allowed). They can be shown in the explorer.",
  "Ausgeblendete anzeigen": "Show hidden items",
  "Zeigt auch Einträge, die auf ein Ausblende-Muster passen (abgeschwächt).":
    "Also shows entries that match a hide pattern (dimmed).",
  "Größter Upload": "Largest upload",
  "Größere Dateien werden beim Hochladen abgelehnt.": "Larger files are rejected on upload.",
  "Live-Aktualisierung bis": "Live updates up to",
  "Ordner mit mehr Einträgen werden nicht überwacht (dann nur „Aktualisieren“).":
    "Folders with more entries are not watched (then only “Refresh”).",
  "Höchstens angezeigte Einträge pro Ordner": "Maximum entries shown per folder",
  "Sehr große Ordner werden abgeschnitten (mit Hinweis).": "Very large folders are truncated (with a notice).",
  "git-Stand aktualisieren alle": "Refresh git status every",
  "Branch und Änderungen der Projekte werden in diesem Abstand neu gelesen, solange der Explorer sichtbar ist. 0 = nur bei Änderungen.":
    "Branch and changes of the projects are re-read at this interval while the explorer is visible. 0 = only on changes.",
  "Windows-Laufwerk für das Wiki": "Windows drive for the wiki",
  "Für „Windows-Pfad kopieren“ und anklickbare Windows-Pfade im Terminal (Samba-Freigabe „wiki“).":
    "For “Copy Windows path” and clickable Windows paths in the terminal (Samba share “wiki”).",
  "Windows-Laufwerk für die Projekte": "Windows drive for the projects",
  "Für „Windows-Pfad kopieren“ und anklickbare Windows-Pfade im Terminal (Samba-Freigabe „projekte“).":
    "For “Copy Windows path” and clickable Windows paths in the terminal (Samba share “projekte”).",
  "Kontextmenü": "Context menu",
  "Einträge und Reihenfolge des Kontextmenüs im Explorer (Aktions-IDs, „-“ = Trennlinie). Unpassende Einträge werden je Datei automatisch ausgelassen.":
    "Entries and order of the explorer context menu (action IDs, “-” = separator). Entries that don't fit are left out automatically per file.",
  "Langdruck für das Kontextmenü": "Long press for the context menu",
  "Wie lange man am Handy auf einen Eintrag drücken muss.": "How long you have to press an entry on the phone.",
  "Suche: höchstens Treffer": "Search: maximum results",
  "Die Suche (rg) bricht nach so vielen Trefferzeilen ab; je Datei höchstens 50.":
    "The search (rg) stops after this many matching lines; at most 50 per file.",

  // ── Projekte ──
  "Nicht in die Gesamtstatistik": "Exclude from overall statistics",
  "Dieses Projekt zählt in der Statistik aller Projekte nicht mit (z. B. Tests, Kopien, fremde Projekte). Wird im Datenordner von AgentDeck gespeichert, nicht im Projekt.":
    "This project is not counted in the statistics of all projects (e.g. tests, copies, third-party projects). Stored in AgentDeck's data folder, not in the project.",
  "Archiv-Ordner": "Archive folder",
  "Unterordner im Projektordner, in den „Archivieren“ ein Projekt verschiebt. Gibt es schon einen Ordner mit anderer Groß-/Kleinschreibung (z. B. _Archiv), wird dieser benutzt.":
    "Subfolder in the project folder that “Archive” moves a project into. If a folder with different capitalization already exists (e.g. _Archiv), that one is used.",
  "Name der Regeldatei": "Rules file name",
  "Dateiname der optionalen Regeldatei für neue Projekte (Vorlage: shared/defaults/project-rules.md).":
    "File name of the optional rules file for new projects (template: shared/defaults/project-rules.md).",
  "CLAUDE.md (Claude Code)": "CLAUDE.md (Claude Code)",
  "AGENTS.md (Codex u. a.)": "AGENTS.md (Codex and others)",
  "Regeldatei standardmäßig anlegen": "Create rules file by default",
  "Im Dialog „Neues Projekt“ ist „Regeldatei anlegen“ vorausgewählt.":
    "In the “New project” dialog, “Create rules file” is preselected.",
  "Projektliste aktualisieren alle": "Refresh project list every",
  "Branch, Änderungen und letzte Änderung werden in diesem Abstand neu gelesen, solange das Panel sichtbar ist. 0 = nur von Hand.":
    "Branch, changes and last modification are re-read at this interval while the panel is visible. 0 = manually only.",

  // ── Editor & Vorschau ──
  "Größte Textdatei": "Largest text file",
  "Größere Dateien zeigen Vorschau und Editor nur mit Hinweis (auf Wunsch trotzdem öffnen).":
    "Preview and editor show larger files only with a notice (can still be opened on request).",
  "Größtes Bild in der Vorschau": "Largest image in the preview",
  "Tiefe eingebetteter Notizen": "Depth of embedded notes",
  "Wie tief ![[Notiz]]-Einbettungen ineinander aufgelöst werden.": "How deeply nested ![[note]] embeds are resolved.",
  "Skripte in HTML-Ansichten": "Scripts in HTML views",
  "HTML-Dateien laufen abgeschottet (eigene Herkunft, kein Zugriff auf AgentDeck oder die Anmeldung). Aus: nur Darstellung, keine Skripte.":
    "HTML files run isolated (own origin, no access to AgentDeck or the sign-in). Off: display only, no scripts.",
  "Farben für Code in der Vorschau": "Code colors in the preview",
  "„Automatisch“ folgt Hell/Dunkel.": "“Automatic” follows light/dark.",
  "GitHub dunkel": "GitHub dark",
  "GitHub hell": "GitHub light",
  "One Dark Pro": "One Dark Pro",
  "Nord": "Nord",
  "Zeilenumbruch": "Line wrap",
  "Lange Zeilen im Editor umbrechen. Für Markdown gilt „Zeilenumbruch in Markdown“.":
    "Wrap long lines in the editor. For Markdown, “Line wrap in Markdown” applies.",
  "Zeilenumbruch in Markdown": "Line wrap in Markdown",
  "Von außen geänderte Dateien neu laden": "Reload files changed externally",
  "Ohne eigene ungespeicherte Änderungen wird die Datei automatisch neu geladen, sonst erscheint ein Hinweis.":
    "Without unsaved changes of your own, the file is reloaded automatically; otherwise a notice appears.",
  "Markdown-Vorschau neben dem Editor": "Markdown preview next to the editor",
  "Startwert; im Editor jederzeit umschaltbar.": "Initial value; can be toggled in the editor at any time.",
  "Name des Papierkorbs": "Trash folder name",
  "Gelöschte Dateien landen in diesem Ordner im Stammordner (Unterordner mit Datum und Uhrzeit).":
    "Deleted files end up in this folder in the root folder (subfolder with date and time).",
  "Papierkorb aufbewahren": "Keep trash",
  "Ältere Einträge im Papierkorb löscht der tägliche Aufräum-Timer endgültig. 0 = nie automatisch löschen.":
    "The daily cleanup timer permanently deletes older trash entries. 0 = never delete automatically.",

  // ── Wiki ──
  "Leeres Wiki aus der Vorlage anlegen": "Create empty wiki from template",
  "Nur bei einer Neuinstallation: Ist der Vault-Ordner beim ersten Start leer, legt AgentDeck einmalig ein fertiges Wiki an (Schema CLAUDE.md, index.md, log.md, Todo.md, sessions.md, Ordner, Hooks, gemeinsames Gedächtnis, git). Updates legen im Wiki nie etwas an, ein vorhandenes Wiki wird nie verändert.":
    "Only on a fresh installation: if the vault folder is empty on first start, AgentDeck creates a ready-made wiki once (schema CLAUDE.md, index.md, log.md, Todo.md, sessions.md, folders, hooks, shared memory, git). Updates never create anything in the wiki, and an existing wiki is never changed.",
  "Vorab-Sicherung vor Sitzungen mit Wiki-Zugriff": "Backup before sessions with wiki access",
  "Vor jeder KI-Sitzung im Wiki oder mit „Wiki einbinden“ werden ungesicherte Änderungen im Vault angezeigt und als Commit „Manuelle Änderung – <Datum>“ gesichert. Danach zeigt das Wiki-Panel genau die Änderungen der Sitzung.":
    "Before every AI session in the wiki or with “Include wiki”, unsaved changes in the vault are shown and backed up as a commit “Manuelle Änderung – <date>”. Afterwards the wiki panel shows exactly the session's changes.",
  "Automatisch gepflegte Dateien": "Automatically maintained files",
  "Dateien im Wiki, die Werkzeuge selbst schreiben (z. B. sessions.md per Hook). Ihre Änderungen werden vor einer Sitzung still mitgesichert („Automatisch aktualisiert – …“) und lösen keine Rückfrage aus. Pfade relativ zum Wiki, eine Zeile je Datei.":
    "Files in the wiki that tools write themselves (e.g. sessions.md via hook). Their changes are silently backed up before a session (“Automatisch aktualisiert – …”) and don't trigger a prompt. Paths relative to the wiki, one line per file.",
  "Zuletzt geänderte Notizen": "Recently changed notes",
  "So viele Notizen zeigt das Wiki-Panel unter „Zuletzt geändert“.": "This many notes are shown by the wiki panel under “Recently changed”.",
  "Einträge im Verlauf": "History entries",
  "So viele Commits zeigt der Verlauf im Wiki-Panel.": "This many commits are shown in the wiki panel history.",
  "Schnellzugriff": "Quick access",
  "Dateien im Vault (Pfad relativ zum Vault), die das Wiki-Panel oben als Knöpfe zeigt.":
    "Files in the vault (path relative to the vault) that the wiki panel shows as buttons at the top.",

  // ── GPU-Aufträge ──
  "Abfrageintervall des Workers": "Worker polling interval",
  "So oft fragt der GPU-Worker auf dem Windows-PC nach neuen Aufträgen und meldet sich (Herzschlag). Der Worker übernimmt den Wert beim nächsten Herzschlag.":
    "How often the GPU worker on the Windows PC asks for new jobs and checks in (heartbeat). The worker picks up the value with the next heartbeat.",
  "Worker gilt als offline nach": "Worker counts as offline after",
  "Ohne Herzschlag in dieser Zeit zeigt AgentDeck den Worker als offline. Sollte deutlich über dem Abfrageintervall liegen.":
    "Without a heartbeat within this time, AgentDeck shows the worker as offline. Should be well above the polling interval.",
  "Erlaubte Netze für den Worker": "Allowed networks for the worker",
  "IPv4-Netze (z. B. 192.168.1.0/24), aus denen der Worker die Worker-Schnittstelle erreichen darf. Leer = LAN- und VPN-Netze aus /etc/agentdeck/config.json. Zugriffe über den Proxy zählen mit der echten Adresse (trustProxy).":
    "IPv4 networks (e.g. 192.168.1.0/24) from which the worker may reach the worker interface. Empty = LAN and VPN networks from /etc/agentdeck/config.json. Requests via the proxy count with the real address (trustProxy).",
  "Beendete Aufträge in der Liste": "Finished jobs in the list",
  "So viele beendete Aufträge (fertig, Fehler, abgebrochen, abgelehnt) zeigt das GPU-Panel, die neuesten zuerst. Ältere bleiben gespeichert, bis man sie entfernt.":
    "This many finished jobs (done, error, cancelled, rejected) are shown by the GPU panel, newest first. Older ones stay stored until removed.",
  "Render-Gerät für Blender (Cycles)": "Render device for Blender (Cycles)",
  "Wird als --cycles-device übergeben, wenn der Auftrag selbst keins nennt. „Automatisch“ nimmt die schnellste Grafikkarte, die Blender auf dem PC des Workers findet (die Liste steht im GPU-Panel): OPTIX vor CUDA (NVIDIA; OPTIX ab GTX 900, am schnellsten mit RTX), HIP (AMD), oneAPI (Intel Arc), Metal (Mac). Ohne Grafikkarte oder mit einem Worker vor 0.14 gilt die Einstellung in Blender. Sind mehrere Karten desselben Verfahrens eingebaut, rendert Blender mit allen.":
    "Passed as --cycles-device if the job doesn't name one itself. “Automatic” takes the fastest graphics card Blender finds on the worker's PC (the list is shown in the GPU panel): OPTIX before CUDA (NVIDIA; OPTIX from GTX 900, fastest with RTX), HIP (AMD), oneAPI (Intel Arc), Metal (Mac). Without a graphics card or with a worker older than 0.14, the setting in Blender applies. If several cards of the same kind are installed, Blender renders with all of them.",
  "Automatisch (beste erkannte Grafikkarte)": "Automatic (best detected graphics card)",
  "wie in Blender eingestellt": "as set in Blender",
  "HIP (AMD)": "HIP (AMD)",
  "OPTIX (NVIDIA)": "OPTIX (NVIDIA)",
  "CUDA (NVIDIA)": "CUDA (NVIDIA)",
  "oneAPI (Intel)": "oneAPI (Intel)",
  "Metal (Mac)": "Metal (Mac)",
  "CPU": "CPU",
  "Popup bei neuen Freigaben": "Popup for new approvals",
  "Wartet ein GPU-Auftrag auf Freigabe, erscheint unten rechts ein Hinweis mit Prüfen, Freigeben, Ablehnen und „Alle dieser Sitzung freigeben“. Die Anzeige „Freigaben“ oben blinkt in jedem Fall.":
    "When a GPU job is waiting for approval, a notice appears at the bottom right with Review, Approve, Reject and “Approve all from this session”. The “Approvals” indicator at the top blinks in any case.",
  "Vor Blender den Grafikspeicher von ComfyUI freigeben": "Free ComfyUI's graphics memory before Blender",
  "Läuft ComfyUI, bittet der Worker es vor jedem Blender-Auftrag, Modelle aus dem Grafikspeicher zu entladen (/free). ComfyUI lädt sie beim nächsten eigenen Auftrag wieder.":
    "If ComfyUI is running, the worker asks it before every Blender job to unload models from graphics memory (/free). ComfyUI reloads them with its next own job.",
  "Blender-Aufträge automatisch freigeben": "Approve Blender jobs automatically",
  "Achtung: Blender-Aufträge können Python-Skripte auf dem Windows-PC ausführen. Nur für einzelne, vertrauenswürdige Projekte einschalten (Projekt-Einstellungen). Standard: aus, jeder Auftrag wartet auf Freigabe.":
    "Caution: Blender jobs can run Python scripts on the Windows PC. Only enable for individual, trusted projects (project settings). Default: off, every job waits for approval.",
  "ComfyUI-Aufträge automatisch freigeben": "Approve ComfyUI jobs automatically",
  "Achtung: Aufträge laufen dann ohne Blick auf den Workflow. Nur für einzelne Projekte einschalten (Projekt-Einstellungen). Standard: aus.":
    "Caution: jobs then run without anyone looking at the workflow. Only enable for individual projects (project settings). Default: off.",

  // ── Konto & Geräte ──
  "Gültigkeit einer Anmeldung": "Sign-in validity",
  "Nach dieser Zeit muss man sich neu anmelden. Gilt für neue Anmeldungen. Mit „unbegrenzt“ bleiben Geräte angemeldet, bis man sich abmeldet oder sie unter „Geräte“ abmeldet: Browser lassen eine Anmeldung höchstens 400 Tage gelten, AgentDeck verlängert sie darum bei jeder Nutzung (höchstens einmal am Tag). Achtung: Wer ein entsperrtes Gerät in die Hand bekommt, hat dann dauerhaft Zugriff auf Terminals und Dateien.":
    "After this time you have to sign in again. Applies to new sign-ins. With “unlimited” devices stay signed in until you sign out or sign them out under “Devices”: browsers keep a sign-in for at most 400 days, so AgentDeck extends it whenever the device is used (at most once a day). Caution: anyone who gets hold of an unlocked device then has lasting access to terminals and files.",
  "unbegrenzt": "unlimited",

  // ── Firewall ──
  "Ports von Test-Servern automatisch öffnen": "Open ports of test servers automatically",
  "Startet ein Programm von AgentDeck (Terminal, KI-Sitzung) einen Server, öffnet die Firewall der VM dessen Port für LAN und WireGuard; endet der Server, wird der Port wieder geschlossen. Braucht install.sh --with-firewall. Der Server muss auf allen Adressen lauschen (z. B. --host 0.0.0.0), nicht nur auf 127.0.0.1.":
    "If a program started from AgentDeck (terminal, AI session) starts a server, the VM's firewall opens its port for LAN and WireGuard; when the server ends, the port is closed again. Requires install.sh --with-firewall. The server must listen on all addresses (e.g. --host 0.0.0.0), not only on 127.0.0.1.",
  "Kleinster Port": "Lowest port",
  "Nur Ports in diesem Bereich werden automatisch geöffnet. Liegt vor der VM eine weitere Firewall (z. B. Proxmox), muss sie diesen Bereich aus LAN und WireGuard durchlassen.":
    "Only ports in this range are opened automatically. If there is another firewall in front of the VM (e.g. Proxmox), it must let this range through from LAN and WireGuard.",
  "Größter Port": "Highest port",
  "Ab 32768 vergibt Linux zufällige Ports (z. B. interne Ports der KI-Programme); die sollten außerhalb des Bereichs bleiben.":
    "From 32768, Linux assigns random ports (e.g. internal ports of the AI programs); these should stay outside the range.",
  "Nie automatisch öffnen": "Never open automatically",
  "Ports oder Bereiche, je Zeile einer (z. B. 5432 oder 6000-6100). Der Port von AgentDeck, SSH und SMB sind ohnehin ausgenommen.":
    "Ports or ranges, one per line (e.g. 5432 or 6000-6100). The AgentDeck port, SSH and SMB are excluded anyway.",
  "Immer offen": "Always open",
  "Diese Ports sind für LAN und WireGuard offen, auch wenn gerade kein Server darauf läuft (je Zeile ein Port oder Bereich, ab 1024).":
    "These ports are open for LAN and WireGuard even when no server is running on them (one port or range per line, from 1024).",
  "Schließen nach": "Close after",
  "So lange bleibt ein Port nach dem Ende des Servers noch offen, damit ein Neustart (z. B. nach einer Code-Änderung) ohne Lücke durchgeht.":
    "How long a port stays open after the server ends, so that a restart (e.g. after a code change) goes through without a gap.",
  "Laufende Server als Popup anzeigen": "Show running servers as a popup",
  "Solange ein Server im Portbereich läuft, zeigt ein Fenster unten rechts Port, Programm, Zustand, Link und „Beenden“. Schließen blendet es aus, bis ein weiterer Server startet.":
    "While a server is running in the port range, a window at the bottom right shows port, program, state, link and “Stop”. Closing hides it until another server starts.",
  "Meldung beim Öffnen und Schließen": "Notify on opening and closing",
  "Zeigt eine kurze Meldung mit Port und Programm, wenn AgentDeck einen Port öffnet oder schließt.":
    "Shows a short notification with port and program when AgentDeck opens or closes a port.",

  // ── Laufzeit-Meldungen: checkSettingValue / sanitizeSettings / resolveSetting (settings.ts) ──
  "muss ja/nein sein": "must be yes/no",
  "muss eine Zahl sein": "must be a number",
  "mindestens {min}": "at least {min}",
  "höchstens {max}": "at most {max}",
  "muss Text sein (max. 500 Zeichen)": "must be text (max. 500 characters)",
  "muss ein absoluter Pfad sein": "must be an absolute path",
  "muss eine Farbe wie #1a2b3c sein": "must be a color like #1a2b3c",
  "muss ein Tastenkürzel wie Ctrl+Shift+P sein": "must be a keyboard shortcut like Ctrl+Shift+P",
  "muss eine Liste von Texten sein": "must be a list of texts",
  "ungültige Auswahl": "invalid choice",
  "{label}: keine gültigen Einstellungen, Standardwerte werden verwendet": "{label}: no valid settings, using defaults",
  "{label}: unbekannte Einstellung „{key}\" wird ignoriert": "{label}: unknown setting “{key}” is ignored",
  "{label}: „{key}\" darf auf dieser Ebene nicht gesetzt werden": "{label}: “{key}” must not be set at this level",
  "{label}: „{key}\" ist ungültig ({problem}), Standardwert wird verwendet": "{label}: “{key}” is invalid ({problem}), using default",
  "Unbekannte Einstellung {key}": "Unknown setting {key}",

  // ── Laufzeit-Meldungen: parseWithFallback (validate.ts) ──
  "(gesamt)": "(whole)",
  "{label}: unbekannter Eintrag „{pfad}\" wird ignoriert": "{label}: unknown entry “{pfad}” is ignored",
  "{label}: „{pfad}\" ist ungültig ({fehler}), Standardwert wird verwendet": "{label}: “{pfad}” is invalid ({fehler}), using default",
  "{label}: nicht lesbar, es werden nur Standardwerte verwendet": "{label}: not readable, using defaults only",
  "{label}: Schema hat keine vollständigen Standardwerte": "{label}: schema has no complete defaults",
  "{label}: Prüfung abgebrochen (zu viele Fehler)": "{label}: validation aborted (too many errors)",

  // ── Zod-Prüfmeldungen (docs.ts, projects.ts, gpu.ts, ssh.ts, automode.ts) ──
  "nur a-z, 0-9 und -": "only a-z, 0-9 and -",
  "Tastenkürzel wie Ctrl+Shift+P": "keyboard shortcut like Ctrl+Shift+P",
  "Farbe wie #1a2b3c": "color like #1a2b3c",
  "Schriftliste wie \"Inter\", sans-serif": "font list like \"Inter\", sans-serif",
  "unbekannter Panel-Typ": "unknown panel type",
  "Befehlsname ohne Pfad und Leerzeichen": "command name without path and spaces",
  "Variablenname wie CLAUDE_CONFIG_DIR": "variable name like CLAUDE_CONFIG_DIR",
  "Option wie --add-dir": "option like --add-dir",
  "Option wie --append-system-prompt": "option like --append-system-prompt",
  "muss {pfad} enthalten": "must contain {pfad}",
  "Dateiname wie models.json": "file name like models.json",
  "muss {id} enthalten": "must contain {id}",
  "ohne . und ..": "without . and ..",
  "ohne ..": "without ..",
  "Ungültiger Projektname": "Invalid project name",
  "Repo-Name: Buchstaben, Ziffern, . _ - (Anfang Buchstabe oder Ziffer)": "Repo name: letters, digits, . _ - (must start with a letter or digit)",
  "Nur Buchstaben, Ziffern, - und _ (höchstens 64 Zeichen, nicht mit - oder _ beginnen)":
    "Only letters, digits, - and _ (at most 64 characters, not starting with - or _)",
  "Pfad muss relativ zum Projekt sein (ohne .. und ohne führenden /)": "Path must be relative to the project (without .. and without a leading /)",
  "Überschreibung als Knoten.Eingang, z. B. 3.seed": "Override as node.input, e.g. 3.seed",
  "Name: Buchstaben, Ziffern, Punkt, Minus, Unterstrich": "Name: letters, digits, dot, hyphen, underscore",
  "Kommentar ohne Anführungszeichen, $ und \\": "Comment without quotes, $ and \\",
  "Pfad muss mit / oder ~ beginnen": "Path must start with / or ~",
  "Ungültiger Hostname": "Invalid host name",
  "Ungültiger Benutzername": "Invalid user name",
  "Ungültiger Sprung-Host": "Invalid jump host",
  "Keine Zeilenumbrüche oder Steuerzeichen in einer Zeile.": "No line breaks or control characters within a line.",

  // ── Konstanten, die erst bei der Anzeige übersetzt werden ──
  // panels.ts PANELS[].title (Terminal, Editor, Vorschau, Explorer, Wiki, Projekte, Sitzungen, GPU-Aufträge stehen oben)
  "Galerie": "Gallery",
  "Änderungen": "Changes",
  "Anhänge": "Attachments",
  "Profile": "Profiles",
  "Kontingente": "Quotas",
  "SSH-Schlüssel": "SSH keys",
  "SSH-Hosts": "SSH hosts",
  "Einstellungen": "Settings",
  "Suche": "Search",
  // gpu.ts GPU_STATUS_LABEL / GPU_KIND_LABEL (Blender, ComfyUI = Produktnamen)
  "wartet auf Freigabe": "waiting for approval",
  "freigegeben": "approved",
  "läuft": "running",
  "fertig": "done",
  "Fehler": "Error",
  "abgebrochen": "cancelled",
  "abgelehnt": "rejected",
  "Testauftrag": "Test job",
  // automode.ts AUTOMODE_SNIPPETS[].label (der Text selbst ist für die KI und bleibt deutsch)
  "Cloudflare-DNS": "Cloudflare DNS",
  "Eigener Server (lesen + schreiben)": "Own server (read + write)",
  "Eigener Server (nur lesen)": "Own server (read only)",
  "Wiki/Vault": "Wiki/vault",
  "Vertraute Domain": "Trusted domain",
  "Trennbalken": "Dividers",
  "Farbe der Trennbalken": "Divider color",
  "Balken zwischen den Bereichen (zum Ziehen der Größe). Beim Darüberfahren und Ziehen erscheinen sie immer in der Akzentfarbe.": "Bars between the areas (drag them to resize). While hovering and dragging they always use the accent color.",
  "Dezent grau": "Subtle gray",
  "Akzentfarbe des Themes": "Theme accent color",
  "Eigene Farbe": "Custom color",
  "Eigene Farbe der Trennbalken": "Custom divider color",
  "Gilt, wenn bei „Farbe der Trennbalken“ „Eigene Farbe“ gewählt ist.": "Applies when “Custom color” is chosen under “Divider color”.",
  "Dicke der Trennbalken": "Divider thickness",
  "Sichtbare Dicke der Linie. Die Fläche zum Greifen bleibt gleich groß.": "Visible thickness of the line. The area you grab stays the same size.",
  "muss eine MAC-Adresse wie 00:11:22:aa:bb:cc sein": "must be a MAC address like 00:11:22:aa:bb:cc",
  "muss eine IPv4-Adresse sein": "must be an IPv4 address",
  "PC ein- und ausschalten": "Turning the PC on and off",
  "MAC-Adresse des PCs": "MAC address of the PC",
  "Ziel für das Einschalten per Wake on LAN, z. B. 00:11:22:aa:bb:cc. Leer = die Adresse, die der Worker (ab 0.16) zuletzt gemeldet hat; sie steht im GPU-Panel.": "Target for turning the PC on via Wake on LAN, e.g. 00:11:22:aa:bb:cc. Empty = the address last reported by the worker (0.16 or later); it is shown in the GPU panel.",
  "Broadcast-Adresse für Wake on LAN": "Broadcast address for Wake on LAN",
  "Dorthin schickt AgentDeck das Startsignal, z. B. 192.168.1.255. Leer = alle Netze, in denen AgentDeck selbst hängt. AgentDeck und der PC müssen im selben Netz sein.": "Where AgentDeck sends the wake signal, e.g. 192.168.1.255. Empty = all networks AgentDeck itself is connected to. AgentDeck and the PC must be in the same network.",
  "UDP-Port für Wake on LAN": "UDP port for Wake on LAN",
  "Üblich sind 9 und 7.": "Common values are 9 and 7.",
  "Vorwarnzeit beim Herunterfahren": "Warning time before shutdown",
  "So lange zeigt Windows die Warnung, bevor der PC herunterfährt. In dieser Zeit lässt es sich im GPU-Panel oder am PC (shutdown /a) abbrechen. Danach schließt Windows alle Programme, Ungespeichertes geht verloren.": "How long Windows shows the warning before the PC shuts down. During this time you can cancel in the GPU panel or on the PC (shutdown /a). After that Windows closes all programs and unsaved work is lost.",
  "Wiki-Sicherungen": "Wiki backups",
  "Wiki automatisch sichern": "Back up the wiki automatically",
  "Sichert das ganze Wiki samt git-Verlauf in einen eigenen Ordner. Unveränderte Dateien brauchen dabei keinen zusätzlichen Platz; ohne Änderung entsteht keine neue Sicherung. Ansehen und Zurückholen gleich darunter oder im Wiki-Panel unter „Sicherungen“.": "Backs up the whole wiki including its git history to a separate folder. Unchanged files take no extra space; without changes no new backup is created. View and restore right below or in the wiki panel under “Backups”.",
  "Täglich": "Daily",
  "Wöchentlich": "Weekly",
  "Automatische Wiki-Sicherungen behalten": "Automatic wiki backups to keep",
  "So viele automatische Sicherungen bleiben, ältere werden gelöscht. Von Hand angelegte bleiben, bis du sie löschst.": "This many automatic backups are kept, older ones are deleted. Backups made by hand stay until you delete them.",
  "Ordner für Wiki-Sicherungen": "Folder for wiki backups",
  "Vollständiger Pfad auf dem Server, nicht im Wiki. Leer = im Datenordner von AgentDeck. Schreiben darf AgentDeck nur dort und unter dem Home-Ordner; für ein anderes Laufwerk dieses z. B. unter dem Home-Ordner einhängen. Vorhandene Sicherungen ziehen beim Ändern nicht mit um.": "Full path on the server, not inside the wiki. Empty = in AgentDeck's data folder. AgentDeck may only write there and below the home folder; to use another drive, mount it e.g. below the home folder. Existing backups do not move along when you change this.",
  // Arbeitskopien
  "Neue KI-Sitzungen in eigener Arbeitskopie": "New AI sessions in their own working copy",
  "Im Dialog „Neue KI-Sitzung“ ist „Eigene Arbeitskopie“ dann in git-Projekten vorausgewählt: Die Sitzung arbeitet in einem eigenen Ordner mit eigenem Branch und kommt anderen Sitzungen im selben Projekt nicht in die Quere. Das Ergebnis holst du unter Projekte → Arbeitskopien zurück.": "In the “New AI session” dialog, “Own working copy” is then preselected in git projects: the session works in a separate folder with its own branch and does not get in the way of other sessions in the same project. You bring the result back under Projects → Working copies.",
};
