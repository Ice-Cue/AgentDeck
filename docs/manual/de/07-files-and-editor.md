[English](../en/07-files-and-editor.md) | [Deutsch](../de/07-files-and-editor.md)

[← Zur Übersicht](README.md)

# Dateien, Editor und Vorschau

AgentDeck bringt alles mit, um Dateien auf dem Server direkt im Browser zu sehen und zu bearbeiten: den **Explorer** (Dateibaum), den **Editor**, die **Vorschau**, die **Galerie** für Bilder und die **Änderungsansicht** (Diff). So kannst du nachsehen, was eine KI-Sitzung gerade geändert hat, Notizen im Wiki lesen oder schnell eine Datei korrigieren, ohne ein anderes Programm zu öffnen.

Alle Bereiche öffnest du über die Bereichsleiste oder die Befehlspalette (siehe [Die Oberfläche](03-interface.md)).

## Explorer

### Stammordner

Der Explorer zeigt oben mehrere **Stammordner**:

- **Wiki**: dein Vault (das Wiki, siehe [Wiki und Gedächtnis](10-wiki-and-memory.md)).
- **Projekte**: der Projektordner mit allen Projekten (siehe [Projekte](08-projects.md)).
- **Weitere Stammordner**, falls du welche eingetragen hast.
- **Ordner auf SSH-Hosts**, falls du im Panel **SSH-Hosts** Ordner hinterlegt hast (siehe [Netzlaufwerke und SSH](09-network-drives-and-ssh.md)).

Wiki und Projekte sind immer da und hervorgehoben. Neben jedem Stammordner steht ein Kärtchen mit dem Ziel: **lokal** für Ordner auf dem Server selbst, sonst der Name des SSH-Hosts. Fehlt ein Stammordner auf der Platte, erscheint **fehlt**.

So fügst du einen weiteren Stammordner hinzu:

1. Öffne **Einstellungen → Dateien, Editor & Vorschau**.
2. Trage unter **Weitere Stammordner** (`files.extraRoots`, Standard: leer) einen absoluten Pfad ein, eine Zeile je Ordner.
3. Der Ordner muss unter dem Home-Ordner des App-Benutzers liegen (z. B. `/home/deck/…`). Andere Pfade werden nicht angezeigt.

> **Hinweis:** Manche Orte sind aus Sicherheitsgründen immer gesperrt und unsichtbar, z. B. `~/.ssh`, die Profilordner der KI-Programme und private SSH-Schlüssel. Verweise (Symlinks), die aus einem Stammordner hinausführen, siehst du abgeschwächt mit einem durchgestrichenen Ketten-Symbol; öffnen lassen sie sich nicht. Mehr dazu in [Sicherheit und Zugriff](15-security-and-access.md).

### Im Baum bewegen

- **Klick auf einen Ordner** klappt ihn auf oder zu. Ordner werden erst beim Aufklappen geladen.
- **Klick auf eine Datei** öffnet sie im Editor, Bilder, Videos und Audio in der Vorschau.
- **Tastatur:** Pfeiltasten hoch/runter wählen, rechts/links klappen auf und zu, Enter öffnet, die Kontextmenü-Taste oder Umschalt+F10 öffnet das Kontextmenü.
- Wenn du mit der Maus über einem Eintrag bleibst, siehst du Pfad, Größe und Änderungszeit.

Oben im Explorer findest du drei Knöpfe:

| Knopf | Wirkung |
|---|---|
| Auge (**Ausgeblendete anzeigen** / **Ausgeblendete verbergen**) | blendet ausgeblendete Einträge ein oder aus |
| **Alle zuklappen** | klappt den ganzen Baum zu |
| **Neu laden** | liest alle Stammordner und offenen Ordner neu ein |

Aufgeklappte Ordner werden live überwacht: Ändert eine KI-Sitzung eine Datei, siehst du das sofort. Bei sehr großen Ordnern steht **Großer Ordner: keine Live-Aktualisierung.**; dort hilft **Neu laden**.

> **Tipp:** Ist **Explorer folgt aktiver Datei** an (**Einstellungen → Darstellung & Layout → Layout**, `ui.coupling.explorerFollowsFile`, Standard: an), klappt der Explorer automatisch bis zur Datei auf, die du gerade im Editor bearbeitest.

### Ausgeblendete Dateien

Manche Namen blendet der Explorer standardmäßig aus, damit der Baum übersichtlich bleibt: `node_modules`, `.git`, `.obsidian`, `.venv`, `.deck-anhaenge` und `.deck-papierkorb`.

- Mit dem **Auge** oben im Explorer zeigst du sie trotzdem an (abgeschwächt). Das merkt sich AgentDeck pro Gerät (`files.showHidden`, Standard: aus).
- Die Liste änderst du unter **Einstellungen → Dateien, Editor & Vorschau → Ausgeblendete Namen** (`files.hiddenPatterns`). Platzhalter `*` und `?` sind erlaubt.

### git-Markierungen

Liegt ein Ordner in einem git-Projekt, zeigt der Explorer daneben ein kleines Kärtchen:

- den **Branch**,
- die Zahl der **nicht eingecheckten Änderungen**,
- **↑** Commits, die noch nicht hochgeladen sind, und **↓** neuere Commits auf dem Server.

Den git-Stand liest AgentDeck regelmäßig neu, solange der Explorer sichtbar ist. Den Abstand stellst du unter **Einstellungen → Dateien, Editor & Vorschau → git-Stand aktualisieren alle** ein (`files.gitRefreshSeconds`, Standard: 30 s, 0 = nur bei Änderungen).

### Kontextmenü

Mit **Rechtsklick** auf einen Eintrag öffnest du das Kontextmenü, am Handy durch **langes Drücken** (Dauer: `files.longPressMs`, Standard: 500 ms). Es zeigt nur die Einträge, die zur gewählten Datei bzw. zum Ordner passen:

| Eintrag | Wofür |
|---|---|
| **Projekt-Infos …**, **Projekt-Statistik …**, **Zu GitHub hochladen …** | nur bei Projektordnern, siehe [Projekte](08-projects.md) |
| **Im Editor öffnen** / **In Vorschau öffnen** | Datei anzeigen bzw. bearbeiten |
| **KI hier starten …** | neue KI-Sitzung in diesem Ordner (nicht auf SSH-Hosts), siehe [KI-Sitzungen](04-ai-sessions.md) |
| **Shell hier öffnen** | Terminal in diesem Ordner; auf SSH-Hosts eine SSH-Shell |
| **Neue Datei …** / **Neuer Ordner …** | im gewählten Ordner bzw. neben der gewählten Datei anlegen |
| **Umbenennen …** | neuen Namen vergeben |
| **Verschieben nach …** | Eintrag in einen anderen Ordner verschieben |
| **In den Papierkorb** | Eintrag in den Papierkorb verschieben |
| **Papierkorb …** | Papierkorb dieses Stammordners anzeigen und Einträge wiederherstellen (bei Stammordnern und am Papierkorb-Ordner) |
| **Pfad kopieren** / **Windows-Pfad kopieren** | Pfad in die Zwischenablage |
| **Herunterladen** | Datei auf deinen Rechner laden |
| **Hochladen …** | Dateien von deinem Rechner in diesen Ordner laden |
| **In aktive Sitzung einfügen** | Pfad (bzw. Bild) in die zuletzt benutzte Terminal-Sitzung schreiben, ohne Enter |
| **Blender-Auftrag erstellen …** / **ComfyUI-Auftrag erstellen …** | bei `.blend`- bzw. `.json`-Dateien in Projekten, siehe [GPU-Aufträge](11-gpu-jobs.md) |
| **Als Galerie zeigen** | Bilder des Ordners in der Galerie |
| **Änderungen (git) anzeigen** | Änderungsansicht für Dateien in git-Projekten |
| **Neu laden** | Ordnerinhalt neu lesen |

Welche Einträge in welcher Reihenfolge erscheinen, legst du unter **Einstellungen → Dateien, Editor & Vorschau → Kontextmenü** fest (`files.contextMenu`, Liste von Aktions-IDs wie `file.rename`, `-` steht für eine Trennlinie).

### Hochladen per Ziehen

1. Ziehe eine oder mehrere Dateien aus deinem Datei-Manager auf einen **Ordner** im Explorer. Ziehst du sie auf eine Datei, landen sie in deren Ordner.
2. Der Zielordner wird hervorgehoben; lass die Dateien los.
3. Gibt es schon eine Datei mit gleichem Namen, fragt AgentDeck, ob sie **überschrieben** werden soll. Ohne deine Zustimmung wird nichts überschrieben.

Alternativ: Rechtsklick auf einen Ordner → **Hochladen …** und Dateien auswählen.

Dateien über der Grenze **Größter Upload** (`files.uploadMaxMB`, Standard: 50 MB) werden abgelehnt.

### Umbenennen und Verschieben

1. Rechtsklick auf die Datei oder den Ordner → **Umbenennen …**.
2. Neuen Namen eingeben und **Umbenennen** wählen.

Umbenennen ändert nur den Namen im selben Ordner. Ist der Name schon vergeben, passiert nichts. Bei Projektordnern läuft das Umbenennen über die Projekt-Funktion, damit Einstellungen, Zeiterfassung und GPU-Aufträge mitziehen (siehe [Projekte](08-projects.md)).

**In einen anderen Ordner verschieben:**

- **Ziehen und Ablegen:** Datei oder Ordner mit der Maus im Explorer auf den Zielordner ziehen (oder auf eine Datei in diesem Ordner). Das Ziel wird beim Ziehen hervorgehoben.
- **Kontextmenü:** Rechtsklick → **Verschieben nach …**, den Zielordner als Pfad im Stammordner eingeben (leer = oberste Ebene) und **Verschieben** wählen.

Verschieben geht auch zwischen den Stammordnern desselben Rechners (z. B. vom Wiki in ein Projekt), aber nicht zwischen der VM und einem SSH-Host. Überschrieben wird nie: Gibt es im Zielordner schon einen Eintrag mit demselben Namen, lehnt AgentDeck ab. Einen Ordner in sich selbst zu verschieben geht nicht. Projektordner selbst benennst oder archivierst du über die Projekt-Funktionen (siehe [Projekte](08-projects.md)).

### Papierkorb und Wiederherstellen

Der Explorer löscht nichts endgültig. Platz wird erst frei, wenn der Papierkorb geleert wird: nach Ablauf der eingestellten Tage oder von Hand unter [Speicherplatz](13-updates-and-system.md#speicherplatz-aufräumen). **In den Papierkorb** verschiebt den Eintrag in einen Ordner im selben Stammordner:

```
<Stammordner>/.deck-papierkorb/<Datum_Uhrzeit>/<ursprünglicher Pfad>
```

So gehst du vor:

1. Rechtsklick → **In den Papierkorb**.
2. Mit **Verschieben** bestätigen. Eine Meldung zeigt, wohin der Eintrag verschoben wurde.

**Wiederherstellen:**

1. Rechtsklick auf den Stammordner (z. B. **Wiki**) oder auf den Papierkorb-Ordner → **Papierkorb …**.
2. Die Liste zeigt jede gelöschte Datei und jeden gelöschten Ordner mit ursprünglichem Pfad und Zeitpunkt. Bei vielen Einträgen lässt sie sich filtern.
3. Neben dem Eintrag auf **Wiederherstellen** klicken. Er kommt an seinen ursprünglichen Platz zurück; fehlende Elternordner werden wieder angelegt.
4. Ist der Name dort inzwischen vergeben, wird er z. B. als `notizen (wiederhergestellt).md` zurückgelegt; eine Meldung nennt den neuen Namen.

Einstellungen dazu unter **Einstellungen → Dateien, Editor & Vorschau → Papierkorb**:

| Einstellung | Schlüssel | Standard | Wirkung |
|---|---|---|---|
| **Name des Papierkorbs** | `editor.trashFolder` | `.deck-papierkorb` | Ordnername im Stammordner |
| **Papierkorb aufbewahren** | `editor.trashRetentionDays` | 30 Tage | ältere Einträge löscht der tägliche Aufräum-Timer endgültig; 0 = nie |

> **Hinweis:** Einträge, die schon im Papierkorb liegen, lassen sich nicht noch einmal „in den Papierkorb“ verschieben. Endgültig löschen musst du sie von Hand, oder du wartest auf den Aufräum-Timer.

### Pfad und Windows-Pfad kopieren

- **Pfad kopieren** legt den vollständigen Pfad auf dem Server in die Zwischenablage, z. B. `/home/deck/projekte/Mein-Projekt/README.md`.
- **Windows-Pfad kopieren** macht daraus den Pfad auf deinem Netzlaufwerk, z. B. `P:\Mein-Projekt\README.md`. Das funktioniert für **Wiki** und **Projekte**.

Die Laufwerksbuchstaben stellst du unter **Einstellungen → Dateien, Editor & Vorschau → Windows-Laufwerksbuchstaben** ein:

| Einstellung | Schlüssel | Standard |
|---|---|---|
| **Windows-Laufwerk für das Wiki** | `files.windowsDriveWiki` | `W:` |
| **Windows-Laufwerk für die Projekte** | `files.windowsDriveProjects` | `P:` |

Die Buchstaben gelten pro Gerät. Sie sorgen auch dafür, dass Windows-Pfade im Terminal anklickbar sind.

## Editor

Der Editor öffnet Textdateien in Tabs. Er erkennt die Sprache automatisch und färbt den Code ein.

- **Öffnen:** Datei im Explorer anklicken oder per Kontextmenü **Im Editor öffnen**.
- **Tabs schließen:** mit dem **×** am Tab oder per Mittelklick. Hat ein Tab ungespeicherte Änderungen, fragt AgentDeck: **Speichern** oder **Verwerfen**.
- Ein **●** im Tab zeigt ungespeicherte Änderungen, ein **!** zeigt, dass die Datei von außen geändert wurde.
- **Suchen und Ersetzen:** Strg+F.
- **Zeilenumbruch** schaltest du mit dem Knopf oben um. Startwerte: **Einstellungen → Dateien, Editor & Vorschau → Editor → Zeilenumbruch** (`editor.lineWrap`, Standard: aus) und **Zeilenumbruch in Markdown** (`editor.lineWrapMarkdown`, Standard: an).
- In Markdown-Dateien schlägt `[[` passende Notizen vor.
- Eine `.editorconfig` im Projekt wird beachtet (Einrückung, Zeilenenden, Leerzeichen am Zeilenende, Zeilenumbruch am Dateiende).
- Läuft eine KI-Sitzung im Ordner der Datei, siehst du oben **KI arbeitet hier: …** als Warnung.

**Daneben anzeigen:** Bei Markdown blendet der Knopf **Markdown-Vorschau daneben** eine Live-Vorschau ein. Bei HTML-Dateien zeigt **Gerenderte Seite daneben (aktualisiert beim Speichern)** die Seite neben dem Code. Startwert: **Markdown-Vorschau neben dem Editor** (`editor.markdownPreview`, Standard: aus).

Große Dateien (über **Größte Textdatei**, `preview.maxMB`, Standard: 2 MB) öffnet der Editor erst nach Klick auf **Trotzdem öffnen**. Binärdateien lassen sich nicht bearbeiten.

### Speichern

1. Drücke **Strg+S** oder klicke auf den Knopf **Speichern (Strg+S)**.
2. Eine Meldung bestätigt **… gespeichert**.

Beim Speichern prüft AgentDeck, ob die Datei auf der Platte noch der Stand ist, den du geöffnet hast. Nur dann wird gespeichert.

### Konflikte bei Änderungen von außen

Oft ändert eine KI-Sitzung dieselbe Datei, während du sie offen hast. Der Editor geht so damit um:

**Du hast keine eigenen Änderungen:** Die Datei wird automatisch neu geladen (Einstellung **Von außen geänderte Dateien neu laden**, `editor.autoReload`, Standard: an, unter **Einstellungen → Dateien, Editor & Vorschau → Editor**).

**Du hast eigene, ungespeicherte Änderungen:** Oben erscheint ein Hinweis **Die Datei wurde außerhalb geändert und du hast eigene Änderungen.** mit drei Knöpfen:

- **Neu laden**: lädt den Stand von der Platte; deine Änderungen gehen verloren.
- **Vergleichen**: öffnet die Änderungsansicht **Auf der Platte ↔ Deine Fassung**.
- **Ausblenden**: blendet den Hinweis aus.

**Du speicherst trotzdem:** Dann fragt der Editor **… wurde inzwischen geändert** und bietet an:

1. **Unterschiede ansehen**: zeigt, was sich unterscheidet.
2. **Neu laden (eigene Änderungen verwerfen)**.
3. **Überschreiben**: schreibt deine Fassung über die Datei auf der Platte.

Wurde die Datei gelöscht oder verschoben, steht dort **Die Datei wurde gelöscht oder verschoben. Speichern legt sie neu an.**

> **Tipp:** Bearbeite eine Datei am besten nicht gleichzeitig mit einer KI-Sitzung. Der Editor in AgentDeck erkennt Konflikte, Programme unter Windows (z. B. über das Netzlaufwerk) tun das nicht.

## Vorschau

Die **Vorschau** zeigt Dateien fertig dargestellt an. Oben findest du **Zurück** (zur vorher angezeigten Datei), den Ketten-Knopf **Dem Editor folgen**, **Im Editor öffnen** und **Neu laden**. Ändert sich die Datei, lädt die Vorschau von selbst neu.

Folgt die Vorschau dem Editor, zeigt sie immer die Datei, die du gerade bearbeitest. Startwert: **Vorschau folgt Editor** (**Einstellungen → Darstellung & Layout → Layout**, `ui.coupling.previewFollowsEditor`, Standard: an).

### Markdown

Markdown wird mit Obsidian-Schreibweise dargestellt:

- **Wikilinks** `[[Notiz]]`, auch mit Alias und Überschrift. Klick öffnet die Notiz in der Vorschau, Strg+Klick im Editor. Nicht auflösbare Links sind rot.
- **Einbettungen** `![[Notiz]]` und `![[bild.png]]`. Wie tief eingebettete Notizen aufgelöst werden: **Tiefe eingebetteter Notizen** (`preview.embedDepth`, Standard: 2).
- **Callouts**, **Frontmatter** als Tabelle, **#Tags**, `==Markierung==` und **Aufgabenlisten**.
- Unter der Notiz stehen die **Rückverweise**: alle Notizen, die auf diese Notiz verlinken.

Rohes HTML in Markdown-Notizen wird nicht ausgeführt.

### Code und Text

Andere Textdateien zeigt die Vorschau mit Zeilennummern und Farben. Das Farbschema stellst du unter **Einstellungen → Darstellung & Layout → Farben und Theme → Farben für Code in der Vorschau** ein (`preview.codeTheme`, Standard: **Automatisch**, folgt Hell/Dunkel).

### HTML

HTML-Dateien kannst du umschalten zwischen **Ansicht** (die gerenderte Seite) und **Quelltext**. Die Seite läuft abgeschottet: Sie hat keinen Zugriff auf AgentDeck oder deine Anmeldung. Mit **Skripte in HTML-Ansichten** (`preview.htmlScripts`, Standard: an) legst du fest, ob JavaScript in der Seite laufen darf; aus heißt nur Darstellung.

### Videos und Audio

Videos (MP4, M4V, WebM, MOV, MKV, OGV) und Audio (MP3, M4A, AAC, WAV, OGG, Opus, FLAC) spielt die Vorschau direkt ab, mit Spulen, Lautstärke und Vollbild. Eine Größengrenze gibt es nicht, geladen werden nur die Teile, die gerade gebraucht werden. Hat die KI ein Video gerendert, genügt ein Klick auf den Dateipfad im Terminal.

Ob ein Video läuft, hängt vom Browser und vom Codec ab; am sichersten ist MP4 mit H.264. Kann der Browser eine Datei nicht abspielen, erscheint ein Hinweis mit **Erneut versuchen** und **Herunterladen**. Wird die Datei neu gerendert, lädt der Player sie von selbst neu.

### Bilder und PNG-Infos

Bilder (PNG, JPG, GIF, WebP, SVG, AVIF, BMP, ICO) zeigt die Vorschau direkt an, bis zur Größe **Größtes Bild in der Vorschau** (`preview.imageMaxMB`, Standard: 20 MB).

Bei **PNG-Dateien** liest AgentDeck zusätzlich die eingebetteten Infos aus:

- Breite × Höhe in Pixeln.
- Bei Bildern aus **ComfyUI**: **Seed**, **Schritte**, **CFG**, **Sampler**, **Modell**, den **Prompt** (mit Knopf **kopieren**) und den **Negativ**-Prompt.
- Bei Bildern aus **A1111** den Parameter-Text.
- Unter **Alle Textfelder (…)** alle Rohdaten.

### Große und binäre Dateien

Textdateien über **Größte Textdatei** (`preview.maxMB`, Standard: 2 MB) zeigt die Vorschau erst nach Klick auf **Trotzdem anzeigen**. Bei Binärdateien steht **Binärdatei – keine Textvorschau.**; mit **Herunterladen** lädst du sie auf deinen Rechner. Für Downloads gibt es keine Größengrenze. In der Desktop-App für Windows wählst du den Speicherort im Fenster „Speichern unter“ und siehst den Fortschritt; unter Linux landet die Datei im Download-Ordner.

> **Tipp:** Klickst du im Terminal auf einen Dateipfad, öffnet sich ein kleines Vorschau-Fenster (bei einem Pfad mit Zeilennummer wie `datei.ts:42` direkt der Editor an dieser Zeile). Vom Vorschau-Fenster geht es mit **Im Explorer zeigen**, **Im Vorschau-Panel öffnen**, **Im Editor öffnen** oder **Herunterladen** weiter.

## Galerie

Die **Galerie** zeigt Bilder als Raster, die neuesten zuerst.

- Über die Bereichsleiste geöffnet zeigt sie **alle Bilder auf dem Server** (Titel **Galerie · alle Bilder**).
- Über Rechtsklick auf einen Ordner → **Als Galerie zeigen** zeigt sie nur die Bilder dieses Ordners.

Die Knöpfe oben:

| Knopf | Wirkung |
|---|---|
| Ordnerbaum | **Mit Unterordnern** oder **Nur dieser Ordner** |
| Kette | **Dem im Explorer gewählten Ordner folgen**: die Galerie wechselt mit, wenn du im Explorer einen Ordner anklickst |
| Weltkugel | **Alle Bilder auf dem Server zeigen** |
| Häkchen-Kästchen | **Auswählen**: ein Klick markiert Bilder, statt sie zu öffnen |
| **Neu laden** | Liste neu einlesen |

Bei sehr vielen Bildern zeigt die Galerie nur die neuesten an (Anzeige **…+ Bilder**).

**Bilder markieren und löschen:**

1. Oben auf das **Häkchen-Kästchen** klicken (oder ein Bild mit Strg+Klick anklicken), um in den Auswahlmodus zu wechseln.
2. Bilder markieren: Ein Klick schaltet ein Bild um, **Umschalt+Klick** markiert einen Bereich, und **Ziehen mit der Maus** zieht einen Rahmen, der alle berührten Bilder markiert, auch über mehrere Reihen (am Rand scrollt die Liste mit). **Strg+A** markiert alle, **Esc** hebt die Markierung auf. Auch außerhalb des Auswahlmodus lässt sich der Rahmen ziehen, wenn du auf freier Fläche zwischen den Bildern beginnst.
3. **Entf** drücken oder in der Leiste über den Bildern **In den Papierkorb** wählen und bestätigen.

Die Bilder landen im Papierkorb ihres Stammordners; zurück holst du sie per Rechtsklick auf den Stammordner → **Papierkorb …** → **Wiederherstellen**.

**Großansicht:**

1. Klicke auf ein Bild.
2. Mit **←** und **→** (oder den Knöpfen **Vorheriges** / **Nächstes**) blätterst du.
3. Bei PNG-Bildern stehen die PNG-Infos daneben.
4. **Esc** oder **Schließen** beendet die Großansicht.

Rechtsklick auf ein Bild öffnet dasselbe Kontextmenü wie im Explorer. Du kannst Bilder außerdem direkt aus der Galerie in ein Terminal **ziehen**; dann wird der Pfad eingefügt.

## Änderungsansicht (Diff)

Die **Änderungsansicht** zeigt, was sich geändert hat: hinzugefügte Zeilen grün, entfernte rot.

**Änderungen gegenüber git:**

1. Rechtsklick auf eine Datei oder einen Ordner in einem git-Projekt → **Änderungen (git) anzeigen**.
2. Die Ansicht zeigt die Änderungen **gegenüber dem letzten Commit**. Bei einer neuen Datei steht **Neue Datei (noch nicht in git)**.
3. Mit **Neu laden** aktualisierst du die Ansicht; sie lädt sich bei Änderungen auch selbst neu.

**Textvergleich bei Konflikten:** Über **Vergleichen** bzw. **Unterschiede ansehen** im Editor siehst du **Auf der Platte ↔ Deine Fassung**. Dieser Vergleich liegt nur im Browser; nach dem Neuladen der Seite ist er weg.

Im Projekte-Panel öffnet ein Klick auf **… geändert** dieselbe Ansicht für das ganze Projekt. Änderungen im Wiki zeigt das Wiki-Panel (siehe [Wiki und Gedächtnis](10-wiki-and-memory.md)).

## Einstellungen im Überblick

Alle Einstellungen dieses Kapitels mit Beschreibung findest du auch in der [Einstellungs-Referenz](14-settings-reference.md). Weitere Explorer-Einstellungen unter **Einstellungen → Dateien, Editor & Vorschau**:

| Einstellung | Schlüssel | Standard | Wirkung |
|---|---|---|---|
| **Höchstens angezeigte Einträge pro Ordner** | `files.listMaxEntries` | 5000 | sehr große Ordner werden mit Hinweis abgeschnitten |

Ordner mit mehr als 2000 Einträgen werden nicht live überwacht; dort hilft **Aktualisieren** (fest eingestellt).
