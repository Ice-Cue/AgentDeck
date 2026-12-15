#!/usr/bin/env bash
# Test-Instanz auf der VM (als root): eigener Datenordner, eigener tmux-Server,
# gleiche systemd-Härtung wie der echte Dienst, nur auf 127.0.0.1:8421.
#   tools/testenv.sh start    – anlegen und starten (Testpasswort: testpasswort-123456)
#   tools/testenv.sh stop     – stoppen und alles löschen
# Zugriff vom PC: ssh -N -L 8421:127.0.0.1:8421 root@<vm>
set -euo pipefail

T=/tmp/adtest
NODE=/opt/agentdeck/node/bin/node
APP=/opt/agentdeck/app

stop() {
  systemctl stop adtest adtest-tmux 2>/dev/null || true
  rm -rf "$T"
}

start() {
  stop
  install -d -o deck -g deck -m 700 "$T" "$T/data" "$T/data/tmux" "$T/projekte" "$T/vault"
  # Beispielinhalte (eigene Ordner, nie die echten Projekte)
  if [[ -f /root/testdata.sh ]]; then
    install -o deck -g deck -m 755 /root/testdata.sh "$T/testdata.sh"
    runuser -u deck -- bash "$T/testdata.sh" "$T/vault" "$T/projekte"
  fi
  cat >"$T/config.json" <<EOF
{ "server": { "bind": "127.0.0.1", "port": 8421, "publicOrigins": ["http://127.0.0.1:8421"] },
  "paths": { "data": "$T/data", "projects": "$T/projekte", "vault": "$T/vault" },
  "auth": { "cookieSecure": false } }
EOF
  chown deck:deck "$T/config.json"
  echo "testpasswort-123456" | runuser -u deck -- env AGENTDECK_CONFIG="$T/config.json" "$NODE" "$APP/server/src/cli/admin.ts" set-password --stdin >/dev/null
  systemd-run --quiet --uid=deck --gid=deck --unit=adtest-tmux /usr/bin/tmux -D -S "$T/data/tmux/tmux.sock" -f /etc/agentdeck/tmux.conf
  systemd-run --quiet --uid=deck --gid=deck --unit=adtest \
    -p NoNewPrivileges=yes -p ProtectSystem=strict -p ReadWritePaths="$T" -p ReadWritePaths=/home/deck \
    -p ProtectKernelTunables=yes -p ProtectKernelModules=yes -p ProtectControlGroups=yes \
    -p RestrictSUIDSGID=yes -p RestrictNamespaces=yes -p LockPersonality=yes -p CapabilityBoundingSet= -p UMask=0077 \
    --setenv=AGENTDECK_CONFIG="$T/config.json" --working-directory="$APP" "$NODE" server/src/index.ts
  for _ in $(seq 1 20); do
    curl -fsS http://127.0.0.1:8421/api/health >/dev/null 2>&1 && { echo "Test-Instanz läuft"; return 0; }
    sleep 0.5
  done
  journalctl -u adtest -n 20 --no-pager
  exit 1
}

case ${1:-} in
  start) start ;;
  stop) stop && echo "Test-Instanz entfernt" ;;
  *) echo "Aufruf: $0 start|stop" >&2; exit 2 ;;
esac
