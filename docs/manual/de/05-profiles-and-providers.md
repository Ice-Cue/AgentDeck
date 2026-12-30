[English](../en/05-profiles-and-providers.md) | [Deutsch](../de/05-profiles-and-providers.md)

[← Übersicht](README.md)

# Profile und Anbieter

Ein **Anbieter** ist ein KI-Werkzeug für das Terminal, z. B. Claude Code. Ein **Profil** ist ein Konto bei diesem Anbieter, mit eigenem Login, eigenem Verlauf und eigenen Einstellungen. Du kannst je Anbieter mehrere Profile anlegen (z. B. „privat“ und „firma“) und sie gleichzeitig nutzen.

Alles dazu findest du im Panel **Profile** (Bereichsleiste oder Befehlspalette **Profile öffnen**). Es hat drei Reiter: **Profile**, **Anbieter** und **Gemeinsame Regeln** (siehe [KI-Sitzungen](04-ai-sessions.md#gedächtnis-und-regeln)).

## Inhalt

- [Die Anbieter](#die-anbieter)
- [Werkzeug installieren und aktualisieren](#werkzeug-installieren-und-aktualisieren)
- [Profil anlegen](#profil-anlegen)
- [Anmelden: Claude Code](#anmelden-claude-code)
- [Anmelden: OpenAI Codex](#anmelden-openai-codex)
- [pi: eigene Modelle per API](#pi-eigene-modelle-per-api)
- [Anmelden: Google Antigravity](#anmelden-google-antigravity)
- [Mehrere Konten je Anbieter](#mehrere-konten-je-anbieter)
- [Wiki einbinden](#wiki-einbinden)
- [Profil bearbeiten oder löschen](#profil-bearbeiten-oder-löschen)
- [Anbieter anpassen oder hinzufügen](#anbieter-anpassen-oder-hinzufügen)

## Die Anbieter

| Anbieter | Anmeldung | Gut zu wissen |
|---|---|---|
| **Claude Code** | Abo-Konto (`/login` in der Sitzung) oder API-Schlüssel | Bilder per Pfad, Freigaben im Auto-Modus, Kontingente 5 Stunden und 7 Tage |
| **OpenAI Codex CLI** | ChatGPT-Konto per Gerätecode (Knopf „Anmelden“) oder API-Schlüssel | nimmt keine Bilder per Pfad an |
| **pi (eigene Modelle per API)** | eigene Server mit OpenAI-kompatibler Schnittstelle, optional API-Schlüssel; Abos per `/login` in der Sitzung | fragt vor Befehlen **nicht** nach |
| **Google Antigravity CLI (Gemini)** | Google-Konto per Link und Code (Knopf „Anmelden“) | kostenlos mit Wochen-Kontingent; jedes Profil hat sein eigenes Google-Konto |

Im Reiter **Anbieter** steht bei jedem Eintrag, ob er **geprüft** ist, ob das Werkzeug **installiert** ist, welche Config-Variable es nutzt und wie es Bilder annimmt.

## Werkzeug installieren und aktualisieren

AgentDeck installiert die Werkzeuge für den Benutzer `deck`, ohne Root-Rechte und nur über geprüfte offizielle Wege (z. B. prüft es bei Claude Code die Signatur, bei den anderen die Prüfsumme).

1. Panel **Profile** → Reiter **Anbieter**.
2. Beim gewünschten Anbieter **Installieren** klicken. Der Fortschritt erscheint darüber als Protokoll („Installation von …: läuft …“, am Ende „fertig“ oder „fehlgeschlagen“).
3. Für ein Update später **Aktualisieren** klicken. Gibt es keine neue Version, wird nichts heruntergeladen.
4. **Entfernen** deinstalliert das Werkzeug (nach Rückfrage). Die Config-Ordner der Profile mit Login und Verlauf bleiben erhalten.

Bei Claude Code wählst du den **Update-Kanal von Claude Code** (`ai.claudeChannel`) unter **Einstellungen → KI-Sitzungen → Sitzungen**: „stable“ (Standard) ist rund eine Woche alt und lässt Versionen mit großen Fehlern aus, „latest“ bringt jede Version sofort.

> **Tipp:** Bei der Erstinstallation fragt `install.sh`, welche Werkzeuge es gleich mitinstallieren soll; später geht das auch mit `install.sh --with-cli claude,codex` (siehe [Installation](02-installation.md)).

## Profil anlegen

1. Panel **Profile** → Reiter **Profile** → **Neues Profil**.
2. **Name** eingeben, z. B. „privat“ oder „firma“.
3. **Anbieter** wählen. Die **Farbe** wird vom Anbieter übernommen; du kannst sie ändern. Sie färbt später Reiter und Leiste der Sitzungen.
4. **Anmeldeart** wählen:
   - **Login im Terminal (AgentDeck speichert nichts)**: Du meldest dich im Werkzeug selbst an; der Login liegt im Config-Ordner des Profils.
   - **API-Schlüssel**: nur bei Anbietern, die einen Schlüssel per Variable kennen (Claude Code, Codex, pi). Schlüssel einfügen. Er liegt als Datei mit Rechten 600 auf dem Server, wird nie wieder angezeigt und nur beim Start einer Sitzung übergeben.
5. **Config-Ordner** übernehmen oder ändern. Standard ist `~/.ai-profiles/<anbieter>/<name>` (Grundordner: Einstellung `ai.profilesRoot`). Nach dem Anlegen lässt er sich nicht mehr ändern.
6. Optional: **Standard-Arbeitsordner** (leer = Projektordner), **Wiki standardmäßig einbinden** und **Layout-Vorlage beim Start einer Sitzung**.
7. **Speichern**.

Danach meldest du dich je nach Anbieter an, wie in den folgenden Abschnitten beschrieben. Die Knöpfe beim Profil (als Symbole): **Anmelden**, **Modelle** (nur pi), **KI-Sitzung starten**, **Bearbeiten**, **Löschen**.

## Anmelden: Claude Code

Claude Code hat keinen eigenen Knopf „Anmelden“. Du meldest dich in der ersten Sitzung an:

1. Profil mit **Login im Terminal** anlegen.
2. Eine KI-Sitzung mit diesem Profil starten (siehe [KI-Sitzungen](04-ai-sessions.md#neue-ki-sitzung-starten)).
3. Im Terminal `/login` eingeben und dem Link folgen.
4. Im Browser mit deinem Konto anmelden und den angezeigten Code ins Terminal einfügen.

Der Login liegt im Config-Ordner des Profils und bleibt erhalten. Für die Abrechnung per API stattdessen die Anmeldeart **API-Schlüssel** wählen.

## Anmelden: OpenAI Codex

Codex meldet sich mit deinem ChatGPT-Konto per Gerätecode an:

1. Profil mit dem Anbieter **OpenAI Codex CLI** und **Login im Terminal** anlegen.
2. Beim Profil auf das Symbol **Anmelden (öffnet ein Terminal mit Link und Code)** klicken.
3. Das Terminal zeigt einen Link und einen Code. Link im Browser öffnen, mit dem ChatGPT-Konto anmelden und den Code eingeben.
4. Das Fenster bleibt nach dem Ende offen und zeigt, ob die Anmeldung geklappt hat. Danach kannst du es schließen.

> **Hinweis:** Lehnt ChatGPT die Anmeldung ab, erlaube in den ChatGPT-Einstellungen unter Sicherheit die Gerätecode-Anmeldung für Codex und versuche es noch einmal.

## pi: eigene Modelle per API

pi ist ein Coding-Agent für eigene Modelle. Er spricht jeden Server mit OpenAI-kompatibler Schnittstelle an, z. B. llama.cpp, Ollama, LM Studio, vLLM oder OpenRouter. Abos (z. B. Claude, ChatGPT) meldest du in der Sitzung mit `/login` an.

> **Hinweis:** pi fragt vor Befehlen und Dateiänderungen **nicht** nach, sondern führt sie direkt mit allen Rechten des Benutzers `deck` aus, auch mit dessen SSH-Zugängen. Setz pi am besten nur in Projektordnern ein, bei denen das unkritisch ist.

**Einrichten:**

1. Reiter **Anbieter** → bei **pi (eigene Modelle per API)** auf **Installieren**.
2. Reiter **Profile** → **Neues Profil** mit dem Anbieter pi. Braucht ein Server einen Schlüssel (z. B. OpenRouter), die Anmeldeart **API-Schlüssel** wählen und den Schlüssel eintragen.
3. Beim Profil das Symbol **Modelle** klicken („Modelle und eigene Endpunkte (models.json)“). Es öffnet sich der Assistent im Reiter **Einfach**.
4. Unten eine Vorlage wählen und **Server hinzufügen**:
   - **Eigener Rechner im Heimnetz (llama.cpp, Basalt, vLLM)**
   - **Ollama** (Ollama muss im Netz lauschen, `OLLAMA_HOST=0.0.0.0`)
   - **LM Studio** (dort den Server starten und „Im Netzwerk bereitstellen“ einschalten)
   - **OpenRouter (Internet, kostenpflichtig, mit Schlüssel)**
   - **Anderer OpenAI-kompatibler Dienst**
5. **Adresse des Servers** eintragen (meist mit `/v1` am Ende) und beim **Schlüssel** wählen: **Kein Schlüssel nötig (eigener Server im Heimnetz)**, **Schlüssel aus dem Profil (empfohlen bei Diensten im Internet)** oder **Schlüssel hier eintragen (steht im Klartext in der Datei)**.
6. **Modelle vom Server abrufen**, die gewünschten Modelle anhaken und **Ausgewählte übernehmen**. Alternativ mit **+ Modell** von Hand eintragen.
7. **Speichern**. Fehlt noch etwas (z. B. Adresse oder Modell-ID), zeigt der Assistent es vorher unter „Vor dem Speichern noch klären“ an.
8. Sitzung starten und das Modell mit `/model` wählen. In laufenden Sitzungen lädt `/model` die geänderte Datei neu.

Weitere Server und Modelle fügst du jederzeit hinzu. Wer mag, bearbeitet dieselbe Datei im Reiter **JSON**. Den Zustand der eigenen Server (erreichbar, Modell, Tempo, GPU) zeigt das Panel **Kontingente**, siehe [Kontingente und Profilwechsel](06-quotas-and-profile-switch.md).

## Anmelden: Google Antigravity

Die Antigravity CLI (Nachfolger der Gemini CLI) nutzt ein Google-Konto mit kostenlosem Wochen-Kontingent. Jedes Antigravity-Profil hat sein **eigenes** Google-Konto.

1. Reiter **Anbieter** → bei **Google Antigravity CLI (Gemini)** auf **Installieren**.
2. **Neues Profil** mit diesem Anbieter und **Login im Terminal** anlegen.
3. Beim Profil auf **Anmelden** klicken. Das Terminal zeigt einen Google-Link.
4. Link im Browser öffnen, mit dem gewünschten Google-Konto anmelden und den angezeigten Code ins Terminal einfügen.
5. Beim ersten Start einer Sitzung mit einem neuen Konto fragt Antigravity einmal nach den Nutzungsbedingungen und ob es dem Ordner vertrauen darf.

Gut zu wissen:

- Hat ein Profil noch keine Statuszeile, trägt AgentDeck beim Start einer Sitzung eine ein: Projekt, Modell, Kontext und Kontingente (5 Stunden, Woche) als Balken. Eine eigene `statusLine` in der `settings.json` des Profils bleibt unverändert.
- Das erste Antigravity-Profil übernimmt eine schon vorhandene Anmeldung; jedes weitere meldet sich selbst an.
- Eine Sitzung mit einem noch nicht angemeldeten Profil startet nicht, sondern verweist auf **Anmelden**. Die Anmeldung im Begrüßungsbildschirm von Antigravity klappt in AgentDeck nicht; nimm immer den Knopf am Profil.
- Technisch startet jede Antigravity-Sitzung mit einem eigenen Home-Ordner des Profils. Alles außer der Antigravity-Anmeldung ist dorthin verknüpft, SSH, git und andere Programme funktionieren also wie gewohnt.

## Mehrere Konten je Anbieter

Du legst einfach ein weiteres Profil mit demselben Anbieter an, z. B. „claude1“ und „claude2“. Jedes Profil hat seinen eigenen Config-Ordner und damit sein eigenes Konto. Mehrere Profile laufen gleichzeitig.

- **Gemeinsamer Verlauf:** Mit **Gemeinsamer Sitzungsverlauf** (`ai.sharedSessions`, Standard an) zeigt `/resume` in jedem Profil die Gespräche aller Profile dieses Anbieters (Claude, Codex, Antigravity).
- **Konto wechseln:** Ein laufendes Gespräch setzt du mit dem Pfeil-Symbol **Mit anderem Profil fortsetzen** mit einem anderen Konto fort, auf Wunsch auch automatisch, wenn ein Kontingent knapp wird. Schritt für Schritt: [Kontingente und Profilwechsel](06-quotas-and-profile-switch.md#schritt-für-schritt-zwei-claude-konten-mit-automatischem-wechsel).
- **Gemeinsame Regeln und Gedächtnis** gelten für alle Profile, siehe [KI-Sitzungen](04-ai-sessions.md#gedächtnis-und-regeln).

## Wiki einbinden

„Wiki einbinden“ gibt einer Sitzung, die z. B. in einem Projekt läuft, zusätzlich Zugriff auf das Wiki. So kann die KI dort nachlesen und nach getaner Arbeit die Wiki-Seite des Projekts aktualisieren.

- **Einmalig:** im Dialog **Neue KI-Sitzung** den Schalter **Wiki einbinden** einschalten.
- **Immer für ein Profil:** beim Profil **Wiki standardmäßig einbinden** einschalten. Der Dialog übernimmt das dann als Vorgabe.
- Claude Code, Codex und Antigravity bekommen das Wiki als Zusatzordner. pi kennt keinen Zusatzordner; es bekommt stattdessen einen Hinweis auf den Wiki-Ordner und die Regeln des Wikis (`CLAUDE.md`) mit.
- Startet die Sitzung ohnehin im Wiki, wird es nicht zusätzlich eingebunden.
- Vor einer Sitzung mit Wiki-Zugriff sichert AgentDeck ungesicherte Änderungen im Wiki (Rückfrage „Ungesicherte Änderungen im Wiki“).

Eine Sitzung mit eingebundenem Wiki erkennst du am Buch-Symbol in der Leiste über dem Terminal und im Profil an „Wiki standardmäßig eingebunden“.

## Profil bearbeiten oder löschen

- **Bearbeiten** (Stift-Symbol): Name, Farbe, Anmeldeart, API-Schlüssel, Standard-Arbeitsordner, Wiki und Layout-Vorlage lassen sich ändern. Anbieter und Config-Ordner bleiben fest. Ein gespeicherter Schlüssel wird nur maskiert angezeigt; leer lassen behält ihn, **Löschen** daneben entfernt ihn.
- **Löschen** (Papierkorb-Symbol):
  1. Rückfrage bestätigen.
  2. Danach fragt AgentDeck, ob auch der Config-Ordner gelöscht werden soll. Er enthält Login, Verlauf und Einstellungen des Kontos; **Abbrechen** lässt ihn stehen.
  3. Hat das Profil einen API-Schlüssel, fragt AgentDeck auch, ob er gelöscht werden soll.

## Anbieter anpassen oder hinzufügen

Für Fortgeschrittene: Im Reiter **Anbieter** öffnet das Stift-Symbol die Felder eines Anbieters, z. B. **Befehl**, **Zusätzliche Argumente**, **Config-Variable**, **Variable für API-Schlüssel**, **Option für Zusatzordner**, **Anweisungsdatei**, **Bildverweis**, **Farbe** und **Aktiv**. **Anbieter hinzufügen** legt ein eigenes Werkzeug an. Hast du einen mitgelieferten Anbieter geändert, stellt **Original wiederherstellen** ihn zurück.

> **Hinweis:** Ein Anbieter, den du selbst hinzufügst, gilt als **nicht geprüft**. AgentDeck installiert ihn nicht, du musst das Programm selbst bereitstellen.
