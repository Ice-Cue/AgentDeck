[English](../en/03-interface.md) | [Deutsch](../de/03-interface.md)

[← Zur Übersicht des Handbuchs](README.md)

# Die Oberfläche

Dieses Kapitel erklärt, wie das Fenster von AgentDeck aufgebaut ist und wie du es an deine Arbeitsweise anpasst – am PC und am Handy.

Das Fenster besteht aus:

- der **Kopfzeile** oben (Statusanzeigen und Schnellknöpfe),
- der **Bereichsleiste** (standardmäßig links) mit Panels, Aktionen und Layouts,
- dem **Arbeitsbereich** mit den Panels, aufgeteilt in Bereiche.

Layout, Bereichsleiste, Tastenkürzel und Geräte-Einstellungen werden **pro Gerät** auf dem Server gespeichert (siehe [Erste Schritte](01-getting-started.md)).

## Bereichsleiste

Die Bereichsleiste bringt dich mit einem Klick zu Panels, Aktionen und Layout-Vorlagen. Zusammengehörige Einträge liegen in **Untermenüs**: Ein Klick auf das Symbol klappt eine Liste auf. Standardmäßig enthält die Leiste:

- **Neue KI-Sitzung …** (Roboter-Symbol),
- **Sitzungen**,
- **Arbeiten** (Untermenü): Projekte, Wiki, Explorer, Editor, Vorschau, Galerie, Anhänge, Änderungen und Terminal,
- **KI** (Untermenü): Profile, Kontingente und **Gemeinsame Regeln bearbeiten**,
- **Server** (Untermenü): SSH-Hosts, SSH-Schlüssel, GPU-Aufträge und Speicherplatz,
- **Layouts** (Untermenü): die Layout-Vorlagen und die **Befehlspalette**,
- die **Einstellungen**,
- **Über AgentDeck** (mit Punkt, wenn ein Update verfügbar ist).

Ein Klick auf einen Panel-Eintrag öffnet das Panel oder holt es nach vorn. Im Modus **Basic** fehlen einige Einträge (siehe [Basic und Expert](#basic-und-expert)). Hast du die Leiste schon vor dem Update selbst angepasst, bleibt deine Anordnung erhalten; die Standardleiste holst du bei Bedarf mit **Standardleiste wiederherstellen** (siehe unten).

### Bereichsleiste anpassen

1. Öffne **Einstellungen → Darstellung & Layout**.
2. Unter **Bereichsleiste** wählst du:
   - **Position der Bereichsleiste** (`ui.activityBar.position`): **Links** (Standard), **Rechts**, **Oben** oder **Unten**.
   - **Beschriftung der Bereichsleiste** (`ui.activityBar.labels`): **Nur Symbole** (Standard) oder **Symbol und Text**.
3. Reihenfolge, Sichtbarkeit und Untermenüs änderst du weiter unten unter **Leisten bearbeiten (Bereichsleiste, Zusatztasten, Kopfzeile)**:
   - Zeilen ziehen zum Sortieren: auf einen Eintrag = davor einsortieren, auf ein Untermenü = hinein.
   - Haken setzen oder entfernen, um Einträge ein- oder auszublenden.
   - **Untermenü anlegen** fasst mehrere Einträge unter einem Symbol zusammen.
   - Einträge mit dem Zeichen **Expert** erscheinen nur im Modus Expert.
   - Zurück zur Standardleiste: Knopf **Standardleiste wiederherstellen** weiter oben unter **Einstellungen → Darstellung & Layout → Bereichsleiste** (auch in Basic) oder in der Befehlspalette **Bereichsleiste auf Standard zurücksetzen …**. Er ersetzt die Leiste dieses Geräts durch die mitgelieferte (mit den Untermenüs Arbeiten, KI, Server und Layouts); eigene Untermenüs und die Reihenfolge gehen dabei verloren.

In der Leiste selbst lässt sich die Reihenfolge absichtlich nicht ändern, damit nichts versehentlich verrutscht. Strg+Alt+B blendet die Bereichsleiste ein und aus.

## Basic und Expert

AgentDeck kennt zwei Modi, die je Gerät gelten (`ui.mode`):

- **Basic** zeigt nur die wichtigsten Einstellungen, Bereiche und Einträge der Bereichsleiste.
- **Expert** zeigt alles.

Umschalten:

1. Öffne die **Einstellungen**. Ganz oben in der linken Spalte sitzt der Schalter **Basic | Expert**.
2. Klick auf den gewünschten Modus. Alternativ wählst du in der Befehlspalette **Basic/Expert umschalten**.

Was Basic ausblendet:

- die Panels **GPU-Aufträge**, **SSH-Schlüssel**, **SSH-Hosts**, **Änderungen** und **Anhänge**,
- die Layout-Einträge und die **Befehlspalette** in der Bereichsleiste (die Layout-Vorlagen erreichst du weiter über das Symbol in der Kopfzeile),
- in den Einstellungen die Gruppen **GPU-Aufträge** und **Tastenkürzel**, den Abschnitt **Firewall** und alle selten gebrauchten Einstellungen. Unten in jeder Gruppe steht, wie viele weitere Einstellungen es im Modus Expert gibt, mit einem Link zum Umschalten. Die Suche findet trotzdem alle Einstellungen und markiert solche aus Expert.

Am Handy zeigt die Navigationsleiste unten in Basic genau 5 Einträge.

Neue Installationen und neue Geräte starten in **Basic**. Geräte, die es vor dem Update auf 0.3.6 schon gab, wurden einmalig auf **Expert** gestellt – bei ihnen ändert sich also nichts, bis du umschaltest.

> **Tipp:** Auch im Dialog eines Profils sind seltene Angaben zusammengefasst: **Config-Ordner**, **Standard-Arbeitsordner** und **Layout-Vorlage** liegen unter **Erweitert**, das in Basic zugeklappt ist.

## Panels und Bereiche

Jedes Werkzeug in AgentDeck ist ein **Panel**: Terminal, Editor, Vorschau, Explorer, Wiki, Projekte, Sitzungen, GPU-Aufträge, Galerie, Änderungen, Anhänge, Profile, Kontingente, Speicherplatz, SSH-Schlüssel, SSH-Hosts, Einstellungen und Suche. Manche Panels (z. B. Terminal, Editor, Vorschau, Explorer) dürfen mehrfach offen sein.

Panels liegen als **Tabs** in **Bereichen**. Jeder Bereich hat rechts neben seiner Tab-Zeile Knöpfe:

| Knopf | Funktion |
|---|---|
| **In diesem Bereich öffnen …** | Öffnet ein Menü: neues Terminal, neue KI-Sitzung oder ein anderes Panel in diesem Bereich. |
| **Laufende Sitzung öffnen …** (Liste, bei Terminals und in leeren Bereichen) | Zeigt alle laufenden Sitzungen, ohne das Panel **Sitzungen** zu öffnen. Oben stehen die hier noch nicht geöffneten: Ein Klick öffnet sie als Tab in diesem Bereich, **Alle … hier öffnen** holt alle auf einmal. Darunter stehen die bereits offenen, ein Klick wechselt zu ihrem Tab. Der **Ein/Aus-Knopf** rechts in der Zeile beendet die Sitzung: Der erste Klick fragt „Beenden?“, der zweite beendet. Die Liste bleibt offen, bis du daneben klickst oder Esc drückst. |
| **Schnellstart** (Blitz, bei Terminals und in leeren Bereichen) | Startet sofort, ohne Dialog, eine Sitzung mit deiner Lieblings-KI. Beim ersten Klick wählst du das Profil, ein Rechtsklick wechselt es später (auch unter **Einstellungen → KI-Sitzungen → Lieblings-KI für den Schnellstart**). |
| **Einklappen** / **Ausklappen** | Klappt den Bereich auf seine Tab-Zeile zusammen. |
| **Maximieren** / **Wiederherstellen** | Vergrößert den Bereich auf den ganzen Arbeitsbereich. |
| **Tastenkürzel** (Tastatur, nur bei KI-Sitzungen) | Zeigt die wichtigsten Tastenkürzel des KI-Werkzeugs im aktiven Tab (Claude Code, Codex, pi, Antigravity) und wie das Werkzeug selbst die vollständige Liste zeigt. Vom Browser meist zurückgehaltene Kürzel sind markiert. Die Listen stehen beim Anbieter in `providers.json` (`shortcuts`). |
| **Als Fenster in voller Höhe** (Strg+Alt+F) | Holt das aktive Panel als schwebendes Fenster in voller Höhe über die Arbeitsfläche; Inhalt und Zustand bleiben erhalten (z. B. ein laufendes Terminal). Das X des Fensters (oder Strg+Alt+F) bringt es zurück in den Bereich, aus dem es kam; das X eines Tabs schließt den Tab. Einstellungen, Profile, SSH-Schlüssel, SSH-Hosts, Kontingente, GPU-Aufträge und die Suche öffnen ohnehin als Fenster; dort legt **Als Tab ins Layout** sie als Tab in den aktiven Bereich (den Knopf gibt es nur, wenn das Fenster nicht schon aus einem Tab kam). Wurde so ein Fenster aus einem Tab geholt, kehrt es beim Schließen (X, Esc) als Tab dorthin zurück. Nicht am Handy. |
| **In eigenes Fenster lösen** | Verschiebt den Bereich in ein eigenes Browserfenster (Pop-out). Passiert nichts, erlaube Popups für die Seite. Nicht in der Desktop-App: Dort sind Fenster voneinander abgeschottet, nimm stattdessen **Als Fenster in voller Höhe**. |
| **Bereich samt Tabs schließen** | Schließt den Bereich. Hat ein Panel ungesicherte Änderungen, fragt AgentDeck vorher nach. |

Weitere Bedienung:

- **Doppelklick auf einen Tab** maximiert ihn, ein zweiter Doppelklick stellt ihn wieder her (auch Strg+Umschalt+Eingabe).
- **Rechtsklick auf einen Terminal-Tab** benennt die Sitzung um.
- Ein **leerer Bereich** zeigt **Öffnen …**, um auszuwählen, was dort erscheinen soll, und **Bereich schließen**, um ihn zu entfernen.

### Bereiche teilen und verschieben

1. Zieh ein Panel an seinem **Tab**.
2. Beim Ziehen zeigt AgentDeck, wo es landen wird:
   - am **linken, rechten, oberen oder unteren Rand** eines Bereichs ablegen, um ihn zu teilen,
   - in der **Mitte** oder auf der Tab-Zeile ablegen, um es als weiteren Tab hinzuzufügen.
3. Maustaste loslassen. Die Größe der Bereiche änderst du, indem du die Grenzen dazwischen ziehst.

Der aktuelle Zustand wird automatisch gespeichert und beim nächsten Öffnen auf diesem Gerät wiederhergestellt (**Einstellungen → Darstellung & Layout → Layout → Letztes Layout wiederherstellen**, `layout.restoreLast`, Standard an).

### Layout sperren

Das **Schloss** oben rechts neben der Suche (oder **Layout sperren / entsperren** in der Befehlspalette) sperrt die Arbeitsfläche:

- Die Grenzen zwischen den Bereichen lassen sich nicht mehr ziehen, die Größe bleibt fest.
- Bereiche lassen sich nicht schließen, einklappen, in ein eigenes Browserfenster lösen oder durch Teilen umbauen. Die Knöpfe dafür verschwinden.
- **Als Fenster in voller Höhe** geht weiter und holt nur den aktiven Tab; sein Bereich bleibt stehen (notfalls leer), bis das X des Fensters den Tab zurücklegt.
- Tabs öffnest, schließt und verschiebst du weiter wie gewohnt: Ziehen in die Tab-Leiste oder die Mitte eines anderen Bereichs geht, am Rand ablegen (teilen) nicht, ebenso wenig einen ganzen Bereich an der leeren Fläche der Tab-Leiste ziehen. Ein Bereich ohne Tab bleibt stehen und zeigt **Öffnen …**.
- Maximieren (Doppelklick auf den Tab) geht weiter, es ist nur vorübergehend.

Die Sperre gilt für dieses Gerät und bleibt nach dem Neuladen bestehen (**Einstellungen → Darstellung & Layout → Layout → Layout sperren**, `layout.locked`, Standard aus). Ist sie an, ist das Schloss farbig hervorgehoben.

> **Tipp:** **Vorschau folgt Editor** (`ui.coupling.previewFollowsEditor`) und **Explorer folgt aktiver Datei** (`ui.coupling.explorerFollowsFile`) unter **Einstellungen → Darstellung & Layout → Layout** koppeln diese Panels. Beide sind standardmäßig an.

## Layout-Vorlagen

Eine Layout-Vorlage speichert eine komplette Anordnung von Panels. Mitgeliefert sind:

| Vorlage | Inhalt | Kürzel |
|---|---|---|
| **Nur KI** | Terminal | Strg+Umschalt+1 |
| **KI + Editor** | Terminal und Editor | Strg+Umschalt+2 |
| **Arbeitsbereich** | Explorer, Editor, Vorschau und Terminal (Standard für Desktop-Geräte) | Strg+Umschalt+3 |
| **Review** | Änderungen, Vorschau und Terminal | Strg+Umschalt+4 |
| **GPU** | GPU-Aufträge, Galerie und Terminal | Strg+Umschalt+5 |
| **Handy** | Terminal, Vorschau und Explorer (Standard für Handys) | – |

### Vorlage wechseln

- Klick in der Kopfzeile auf das Symbol **Layout-Vorlagen** und wähle eine Vorlage, oder
- klick auf einen Layout-Eintrag in der Bereichsleiste, oder
- leg deine Lieblingsvorlage mit der **Stecknadel** in dieser Auswahl auf den Knopf: Dann wendet ein Klick sie direkt an, ein Rechtsklick öffnet die Auswahl (`layout.headerTemplate`). Den Eintrag in der Bereichsleiste kannst du dann ausblenden. Oder
- nimm die Tastenkürzel oben oder die Befehlspalette.

### Eigene Vorlagen speichern und verwalten

1. Ordne die Panels so an, wie du sie haben willst.
2. Klick in der Kopfzeile auf das Symbol **Layout-Vorlagen** und wähle **Aktuelles Layout speichern …**.
3. Gib einen **Name der Vorlage** ein und speichere.

Unter **Einstellungen → Darstellung & Layout → Layout-Vorlagen** (nur im Modus Expert) kannst du:

- eine Vorlage **Anwenden**,
- **Als Standard setzen** (Stern) – die Standardvorlage wird beim ersten Start und bei **Layout zurücksetzen** geladen; es gibt je eine für Desktop-Geräte und für Handys,
- Vorlagen **Umbenennen**, **Mit dem aktuellen Layout überschreiben**, **Export** und **Löschen**,
- eine angepasste mitgelieferte Vorlage mit **Original** zurückholen,
- eine Vorlage aus einer Datei **Importieren …**.

**Layout zurücksetzen** (Menü in der Kopfzeile oder Befehlspalette) lädt die Standardvorlage dieses Geräts.

## Befehlspalette

Über die Befehlspalette erreichst du alle Aktionen, Panels und Layout-Vorlagen.

1. Drück **Strg+Umschalt+P** oder **F1** (oder klick in der Kopfzeile auf das Symbol der Befehlspalette).
2. Tippe einen Teil des Namens, z. B. `kontingent`, `shell` oder `arbeitsbereich`.
3. Wähle den Eintrag mit den Pfeiltasten und Eingabe.

> **Hinweis:** In Firefox öffnet Strg+Umschalt+P ein privates Fenster. Nimm dort F1.

## Tastenkürzel

Standard-Kürzel:

| Kürzel | Aktion |
|---|---|
| Strg+Umschalt+P, F1 | Befehlspalette öffnen |
| Strg+Alt+A | Neue KI-Sitzung … |
| Strg+Alt+N | Neue Shell |
| Strg+, | Einstellungen öffnen |
| Strg+Umschalt+Eingabe | Panel maximieren / wiederherstellen |
| Strg+Alt+F | Fenstermodus: aktives Panel als Fenster / zurück ins Layout |
| Strg+Alt+W | Aktives Panel schließen |
| Strg+Alt+→ / Strg+Alt+← | Nächstes / vorheriges Panel |
| Strg+Umschalt+1 … 5 | Zu einer mitgelieferten Layout-Vorlage wechseln |
| Strg+Alt+T | Hell/Dunkel umschalten |
| Strg+Alt+B | Bereichsleiste ein-/ausblenden |
| Strg+Alt+↑ / Strg+Alt+↓ | Terminal-Schrift größer / kleiner |

**Solange ein Terminal den Fokus hat**, gehen Strg+Buchstabe, Alt+Taste, Tab und Esc an die Shell. Dort greifen nur Kürzel mit Strg+Umschalt, Strg+Alt oder einer Funktionstaste. Strg+Umschalt+C und Strg+Umschalt+V bleiben im Terminal Kopieren und Einfügen.

### Kürzel ändern

1. Öffne **Einstellungen → Tastenkürzel** (nur im Modus Expert).
2. Such die Aktion, klick auf **+ Kürzel** und drück die Tasten (Esc bricht ab).
3. Mit **Kürzel entfernen** löschst du ein Kürzel; **Auf Standard zurücksetzen** bzw. **Alle auf Standard** stellt die Vorgaben wieder her.

Konflikte und Kürzel, die der Browser belegt oder die bei aktivem Terminal nicht greifen, werden markiert. Kürzel gelten für dieses Gerät.

> **Tipp:** Auf deutschen Tastaturen sind Strg+Alt-Kombinationen, die mit AltGr ein Zeichen ergeben (z. B. @, €, µ), standardmäßig nicht belegt.

## Kopfzeile

Die Kopfzeile zeigt den Namen des Geräts und Statusanzeigen:

| Anzeige | Bedeutung |
|---|---|
| **Verbindung** | Verbunden, Verbinde … oder Getrennt (Live-Kanal zum Server). |
| **KI aktiv: n** | Zahl der laufenden KI-Sitzungen. **KI im Wiki** erscheint, wenn eine KI-Sitzung im Wiki arbeitet – ein Klick zeigt ihre Änderungen. |
| **GPU-Worker** | GPU online, GPU arbeitet oder GPU offline. |
| **Freigaben: n** | GPU-Aufträge, die auf Freigabe warten (Klick öffnet das GPU-Panel). |
| **Neustart ausstehend** | Ein Systemupdate verlangt einen Neustart der VM (Klick öffnet **Einstellungen → System, Updates & Firewall**). |
| **CPU, RAM, HD** | Mittig zwischen den Anzeigen links und den Knöpfen rechts: Auslastung des Rechners, auf dem AgentDeck läuft, alle 5 Sekunden neu. Bei mehreren Festplatten steht dort die vollste; fährst du mit der Maus darüber, siehst du alle mit belegtem und gesamtem Platz. Ein Klick auf **HD** öffnet das Panel **Speicherplatz** (siehe [Speicherplatz aufräumen](13-updates-and-system.md#speicherplatz-aufräumen)). Hohe Werte werden gelb, sehr hohe rot. Am Handy steht die Anzeige hinter den Knöpfen (Kopfzeile seitlich wischen). |

Rechts sitzen Knöpfe für die **Suche** (in Wiki, Projekten und Dateien; öffnet als Fenster in voller Höhe, ein Klick auf einen Treffer zeigt die Datei im Editor), das **Schloss** (Layout sperren, siehe oben), die **Glocke** (Benachrichtigungen stummschalten, siehe [Benachrichtigungen](12-notifications.md)), die **Layout-Vorlagen** (Auswahl oder deine angeheftete Vorlage, siehe [Vorlage wechseln](#vorlage-wechseln)), den Hell-/Dunkelmodus, die **Befehlspalette** und **Abmelden**.

Sortieren oder ausblenden kannst du die Statusanzeigen unter **Einstellungen → Darstellung & Layout → Leisten bearbeiten (Bereichsleiste, Zusatztasten, Kopfzeile)** im Abschnitt **Kopfzeile**.

## Handy und PWA

### Handy-Ansicht

Auf Geräten der Art **Handy** schaltet AgentDeck in die Handy-Ansicht: Ein Panel füllt den Bildschirm, unten liegt eine Navigationsleiste. Sie zeigt die **ersten 5 Einträge der Bereichsleiste** und **Mehr**, das alle übrigen Einträge und **Über AgentDeck** auflistet. Ein Untermenü (z. B. **Arbeiten**) öffnet unten eine Liste seiner Einträge. Mit der Standardleiste sind es im Modus Basic genau 5 Einträge, sodass **Mehr** nur noch **Über AgentDeck** enthält.

Passen die offenen Tabs nicht mehr nebeneinander, steht statt der Tab-Leiste ein breiter Knopf mit dem aktiven Tab und der Anzahl der Tabs. Antippen öffnet eine Liste aller Tabs: Ein Eintrag wechselt zu diesem Tab, das **X** daneben schließt ihn. Ist der aktive Tab eine laufende Sitzung, steht unten zusätzlich **Sitzung umbenennen**.

Einstellungen unter **Einstellungen → Darstellung & Layout → Handy** (der Abschnitt erscheint nur auf Handys, im Modus Expert immer):

| Einstellung | Schlüssel | Standard | Wirkung |
|---|---|---|---|
| **Handy-Ansicht** | `ui.mobileLayout` | **Automatisch (Gerätetyp)** | **Immer** oder **Nie** erzwingen bzw. verhindern die Handy-Ansicht. |
| **Zusatz-Tastenleiste** | `terminal.extraKeys` | **Automatisch** | Zeigt die Zusatztasten auf Handys und Touch-Geräten; **Immer** oder **Nie**. |
| **Belegung der Zusatz-Tastenleiste** | `terminal.extraKeysOrder` | leer = Standard | Reihenfolge und Sichtbarkeit der Zusatztasten. |
| **Zusätzlicher Abstand oben (iPhone)** | `ui.topInsetExtra` | 0 px | Abstand zwischen Statusleiste und Kopfzeile, falls iOS die Kopfzeile überdeckt. |

In der Handy-Ansicht verbindet sich ein leeres Terminal-Panel von selbst mit der zuletzt auf diesem Gerät benutzten Sitzung (**Einstellungen → Terminal → Leeres Terminal verbindet sich selbst**, `terminal.autoAttach`, Standard **In der Handy-Ansicht**).

### Zusatztasten

Unter dem Terminal liegt eine Reihe von Tasten, die einer Bildschirmtastatur fehlen:

- **Esc**, **Tab**, **⇧Tab** (z. B. Modus in Claude wechseln), **^C** (abbrechen),
- die **Pfeiltasten** und **⏎** (Eingabe),
- **Einfügen**, um Text aus der Zwischenablage ins Terminal einzufügen (ohne Enter). Erlaubt der Browser das Lesen der Zwischenablage nicht, öffnet sich ein Textfeld: lange hineindrücken, „Einfügen“ wählen, dann **Ins Terminal einfügen**,
- die **Büroklammer**, um ein Bild, PDF oder Archiv anzuhängen (Galerie, Kamera oder Dateien),
- **Text**, um den Inhalt des Terminals als Text anzuzeigen, damit du ihn markieren und kopieren kannst.

Tasten sortieren oder ausblenden: **Einstellungen → Darstellung & Layout → Leisten bearbeiten (Bereichsleiste, Zusatztasten, Kopfzeile)**, Abschnitt **Zusatz-Tastenleiste (Terminal)** – ziehen zum Sortieren, Haken zum Ein- und Ausblenden.

### Als App installieren (PWA)

AgentDeck lässt sich am Handy oder PC als App installieren. Es öffnet sich dann ohne Browserleiste.

1. Öffne AgentDeck im Browser und melde dich an.
2. Nimm die Installierfunktion des Browsers, z. B. am iPhone **Teilen → Zum Home-Bildschirm** oder in Chrome bzw. Edge **App installieren** / **Zum Startbildschirm hinzufügen**.

Dafür braucht es ein Zertifikat, dem das Gerät vertraut (siehe [Installation](02-installation.md#reverse-proxy-und-https)). Am iPhone und iPad funktionieren Push-Benachrichtigungen nur in der App vom Home-Bildschirm (iOS 16.4 oder neuer); siehe [Benachrichtigungen](12-notifications.md).

## Hell, Dunkel und Themes

### Zwischen Hell und Dunkel wechseln

- Klick in der Kopfzeile auf das Sonnen-/Mond-Symbol. Es wechselt der Reihe nach zwischen **Dunkel**, **Hell** und **Wie das System**.
- Oder nimm Strg+Alt+T (Hell/Dunkel umschalten) bzw. den Eintrag **Hell/Dunkel wie das System** in der Befehlspalette.

Die Einstellung heißt **Hell- oder Dunkelmodus** (`ui.colorMode`, Standard **Dunkel**) unter **Einstellungen → Darstellung & Layout → Farben und Theme**. **System** folgt dem Betriebssystem und wechselt automatisch mit.

### Trennbalken zwischen den Bereichen

Die Balken zwischen den Bereichen (zum Ziehen der Größe) sind standardmäßig dezent grau und werden beim Darüberfahren oder Ziehen in der Akzentfarbe angezeigt. Unter **Einstellungen → Darstellung & Layout → Trennbalken** stellst du die Farbe ein (**Dezent grau**, **Akzentfarbe des Themes** oder **Eigene Farbe**, `ui.sash.color` / `ui.sash.customColor`) und die Dicke (`ui.sash.width`, 1–8 px, Standard 2 px). Die Fläche zum Greifen bleibt gleich groß.

### Themes wählen und bearbeiten

Unter **Einstellungen → Darstellung & Layout → Farben und Theme** legst du fest, welches Theme in welchem Modus gilt: **Theme im Dunkelmodus** (`ui.theme.dark`) und **Theme im Hellmodus** (`ui.theme.light`). Mitgeliefert sind **Dunkel** und **Hell**.

So legst du ein eigenes Theme an:

1. Öffne **Einstellungen → Darstellung & Layout** und scroll zu **Themes bearbeiten**.
2. Klick bei einem mitgelieferten Theme auf **Duplizieren**.
3. Klick auf **Bearbeiten** und passe an:
   - **Farben** (Hintergrund, Fläche, Rahmen, Text, Akzent, Warnung, Fehler, Auswahl …),
   - **Schriften** und **Größe (px)** getrennt für Oberfläche, Editor und Terminal, dazu die **Zeilenhöhe**,
   - **Abstände**: **Dichte** (**Kompakt**, **Normal**, **Luftig**) und **Eckenradius (px)**.
4. Speichere. Mit **Verwenden** aktivierst du das Theme.

Themes lassen sich exportieren und importieren (**Export**, **Importieren …**).

## Sprache

Die Oberfläche gibt es auf Deutsch und Englisch. Du stellst sie unter **Einstellungen → Darstellung & Layout → Sprache** (`ui.language`) für **Dieses Gerät** oder **Alle Geräte** um; die Seite lädt danach neu. Details: [Erste Schritte](01-getting-started.md#sprache-umstellen).

## Einstellungen im Überblick

Das Panel **Einstellungen** (Zahnrad, Strg+,) öffnet sich als Fenster über der Arbeitsfläche in voller Höhe (schließen mit X oder Esc, als Tab mit **Als Tab ins Layout** bzw. Strg+Alt+F) und ist in Reiter gegliedert: Darstellung & Layout, Terminal, KI-Sitzungen, Dateien, Editor & Vorschau, Projekte & Wiki, GPU-Aufträge, Benachrichtigungen, System, Updates & Firewall, Tastenkürzel sowie Konto, Geräte & Sicherung.

- **Basic | Expert** ganz oben links schaltet zwischen den beiden Modi um (siehe [Basic und Expert](#basic-und-expert)). In Basic fehlen die Reiter GPU-Aufträge und Tastenkürzel.
- **Einstellungen suchen …** findet eine Einstellung über ihren Namen.
- **Änderungen gelten für** legt fest, ob du den Wert für **Dieses Gerät** oder **Alle Geräte** änderst.
- **Gruppe zurücksetzen** setzt die Werte des aktuellen Reiters zurück.

Alle Einstellungen beschreibt die [Einstellungsreferenz](14-settings-reference.md).
