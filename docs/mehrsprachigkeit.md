# Mehrsprachigkeit (Deutsch/Englisch)

Seit 0.3.0 kann AgentDeck Deutsch und Englisch. Kern: `shared/src/i18n.ts`.

## Grundsatz

Der **deutsche Text ist der Schlüssel** (wie gettext). Im Code steht weiter der deutsche Satz, eingepackt in `t(…)`;
die englische Fassung steht in `shared/src/i18n/en/<bereich>.ts` unter genau diesem Satz.

```ts
import { fmtDateTime, t, tn } from "../../shared/src/i18n.ts";   // Pfad relativ anpassen

toast(t("Speichern fehlgeschlagen: {fehler}", { fehler: msg }), "error");
title={t("Datei löschen")}
{tn(anzahl, "1 Datei", "{n} Dateien")}
{fmtDateTime(ms)}            // statt new Date(ms).toLocaleString("de-DE", …)
```

Englisch in `shared/src/i18n/en/web-files-editor.ts` (Beispiel):

```ts
"Speichern fehlgeschlagen: {fehler}": "Saving failed: {fehler}",
"Datei löschen": "Delete file",
"1 Datei": "1 file",
"{n} Dateien": "{n} files",
```

## Regeln

- Erstes Argument von `t`/`tn` ist **immer ein fester Text in doppelten Anführungszeichen** – kein Template-String,
  keine Verkettung, keine Variable. Veränderliches nur über `{platzhalter}` + Parameter-Objekt.
  Sonst findet `tools/i18n-check.mjs` den Text nicht.
- Ganze Sätze übersetzen, nicht Satzbausteine zusammenkleben (Wortstellung ist im Englischen anders).
  JSX wie `Gerade {a} von <strong>{b}</strong>` lieber als ein Satz mit Platzhaltern; Hervorhebung darf dafür entfallen.
- Einzahl/Mehrzahl immer mit `tn(n, "eins", "{n} viele")`, nie `n === 1 ? … : …` mit zwei `t()`.
- Datum/Zahlen: `fmtDateTime`, `fmtDate`, `fmtTime`, `fmtNum`, oder `locale()` für eigene `Intl`-Aufrufe. Nie fest `"de-DE"`.
- **Nicht übersetzen:** Kommentare (bleiben deutsch), Bezeichner, Einstellungs-Schlüssel, CSS-Klassen, interne
  Zustandswerte (z. B. `"verbinde"`, `"angelegt"` – nur ihre *Anzeige* übersetzen), Texte für die KI (Prompts,
  Regeln, Hook-Inhalte, `CLAUDE.md`-Vorlagen), reine Server-Protokollzeilen (`app.log.*`, `console.*` ins Journal),
  Produktnamen (AgentDeck, Claude, Codex, pi, Antigravity, tmux, Samba, Obsidian).
- **Oberfläche:** Die Sprache steht beim Laden fest (Wechsel = Neuladen), `t()` darf also auch in Modul-Konstanten stehen.
- **Server:** Die Sprache hängt an der Anfrage (Cookie `agentdeck_lang`, sonst globale Einstellung `ui.language`).
  `t()` daher **nur zur Laufzeit in Funktionen** aufrufen, nie in Modul-Konstanten. Fehlermeldungen an die
  Oberfläche (`reply.code(…).send({ error: t("…") })`, `throw new XyzError(…, t("…"))`) werden so übersetzt.
  Hintergrundaufgaben ohne Anfrage bekommen die globale Sprache; gezielt umschalten geht mit `withLang()`
  aus `server/src/i18n-context.ts`.
- Fehlt die englische Fassung, erscheint der deutsche Text. `npm run check` meldet fehlende Fassungen.
- Einstellungs-Schema (`shared/src/settings.ts`): `label`, `description`, `unit`, Optionen, Gruppen und
  Zwischenüberschriften bleiben deutsch im Schema; die Oberfläche übersetzt sie über `t(def.label)`.
  Ihre englischen Fassungen stehen in `en/settings.ts`.
- Changelog (`shared/defaults/changelog.json`): jeder Eintrag hat `items` (deutsch) und `items_en` (englisch).

## Begriffe (einheitlich halten)

| Deutsch | Englisch |
|---|---|
| Sitzung / KI-Sitzung | session / AI session |
| Profil, Anbieter | profile, provider |
| Kontingent | quota |
| Auftrag (GPU) | job |
| Freigabe (Auftrag/Befehl) | approval |
| Freigabe (Samba) | share |
| Gerät | device |
| Bereichsleiste, Kopfzeile, Zusatztasten | activity bar, header, extra keys |
| Papierkorb | trash |
| Vorlage | template |
| Gedächtnis | memory |
| Einspielen (Update) | deploy / install |
| Update-Zweig | update branch |
| Helfer (Root-Helfer auf der VM) | helper |
| Anmelden / Abmelden | sign in / sign out |
| Tastenkürzel | keyboard shortcut |
| Benachrichtigung | notification |
| Sicherung | backup |
| Netzlaufwerk | network drive |
| Vorschau | preview |
| Plan-Modus, Denkstufe | plan mode, thinking level |

Stil: kurzes, natürliches UI-Englisch (britische Datumsformate, aber US-Schreibweise wie „color“), Satzanfang groß,
Rest klein („Delete file“, nicht „Delete File“). Auslassungspunkte „…“ und Pfeile „→“ übernehmen.

## Prüfen

```sh
npm run check                                   # tsc + Changelog + Übersetzungen
node tools/i18n-check.mjs --list                # alle fehlenden englischen Texte
node tools/i18n-check.mjs --unused              # englische Einträge ohne Verwendung
```
