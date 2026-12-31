[English](../en/14-settings-reference.md) | [Deutsch](../de/14-settings-reference.md) · [← Übersicht](README.md)

# Einstellungen – Referenz

Hier findest du jede Einstellung von AgentDeck: wie die Einstellungsseite aufgebaut ist, wie die Ebenen zusammenspielen und – je Gruppe – alle Einstellungen mit Schlüssel, Standardwert und Wirkung. Die Tabellen entsprechen dem Einstellungs-Schema der Oberfläche; Texte und Reihenfolge sind dieselben wie auf der Seite.

## Einstellungen öffnen

1. Klicke in der Bereichsleiste auf **Einstellungen** – oder öffne die Befehlspalette (Strg+Umschalt+P oder F1) und wähle das Panel **Einstellungen**. Die Einstellungen öffnen sich als Fenster über der Arbeitsfläche in voller Höhe; schließen mit X oder Esc. Als Tab in einen Bereich legst du sie über das Plus des Bereichs (**In diesem Bereich öffnen**).
2. Links stehen die Gruppen (z. B. **Darstellung & Layout**, **KI-Sitzungen**, **System, Updates & Firewall**). Ein Klick zeigt die Einstellungen der Gruppe, geordnet nach Zwischenüberschriften, und darunter die eingebetteten Ansichten der Gruppe (z. B. Themes oder Geräte).
3. Jede Zeile zeigt Name, Beschreibung, den Schlüssel (z. B. `ui.language`) und, auf welchen Ebenen sie gilt: „gilt für alle Geräte“, „gilt global oder je Gerät“ oder „gilt global, je Gerät oder je Projekt“.

Geänderte Werte sind markiert; ein Schild neben dem Namen sagt, woher der Wert stammt (**Alle Geräte** oder **Dieses Gerät**).

## Basic und Expert

Ganz oben in der linken Spalte sitzt der Schalter **Basic | Expert** (`ui.mode`, je Gerät). Umschalten geht auch über die Befehlspalette mit **Basic/Expert umschalten**.

- **Basic** zeigt nur die wichtigsten Einstellungen. Die Gruppen **GPU-Aufträge** und **Tastenkürzel** sowie der Abschnitt **Firewall** sind ausgeblendet. Unten in jeder Gruppe steht, wie viele weitere Einstellungen es gibt („N weitere Einstellungen gibt es im Modus Expert“), mit einem Link zum Umschalten. Auch Bereichsleiste und Panels werden schlanker (siehe [Oberfläche](03-interface.md#basic-und-expert)).
- **Expert** zeigt alles.
- Die Suche findet auch in Basic alle Einstellungen; solche aus Expert sind mit **Expert** markiert.
- Neue Installationen und neue Geräte starten in **Basic**. Geräte, die es vor dem Update auf 0.3.6 schon gab, wurden einmalig auf **Expert** gestellt.

Unabhängig vom Modus erscheinen manche Einstellungen nur, wenn sie gerade etwas bewirken: die eigene Farbe der Trennbalken nur bei „Eigene Farbe“, die Schwellen für den Profilwechsel nur, wenn der Wechsel an ist, die Einzelheiten der Benachrichtigungen nur bei eingeschalteten Benachrichtigungen, die Firewall-Einzelheiten nur bei „Ports von Test-Servern automatisch öffnen“ und der Gedächtnis-Ordner nur bei eingeschaltetem gemeinsamem Gedächtnis. Der Abschnitt **Handy** erscheint nur auf Handys (in Expert immer). Die Tabellen unten nennen alle Einstellungen, auch die nur in Expert sichtbaren.

## Ebenen: dieses Gerät, alle Geräte, Projekt

Jeder Browser ist in AgentDeck einem **Gerät** zugeordnet (z. B. „Büro-PC“ oder „Handy“, siehe [Sicherheit und Zugang](15-security-and-access.md#geräte-verwalten)). Ein Wert kann auf drei Ebenen gesetzt sein. Es gilt der genaueste:

**Projekt > Gerät > alle Geräte (global) > Standard**

- **Dieses Gerät:** gilt nur für den Browser, der diesem Gerät zugeordnet ist – praktisch z. B. für eine kleinere Terminal-Schrift am Handy.
- **Alle Geräte:** gilt überall, wo kein Gerätewert gesetzt ist.
- **Projekt:** einige Einstellungen lassen sich zusätzlich je Projekt setzen (Spalte „Ebene“ = Projekt). Das geht nicht auf der Einstellungsseite, sondern im Panel **Projekte** über **Projekt-Einstellungen …**. Werte dort gelten nur für dieses Projekt und haben Vorrang vor Gerät und global (siehe [Projekte](08-projects.md)).

Oben auf der Seite wählst du bei **Änderungen gelten für** zwischen **Dieses Gerät** und **Alle Geräte**. Darf eine Einstellung nur global gesetzt werden (Ebene „global“), steht bei „Dieses Gerät“ der Hinweis „wird global gespeichert“ – sie gilt dann trotzdem für alle Geräte.

Die Spalte **Ebene** in den Tabellen unten nennt die genaueste Ebene, auf der eine Einstellung gesetzt werden darf:

| Ebene | Bedeutung |
|---|---|
| global | nur für alle Geräte gemeinsam |
| Gerät | für alle Geräte oder je Gerät |
| Projekt | für alle Geräte, je Gerät oder je Projekt |

## Suchen

Das Feld **Einstellungen suchen …** oben links durchsucht Namen, Beschreibungen und Schlüssel aller Gruppen – auf Deutsch und Englisch gleichzeitig. Die Treffer erscheinen als Liste und lassen sich direkt ändern. Ein Klick auf eine Gruppe beendet die Suche. Findet sich nichts, steht dort „Keine Einstellung gefunden.“

## Werte ändern

- **Schalter** zeigen **An** oder **Aus** und wirken sofort.
- **Zahlen** übernimmst du mit der Eingabetaste oder wenn du das Feld verlässt. Liegt ein Wert außerhalb des erlaubten Bereichs, erscheint eine Warnung (z. B. „höchstens 80“) und der alte Wert bleibt.
- **Listen** haben einen Eintrag pro Zeile.
- **Pfade** müssen absolut sein (mit `/` beginnen); leer heißt meist „Vorgabe des Programms“.

## Zurücksetzen

1. **Eine Einstellung:** Klicke rechts neben dem Wert auf den runden Pfeil („Auf dieser Ebene zurücksetzen“). Er entfernt nur den Wert der gewählten Ebene (**Dieses Gerät** oder **Alle Geräte**); danach gilt die nächste Ebene. Ist der Knopf ausgegraut, gibt es auf dieser Ebene keinen eigenen Wert.
2. **Eine ganze Gruppe:** **Gruppe zurücksetzen** oben rechts entfernt alle Werte der Gruppe auf der gewählten Ebene.

## Export, Import und JSON

Am Ende der Gruppe **Konto, Geräte & Sicherung** stehen zwei Ansichten.

**Export / Import** – eine Datei mit allen Einstellungen, Layout-Vorlagen, Themes, Geräten samt Layout, Bereichsleiste und Tastenkürzeln, etwa für ein Backup oder den Umzug auf ein neues System. Passwörter, API-Schlüssel und SSH-Schlüssel sind nie enthalten.

1. **Exportieren** lädt die Datei herunter (auch über die Befehlspalette: „Alle Einstellungen exportieren“).
2. **Importieren …** wählt eine Datei aus. Nach der Rückfrage „Einstellungen importieren?“ werden alle Einstellungen, Layout-Vorlagen, Themes und Geräte durch den Inhalt der Datei **ersetzt**.
3. Beim Import wird nur geprüft und gespeichert, nichts ausgeführt. Ungültige Teile meldet AgentDeck unter „Hinweise zum Import:“.

> **Tipp:** Exportiere vor einem Import, damit du zurück kannst.

**JSON (alle Einstellungen als Text)** – alle gesetzten Werte beider Ebenen in einem Editor, in der Form `{ "global": {…}, "device": {…} }`. „global“ gilt für alle Geräte, „device“ nur für dieses Gerät.

1. Werte bearbeiten. Ein fehlender Schlüssel bedeutet: kein eigener Wert (dann gilt der Standard).
2. **Speichern** prüft alles gegen das Schema. Unbekannte oder ungültige Werte werden abgelehnt und nichts gespeichert.
3. **Neu laden** verwirft deine Änderungen im Editor und zeigt den gespeicherten Stand.

> **Hinweis:** Werte, die beim Laden ungültig sind (z. B. von Hand in einer Datei geändert), ersetzt AgentDeck durch den Standard und zeigt oben einen Hinweis zur Konfiguration an.

## Alle Gruppen und Einstellungen

Die Spalte **Standard** zeigt den Wert, der gilt, solange nichts gesetzt ist. Bei Zahlen steht der erlaubte Bereich am Ende der Beschreibung.

[Darstellung & Layout](#darstellung--layout) · [Terminal](#terminal) · [KI-Sitzungen](#ki-sitzungen) · [Dateien, Editor & Vorschau](#dateien-editor--vorschau) · [Projekte & Wiki](#projekte--wiki) · [GPU-Aufträge](#gpu-aufträge) · [Benachrichtigungen](#benachrichtigungen) · [System, Updates & Firewall](#system-updates--firewall) · [Tastenkürzel](#tastenkürzel) · [Konto, Geräte & Sicherung](#konto-geräte--sicherung)

### Darstellung & Layout

#### Sprache

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Sprache | `ui.language` | Deutsch | Gerät | Sprache der Oberfläche. Global gesetzt gilt sie auch für Meldungen des Servers ohne Gerät (z. B. Benachrichtigungen). Nach dem Wechsel lädt die Seite neu. *Auswahl: Deutsch / English.* |

> **Hinweis:** Bei einer Neuinstallation fragt die Einrichtung nach der Sprache und setzt sie als globale Startsprache; ohne Eintrag gilt Deutsch. Mehr in [Updates und System](13-updates-and-system.md#sprache).

#### Modus

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Basic oder Expert | `ui.mode` | Basic | Gerät | „Basic“ zeigt nur die wichtigsten Einstellungen, Bereiche und Einträge der Bereichsleiste. „Expert“ zeigt alles. Gilt je Gerät. Steht nicht in der Liste, sondern als Schalter oben links in den Einstellungen (siehe [Basic und Expert](#basic-und-expert)). *Auswahl: Basic / Expert.* |

#### Farben und Theme

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Hell- oder Dunkelmodus | `ui.colorMode` | Dunkel | Gerät | „System“ folgt der Einstellung des Betriebssystems und wechselt automatisch mit. *Auswahl: Dunkel / Hell / System.* |
| Theme im Dunkelmodus | `ui.theme.dark` | Dunkel | Gerät | Farben, Schriften und Abstände im Dunkelmodus. Eigene Themes unter „Darstellung“. |
| Theme im Hellmodus | `ui.theme.light` | Hell | Gerät | Farben, Schriften und Abstände im Hellmodus. |
| Farben für Code in der Vorschau | `preview.codeTheme` | Automatisch | Gerät | „Automatisch“ folgt Hell/Dunkel. *Auswahl: Automatisch / GitHub dunkel / GitHub hell / One Dark Pro / Nord.* |

#### Bereichsleiste

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Position der Bereichsleiste | `ui.activityBar.position` | Links | Gerät | Wo die Leiste mit den Bereichen und Layouts sitzt. *Auswahl: Links / Rechts / Oben / Unten.* |
| Beschriftung der Bereichsleiste | `ui.activityBar.labels` | Nur Symbole | Gerät | Nur Symbole oder Symbol mit Text. *Auswahl: Nur Symbole / Symbol und Text.* |

#### Trennbalken

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Farbe der Trennbalken | `ui.sash.color` | Dezent grau | Gerät | Balken zwischen den Bereichen (zum Ziehen der Größe). Beim Darüberfahren und Ziehen erscheinen sie immer in der Akzentfarbe. *Auswahl: Dezent grau / Akzentfarbe des Themes / Eigene Farbe.* |
| Eigene Farbe der Trennbalken | `ui.sash.customColor` | `#7f8794` | Gerät | Gilt, wenn bei „Farbe der Trennbalken“ „Eigene Farbe“ gewählt ist. |
| Dicke der Trennbalken | `ui.sash.width` | 2 px | Gerät | Sichtbare Dicke der Linie. Die Fläche zum Greifen bleibt gleich groß. *(Bereich 1–8 px)* |

#### Layout

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Vorschau folgt Editor | `ui.coupling.previewFollowsEditor` | An | Gerät | Die Vorschau zeigt automatisch die Datei, die im Editor aktiv ist. |
| Explorer folgt aktiver Datei | `ui.coupling.explorerFollowsFile` | An | Gerät | Der Explorer klappt den Ordner der aktiven Datei auf und markiert sie. |
| Letztes Layout wiederherstellen | `layout.restoreLast` | An | Gerät | Beim Öffnen den zuletzt benutzten Zustand dieses Geräts laden statt der Standardvorlage. |
| Layout-Knopf in der Kopfzeile | `layout.headerTemplate` | Auswahl öffnen | Gerät | Diese Vorlage wendet der Layout-Knopf oben rechts mit einem Klick an; ein Rechtsklick öffnet die Auswahl aller Vorlagen. Festlegen geht auch dort über die Stecknadel. Ohne Vorlage öffnet der Klick die Auswahl. |
| Layout sperren | `layout.locked` | Aus | Gerät | Bereiche behalten ihre Größe und lassen sich nicht schließen, einklappen oder lösen. Tabs darin lassen sich weiter öffnen und schließen. Schalter auch oben rechts neben der Suche (Schloss). |

Das Layout wird 1,5 Sekunden nach der letzten Änderung gespeichert (fest eingestellt).

#### Handy

Dieser Abschnitt erscheint nur auf Handys; im Modus Expert immer.

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Zusätzlicher Abstand oben (iPhone) | `ui.topInsetExtra` | 0 px | Gerät | Pixel zwischen Statusleiste und Kopfzeile. Hilft, wenn iOS seinen Unschärfe-Effekt noch über die Kopfzeile legt. *(Bereich 0–80 px)* |
| Handy-Ansicht | `ui.mobileLayout` | Automatisch (Gerätetyp) | Gerät | Ein Panel im Vollbild mit Navigation unten (die ersten 5 Einträge der Bereichsleiste und „Mehr“). „Automatisch“: bei Geräten vom Typ Handy. *Auswahl: Automatisch (Gerätetyp) / Immer / Nie.* |
| Belegung der Zusatz-Tastenleiste | `terminal.extraKeysOrder` | (leer) | Gerät | Reihenfolge der Tasten (Beschriftung je Zeile); mit „-“ davor ausgeblendet. Leer = Standard. Bequemer unter „Leisten bearbeiten“ (weiter unten) per Ziehen. |
| Zusatz-Tastenleiste | `terminal.extraKeys` | Automatisch | Gerät | Leiste mit Esc, Tab, Umschalt+Tab, Strg+C, Pfeilen, Enter und Bild unter dem Terminal. „Automatisch“ zeigt sie auf Handys und Touch-Geräten. *Auswahl: Automatisch / Immer / Nie.* |

**Außerdem in dieser Gruppe:** Unter den Einstellungen folgen **Leisten bearbeiten (Bereichsleiste, Zusatztasten, Kopfzeile)** – Reihenfolge, Sichtbarkeit und Untermenüs der Bereichsleiste, die Zusatz-Tastenleiste unter dem Terminal und die Statusanzeigen der Kopfzeile, sortiert per Ziehen oder mit den Pfeilen – und **Themes bearbeiten**: ein mitgeliefertes Theme mit **Duplizieren** kopieren und dann Farben, Schriften (Oberfläche, Editor, Terminal), Zeilenhöhe, **Dichte** und **Eckenradius** anpassen; Themes lassen sich auch exportieren und importieren – und **Layout-Vorlagen**: Vorlagen anwenden, **Aktuelles Layout speichern …**, umbenennen, überschreiben, löschen, mit dem Stern **Als Standard setzen** (getrennt für Desktop und Handy), exportieren und importieren. Mehr dazu in [Oberfläche](03-interface.md). In Basic ist davon nur **Leisten bearbeiten** zu sehen.

### Terminal

#### Darstellung

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Schrift | `terminal.fontFamily` | (leer) | Gerät | Schriftliste für Terminals, z. B. "JetBrains Mono", monospace. Leer = Schrift aus dem Theme. |
| Schriftgröße | `terminal.fontSize` | 0 px | Gerät | 0 = Größe aus dem Theme. Gilt nur für dieses Gerät, z. B. am Handy kleiner als am PC. *(Bereich 0–32 px)* |
| Zeilenhöhe | `terminal.lineHeight` | 0 | Gerät | 0 = Zeilenhöhe aus dem Theme, sonst 1 bis 2 (z. B. 1.2). Unter 1 geht im Terminal nicht; für kleinere Schrift am Handy die Schriftgröße verringern. *(Bereich 0–2)* |
| Cursorform | `terminal.cursorStyle` | Block | Gerät | Form des Cursors im Terminal. *Auswahl: Block / Unterstrich / Strich.* |
| Cursor blinkt | `terminal.cursorBlink` | An | Gerät | – |

#### Bedienung

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Scrollback im Browser | `terminal.scrollback` | 5.000 Zeilen | Gerät | Zeilen, die das Terminal-Panel selbst puffert. Den Verlauf der Sitzung hält tmux (siehe „Verlauf in tmux“). *(Bereich 500–100.000 Zeilen)* |
| Kopieren bei Markierung | `terminal.copyOnSelect` | Aus | Gerät | Markierter Text wird sofort in die Zwischenablage kopiert. |
| Strg+V fügt ein | `terminal.ctrlVPaste` | An | Gerät | Aus: Strg+V geht an das Programm im Terminal (dann Strg+Umschalt+V zum Einfügen). |
| Leeres Terminal verbindet sich selbst | `terminal.autoAttach` | In der Handy-Ansicht | Gerät | Ein neu geöffnetes, leeres Terminal-Panel hängt sich an die zuletzt auf diesem Gerät benutzte Sitzung, wenn sie noch läuft. Nach „Trennen“ bleibt die Auswahl stehen. *Auswahl: In der Handy-Ansicht / Immer / Nie.* |
| Umbenennen auch in Claude | `terminal.renameInClaude` | An | global | Benennst du eine Claude-Sitzung um (Rechtsklick auf den Reiter oder unter Sitzungen), bekommt auch die Unterhaltung in Claude den Namen (erscheint in /resume). Ist Claudes Eingabezeile leer, per /rename (dann auch sofort in Claudes Anzeige), sonst direkt im Sitzungsverlauf. |

Nach einem Verbindungsabbruch verbindet sich das Terminal mit wachsendem Abstand neu, höchstens alle 30 Sekunden (fest eingestellt).

#### Shell und tmux

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Shell | `terminal.shell` | `/bin/bash` | global | Shell für „Neue Shell“. Sie wird als Login-Shell gestartet. |
| Startordner | `terminal.defaultCwd` | (leer) | global | Ordner für neue Shells. Leer = Projektordner. |
| Verlauf in tmux | `tmux.historyLimit` | 50.000 Zeilen | global | Zeilen, die jede Terminal-Sitzung auf dem Server aufbewahrt. Gilt für neue Fenster/Sitzungen. *(Bereich 1.000–1.000.000 Zeilen)* |
| Maus in tmux | `tmux.mouse` | An | global | An: Mausrad blättert im Verlauf der Sitzung. Text markieren dann mit gedrückter Umschalttaste. |
| Markierfarbe | `tmux.selectionBg` | `#b9d4f7` | global | Hintergrund der Markierung beim Markieren mit der Maus. Gilt für alle Geräte und sofort auch in laufenden Sitzungen. |
| Schriftfarbe in der Markierung | `tmux.selectionFg` | `#1d2129` | global | Textfarbe innerhalb der Markierung. Auf einen guten Kontrast zur Markierfarbe achten. |

### KI-Sitzungen

#### Sitzungen

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Warnung bei offenen git-Änderungen | `ai.warnGitDirty` | An | Projekt | Vor einer KI-Sitzung in einem git-Projekt anzeigen, wenn es nicht eingecheckte Änderungen gibt (es wird nichts automatisch committet). |
| Neue KI-Sitzungen in eigener Arbeitskopie | `ai.worktreeDefault` | Aus | Projekt | Im Dialog „Neue KI-Sitzung“ ist „Eigene Arbeitskopie“ dann in git-Projekten vorausgewählt: Die Sitzung arbeitet in einem eigenen Ordner mit eigenem Branch und kommt anderen Sitzungen im selben Projekt nicht in die Quere. Das Ergebnis holst du unter Projekte → Arbeitskopien zurück. |
| pi: Rückfrage vor Befehlen und Dateiänderungen | `ai.piApproval` | Befehle und Dateiänderungen fragen | global | pi fragt von sich aus nie nach, bevor es Befehle ausführt oder Dateien ändert, auch nicht bei ssh zu anderen Servern. AgentDeck legt dafür in jedes pi-Profil die Erweiterung „agentdeck-freigabe“: Lesen und reine Lesebefehle (ls, cat, git status …) bleiben frei, alles andere zeigt eine Auswahl mit „Ja“, „Ja, für diese Sitzung“ und „Nein“. In der Sitzung lässt sich der Modus mit /freigabe umschalten. Gilt ab dem nächsten Start einer pi-Sitzung. *Auswahl: Befehle und Dateiänderungen fragen / Dateiänderungen frei, Befehle fragen / Aus (pi fragt nie).* |
| Startordner für KI-Sitzungen | `ai.defaultCwd` | Wiki (Obsidian-Vault) | global | Wo neue KI-Sitzungen standardmäßig starten. Ein Standard-Ordner im Profil hat Vorrang; im Dialog lässt sich der Ordner jederzeit ändern. *Auswahl: Wiki (Obsidian-Vault) / Projektordner.* |
| Lieblings-KI für den Schnellstart | `ai.quickProfile` | Nicht gewählt | Gerät | Dieses Profil startet der Blitz-Knopf rechts in der Tab-Leiste sofort, ohne Dialog, im Standard-Ordner des Profils bzw. im Startordner für KI-Sitzungen. Ein Rechtsklick auf den Knopf wechselt das Profil. Ohne Auswahl fragt der Knopf beim ersten Klick. |
| Update-Kanal von Claude Code | `ai.claudeChannel` | stable | global | „stable“ ist rund eine Woche alt und lässt Versionen mit großen Fehlern aus; „latest“ bringt jede Version sofort. *Auswahl: stable / latest.* |
| Ordner für Profil-Konfigurationen | `ai.profilesRoot` | (leer) | global | Hier entstehen die Config-Ordner der Profile (je Anbieter und Profil). Leer = ~/.ai-profiles. |

#### Gedächtnis und Regeln

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Gemeinsames Gedächtnis aller KI-Werkzeuge | `ai.sharedMemory` | An | global | Alle Profile und Werkzeuge (Claude Code, Codex, pi, Antigravity) teilen ein Gedächtnis. Claude Code bekommt den Ordner als autoMemoryDirectory, die anderen lesen laut gemeinsamen Regeln MEMORY.md und dürfen dort schreiben. Aus = jedes Werkzeug behält sein eigenes Gedächtnis. |
| Ordner des gemeinsamen Gedächtnisses | `ai.claudeMemoryDir` | (leer) | global | Leer = &lt;Vault&gt;/.claude-gedaechtnis (liegt so im Wiki und wird mitgesichert). Wird beim Start einer Sitzung angelegt, samt MEMORY.md. |
| Gemeinsamer Sitzungsverlauf aller Profile eines Anbieters (Claude, Codex, Antigravity) | `ai.sharedSessions` | An | global | Alle Profile (Konten) eines Anbieters legen ihre Gespräche in einem gemeinsamen Ordner ab (&lt;Profil-Stammordner&gt;/claude-sitzungen, codex-sitzungen bzw. antigravity-sitzungen). So zeigt /resume in jedem Profil alle Sitzungen, und ein Gespräch lässt sich mit einem anderen Konto fortsetzen (Voraussetzung für den automatischen Profilwechsel). Eingerichtet wird das beim nächsten Start einer Sitzung, sobald im Profil keine Sitzung mehr läuft. Vorhandene Verläufe werden übernommen, der alte Ordner bleibt als projects.vor-teilung-&lt;Datum&gt; (Claude) bzw. sessions.vor-teilung-&lt;Datum&gt; (Codex) liegen. Aus = neue Profile behalten ihren eigenen Verlauf; bereits verknüpfte bleiben verknüpft. |
| Projektregeln für alle Werkzeuge (CLAUDE.md / AGENTS.md / GEMINI.md) | `ai.linkInstructionFiles` | An | global | Startet eine KI-Sitzung in Wiki oder Projekt und fehlt dort die Anweisungsdatei des Werkzeugs, findet es trotzdem die vorhandene: Codex liest CLAUDE.md über einen Eintrag in seiner config.toml, pi liest CLAUDE.md von sich aus. Für die übrigen (z. B. Antigravity) legt AgentDeck eine kleine Datei mit einem Verweis an (bei Claude Code als Import @AGENTS.md); sie landet in git-Projekten nicht in Commits. Keine Verknüpfungen, damit Windows die Dateien über die Samba-Freigabe normal kopieren kann. |
| Wiki-Erinnerung nach Commits (Claude Code) | `ai.wikiReminder` | An | global | Trägt in Claude-Profilen einen Stop-Hook ein (Skript .claude/scripts/wiki-reminder.mjs im Vault): Wurde in einer Projekt-Sitzung committet, die Wiki-Seite des Projekts seitdem aber nicht geändert, erinnert er Claude einmal je Commit-Stand daran, das Wiki nachzuziehen. Aus = Eintrag wird beim nächsten Start entfernt. |

#### Anhänge (Bilder, PDFs, Archive)

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Name des Anhang-Ordners | `attachments.folderName` | `.deck-anhaenge` | global | Versteckter Unterordner im Arbeitsordner der Sitzung, in dem eingefügte Bilder, PDFs und Archive landen. |
| Größtes Bild | `attachments.maxMB` | 20 MB | global | Größere Bilder werden abgelehnt. *(Bereich 1–50 MB)* |
| Größte Datei (Archiv, PDF, sonstige) | `attachments.archiveMaxMB` | 200 MB | global | Archive (zip, rar, 7z, tar, gz, bz2, xz, zst, zim), PDF-Dokumente und sonstige Dateien, die man ins Terminal zieht oder per Büroklammer anhängt. Größere bitte über den Explorer hochladen. *(Bereich 1–500 MB)* |
| Bildinfos entfernen | `attachments.stripMetadata` | An | global | Beim Hochladen Exif (u. a. Aufnahmeort/GPS, Gerät, Zeit), XMP, IPTC und Kommentare aus JPEG, PNG und WebP entfernen. Das Bild selbst bleibt unverändert, die Drehung bleibt erhalten; Prompt/Seed von ComfyUI in PNG bleiben. |
| Anhänge aufbewahren | `attachments.retentionDays` | 14 Tage | global | Ältere Anhänge löscht ein täglicher Timer. 0 = nie löschen. *(Bereich 0–3.650 Tage)* |

#### Kontingente

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Kontingente von Claude erfassen (Statuszeile) | `usage.claudeStatusline` | An | global | Claude Code meldet seine Kontingente (5 Stunden, 7 Tage) nur an die Statuszeile. AgentDeck trägt dafür in den Claude-Profilen ein eigenes Statuszeilen-Skript ein, das die Werte für das Panel „Kontingente“ merkt und die bisherige Statuszeile des Profils unverändert weiter anzeigt. Aus = die bisherige Statuszeile wird beim nächsten Sitzungsstart wiederhergestellt. |
| Profil wechseln, wenn ein Kontingent knapp wird | `ai.autoSwitch` | Aus | global | Hat das Konto einer laufenden Sitzung ein Kontingent fast verbraucht (5 Stunden, Woche oder Monat), setzt AgentDeck das Gespräch mit einem anderen Profil desselben Anbieters fort, dessen Kontingente noch frei sind (z. B. claude1 → claude2). Der Verlauf bleibt vollständig erhalten. Gewechselt wird nur, wenn die KI gerade fertig ist und seitdem nichts eingegeben wurde, nie mitten in einer Antwort. Geht für Claude, Codex und Antigravity (jedes Antigravity-Profil hat sein eigenes Google-Konto); pi hat kein Abo-Kontingent. Voraussetzung: gemeinsamer Sitzungsverlauf (KI-Sitzungen → Gedächtnis und Regeln); die nötigen Hooks trägt AgentDeck beim nächsten Sitzungsstart ein. „Nachfragen“ zeigt in der Sitzung eine Leiste mit Knopf. Hinweis: Die Anbieter erlauben nur die übliche Nutzung durch eine Person. Weitere Konten zu nutzen, um Kontingentgrenzen zu umgehen, kann gegen ihre Nutzungsbedingungen verstoßen und zur Sperre der Konten führen. Nur mit eigenen Konten und auf eigene Verantwortung. *Auswahl: Aus / Nachfragen / Automatisch.* |
| Schwelle für kurze Fenster (5 Stunden, Tag) | `ai.autoSwitchThreshold` | 90 % | global | Ab diesem Verbrauch eines kurzen Kontingentfensters wird das Profil gewechselt. *(Bereich 50–99 %)* |
| Schwelle für lange Fenster (Woche, Monat) | `ai.autoSwitchThresholdLong` | 90 % | global | Ab diesem Verbrauch eines Wochen- oder Monatskontingents wird das Profil gewechselt. Das Konto bleibt dann bis zum Zurücksetzen dieses Fensters außen vor. *(Bereich 50–99 %)* |

**Außerdem in dieser Gruppe:** Am Ende der Gruppe steht **Freigaben (Auto-Modus)**: Zeilen, die AgentDeck in die Claude-Profile schreibt, damit die Sicherheitsprüfung des Auto-Modus genannte Server, Domains und Abläufe durchlässt. Speichern verlangt dein AgentDeck-Passwort. Siehe [KI-Sitzungen](04-ai-sessions.md).

### Dateien, Editor & Vorschau

#### Explorer

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Weitere Stammordner | `files.extraRoots` | (leer) | global | Zusätzliche Ordner im Explorer (absolute Pfade unter dem Home-Ordner des App-Benutzers). Wiki und Projektordner sind immer da. |
| Ausgeblendete Namen | `files.hiddenPatterns` | `node_modules`, `.git`, `.obsidian`, `.venv`, `.deck-anhaenge`, `.deck-papierkorb` | global | Dateien und Ordner mit diesen Namen blendet der Explorer aus (Platzhalter \* und ? erlaubt). Im Explorer lassen sie sich einblenden. |
| Ausgeblendete anzeigen | `files.showHidden` | Aus | Gerät | Zeigt auch Einträge, die auf ein Ausblende-Muster passen (abgeschwächt). |
| Größter Upload | `files.uploadMaxMB` | 50 MB | global | Größere Dateien werden beim Hochladen abgelehnt. *(Bereich 1–2.048 MB)* |
| Höchstens angezeigte Einträge pro Ordner | `files.listMaxEntries` | 5.000 | global | Sehr große Ordner werden abgeschnitten (mit Hinweis). *(Bereich 100–100.000)* |
| git-Stand aktualisieren alle | `files.gitRefreshSeconds` | 30 s | Gerät | Branch und Änderungen der Projekte werden in diesem Abstand neu gelesen, solange der Explorer sichtbar ist. 0 = nur bei Änderungen. *(Bereich 0–3.600 s)* |
| Kontextmenü | `files.contextMenu` | 29 Einträge | Gerät | Einträge und Reihenfolge des Kontextmenüs im Explorer (Aktions-IDs, „-“ = Trennlinie). Unpassende Einträge werden je Datei automatisch ausgelassen. |
| Langdruck für das Kontextmenü | `files.longPressMs` | 500 ms | Gerät | Wie lange man am Handy auf einen Eintrag drücken muss. *(Bereich 250–2.000 ms)* |
| Suche: höchstens Treffer | `files.searchMaxResults` | 500 | Gerät | Die Suche (rg) bricht nach so vielen Trefferzeilen ab; je Datei höchstens 50. *(Bereich 50–10.000)* |

Ordner mit mehr als 2.000 Einträgen werden nicht live überwacht (dann nur „Aktualisieren“; fest eingestellt).

#### Editor

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Zeilenumbruch | `editor.lineWrap` | Aus | Gerät | Lange Zeilen im Editor umbrechen. Für Markdown gilt „Zeilenumbruch in Markdown“. |
| Zeilenumbruch in Markdown | `editor.lineWrapMarkdown` | An | Gerät | – |
| Von außen geänderte Dateien neu laden | `editor.autoReload` | An | Gerät | Ohne eigene ungespeicherte Änderungen wird die Datei automatisch neu geladen, sonst erscheint ein Hinweis. |
| Markdown-Vorschau neben dem Editor | `editor.markdownPreview` | Aus | Gerät | Startwert; im Editor jederzeit umschaltbar. |

#### Vorschau

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Größte Textdatei | `preview.maxMB` | 2 MB | global | Größere Dateien zeigen Vorschau und Editor nur mit Hinweis (auf Wunsch trotzdem öffnen). *(Bereich 0,1–20 MB)* |
| Größtes Bild in der Vorschau | `preview.imageMaxMB` | 20 MB | global | – *(Bereich 1–200 MB)* |
| Tiefe eingebetteter Notizen | `preview.embedDepth` | 2 | global | Wie tief ![[Notiz]]-Einbettungen ineinander aufgelöst werden. *(Bereich 0–5)* |
| Skripte in HTML-Ansichten | `preview.htmlScripts` | An | Gerät | HTML-Dateien laufen abgeschottet (eigene Herkunft, kein Zugriff auf AgentDeck oder die Anmeldung). Aus: nur Darstellung, keine Skripte. |

Die Farben für Code in der Vorschau stellst du unter **Darstellung & Layout → Farben und Theme** ein.

#### Papierkorb

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Name des Papierkorbs | `editor.trashFolder` | `.deck-papierkorb` | global | Gelöschte Dateien landen in diesem Ordner im Stammordner (Unterordner mit Datum und Uhrzeit). |
| Papierkorb aufbewahren | `editor.trashRetentionDays` | 30 Tage | global | Ältere Einträge im Papierkorb löscht der tägliche Aufräum-Timer endgültig. 0 = nie automatisch löschen. *(Bereich 0–3.650 Tage)* |

#### Windows-Laufwerksbuchstaben

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Windows-Laufwerk für das Wiki | `files.windowsDriveWiki` | `W:` | Gerät | Für „Windows-Pfad kopieren“ und anklickbare Windows-Pfade im Terminal (Samba-Freigabe „wiki“). |
| Windows-Laufwerk für die Projekte | `files.windowsDriveProjects` | `P:` | Gerät | Für „Windows-Pfad kopieren“ und anklickbare Windows-Pfade im Terminal (Samba-Freigabe „projekte“). |

**Außerdem in dieser Gruppe:** Nach „Windows-Laufwerksbuchstaben“ folgt **Netzlaufwerke**: Befehle zum Verbinden unter Windows und das Samba-Passwort. Siehe [Netzlaufwerke und SSH](09-network-drives-and-ssh.md).

### Projekte & Wiki

#### Projekte

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Nicht in die Gesamtstatistik | `stats.excludeFromTotals` | Aus | Projekt | Dieses Projekt zählt in der Statistik aller Projekte nicht mit (z. B. Tests, Kopien, fremde Projekte). Wird im Datenordner von AgentDeck gespeichert, nicht im Projekt. |
| Archiv-Ordner | `projects.archiveFolder` | `_archiv` | global | Unterordner im Projektordner, in den „Archivieren“ ein Projekt verschiebt. Gibt es schon einen Ordner mit anderer Groß-/Kleinschreibung (z. B. \_Archiv), wird dieser benutzt. |
| Name der Regeldatei | `projects.rulesFile` | CLAUDE.md (Claude Code) | global | Dateiname der optionalen Regeldatei für neue Projekte (Vorlage: shared/defaults/project-rules.md). *Auswahl: CLAUDE.md (Claude Code) / AGENTS.md (Codex u. a.).* |
| Regeldatei standardmäßig anlegen | `projects.rulesByDefault` | An | global | Im Dialog „Neues Projekt“ ist „Regeldatei anlegen“ vorausgewählt. |
| Projektliste aktualisieren alle | `projects.refreshSeconds` | 30 s | Gerät | Branch, Änderungen und letzte Änderung werden in diesem Abstand neu gelesen, solange das Panel sichtbar ist. 0 = nur von Hand. *(Bereich 0–3.600 s)* |

#### Wiki

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Leeres Wiki aus der Vorlage anlegen | `wiki.createTemplate` | An | global | Nur bei einer Neuinstallation: Ist der Vault-Ordner beim ersten Start leer, legt AgentDeck einmalig ein fertiges Wiki an (Schema CLAUDE.md, index.md, log.md, Todo.md, sessions.md, Ordner, Hooks, gemeinsames Gedächtnis, git). Updates legen im Wiki nie etwas an, ein vorhandenes Wiki wird nie verändert. |
| Vorab-Sicherung vor Sitzungen mit Wiki-Zugriff | `wiki.backupBeforeSession` | An | global | Vor jeder KI-Sitzung im Wiki oder mit „Wiki einbinden“ werden ungesicherte Änderungen im Vault angezeigt und als Commit „Manuelle Änderung – &lt;Datum&gt;“ gesichert. Danach zeigt das Wiki-Panel genau die Änderungen der Sitzung. |
| Automatisch gepflegte Dateien | `wiki.autoFiles` | `sessions.md` | global | Dateien im Wiki, die Werkzeuge selbst schreiben (z. B. sessions.md per Hook). Ihre Änderungen werden vor einer Sitzung still mitgesichert („Automatisch aktualisiert – …“) und lösen keine Rückfrage aus. Pfade relativ zum Wiki, eine Zeile je Datei. |
| Zuletzt geänderte Notizen | `wiki.recentCount` | 25 | Gerät | So viele Notizen zeigt das Wiki-Panel unter „Zuletzt geändert“. *(Bereich 5–200)* |
| Einträge im Verlauf | `wiki.historyCount` | 50 | Gerät | So viele Commits zeigt der Verlauf im Wiki-Panel. *(Bereich 10–1.000)* |
| Schnellzugriff | `wiki.quickLinks` | `index.md`, `log.md`, `Todo.md`, `sessions.md`, `CLAUDE.md` | global | Dateien im Vault (Pfad relativ zum Vault), die das Wiki-Panel oben als Knöpfe zeigt. |

#### Wiki-Sicherungen

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Wiki automatisch sichern | `wiki.snapshots` | Täglich | global | Sichert das ganze Wiki samt git-Verlauf in einen eigenen Ordner. Unveränderte Dateien brauchen dabei keinen zusätzlichen Platz; ohne Änderung entsteht keine neue Sicherung. Ansehen und Zurückholen gleich darunter oder im Wiki-Panel unter „Sicherungen“. *Auswahl: Täglich / Wöchentlich / Aus.* |
| Automatische Wiki-Sicherungen behalten | `wiki.snapshotKeep` | 14 | global | So viele automatische Sicherungen bleiben, ältere werden gelöscht. Von Hand angelegte bleiben, bis du sie löschst. *(Bereich 1–365)* |
| Ordner für Wiki-Sicherungen | `wiki.snapshotDir` | (leer) | global | Vollständiger Pfad auf dem Server, nicht im Wiki. Leer = im Datenordner von AgentDeck. Schreiben darf AgentDeck nur dort und unter dem Home-Ordner; für ein anderes Laufwerk dieses z. B. unter dem Home-Ordner einhängen. Vorhandene Sicherungen ziehen beim Ändern nicht mit um. |

Darunter steht dieselbe Liste wie im Wiki-Panel: **Jetzt sichern**, vergleichen, zurückholen, herunterladen, löschen. Siehe [Wiki und Gedächtnis](10-wiki-and-memory.md#sicherungen-des-ganzen-wikis).

### GPU-Aufträge

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Abfrageintervall des Workers | `gpu.pollSeconds` | 10 s | global | So oft fragt der GPU-Worker auf dem Windows-PC nach neuen Aufträgen und meldet sich (Herzschlag). Der Worker übernimmt den Wert beim nächsten Herzschlag. *(Bereich 3–300 s)* |
| Erlaubte Netze für den Worker | `gpu.workerNetworks` | (leer) | global | IPv4-Netze (z. B. 192.168.1.0/24), aus denen der Worker die Worker-Schnittstelle erreichen darf. Leer = LAN- und VPN-Netze aus /etc/agentdeck/config.json. Zugriffe über den Proxy zählen mit der echten Adresse (trustProxy). |
| Beendete Aufträge in der Liste | `gpu.keepFinished` | 30 | global | So viele beendete Aufträge (fertig, Fehler, abgebrochen, abgelehnt) zeigt das GPU-Panel, die neuesten zuerst. Ältere bleiben gespeichert, bis man sie entfernt. *(Bereich 0–500)* |
| Render-Gerät für Blender (Cycles) | `gpu.blenderDevice` | Automatisch (beste erkannte Grafikkarte) | global | Wird als --cycles-device übergeben, wenn der Auftrag selbst keins nennt. „Automatisch“ nimmt die schnellste Grafikkarte, die Blender auf dem PC des Workers findet (die Liste steht im GPU-Panel): OPTIX vor CUDA (NVIDIA; OPTIX ab GTX 900, am schnellsten mit RTX), HIP (AMD), oneAPI (Intel Arc), Metal (Mac). Ohne Grafikkarte oder mit einem Worker vor 0.14 gilt die Einstellung in Blender. Sind mehrere Karten desselben Verfahrens eingebaut, rendert Blender mit allen. *Auswahl: Automatisch (beste erkannte Grafikkarte) / wie in Blender eingestellt / HIP (AMD) / OPTIX (NVIDIA) / CUDA (NVIDIA) / oneAPI (Intel) / Metal (Mac) / CPU.* |
| Popup bei neuen Freigaben | `gpu.approvalPopup` | An | Gerät | Wartet ein GPU-Auftrag auf Freigabe, erscheint unten rechts ein Hinweis mit Prüfen, Freigeben, Ablehnen und „Alle dieser Sitzung freigeben“. Die Anzeige „Freigaben“ oben blinkt in jedem Fall. |
| Vor Blender den Grafikspeicher von ComfyUI freigeben | `gpu.freeComfyBeforeBlender` | An | global | Läuft ComfyUI, bittet der Worker es vor jedem Blender-Auftrag, Modelle aus dem Grafikspeicher zu entladen (/free). ComfyUI lädt sie beim nächsten eigenen Auftrag wieder. |
| Blender-Aufträge automatisch freigeben | `gpu.autoApprove.blender` | Aus | Projekt | Achtung: Blender-Aufträge können Python-Skripte auf dem Windows-PC ausführen. Nur für einzelne, vertrauenswürdige Projekte einschalten (Projekt-Einstellungen). Standard: aus, jeder Auftrag wartet auf Freigabe. |
| ComfyUI-Aufträge automatisch freigeben | `gpu.autoApprove.comfy` | Aus | Projekt | Achtung: Aufträge laufen dann ohne Blick auf den Workflow. Nur für einzelne Projekte einschalten (Projekt-Einstellungen). Standard: aus. |

#### PC ein- und ausschalten

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| MAC-Adresse des PCs | `gpu.wol.mac` | (leer) | global | Ziel für das Einschalten per Wake on LAN, z. B. 00:11:22:aa:bb:cc. Leer = die Adresse, die der Worker (ab 0.16) zuletzt gemeldet hat; sie steht im GPU-Panel. |
| Broadcast-Adresse für Wake on LAN | `gpu.wol.broadcast` | (leer) | global | Dorthin schickt AgentDeck das Startsignal, z. B. 192.168.1.255. Leer = alle Netze, in denen AgentDeck selbst hängt. AgentDeck und der PC müssen im selben Netz sein. |
| UDP-Port für Wake on LAN | `gpu.wol.port` | 9 | global | Üblich sind 9 und 7. *(Bereich 1–65.535)* |
| Vorwarnzeit beim Herunterfahren | `gpu.shutdownDelaySeconds` | 60 s | global | So lange zeigt Windows die Warnung, bevor der PC herunterfährt. In dieser Zeit lässt es sich im GPU-Panel oder am PC (shutdown /a) abbrechen. Danach schließt Windows alle Programme, Ungespeichertes geht verloren. *(Bereich 30–600 s)* |

Ohne Herzschlag zeigt AgentDeck den Worker nach etwa dem 4,5-fachen Abfrageintervall als offline, frühestens nach 15 Sekunden (beim Standard von 10 s also nach 45 s). Diese Gruppe gibt es nur im Modus Expert.

### Benachrichtigungen

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Benachrichtigen, wenn eine KI fertig ist oder wartet | `notify.enabled` | An | global | Claude Code, Codex und pi melden sich über Hooks, die AgentDeck in die Profile einträgt (beim nächsten Start einer Sitzung). Antigravity erkennt AgentDeck an der Stille im Terminal. Die Meldung erscheint als Popup in AgentDeck und als Push auf Geräten, auf denen Push eingerichtet ist und AgentDeck gerade nicht offen ist. Wer die Sitzung gerade vor sich hat und dort tippt, bekommt keine Meldung. |
| Benachrichtigungen stummschalten | `notify.muted` | Aus | global | Schaltet alle Meldungen „fertig“ und „wartet“ vorübergehend ab (Popup und Push auf allen Geräten), ohne die Hooks auszutragen. Schalter auch oben rechts neben dem Schloss (Glocke). |
| Bei „fertig“ | `notify.onDone` | An | global | Meldung, wenn die KI eine Antwort abgeschlossen hat. |
| Bei „wartet auf dich“ | `notify.onWaiting` | An | global | Meldung, wenn die KI eine Freigabe, Auswahl oder Antwort von dir braucht. |
| Stille-Erkennung (Antigravity) | `notify.silenceSeconds` | 20 s | global | Antigravity hat keinen Hook: AgentDeck meldet „wartet“, wenn die Sitzung nach deiner letzten Eingabe noch gearbeitet hat und dann so lange still ist. *(Bereich 5–600 s)* |
| Popup in AgentDeck (dieses Gerät) | `notify.popup` | An | Gerät | Meldung unten rechts mit Knopf „Zur Sitzung“. Ist die Seite im Hintergrund und kein Push eingerichtet, zeigt der Browser eine Systemmeldung (nach Erlaubnis). |

**Außerdem in dieser Gruppe:** Darunter: **Push auf diesem Gerät** – Push einrichten, testen und abschalten. Siehe [Benachrichtigungen](12-notifications.md).

### System, Updates & Firewall

Oben in der Gruppe stehen **AgentDeck-Updates** (Zweig, Version, Jetzt prüfen), **Neustart der VM** und **Systempakete (apt)**. Siehe [Updates und System](13-updates-and-system.md).

#### Fehler melden

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Ziel für Fehlermeldungen (GitHub-Repo) | `bugs.repo` | `Ice-Cue/AgentDeck` | global | Wohin „Fehler melden“ führt, als besitzer/repo. AgentDeck öffnet dort die GitHub-Seite für ein neues Issue, vorausgefüllt; abgeschickt wird auf GitHub. Das Repo braucht die Issue-Formulare fehler.yml und idee.yml (wie im AgentDeck-Repo), sonst erscheint ein leeres Formular. Standard ist das AgentDeck-Repo selbst. |

#### Firewall

Diesen Abschnitt gibt es nur, wenn die Firewall installiert ist (`install.sh --with-firewall`), und nur im Modus Expert. Bis auf „Laufende Server als Popup anzeigen“ erscheinen die Einstellungen nur, wenn „Ports von Test-Servern automatisch öffnen“ an ist.

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Ports von Test-Servern automatisch öffnen | `firewall.autoOpen` | An | global | Startet ein Programm von AgentDeck (Terminal, KI-Sitzung) einen Server, öffnet die Firewall der VM dessen Port für LAN und WireGuard; endet der Server, wird der Port wieder geschlossen. Braucht install.sh --with-firewall. Der Server muss auf allen Adressen lauschen (z. B. --host 0.0.0.0), nicht nur auf 127.0.0.1. |
| Kleinster Port | `firewall.portMin` | 3.000 | global | Nur Ports in diesem Bereich werden automatisch geöffnet. Liegt vor der VM eine weitere Firewall (z. B. Proxmox), muss sie diesen Bereich aus LAN und WireGuard durchlassen. *(Bereich 1.024–65.535)* |
| Größter Port | `firewall.portMax` | 9.999 | global | Ab 32768 vergibt Linux zufällige Ports (z. B. interne Ports der KI-Programme); die sollten außerhalb des Bereichs bleiben. *(Bereich 1.024–65.535)* |
| Nie automatisch öffnen | `firewall.excludePorts` | (leer) | global | Ports oder Bereiche, je Zeile einer (z. B. 5432 oder 6000-6100). Der Port von AgentDeck, SSH und SMB sind ohnehin ausgenommen. |
| Immer offen | `firewall.alwaysOpen` | (leer) | global | Diese Ports sind für LAN und WireGuard offen, auch wenn gerade kein Server darauf läuft (je Zeile ein Port oder Bereich, ab 1024). |
| Schließen nach | `firewall.closeDelay` | 20 s | global | So lange bleibt ein Port nach dem Ende des Servers noch offen, damit ein Neustart (z. B. nach einer Code-Änderung) ohne Lücke durchgeht. *(Bereich 0–3.600 s)* |
| Laufende Server als Popup anzeigen | `firewall.serverPopup` | An | Gerät | Solange ein Server im Portbereich läuft, zeigt ein Fenster unten rechts Port, Programm, Zustand, Link und „Beenden“. Schließen blendet es aus, bis ein weiterer Server startet. |
| Meldung beim Öffnen und Schließen | `firewall.notify` | An | Gerät | Zeigt eine kurze Meldung mit Port und Programm, wenn AgentDeck einen Port öffnet oder schließt. |

**Außerdem im Abschnitt Firewall:** Darunter: **Zustand** der Firewall und **Server von AgentDeck** mit Port, Programm, Zustand, Link und **Beenden**. Siehe [Sicherheit und Zugang](15-security-and-access.md).

### Tastenkürzel

**In dieser Gruppe:** Diese Gruppe gibt es nur im Modus Expert. Sie hat keine Einstellungen aus dem Schema, nur den Kürzel-Editor: Aktion suchen, **+ Kürzel** anklicken und die Tasten drücken; **Kürzel entfernen**, **Auf Standard zurücksetzen** oder **Alle auf Standard**. Mit **Nur belegte anzeigen** blendest du Aktionen ohne Kürzel aus. Konflikte werden oben aufgelistet. Kürzel gelten für dieses Gerät.

### Konto, Geräte & Sicherung

#### Anmeldung

| Einstellung | Schlüssel | Standard | Ebene | Beschreibung |
|---|---|---|---|---|
| Gültigkeit einer Anmeldung | `auth.sessionHours` | 12 h | global | Nach dieser Zeit muss man sich neu anmelden. Gilt für neue Anmeldungen. Mit „unbegrenzt“ bleiben Geräte angemeldet, bis man sich abmeldet oder sie unter „Geräte“ abmeldet: Browser lassen eine Anmeldung höchstens 400 Tage gelten, AgentDeck verlängert sie darum bei jeder Nutzung (höchstens einmal am Tag). Achtung: Wer ein entsperrtes Gerät in die Hand bekommt, hat dann dauerhaft Zugriff auf Terminals und Dateien. *(Bereich 0,25–720 h, oder unbegrenzt = 0)* |

**Außerdem in dieser Gruppe:** Vor der Einstellung steht **Konto** mit **Passwort ändern** und **Geräte abmelden**, danach die Liste **Geräte**, **Desktop-App**, **Export / Import** und **JSON (alle Einstellungen als Text)** (nur im Modus Expert). Siehe [Sicherheit und Zugang](15-security-and-access.md); Export, Import und JSON sind [oben](#export-import-und-json) beschrieben.
