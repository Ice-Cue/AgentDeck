[English](../en/06-quotas-and-profile-switch.md) | [Deutsch](../de/06-quotas-and-profile-switch.md)

[← Übersicht](README.md)

# Kontingente und Profilwechsel

Abos wie Claude, ChatGPT/Codex oder Antigravity haben Nutzungsgrenzen, z. B. je 5 Stunden und je Woche. Das Panel **Kontingente** zeigt, wie viel jedes Konto davon verbraucht hat. Hast du mehrere Konten bei einem Anbieter, kann AgentDeck ein Gespräch kurz vor der Grenze mit einem anderen Konto fortsetzen, automatisch oder auf Nachfrage. Der Verlauf bleibt dabei vollständig erhalten.

## Inhalt

- [Das Panel „Kontingente“](#das-panel-kontingente)
- [Woher die Werte kommen](#woher-die-werte-kommen)
- [Profilwechsel einschalten](#profilwechsel-einschalten)
- [Wann genau gewechselt wird](#wann-genau-gewechselt-wird)
- [Von Hand wechseln: „Mit anderem Profil fortsetzen“](#von-hand-wechseln-mit-anderem-profil-fortsetzen)
- [Wenn alle Konten knapp sind](#wenn-alle-konten-knapp-sind)
- [Besonderheiten je Anbieter](#besonderheiten-je-anbieter)
- [Schritt für Schritt: zwei Claude-Konten mit automatischem Wechsel](#schritt-für-schritt-zwei-claude-konten-mit-automatischem-wechsel)
- [Einstellungen](#einstellungen)

## Das Panel „Kontingente“

Öffnen über die Bereichsleiste oder die Befehlspalette (**Kontingente öffnen**). Für jedes Profil gibt es eine Karte:

- **Kopf:** Farbe und Name des Profils, darunter der Anbieter und „Stand vor …“ (wann die Werte zuletzt gemeldet wurden). Bei Codex steht rechts der Tarif des Kontos, wie Codex ihn meldet.
- **Ein Balken je Fenster:** links die Bezeichnung, rechts der Verbrauch in Prozent. Ab 70 % wird der Balken als Warnung hervorgehoben, ab 90 % als kritisch. Darunter steht, wann das Fenster zurückgesetzt wird, z. B. „neu um 14:30 (in 2 h 5 min)“, bei mehr als einem Tag „neu am“ mit Wochentag, Datum und Uhrzeit; ist der Zeitpunkt vorbei, steht dort „zurückgesetzt“.
- **Strich im Balken:** Ist der Profilwechsel eingeschaltet, zeigt ein Strich bei Claude, Codex und Antigravity, ab welchem Verbrauch gewechselt wird („Profilwechsel ab 90 %“).
- **pi-Profile** haben kein Abo-Kontingent. Ihre Karte zeigt stattdessen die eigenen Modell-Server: erreichbar oder nicht, Modell, Tempo (t/s), GPU-Auslastung und Grafikspeicher (soweit der Server das meldet). Server im Heimnetz tragen das Schild **lokales Netz**.

Das Panel lädt sich jede Minute neu; **Neu laden** holt die Werte sofort.

**Was die Fenster bedeuten:**

| Bezeichnung | Bedeutung | Gilt als |
|---|---|---|
| `5h` | rollierendes 5-Stunden-Fenster (Claude, Codex) | kurzes Fenster |
| `1 Tag` | Tageskontingent | kurzes Fenster |
| `7d`, `7d Opus`, `7d Sonnet` | Wochenkontingent (bei Claude auch je Modell) | langes Fenster |
| `… · Woche` | Wochenkontingent von Antigravity | langes Fenster |
| `Monat` | Monatskontingent | langes Fenster |

Welche Fenster erscheinen, bestimmt der Anbieter bzw. dein Tarif. Fenster bis zu einem Tag zählen als **kurz**, alles darüber (Woche, Monat) als **lang**. Für beide gibt es eine eigene Schwelle.

## Woher die Werte kommen

- **Claude Code** meldet seine Kontingente nur an seine Statuszeile. AgentDeck schaltet dafür ein kleines Skript vor die vorhandene Statuszeile des Profils, die weiter gleich aussieht (`usage.claudeStatusline`, Standard an). Die Werte erscheinen nach der nächsten Claude-Sitzung in AgentDeck und werden während einer Sitzung aktualisiert. Konten mit API-Schlüssel haben kein Kontingent.
- **Codex** meldet sein Kontingent während einer Sitzung. Bei gemeinsamem Sitzungsverlauf merkt AgentDeck es nach jeder Antwort für das Profil, das sie geschrieben hat; bis dahin steht „Noch keine Angabe“.
- **Antigravity** fragt AgentDeck direkt ab, für jedes Profil (also jedes Google-Konto) einzeln. Ist ein Profil nicht angemeldet, steht dort ein Hinweis auf **Anmelden**.
- **pi:** AgentDeck fragt die Server aus der Modell-Datei des Profils ab.

## Profilwechsel einschalten

> [!WARNING]
> Die Anbieter erlauben je Abo nur die übliche Nutzung durch eine Person. Weitere Konten zu nutzen, um Kontingentgrenzen zu umgehen, kann gegen ihre Nutzungsbedingungen verstoßen und zur Sperre der Konten führen. Den Profilwechsel nur mit eigenen Konten und auf eigene Verantwortung nutzen; siehe [Nutzungsbedingungen der KI-Anbieter](../../../README.de.md#nutzungsbedingungen-der-ki-anbieter).

Unter **Einstellungen → KI-Sitzungen → Kontingente**:

| Einstellung | Schlüssel | Standard | Wirkung |
|---|---|---|---|
| Profil wechseln, wenn ein Kontingent knapp wird | `ai.autoSwitch` | Aus | **Aus**, **Nachfragen** (Leiste mit Knopf in der Sitzung) oder **Automatisch** |
| Schwelle für kurze Fenster (5 Stunden, Tag) | `ai.autoSwitchThreshold` | 90 % | ab diesem Verbrauch eines kurzen Fensters wird gewechselt (50–99 %) |
| Schwelle für lange Fenster (Woche, Monat) | `ai.autoSwitchThresholdLong` | 90 % | ab diesem Verbrauch einer Woche oder eines Monats; das Konto bleibt dann bis zum Zurücksetzen dieses Fensters außen vor (50–99 %) |

**Voraussetzungen:**

1. Mindestens **zwei Profile desselben Anbieters** mit der Anmeldeart **Login im Terminal**. Profile mit API-Schlüssel kommen als Ziel nicht in Frage.
2. **Gemeinsamer Sitzungsverlauf** ist an (**Einstellungen → KI-Sitzungen → Gedächtnis und Regeln**, `ai.sharedSessions`, Standard an). Nur so findet das andere Profil das Gespräch.
3. Die nötigen Hooks trägt AgentDeck beim **nächsten Start** einer Sitzung ein. Sitzungen, die schon vorher liefen, startest du einmal neu.

Geht für **Claude**, **Codex** und **Antigravity**. pi hat kein Abo-Kontingent und bleibt außen vor.

## Wann genau gewechselt wird

AgentDeck prüft alle laufenden KI-Sitzungen etwa alle 30 Sekunden:

1. **Ist das Konto knapp?** Erreicht ein Fenster des Profils der Sitzung die Schwelle, gilt es als knapp. Ein Fenster, dessen Zurücksetzen schon vorbei ist, zählt als frei.
2. **Welches Ziel?** Infrage kommen die anderen Profile desselben Anbieters, bei denen kein Fenster knapp ist. Gewählt wird das mit dem niedrigsten Verbrauch; Profile, für die es noch gar keine Werte gibt (noch nie benutzt), kommen zuletzt.
3. **Im Modus „Nachfragen“** erscheint über dem Terminal eine Leiste, z. B. „Kontingent von claude1 knapp (5h 92 %). Mit claude2 fortsetzen?“ mit dem Knopf **Zu claude2 wechseln**. Das X (**Ausblenden (10 Minuten)**) blendet die Leiste für 10 Minuten aus.
4. **Im Modus „Automatisch“** wechselt AgentDeck nur, wenn
   - die KI ihre Antwort fertig hat (seit ein paar Sekunden),
   - du seitdem **nichts eingegeben** hast und
   - das Terminal keine offene Rückfrage zeigt (Freigabe, Auswahl, „Do you trust …“).

   Mitten in einer Antwort wird also nie gewechselt.

**Was beim Wechsel passiert:**

1. Die alte Sitzung wird beendet (zwei Programme auf demselben Gespräch würden sich sonst stören).
2. Eine neue Sitzung mit dem Zielprofil startet im selben Ordner, mit derselben Wiki-Einstellung, und setzt das Gespräch fort. Ein selbst vergebener Name bleibt erhalten.
3. Das Terminal-Panel zeigt sofort die neue Sitzung, und eine Meldung sagt, mit welchem Profil es weitergeht und warum.
4. Je Sitzung wird höchstens einmal in 10 Minuten automatisch gewechselt.
5. **Scheitert der Wechsel** (z. B. weil das Werkzeug das Gespräch mit dem anderen Konto ablehnt und die neue Sitzung sich innerhalb von 15 Sekunden wieder beendet), nimmt AgentDeck das Gespräch mit dem bisherigen Profil wieder auf und meldet das. Dieses Gespräch wird dann für 6 Stunden nicht noch einmal automatisch gewechselt.

## Von Hand wechseln: „Mit anderem Profil fortsetzen“

In der Leiste über dem Terminal einer Claude-, Codex- oder Antigravity-Sitzung gibt es das Pfeil-Symbol **Mit anderem Profil fortsetzen**. Es ist da, sobald der gemeinsame Sitzungsverlauf an ist, auch wenn der automatische Wechsel aus ist.

1. Pfeil-Symbol klicken.
2. Die Rückfrage bestätigen (**Wechseln**). Arbeitet die KI gerade noch, bricht diese Antwort ab.
3. AgentDeck nimmt das Profil mit dem meisten freien Kontingent. Ist keins frei, nimmt es trotzdem ein anderes Profil desselben Anbieters.

> **Hinweis:** Der Wechsel braucht die Gesprächs-ID. Die kennt AgentDeck erst, wenn die KI in dieser Sitzung einmal fertig war. Direkt nach dem Start meldet AgentDeck sonst „Die Sitzungs-ID ist noch nicht bekannt“.

## Wenn alle Konten knapp sind

Ist das eigene Konto knapp und kein anderes Profil frei, wird nicht gewechselt. Die Leiste über dem Terminal zeigt dann z. B. „Kontingent von claude1 knapp (7d 95 %). Alle anderen Konten sind ebenfalls knapp, es wird nicht gewechselt. Frei ab …“ mit Wochentag, Datum und Uhrzeit. Der Zeitpunkt ist der früheste, zu dem eines der anderen Konten wieder frei wird. Mit dem X blendest du den Hinweis für 10 Minuten aus.

## Besonderheiten je Anbieter

- **Claude Code:** Kontingente kommen über die Statuszeile (siehe oben), die Gesprächs-ID über den Hook „fertig“. Fortgesetzt wird mit `claude --resume <id>`. Gemeinsamer Verlauf und `/resume` zeigen in jedem Profil alle Claude-Gespräche. Die Frage „This session belongs to another account“ beim Fortsetzen mit einem anderen Konto überspringt AgentDeck (Einstellung „Gespräche anderer Claude-Konten ohne Rückfrage übernehmen“, Standard an).
- **Codex:** Durch den gemeinsamen Verlauf liegen die Gespräche aller Codex-Profile in einem Ordner. `/resume` zeigt sie in jedem Profil; fortgesetzt wird mit `codex resume <id>`. Weil die Verlaufsdateien dann zu verschiedenen Konten gehören, merkt AgentDeck das Kontingent nach jeder Antwort für das Profil, das sie geschrieben hat. Ein neu geteiltes Profil zeigt deshalb bis zur nächsten Antwort „Noch keine Angabe“.
- **Antigravity:** Jedes Profil hat sein eigenes Google-Konto, darum lässt sich auch hier wechseln. Antigravity hat keine Hooks: „fertig“ erkennt AgentDeck an der Stille im Terminal, die Gesprächs-ID liest es aus dem Verlauf des Profils. Zeigt das Terminal eine offene Rückfrage, wird nicht automatisch gewechselt. Beim ersten Start mit einem neuen Konto fragt Antigravity einmal nach Nutzungsbedingungen und Ordner-Vertrauen; bestätige das, damit die Sitzung weiterläuft.
- **pi:** kein Abo-Kontingent, kein Profilwechsel.

## Schritt für Schritt: zwei Claude-Konten mit automatischem Wechsel

1. **Claude Code installieren:** **Profile** → Reiter **Anbieter** → bei Claude Code **Installieren** (falls noch nicht geschehen).
2. **Erstes Profil:** Reiter **Profile** → **Neues Profil**, Name „claude1“, Anbieter Claude Code, Anmeldeart **Login im Terminal**, **Speichern**.
3. **Zweites Profil:** genauso mit dem Namen „claude2“.
4. **Beide anmelden:** Für jedes Profil eine KI-Sitzung starten, `/login` eingeben, dem Link folgen und mit dem jeweiligen Konto anmelden (Details in [Profile und Anbieter](05-profiles-and-providers.md#anmelden-claude-code)). Die Sitzungen danach beenden.
5. **Gemeinsamen Verlauf prüfen:** **Einstellungen → KI-Sitzungen → Gedächtnis und Regeln** → **Gemeinsamer Sitzungsverlauf aller Profile eines Anbieters** ist an (Standard).
6. **Kontingente erfassen prüfen:** **Einstellungen → KI-Sitzungen → Kontingente** → **Kontingente von Claude erfassen (Statuszeile)** ist an (Standard).
7. **Profilwechsel einschalten:** im selben Abschnitt **Profil wechseln, wenn ein Kontingent knapp wird** auf **Automatisch** stellen (oder **Nachfragen**, wenn du lieber selbst klickst). Schwellen bei Bedarf anpassen, Standard 90 %.
8. **Neue Sitzung starten**, z. B. mit claude1, und arbeiten. Nach der ersten Antwort zeigt das Panel **Kontingente** die Werte von claude1 und den Strich bei 90 %. Damit auch claude2 Werte hat, darin einmal kurz eine Sitzung nutzen; sonst kommt es als „noch nie benutzt“ zuletzt dran, wird aber trotzdem gewählt, wenn es das einzige freie Profil ist.
9. Erreicht claude1 die Schwelle, setzt AgentDeck das Gespräch nach der nächsten fertigen Antwort mit claude2 fort. Die Meldung „Gespräch läuft jetzt mit claude2 weiter …“ bestätigt das.

> **Tipp:** Du willst nicht warten? Das Pfeil-Symbol **Mit anderem Profil fortsetzen** wechselt jederzeit sofort.

## Einstellungen

Alle unter **Einstellungen → KI-Sitzungen**, sofern nicht anders genannt.

| Einstellung | Schlüssel | Standard | Wirkung |
|---|---|---|---|
| Kontingente von Claude erfassen (Statuszeile) | `usage.claudeStatusline` | an | Statuszeilen-Skript in den Claude-Profilen merkt die Werte; aus = bisherige Statuszeile wird beim nächsten Start wiederhergestellt |
| Profil wechseln, wenn ein Kontingent knapp wird | `ai.autoSwitch` | Aus | Aus, Nachfragen oder Automatisch |
| Schwelle für kurze Fenster (5 Stunden, Tag) | `ai.autoSwitchThreshold` | 90 % | Schwelle für Fenster bis zu einem Tag |
| Schwelle für lange Fenster (Woche, Monat) | `ai.autoSwitchThresholdLong` | 90 % | Schwelle für Woche und Monat |
| Gemeinsamer Sitzungsverlauf … (**Gedächtnis und Regeln**) | `ai.sharedSessions` | an | Voraussetzung für jeden Profilwechsel |
| Stille-Erkennung (Antigravity) (**Einstellungen → Benachrichtigungen**) | `notify.silenceSeconds` | 20 s | wie lange Antigravity still sein muss, bis es als „wartet“ gilt |
