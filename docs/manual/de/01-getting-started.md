[English](../en/01-getting-started.md) | [Deutsch](../de/01-getting-started.md)

[← Zur Übersicht des Handbuchs](README.md)

# Erste Schritte

## Was ist AgentDeck?

AgentDeck ist eine selbst gehostete Weboberfläche für KI-Coding-CLIs: **Claude Code**, **OpenAI Codex**, **pi** (eigene Modelle über eine OpenAI-kompatible API) und die **Google Antigravity CLI**. Es läuft auf einer eigenen VM (oder in einem Docker-Container) in deinem Heimnetz, und du bedienst es aus jedem Browser – am PC, Tablet oder Handy.

Was du bekommst:

- **Dauerhafte Terminals:** Jedes Terminal läuft als tmux-Sitzung auf dem Server. Browser schließen, Gerät wechseln oder Verbindungsabbruch beenden sie nicht – du machst einfach dort weiter, wo du aufgehört hast.
- **KI-Sitzungen** mit mehreren Konten (Profilen) nebeneinander, samt automatischem Profilwechsel, wenn ein Kontingent knapp wird.
- **Dateien:** Explorer, Vorschau, Editor, Galerie und Ansicht der git-Änderungen.
- **Projekte**, ein von der KI gepflegtes **Wiki**, **GPU-Aufträge** (Blender, ComfyUI) auf einem Windows-PC, SSH-Hosts und Netzlaufwerke.
- Eine zweisprachige Oberfläche (Deutsch/Englisch).

> **Hinweis:** AgentDeck ist eine Shell im Browser. Wer angemeldet ist, kann Befehle ausführen und kommt an die Zugangsdaten deiner KI-Konten und deine SSH-Schlüssel. Betreibe es nur im lokalen Netz hinter einem Reverse-Proxy mit Zugriffsliste für LAN und VPN – nie auf einem Server mit öffentlicher IP-Adresse. Siehe [Sicherheit und Zugriff](15-security-and-access.md).

## Begriffe

| Begriff | Bedeutung |
|---|---|
| **Gerät** | Ein Browser, in dem du AgentDeck benutzt, z. B. „Büro-PC“ oder „Handy“. Layout, Bereichsleiste, Tastenkürzel und Geräte-Einstellungen werden pro Gerät auf dem Server gespeichert. |
| **Panel** | Ein Fenster in AgentDeck: Terminal, Editor, Vorschau, Explorer, Wiki, Projekte, Sitzungen, GPU-Aufträge, Profile, Kontingente, Speicherplatz, Einstellungen und mehr. Panels erscheinen als Tabs und lassen sich beliebig andocken. |
| **Layout** | Die Anordnung der Panels auf dem Bildschirm. **Layout-Vorlagen** wie „Nur KI“, „KI + Editor“ oder „Arbeitsbereich“ wechseln die ganze Anordnung mit einem Klick. |
| **Sitzung** | Eine Terminal-Sitzung (tmux) auf dem Server. Sie läuft weiter, wenn du den Browser schließt. Eine **KI-Sitzung** ist eine Sitzung, in der eine KI-CLI mit einem Profil läuft. |
| **Profil** | Ein Konto für eine KI-CLI, z. B. „claude-privat“ und „claude-firma“. Jedes Profil hat eigene Anmeldung, eigenen Verlauf und eigene Einstellungen; mehrere laufen gleichzeitig. |
| **Anbieter** | Das KI-Programm hinter einem Profil: Claude Code, OpenAI Codex CLI, pi oder Google Antigravity CLI. Anbieter werden unter **Profile → Anbieter** installiert und aktualisiert. |
| **Projekt** | Ein Ordner im Projektordner (`/home/deck/projekte`), mit git-Stand, Sitzungen und Projekt-Einstellungen. |
| **Wiki** | Ein Ordner mit verlinkten Markdown-Notizen (ein Obsidian-Vault, standardmäßig `/home/deck/vault`), den die KI für dich pflegt – dein zweites Gehirn. |

Mehr dazu: [KI-Sitzungen](04-ai-sessions.md), [Profile und Anbieter](05-profiles-and-providers.md), [Projekte](08-projects.md), [Wiki und Gedächtnis](10-wiki-and-memory.md).

## Erster Start nach der Installation

Voraussetzung: AgentDeck ist installiert, ein Passwort ist gesetzt und der Reverse-Proxy mit HTTPS ist eingerichtet (siehe [Installation](02-installation.md)). Ohne HTTPS funktioniert die Anmeldung nicht.

### Anmelden

1. Öffne die Adresse, die du bei der Installation angegeben hast, z. B. `https://agentdeck.example.com`.
2. Gib dein Passwort ein und klicke auf **Anmelden**.

Steht dort „Es ist noch kein Passwort eingerichtet“, führe auf dem Server `agentdeck-admin set-password` aus (siehe [Installation](02-installation.md#passwort-setzen)).

> **Hinweis:** Nach 5 Fehlversuchen ist deine IP-Adresse für 15 Minuten gesperrt. Eine Anmeldung gilt 12 Stunden.

### Gerät anlegen

Beim ersten Öffnen in einem Browser fragt AgentDeck **„Welches Gerät ist das?“**.

1. Gib einen **Name** ein, z. B. „Büro-PC“ oder „Handy“.
2. Wähle die **Art**: **Desktop (Docking-Layout)** oder **Handy**. AgentDeck schlägt die passende Art für deinen Browser vor.
3. Klicke auf **Neues Gerät anlegen**.

Alternativ wählst du darunter ein vorhandenes Gerät aus der Liste und übernimmst es (z. B. nach dem Löschen der Browserdaten).

Welcher Browser zu welchem Gerät gehört, steht nur im Browser. Umbenennen, neu zuordnen oder löschen kannst du Geräte später unter **Einstellungen → Konto, Geräte & Sicherung → Geräte**.

### Deine erste KI-Sitzung in 5 Schritten

1. **Anbieter installieren:** Öffne das Panel **Profile** (Bereichsleiste links), wechsle auf den Reiter **Anbieter** und klicke beim gewünschten Anbieter, z. B. Claude Code, auf **Installieren**. (Hast du die CLI schon bei der Installation gewählt, steht sie bereits als installiert da.)
2. **Profil anlegen:** Klicke im Reiter **Profile** auf **Neues Profil**, gib einen Namen ein (z. B. `privat`), wähle den Anbieter und die Anmeldeart **Login im Terminal** und speichere.
3. **Sitzung starten:** Klicke oben in der Bereichsleiste auf das Roboter-Symbol (**Neue KI-Sitzung …**, oder Strg+Alt+A). Wähle **Profil** und **Ordner** – standardmäßig das Wiki – und klicke auf **Starten**.
4. **Beim KI-Konto anmelden:** Die erste Sitzung eines neuen Profils braucht eine Anmeldung. Bei Claude Code tippst du im Terminal `/login`, öffnest den Link, meldest dich an und fügst den Code wieder ins Terminal ein. Bei Codex und Antigravity nimmst du das Anmelde-Symbol am Profil im Panel **Profile** („Anmelden (öffnet ein Terminal mit Link und Code)“).
5. **Loslegen:** Tippe deinen Auftrag ins Terminal. Den Browser kannst du jederzeit schließen – die Sitzung läuft weiter und erscheint beim nächsten Besuch oder auf einem anderen Gerät im Panel **Sitzungen**.

> **Tipp:** Startest du deine erste Sitzung im Wiki, erklärt dir die KI, wie das Wiki funktioniert, und führt dich durch die ersten Schritte. Siehe [Wiki und Gedächtnis](10-wiki-and-memory.md).

### Sprache umstellen

Die Oberfläche gibt es auf Deutsch und Englisch. Bei einer Neuinstallation ist die im Installer gewählte Sprache die Startsprache.

1. Öffne **Einstellungen → Darstellung & Layout** (Zahnrad in der Bereichsleiste, oder Strg+,).
2. Wähle oben bei **Änderungen gelten für** entweder **Dieses Gerät** oder **Alle Geräte**.
3. Wähle unter **Sprache** **Deutsch** oder **English** (Einstellung `ui.language`).

Nach dem Wechsel lädt die Seite neu. Stellst du die Sprache für **Alle Geräte** ein, gilt sie auch für Meldungen des Servers ohne Gerät (z. B. Benachrichtigungen) und für die Befehle von `agentdeck-admin`. Die Anmeldeseite nimmt die zuletzt in diesem Browser benutzte Sprache, sonst die Sprache des Browsers.

## Wie geht es weiter?

- [Die Oberfläche](03-interface.md) – Bereichsleiste, Panels, Layouts, Tastenkürzel und Handy-Ansicht
- [KI-Sitzungen](04-ai-sessions.md) – alles zum Starten und Verwalten von KI-Sitzungen
- [Einstellungen im Überblick](14-settings-reference.md) – alle Einstellungen auf einen Blick
