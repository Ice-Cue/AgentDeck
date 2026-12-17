[English](../en/12-notifications.md) | [Deutsch](../de/12-notifications.md) · [← Übersicht](README.md)

# Benachrichtigungen

Eine KI-Sitzung arbeitet oft minutenlang allein. Damit du nicht ständig nachsehen musst, meldet AgentDeck zwei Ereignisse:

- **Fertig** – die KI hat eine Antwort abgeschlossen.
- **Wartet** – die KI braucht eine Freigabe, eine Auswahl oder eine Antwort von dir.

Die Meldung kommt als **Popup** in AgentDeck und – wenn du es einrichtest – als **Push** aufs Handy oder an den PC, auch wenn AgentDeck dort gerade geschlossen ist.

## Woher die Meldungen kommen

- **Claude Code, Codex und pi** melden sich selbst über Hooks. AgentDeck trägt diese Hooks in die Profile ein, und zwar **beim nächsten Start einer Sitzung**. Eine Sitzung, die schon lief, bevor du Benachrichtigungen eingeschaltet hast, meldet sich deshalb erst nach einem Neustart.
- **Antigravity** hat keinen Hook. AgentDeck erkennt hier „wartet“ an der Stille: Hat die Sitzung nach deiner letzten Eingabe noch gearbeitet und ist dann eine Weile still (Standard 20 Sekunden, `notify.silenceSeconds`), kommt die Meldung.

Die Meldung trägt den Titel der Sitzung, z. B. „✓ Fertig · Mein Projekt“ oder „⏸ Wartet · Mein Projekt“, darunter einen kurzen Text.

**Keine Meldung bekommst du**, wenn du die Sitzung gerade vor dir hast und dort tippst. Ist die Sitzung in deinem Browser gerade vorne und das Fenster im Fokus, erscheint dort ebenfalls nichts.

## Das Popup in AgentDeck

Unten rechts erscheint eine Karte mit Titel, Text und Uhrzeit.

1. Klicke auf **Zur Sitzung**, um die Sitzung zu öffnen – die Karte verschwindet dabei.
2. Mit dem **X** schließt du die Karte, ohne die Sitzung zu öffnen.

Je Sitzung gibt es höchstens eine Karte, insgesamt höchstens vier, die neueste oben.

Ist der Browser-Tab im Hintergrund und auf diesem Gerät **kein** Push eingerichtet, zeigt der Browser stattdessen eine Systemmeldung – vorausgesetzt, du hast Benachrichtigungen für AgentDeck im Browser erlaubt.

Das Popup lässt sich je Gerät abschalten: **Einstellungen → Benachrichtigungen → Popup in AgentDeck (dieses Gerät)** (`notify.popup`).

**Stummschalten:** Die **Glocke** oben rechts neben dem Schloss (oder **Benachrichtigungen stummschalten / einschalten** in der Befehlspalette) schaltet alle Meldungen mit einem Klick ab, Popup und Push auf allen Geräten. Ist sie an, ist die Glocke durchgestrichen und farbig hervorgehoben; ein weiterer Klick schaltet die Meldungen wieder ein. Die Hooks bleiben dabei eingetragen, laufende Sitzungen melden sich danach also sofort wieder (`notify.muted`).

> **Hinweis:** AgentDeck spielt selbst keinen Ton ab. Ob eine Push- oder Systemmeldung klingelt oder vibriert, stellst du in den Benachrichtigungs-Einstellungen deines Geräts bzw. Browsers ein.

## Push aufs Handy oder an den PC einrichten

Push kommt auch an, wenn AgentDeck geschlossen ist. Solange AgentDeck auf einem Gerät **sichtbar offen** ist, zeigt es dort stattdessen das Popup. Die Nachricht ist für das Gerät verschlüsselt; der Push-Dienst (Apple, Google, Mozilla) sieht nur, dass etwas zugestellt wird.

**Voraussetzungen:**

- AgentDeck läuft über **HTTPS** (siehe [Sicherheit und Zugang](15-security-and-access.md#https-und-reverse-proxy)). Mit einem selbst signierten Zertifikat, dem das Gerät nicht vertraut, fehlt der nötige Service-Worker.
- Push gilt **je Gerät**. Richte es auf jedem Gerät ein, das Meldungen bekommen soll.

### Am PC oder Android-Handy

1. Öffne AgentDeck im Browser und melde dich an.
2. Gehe zu **Einstellungen → Benachrichtigungen**.
3. Klicke unter **Push auf diesem Gerät** auf **Push auf diesem Gerät aktivieren**.
4. Erlaube Benachrichtigungen, wenn der Browser fragt.
5. Es erscheint „Push ist auf diesem Gerät eingerichtet.“ und das Schild **eingerichtet**.
6. Klicke auf **Testmeldung senden**. Die Testmeldung kommt auch, wenn AgentDeck gerade offen ist.

### Am iPhone oder iPad

Auf iPhone und iPad funktioniert Push **nur in der App vom Home-Bildschirm** (iOS 16.4 oder neuer), nicht in einem normalen Safari-Tab.

1. Öffne AgentDeck in Safari.
2. Tippe auf **Teilen** und dann auf **Zum Home-Bildschirm**.
3. Starte AgentDeck über das neue Symbol auf dem Home-Bildschirm und melde dich an, falls AgentDeck danach fragt.
4. Gehe zu **Einstellungen → Benachrichtigungen** und tippe auf **Push auf diesem Gerät aktivieren**.
5. Erlaube Benachrichtigungen.
6. Tippe auf **Testmeldung senden**.

Öffnest du die Seite in Safari statt in der Home-Bildschirm-App, steht dort ein Hinweis, dass Push nur in der App vom Home-Bildschirm geht.

### Eine Meldung antippen

Ein Tipp oder Klick auf eine Push-Meldung öffnet AgentDeck direkt mit der betroffenen Sitzung.

### Push wieder abschalten

1. **Einstellungen → Benachrichtigungen** auf dem Gerät öffnen.
2. Auf **Abschalten** klicken. Es erscheint „Push auf diesem Gerät abgeschaltet.“

## Einstellungen der Gruppe Benachrichtigungen

Zu finden unter **Einstellungen → Benachrichtigungen**. Alle Einträge außer dem Popup gelten für alle Geräte.

| Einstellung | Schlüssel | Standard | Wirkung |
|---|---|---|---|
| Benachrichtigen, wenn eine KI fertig ist oder wartet | `notify.enabled` | An | Hauptschalter für Popup und Push. |
| Benachrichtigungen stummschalten | `notify.muted` | Aus | Schaltet Popup und Push vorübergehend ab, ohne die Hooks auszutragen; auch per Glocke oben rechts. |
| Bei „fertig“ | `notify.onDone` | An | Meldung, wenn die KI eine Antwort abgeschlossen hat. |
| Bei „wartet auf dich“ | `notify.onWaiting` | An | Meldung, wenn die KI eine Freigabe, Auswahl oder Antwort von dir braucht. |
| Stille-Erkennung (Antigravity) | `notify.silenceSeconds` | 20 s | So lange muss eine Antigravity-Sitzung still sein, bis „wartet“ gemeldet wird (5–600 s). |
| Popup in AgentDeck (dieses Gerät) | `notify.popup` | An | Popup unten rechts mit **Zur Sitzung**; lässt sich je Gerät abschalten. |

Die vollständige Liste aller Einstellungen steht in der [Einstellungs-Referenz](14-settings-reference.md#benachrichtigungen).

## Weitere Meldungen in AgentDeck

Neben „fertig“ und „wartet“ gibt es eigene Popups und Hinweise, die in ihren Gruppen eingestellt werden:

- **GPU-Freigaben:** Wartet ein GPU-Auftrag auf Freigabe, erscheint unten rechts ein Hinweis (`gpu.approvalPopup`, **Einstellungen → GPU-Aufträge**). Siehe [GPU-Aufträge](11-gpu-jobs.md).
- **Laufende Test-Server:** Ein Fenster zeigt Server, die aus AgentDeck gestartet wurden (`firewall.serverPopup`), und eine kurze Meldung beim Öffnen und Schließen eines Ports (`firewall.notify`). Siehe [Sicherheit und Zugang](15-security-and-access.md#test-server-und-ports).
- **Updates:** Ein Hinweis unten zeigt neue Versionen. Siehe [Updates und System](13-updates-and-system.md).

## Wenn nichts ankommt

Siehe [Fehlerbehebung → Benachrichtigungen kommen nicht](16-troubleshooting.md#benachrichtigungen-kommen-nicht).
