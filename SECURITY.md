# Security / Sicherheit

**🇬🇧 English** | [🇩🇪 Deutsch](#deutsch)

AgentDeck is a shell in the browser: whoever is signed in can run commands, start AI sessions and reach the credentials of the AI accounts and the SSH keys. Security reports are therefore very welcome.

## Reporting a vulnerability

Please **do not** open a public issue. Report it privately instead:

- on GitHub: **Security → Report a vulnerability** (private vulnerability reporting) in this repository.

Please include the version (About AgentDeck), the variant (VM, Proxmox container or Docker), steps to reproduce and the possible impact. You will get an answer as soon as possible; AgentDeck is a one-person project, so please allow a few days. Fixes are released as a new version, and the changelog mentions them once a fix is available.

## Supported versions

Only the latest version on the `main` branch receives fixes. Pre-releases on `beta` are fixed in the next pre-release.

## Scope and hints

- AgentDeck is meant for the home network behind a reverse proxy with HTTPS and an access list (LAN/VPN only). Running it openly on the internet is not supported.
- Updates are only installed if their commit is signed with a key from `allowed_signers` (see README, section "Update").

---

## Deutsch

AgentDeck ist eine Shell im Browser: Wer angemeldet ist, kann Befehle ausführen, KI-Sitzungen starten und kommt an die Zugangsdaten der KI-Konten und die SSH-Schlüssel. Hinweise auf Sicherheitslücken sind deshalb sehr willkommen.

### Sicherheitslücke melden

Bitte **kein** öffentliches Issue anlegen, sondern vertraulich melden:

- auf GitHub: **Security → Report a vulnerability** (vertrauliche Meldung) in diesem Repository.

Bitte Version (Über AgentDeck), Variante (VM, Proxmox-Container oder Docker), Schritte zum Nachstellen und mögliche Auswirkungen angeben. Eine Antwort kommt so schnell wie möglich; AgentDeck ist ein Ein-Personen-Projekt, rechne bitte mit ein paar Tagen. Behoben wird mit einer neuen Version, der Changelog nennt die Lücke, sobald die Korrektur da ist.

### Unterstützte Versionen

Korrekturen gibt es nur für die neueste Version auf dem Zweig `main`. Vorabstände auf `beta` werden im nächsten Vorabstand korrigiert.

### Rahmen

- AgentDeck ist fürs Heimnetz hinter einem Reverse-Proxy mit HTTPS und Zugriffsliste (nur LAN/VPN) gedacht. Offen im Internet zu betreiben wird nicht unterstützt.
- Updates werden nur eingespielt, wenn ihr Commit mit einem Schlüssel aus `allowed_signers` signiert ist (siehe README, Abschnitt „Update“).
