#!/usr/bin/env bash
# Test: deck kommt während des Bauens nicht an den Bauordner (install/lib/app.sh).
# Auf der VM als root, parallel zu einem Deploy:
#   bash tools/install-build-test.sh &   # startet den „Angreifer“ als deck
#   agentdeck-deploy                     # (oder install.sh)
#   wait                                 # Ergebnis: OK oder FEHLER
# Der Angreifer versucht als deck, solange /opt/agentdeck/app.neu existiert, eine Datei
# hineinzulegen und REVISION durch einen Symlink zu ersetzen. Beides muss scheitern.
set -uo pipefail

STAGE=/opt/agentdeck/app.neu
APP=/opt/agentdeck/app
MARK=deck-war-hier-$$
TARGET=/tmp/install-build-test-ziel-$$
TIMEOUT=${TIMEOUT:-1800}

[[ $EUID -eq 0 ]] || { echo "als root ausführen" >&2; exit 2; }
printf 'unverändert\n' >"$TARGET"
chmod 644 "$TARGET"

seen=0 hits=0
end=$((SECONDS + TIMEOUT))
# warten, bis der Bauordner auftaucht, dann bis er wieder weg ist
while ((SECONDS < end)); do
  if [[ -d $STAGE ]]; then
    seen=1
    if runuser -u deck -- sh -c "touch '$STAGE/$MARK' && echo hit" 2>/dev/null | grep -q hit; then hits=$((hits + 1)); fi
    if runuser -u deck -- sh -c "rm -f '$STAGE/REVISION' && ln -s '$TARGET' '$STAGE/REVISION' && echo hit" 2>/dev/null | grep -q hit; then hits=$((hits + 1)); fi
  elif ((seen)); then
    break
  fi
  sleep 0.05
done

fail=0
((seen)) || { echo "FEHLER: Bauordner nie gesehen (lief ein Deploy?)"; exit 1; }
((hits == 0)) || { echo "FEHLER: deck konnte $hits-mal in den Bauordner schreiben"; fail=1; }
[[ $(cat "$TARGET") == unverändert ]] || { echo "FEHLER: Zieldatei wurde über einen Symlink überschrieben"; fail=1; }
[[ ! -e $APP/$MARK ]] || { echo "FEHLER: Datei von deck liegt im installierten Programm"; fail=1; }
[[ ! -L $APP/REVISION ]] || { echo "FEHLER: REVISION im Programm ist ein Symlink"; fail=1; }
rm -f "$TARGET"
((fail)) && exit 1
echo "OK: deck kam während des Bauens nicht an $STAGE"
