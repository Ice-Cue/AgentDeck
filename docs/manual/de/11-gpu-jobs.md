[English](../en/11-gpu-jobs.md) | [Deutsch](../de/11-gpu-jobs.md)

[← Zur Übersicht](README.md)

# 11 – GPU-Aufträge

AgentDeck läuft meist auf einem Server ohne starke Grafikkarte. Für Blender-Renderings, Bilder aus ComfyUI und Videoschnitt mit ffmpeg nutzt es deshalb deinen **Windows-PC mit Grafikkarte**. Dort läuft ein kleiner PowerShell-Worker, der AgentDeck regelmäßig nach Aufträgen fragt, sie ausführt und die Ergebnisse ins Projekt schreibt. Du (oder eine KI-Sitzung) legst Aufträge an, du gibst sie frei, der PC rechnet.

So funktioniert es:

- **Abholprinzip:** Der Worker meldet sich bei AgentDeck (Herzschlag) und holt freigegebene Aufträge ab. Der PC öffnet dafür keinen Port.
- **Gemeinsame Warteschlange** für Blender, ComfyUI und Videoschnitt. Es läuft immer nur ein Auftrag gleichzeitig.
- **Freigabe:** Jeder neue Auftrag wartet, bis du ihn freigibst. Vorher siehst du genau, was auf dem PC passieren wird.
- **Dateien:** Eingaben und Ergebnisse liegen im Projektordner. Der Worker greift über das Projekte-Laufwerk (üblicherweise `P:`) darauf zu.

## Voraussetzungen

- Ein Windows-PC mit Windows PowerShell 5.1 (bei Windows dabei). Adminrechte brauchst du nicht.
- **Blender** (`blender.exe`) und/oder **ComfyUI** auf diesem PC. ComfyUI spricht der Worker nur auf `127.0.0.1` bzw. `localhost` an.
- Für Videoschnitt **ffmpeg** (`ffmpeg.exe`), z. B. mit `winget install Gyan.FFmpeg`.
- Das Projekte-Laufwerk ist auf dem PC verbunden, z. B. `P:` (siehe [Netzlaufwerke und SSH](09-network-drives-and-ssh.md)).
- Der PC erreicht AgentDeck aus einem erlaubten Netz. Standard sind die LAN- und VPN-Netze der Installation (Einstellung `gpu.workerNetworks`).

## Worker auf dem Windows-PC einrichten

1. Öffne in AgentDeck das Panel **GPU-Aufträge** über die Bereichsleiste (Untermenü **Server**; das Panel gibt es nur im Modus Expert, siehe [Oberfläche](03-interface.md#basic-und-expert)).
2. Klappe unten **Worker einrichten · Token (n)** auf.
3. Klicke bei **Token erzeugen:** auf **Neues Token**. Gib einen Namen ein, z. B. den Namen des PCs, und klicke auf **Erzeugen**.
4. Das Token wird **nur jetzt** angezeigt. Klicke auf **Kopieren**. AgentDeck speichert nur eine Prüfsumme; ist das Token weg, erzeugst du einfach ein neues und widerrufst das alte.
5. Öffne auf dem Windows-PC **PowerShell**: Windows-Taste, „powershell“ tippen, Enter. Keine Adminrechte nötig.
6. Kopiere im GPU-Panel den Befehl aus Schritt 2 der Anleitung (Knopf **Kopieren**) und füge ihn in PowerShell ein. Der Einzeiler lädt den Worker von der Adresse, unter der du AgentDeck gerade geöffnet hast, und startet die Einrichtung mit dieser Adresse.
7. Die Einrichtung zeigt zuerst, was sie tun wird, und fragt dann nacheinander:
   - AgentDeck-Adresse
   - Laufwerk der Projekte (Vorschlag `P:`)
   - Pfad zu `blender.exe` (leer = kein Blender)
   - Pfad zu `ffmpeg.exe` (Vorschlag aus dem Suchpfad, leer = kein Videoschnitt)
   - ComfyUI-Adresse (nur `127.0.0.1`/`localhost`, leer = kein ComfyUI) und den ComfyUI-Ausgabeordner
   - ob ComfyUI bei Bedarf automatisch gestartet werden soll (nur wenn eine Comfy-Desktop-Installation gefunden wird) und nach wie vielen Minuten ohne Auftrag es wieder beendet wird
   - Abfrageintervall in Sekunden
   - **Worker-Token**: hier das kopierte Token einfügen (Rechtsklick fügt ein, die Eingabe bleibt unsichtbar)

   Die Vorschläge passen meist; bestätige sie mit Enter.
8. Die Einrichtung legt alles in `%LOCALAPPDATA%\AgentDeck-Worker` an: eine Kopie des Workers, `config.json` und das Token als `token.dat` (verschlüsselt, nur für deinen Windows-Benutzer lesbar). Dann testet sie die Verbindung.
9. Zum Schluss richtet sie den Start bei der Anmeldung (geplante Aufgabe **AgentDeck-Worker**, nur für deinen Benutzer, ohne erhöhte Rechte) und eine Startmenü-Verknüpfung ein.
10. Im GPU-Panel steht der Worker jetzt auf **online**, mit Blender-Version, ComfyUI-Status und Worker-Version.

> **Tipp:** Ohne Einzeiler geht es auch: Im Panel die Datei `AgentDeck-Worker.ps1` herunterladen und in PowerShell `powershell -ExecutionPolicy Bypass -File <Pfad>\AgentDeck-Worker.ps1 -Install` ausführen. Mit `-DryRun` schreibt die Einrichtung nichts, mit `-NoTask` legt sie keine geplante Aufgabe an.

### Das Worker-Fenster

Der Worker zeigt ein kleines Fenster mit Verbindungsstatus, Blender, ComfyUI, Projekte-Laufwerk, aktuellem Auftrag und den letzten Log-Zeilen. **Schließen blendet das Fenster nur aus**; der Worker läuft weiter, sein Symbol bleibt unten rechts im Infobereich (Doppelklick öffnet, Rechtsklick zeigt ein Menü, u. a. zum Pausieren und Beenden). Bei der Anmeldung startet er nur mit dem Symbol; die Startmenü-Verknüpfung holt das Fenster nach vorn.

> **Hinweis:** Das Worker-Fenster und die Fragen der Einrichtung sind auf Deutsch.

### ComfyUI bei Bedarf

Kommt ein ComfyUI-Auftrag und ist kein ComfyUI erreichbar, startet der Worker den ComfyUI-Server deiner Comfy-Desktop-Installation selbst, ohne Oberfläche und nur auf `127.0.0.1`. Der erste Auftrag dauert dann etwas länger. Nach einigen Minuten ohne Auftrag (Standard 10) beendet er ihn wieder. Läuft Comfy Desktop schon, nutzt der Worker dessen ComfyUI. Im Panel steht dann ggf. **ComfyUI: aus, startet bei Bedarf**. Abschalten kannst du das bei der Einrichtung oder mit `"comfyAutostart": false` in `config.json`.

### Den PC ein- und ausschalten

Im GPU-Panel stehen beim Worker zwei Knöpfe:

- **PC einschalten** (Worker offline): AgentDeck schickt ein Wake-on-LAN-Paket ins eigene Netz. Die MAC-Adresse meldet der Worker ab Version 0.16 selbst; du kannst sie auch unter **Einstellungen → GPU-Aufträge** eintragen. Der Worker startet mit der Anmeldung in Windows, bis dahin bleibt er **offline**, auch wenn der PC schon läuft.
- **PC herunterfahren** (Worker online, ab 0.16): Ein laufender Auftrag wird erst fertig gerechnet, neue holt der Worker nicht mehr. Danach zeigt Windows eine Warnung und fährt nach der Vorwarnzeit (Standard 60 s) herunter. Bis dahin geht **Herunterfahren abbrechen** im Panel oder `shutdown /a` am PC. Danach schließt Windows alle Programme, Ungespeichertes geht verloren.

KI-Sitzungen können den PC weder ein- noch ausschalten.

Damit das Einschalten klappt:

- AgentDeck und der PC hängen im selben Netz (kein VPN dazwischen), der PC am besten per Kabel.
- Wake on LAN ist im BIOS/UEFI eingeschaltet („Resume by PCI-E“ oder ähnlich) und die Energiesparoption „ErP“ aus.
- In Windows ist bei der Netzwerkkarte „Wake on Magic Packet“ an (Geräte-Manager → Netzwerkkarte → Erweitert).

### Worker aktualisieren oder entfernen

- Der Worker aktualisiert sich nie selbst. Meldet das Panel einen veralteten Worker, führe den Einzeiler aus Schritt 6 erneut aus; deine bisherigen Werte werden als Vorschläge übernommen.
- **Entfernen:** Den zweiten Befehl im Panel (**Entfernen:**) in PowerShell ausführen. Er beendet den Worker und löscht geplante Aufgabe und Ordner. Widerrufe danach das Token im Panel (**Widerrufen**). Ein widerrufenes Token kannst du anschließend löschen.

### Status in der Kopfzeile

Sobald ein Worker eingerichtet ist, zeigt die Kopfzeile **GPU online**, **GPU arbeitet** oder **GPU offline**. Ein Klick öffnet das GPU-Panel. Als offline gilt der Worker, wenn er sich länger als etwa das 4,5-fache Abfrageintervall nicht gemeldet hat, frühestens nach 15 Sekunden (beim Standard von 10 s also nach 45 s).

## Den Worker testen

1. Klicke im GPU-Panel auf **Testauftrag**.
2. Gib den Testauftrag frei (siehe [Aufträge freigeben](#aufträge-freigeben)).
3. Der Worker meldet Blender-Version, ComfyUI-Status und ob das Projekte-Laufwerk verbunden ist. Das Ergebnis siehst du in den Details des Auftrags.

## Einen Auftrag anlegen

Es gibt drei Wege. Jeder Auftrag gehört zu einem Projekt; alle Pfade sind relativ zum Projektordner.

### Im GPU-Panel

1. Klicke auf **Neuer Auftrag**.
2. Wähle oben **Blender**, **ComfyUI** oder **Videoschnitt** und das **Projekt**.
3. Für **Blender**:
   - **Szene (.blend, relativ zum Projekt)**
   - **Einzelbild** mit Bildnummer oder **Animation** mit optionalem Bereich (leer = Anfang bzw. Ende der Szene)
   - **Ausgabe**: Standard `renders/{job}/frame_####` (`{job}` = Auftrags-ID, `####` = Bildnummer)
   - optional **Engine**, **Format** und **Gerät (Cycles)**; „wie in der Datei“ bzw. „Einstellung in AgentDeck“ lässt den Wert offen
   - optional ein **Python-Skript**, das vor dem Rendern läuft
4. Für **ComfyUI**:
   - **Workflow im API-Format (.json, relativ zum Projekt)**. In ComfyUI speicherst du ihn über *Workflow → Export (API)*.
   - **Eingabebilder** (eine Datei je Zeile; im Workflow muss ihr Dateiname stehen)
   - **Überschreibungen**: je Zeile `Knoten.Eingang=Wert`, Knoten = ID oder Titel, z. B. `3.seed=42`
   - **Ausgabe-Ordner**: Standard `ausgabe/{job}`
5. Für **Videoschnitt**: den **Schnittplan (.json, relativ zum Projekt)**, siehe [Videoschnitt](#videoschnitt).
6. Optional einen **Titel** vergeben und auf **Anlegen** klicken. Der Auftrag wartet jetzt im GPU-Panel auf Freigabe.

### Über das Kontextmenü im Explorer

1. Klicke im Explorer unter **Projekte** mit der rechten Maustaste auf eine `.blend`-Datei bzw. eine `.json`-Datei (Workflow).
2. Wähle **Blender-Auftrag erstellen …** bzw. **ComfyUI-Auftrag erstellen …**.
3. Der Dialog öffnet sich mit Projekt und Datei schon ausgefüllt. Weiter wie oben.

### Aus einer KI-Sitzung

In KI-Sitzungen auf dem Server gibt es die Befehle `deck-blender`, `deck-comfy` und `deck-video`. Die KI ruft sie im Projektordner auf, zum Beispiel:

```
deck-blender render blender/szene.blend --frame 1
deck-comfy models
deck-comfy run workflows/bild.json --set 3.seed=42 --image eingabe/foto.png
deck-video cut video/schnittplan.json
```

Projekte mit den Optionen „Blender-Projekt“ bzw. „ComfyUI-Projekt“ (siehe [Projekte](08-projects.md)) bringen diese Hinweise gleich in ihren Regeln mit. **Freigeben kann die Kommandozeile nicht**: Jeder Auftrag aus einer KI-Sitzung wartet auf dich. Alle Befehle stehen unter [Kommandozeile](#kommandozeile-deck-blender-und-deck-comfy).

## Videoschnitt

Ab Worker 0.17 rechnet der PC auch Videos, zum Beispiel Fotos mit Kamerafahrt und Überblendungen. Das entlastet einen kleinen Server: ffmpeg rechnet hier auf dem Prozessor, und der PC erledigt mehrere Clips gleichzeitig.

Ein Auftrag verweist auf einen **Schnittplan**, eine JSON-Datei im Projekt mit fest vorgegebenen Schritten. Eigene ffmpeg-Befehle, Filter oder Skripte nimmt AgentDeck nicht an; der Worker prüft das vor dem Start noch einmal selbst.

```json
{
  "width": 1920, "height": 1080, "fps": 25,
  "steps": [
    { "type": "clip", "output": "video/clip1.mp4", "duration": 6, "image": "fotos/strand.jpg", "move": "in",
      "overlays": [{ "image": "video/titel.png", "from": 0.5, "to": 5 }] },
    { "type": "clip", "output": "video/clip2.mp4", "duration": 5, "sequence": { "files": "karte/%03d.jpg", "start": 0, "count": 125, "fps": 30 } },
    { "type": "join", "output": "video/film.mp4", "duration": 10.3, "crossfade": 0.7, "fadeIn": 0.5, "fadeOut": 0.5,
      "clips": [{ "file": "video/clip1.mp4", "at": 0 }, { "file": "video/clip2.mp4", "at": 5.3 }] },
    { "type": "scale", "output": "video/film-klein.mp4", "input": "video/film.mp4", "width": 1280 }
  ]
}
```

| Schritt | Angaben |
|---|---|
| `clip` mit Foto | `output`, `duration`, `image` (.jpg/.png), `move`: `in`, `out`, `left`, `right`, `up`, `down`, `none`; `position`: senkrechter Ausschnitt von 0 (oben) bis 1 (unten) |
| `clip` mit Bildfolge | statt `image`: `sequence` mit `files` (ein Zähler wie `%03d`), `start`, `count`, `fps`, `hold` (erstes Bild so lange halten) |
| dazu bei `clip` | `saturation`, `contrast` (1 = unverändert), `overlays`: Bilder mit Transparenz in Videogröße, je `image`, `from`, `to`, `fade` |
| `join` | Clips überblenden: `output`, `duration`, `clips` (`file` und Startzeit `at`), `crossfade`, `fadeIn`, `fadeOut` |
| `scale` | Video verkleinern, der Ton bleibt: `output`, `input`, `width` |
| alle Schritte | `crf` (Qualität, kleiner = besser), `preset` (`ultrafast` bis `slow`), `maxrate` (kbit/s) |

- Zeiten sind Sekunden, alle Pfade gelten ab dem Projektordner, Videos sind `.mp4`.
- Ein Schritt darf Ergebnisse früherer Schritte verwenden. Unabhängige Schritte laufen gleichzeitig: halb so viele wie der PC Prozessor-Threads hat, höchstens 8 (änderbar mit `"ffmpegParallel"` in `config.json`).
- `clip` und `join` erzeugen Videos ohne Ton. Den Ton mischst du danach dazu.
- Vorhandene Ausgabedateien werden ersetzt, aber erst wenn der Schritt fertig ist.
- Jeder Auftrag wartet auf Freigabe. Eine automatische Freigabe je Projekt gibt es für Videoschnitt nicht.

## Aufträge freigeben

Wartet ein Auftrag auf Freigabe, blinkt in der Kopfzeile **Freigaben: n**. Zusätzlich erscheint unten rechts das Popup **Freigabe nötig** (abschaltbar mit `gpu.approvalPopup`).

### Prüfen und freigeben

1. Klicke im Popup oder im GPU-Panel auf **Prüfen**.
2. Der Dialog zeigt:
   - die **Parameter** des Auftrags,
   - bei Blender die genaue Befehlszeile, mit der der Worker Blender startet,
   - bei Videoschnitt alle ffmpeg-Aufrufe, einer je Schritt,
   - bei ComfyUI den Workflow so, wie er an ComfyUI geht (mit Überschreibungen),
   - alle Eingaben, Skripte als Python und Workflows als JSON hervorgehoben,
   - ggf. Warnungen.
3. Klicke auf **Freigeben** oder **Ablehnen**.

Beim Freigeben speichert AgentDeck Prüfsummen aller Eingaben. Ändert sich eine Eingabe danach, endet der Auftrag mit „Eingabe nach Freigabe geändert“. Geprüft wird beim Abholen auf dem Server und noch einmal im Worker vor dem Start.

> **Tipp:** Im Popup kannst du auch direkt **Freigeben** oder **Ablehnen**. Das **X** („Später“) blendet das Popup für diesen Auftrag aus; die Anzeige oben blinkt weiter.

### Alle Aufträge einer KI-Sitzung freigeben

Stammt der Auftrag aus einer KI-Sitzung, zeigt das Popup zusätzlich **Alle Aufträge dieser Sitzung freigeben**.

1. Klicke darauf und bestätige mit **Alle freigeben**.
2. Alle wartenden und alle künftigen GPU-Aufträge dieser Sitzung laufen dann ohne Prüfung.
3. Das GPU-Panel listet solche Sitzungen unter **Ohne Prüfung freigegeben für diese KI-Sitzungen:**. Mit **Zurücknehmen** warten ihre Aufträge wieder auf Freigabe.

> **Hinweis:** Blender-Aufträge können Python-Skripte auf dem Windows-PC ausführen. Gib Aufträge ohne Prüfung nur frei, wenn du der Sitzung vertraust.

### Automatische Freigabe je Projekt

Für einzelne, vertrauenswürdige Projekte kannst du die Freigabe abschalten: **Projekte** → beim Projekt **Projekt-Einstellungen …** → **Blender-Aufträge automatisch freigeben** (`gpu.autoApprove.blender`) bzw. **ComfyUI-Aufträge automatisch freigeben** (`gpu.autoApprove.comfy`). Standard ist aus. Automatisch freigegebene Aufträge tragen im Panel die Markierung **auto**.

## Die Warteschlange

- Ablauf eines Auftrags: **wartet auf Freigabe** → **freigegeben** → **läuft** → **fertig**, **Fehler** oder **abgebrochen**; oder **abgelehnt**.
- Freigegebene Aufträge laufen in der Reihenfolge der Freigabe. Mit **Nach oben** / **Nach unten** (↑/↓) sortierst du sie um, solange sie noch nicht gestartet sind.
- Ist der Worker offline oder fehlt Blender, ComfyUI bzw. ffmpeg, zeigt das Panel einen Hinweis; freigegebene Aufträge warten dann einfach.
- Ein Klick auf den Titel klappt die **Details** auf: Parameter, Prüfsummen, Ergebnisse und das Log.

## Ergebnisse

Die Ergebnisse landen im Projektordner, standardmäßig in `renders/<Auftrags-ID>/` (Blender) bzw. `ausgabe/<Auftrags-ID>/` (ComfyUI).

1. Klappe den fertigen Auftrag im GPU-Panel auf.
2. Unter **Ergebnisse (n)** öffnet ein Klick auf eine Datei die Vorschau.
3. **In der Galerie öffnen** zeigt den ganzen Ausgabeordner als Galerie.

In einer KI-Sitzung zeigen `deck-blender status <id>` bzw. `deck-comfy status <id>` die Ergebnisdateien.

## Aufträge abbrechen und aufräumen

- **Abbrechen** (Symbol ⊘): Ein freigegebener, noch nicht gestarteter Auftrag endet sofort. Bei einem laufenden Auftrag fragt AgentDeck nach (**Abbrechen anfordern**); der Worker beendet Blender bzw. ffmpeg oder unterbricht ComfyUI beim nächsten Herzschlag.
- Ein wartender Auftrag wird mit **Ablehnen** beendet.
- **Aus der Liste entfernen** (Papierkorb) entfernt einen beendeten Auftrag, **Beendete entfernen** alle beendeten.

## ComfyUI-Modelle

Unter **ComfyUI-Modelle** zeigt das Panel Modelle, Sampler, Scheduler und Knotentypen, die der Worker zuletzt von ComfyUI gemeldet hat. Mit **Filtern …** suchst du darin, **Neu einlesen** fordert eine neue Liste an. Der Worker meldet sie beim nächsten Herzschlag, sofern ComfyUI läuft.

## Einstellungen der Gruppe GPU-Aufträge

**Einstellungen → GPU-Aufträge** (die Gruppe gibt es nur im Modus Expert)

| Einstellung | Schlüssel | Standard | Wirkung |
|---|---|---|---|
| Abfrageintervall des Workers | `gpu.pollSeconds` | 10 s | So oft fragt der Worker nach Aufträgen und meldet sich. Der Worker übernimmt den Wert beim nächsten Herzschlag. |
| Erlaubte Netze für den Worker | `gpu.workerNetworks` | leer | IPv4-Netze, z. B. `192.168.1.0/24`. Leer = LAN- und VPN-Netze der Installation. |
| Beendete Aufträge in der Liste | `gpu.keepFinished` | 30 | So viele beendete Aufträge zeigt das Panel; ältere bleiben gespeichert, bis du sie entfernst. |
| Render-Gerät für Blender (Cycles) | `gpu.blenderDevice` | Automatisch | Wird als `--cycles-device` übergeben, wenn der Auftrag keins nennt. „Automatisch“ nimmt die schnellste Grafikkarte, die der Worker (ab 0.14) gemeldet hat: OPTIX vor CUDA (NVIDIA), HIP (AMD), ONEAPI (Intel). Welche Karten erkannt wurden, steht im GPU-Panel unter „Grafikkarten für Blender“. Ohne Karte oder mit älterem Worker gilt die Einstellung in Blender. |
| Popup bei neuen Freigaben | `gpu.approvalPopup` | an | Popup unten rechts; die Anzeige „Freigaben“ blinkt in jedem Fall. Gilt je Gerät. |
| Vor Blender den Grafikspeicher von ComfyUI freigeben | `gpu.freeComfyBeforeBlender` | an | Läuft ComfyUI, entlädt es vor jedem Blender-Auftrag seine Modelle aus dem Grafikspeicher. |
| Blender-Aufträge automatisch freigeben | `gpu.autoApprove.blender` | aus | Nur für einzelne, vertrauenswürdige Projekte einschalten (Projekt-Einstellungen). |
| ComfyUI-Aufträge automatisch freigeben | `gpu.autoApprove.comfy` | aus | Nur für einzelne Projekte einschalten (Projekt-Einstellungen). |

## Kommandozeile: deck-blender und deck-comfy

Die Befehle laufen auf dem Server als Benutzer `deck`, also in jeder Sitzung von AgentDeck. Rufe sie im Ordner eines Projekts auf; alle Pfade sind relativ zum aktuellen Ordner und müssen im Projekt liegen. Mit `--help` zeigt jeder Befehl seine Hilfe, mit `--json` gibt er maschinenlesbar aus.

**deck-blender**

| Befehl | Wirkung |
|---|---|
| `deck-blender render <datei.blend> --frame N` | Ein Bild rendern. Statt `--frame`: `--anim` (ganze Animation) oder `--start A --end B`. |
| Optionen | `--script <datei.py>` (läuft nach dem Laden der Szene, vor dem Rendern), `--output <muster>`, `--engine`, `--format`, `--device`, `--scene <name>`, `--title <text>`, `--wait` (warten, bis der Auftrag fertig ist) |
| `deck-blender status <id>` | Stand, Ergebnisse und Log-Ende eines Auftrags |
| `deck-blender wait <id>` | Warten, bis der Auftrag beendet ist |
| `deck-blender cancel <id>` | Auftrag abbrechen |
| `deck-blender list` | Blender-Aufträge und Testaufträge auflisten |

**deck-comfy**

| Befehl | Wirkung |
|---|---|
| `deck-comfy models [--refresh]` | Modelle, Sampler und Knoten, die ComfyUI zuletzt gemeldet hat; `--refresh` fordert eine neue Liste an |
| `deck-comfy run <workflow.json>` | Workflow (API-Format) ausführen |
| Optionen | `--image <datei>` (Eingabebild), `--set Knoten.Eingang=Wert` (mehrfach möglich; `@<datei>` als Wert setzt ein Eingabebild ein), `--output <ordner>`, `--title <text>`, `--wait` |
| `deck-comfy status <id>` / `wait <id>` / `cancel <id>` / `list` | wie bei `deck-blender` |

**deck-video**

| Befehl | Wirkung |
|---|---|
| `deck-video cut <schnittplan.json>` | [Schnittplan](#videoschnitt) ausführen; Optionen `--title <text>`, `--wait` |
| `deck-video status <id>` / `wait <id>` / `cancel <id>` / `list` | wie bei `deck-blender` |

> **Hinweis:** Die Kommandozeile legt Aufträge nur an. Freigeben musst du im GPU-Panel, außer die automatische Freigabe ist für das Projekt oder die Sitzung eingeschaltet.
