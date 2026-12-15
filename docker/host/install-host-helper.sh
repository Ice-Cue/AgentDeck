#!/usr/bin/env bash
# Update aus der AgentDeck-Oberfläche für die Docker-Variante einrichten (einmalig, auf dem Docker-Host).
#   sudo ./host/install-host-helper.sh            einrichten bzw. aktualisieren
#   sudo ./host/install-host-helper.sh --remove   wieder entfernen
#
# Richtet systemd-Units auf dem Host ein:
#   - agentdeck-docker-update-check.timer  sieht alle 6 h nach einer neuen Version (nur git fetch)
#   - .path-Units für die Aufträge „Jetzt prüfen“ und „Jetzt einspielen“ aus der Oberfläche
#     (Dateien in <Datenordner>/requests); „Jetzt einspielen“ ruft ./update.sh auf, also nur
#     signierte Stände. Das Protokoll erscheint live im Fenster der Oberfläche.
# REPO ist der Ordner docker/ im AgentDeck-Repo (dort liegen .env und compose.yml).
# Die Helfer laufen als Besitzer dieses Repos (braucht Zugriff auf GitHub und Docker); in den Units
# läuft nichts als root. Ergebnis und Protokoll schreiben sie nach HOST_HELPER_DIR (Standard
# ./daten/update-helper), außerhalb aller Container-Volumes; der Container bindet ihn nur lesend ein.
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd)
# Sprache der Ausgaben (de|en): AGENTDECK_LANG aus der .env des Repos, sonst aus der Umgebung, sonst LANG/LC_ALL
AD_LANG=$( { [[ -f $REPO/.env ]] && sed -n 's/^AGENTDECK_LANG=//p' "$REPO/.env" | tail -n1 | tr -d "\"' "; } || true)
[[ $AD_LANG == de* || $AD_LANG == en* ]] || AD_LANG=${AGENTDECK_LANG:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}
L() { if [[ $AD_LANG == de* ]]; then printf '%s' "$1"; else printf '%s' "$2"; fi; }
die() { echo "$(L FEHLER ERROR): $*" >&2; exit 1; }
[[ $(id -u) -eq 0 ]] || die "$(L "Bitte mit sudo aufrufen." "Please run with sudo.")"
command -v systemctl >/dev/null || die "$(L "Ohne systemd geht es nicht; Updates dann mit ./update.sh." "It does not work without systemd; update with ./update.sh instead.")"

OWNER=$(stat -c %U "$REPO")
[[ $OWNER != root ]] || echo "$(L "Hinweis: Das Repo gehört root; die Helfer laufen dann als root." "Note: the repo is owned by root; the helpers then run as root.")"

# Datenordner wie in compose.yml (HOST_DATA_DIR aus .env, sonst ./daten/data)
DATA=$(sed -n 's/^HOST_DATA_DIR=//p' "$REPO/.env" 2>/dev/null | tail -n1 | tr -d '"'"'"'')
DATA=${DATA:-./daten/data}
[[ $DATA == /* ]] || DATA=$REPO/${DATA#./}
env_dir() { # <variable> <standard>: Ordner aus .env, relativ zum Repo
  local v
  v=$(sed -n "s/^$1=//p" "$REPO/.env" 2>/dev/null | tail -n1 | tr -d '"'"'"'')
  v=${v:-$2}
  [[ $v == /* ]] || v=$REPO/${v#./}
  printf '%s' "$v"
}
OUT=$(env_dir HOST_HELPER_DIR ./daten/update-helper)
U=/etc/systemd/system
UNITS=(agentdeck-docker-update-check.service agentdeck-docker-update-check.timer agentdeck-docker-update-check.path
  agentdeck-docker-update-install.service agentdeck-docker-update-install.path)

# Datei aus stdin schreiben (Besitzer, 644). Nicht „install … /dev/stdin“: Die Rust-Fassung von install
# (uutils, z. B. Ubuntu 25.10+) scheitert damit, wenn die Zieldatei schon existiert.
put_file() { # <besitzer> <ziel>
  local tmp
  tmp=$(mktemp "$(dirname "$2")/.tmp.XXXXXX") || return 1
  cat >"$tmp" && chown "$1" "$tmp" && chmod 644 "$tmp" && mv -f "$tmp" "$2" || { rm -f "$tmp"; return 1; }
}

# --auto: von update.sh bzw. dem Helfer selbst aufgerufen (als root), erste Prüfung nur anstoßen
AUTO=0
[[ ${1:-} == --auto ]] && AUTO=1

if [[ ${1:-} == --remove ]]; then
  systemctl disable --now agentdeck-docker-update-check.timer agentdeck-docker-update-check.path agentdeck-docker-update-install.path 2>/dev/null || true
  for u in "${UNITS[@]}"; do rm -f "$U/$u"; done
  systemctl daemon-reload
  rm -f "$OUT/host-helper"
  echo "$(L "Update-Helfer entfernt." "Update helper removed.")"
  exit 0
fi

[[ -d $DATA ]] || die "$(L "Datenordner $DATA fehlt – zuerst einmal ./update.sh ausführen (Container starten)." "Data folder $DATA is missing – run ./update.sh once first (start the container).")"
mkdir -p "$DATA/requests"
# Ausgabeordner gehört dem Repo-Besitzer, der Container darf nur lesen (compose.yml, :ro).
# Er darf in keinem Ordner liegen, den der Container beschreiben kann – sonst könnte deck ihn
# gegen einen Symlink tauschen und den Helfer an fremde Stellen schreiben lassen.
[[ -L $OUT ]] && die "$(L "$OUT ist ein Symlink – bitte prüfen und entfernen." "$OUT is a symlink – please check and remove it.")"
install -d -m 755 -o "$OWNER" "$OUT"
out_real=$(realpath -e "$OUT")
for v in "HOST_HOME_DIR ./daten/home" "HOST_DATA_DIR ./daten/data" "HOST_CONFIG_DIR ./daten/etc" "HOST_SAMBA_DIR ./daten/samba"; do
  read -r name def <<<"$v"
  vol=$(env_dir "$name" "$def")
  [[ -e $vol ]] || continue
  vol=$(realpath -e "$vol")
  if [[ $out_real == "$vol" || $out_real == "$vol"/* || $vol == "$out_real"/* ]]; then
    die "$(L "HOST_HELPER_DIR ($out_real) darf nicht in $name ($vol) liegen." "HOST_HELPER_DIR ($out_real) must not be inside $name ($vol).")"
  fi
done
# Stand von früher (Ausgabe lag im Datenordner): gemerkten Zweig übernehmen – als Besitzer
# gelesen (nicht als root) und nur, wenn es ein gültiger Zweigname ist
old=$DATA/update-helper
for f in deployed-branch update-branch; do
  [[ -e $OUT/$f ]] && continue
  v=$(runuser -u "$OWNER" -- head -c 128 "$old/$f" 2>/dev/null | head -n1 || true)
  if [[ $v =~ ^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$ && $v != *..* ]]; then printf '%s\n' "$v" | put_file "$OWNER" "$OUT/$f"; fi
done
chmod 755 "$REPO/host/agentdeck-host-update"

env_lines="Environment=AGENTDECK_REPO=$REPO
Environment=AGENTDECK_DATA=$DATA
Environment=AGENTDECK_OUT=$OUT"

cat >"$U/agentdeck-docker-update-check.service" <<EOF
# AgentDeck (Docker) – nach neuer Version sehen (von host/install-host-helper.sh)
[Unit]
Description=AgentDeck (Docker): nach neuer Version sehen
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=$OWNER
$env_lines
ExecStart=$REPO/host/agentdeck-host-update check
TimeoutStartSec=120
EOF

cat >"$U/agentdeck-docker-update-check.timer" <<EOF
[Unit]
Description=AgentDeck (Docker): alle 6 Stunden nach neuer Version sehen

[Timer]
OnBootSec=10min
OnUnitActiveSec=6h
RandomizedDelaySec=15min
Persistent=true

[Install]
WantedBy=timers.target
EOF

cat >"$U/agentdeck-docker-update-check.path" <<EOF
[Unit]
Description=AgentDeck (Docker): Auftrag zum Prüfen auf Updates

[Path]
PathExists=$DATA/requests/update-check.req
Unit=agentdeck-docker-update-check.service

[Install]
WantedBy=multi-user.target
EOF

cat >"$U/agentdeck-docker-update-install.service" <<EOF
# AgentDeck (Docker) – Update aus der Oberfläche einspielen: ./update.sh (nur signierte Stände)
[Unit]
Description=AgentDeck (Docker): Update einspielen
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
User=$OWNER
$env_lines
ExecStart=$REPO/host/agentdeck-host-update install
TimeoutStartSec=60min
EOF

cat >"$U/agentdeck-docker-update-install.path" <<EOF
[Unit]
Description=AgentDeck (Docker): Auftrag zum Einspielen eines Updates

[Path]
PathExists=$DATA/requests/update-install.req
Unit=agentdeck-docker-update-install.service

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now agentdeck-docker-update-check.timer agentdeck-docker-update-check.path agentdeck-docker-update-install.path
# Markierung für den Container: Update über die Oberfläche ist eingerichtet
printf '%s\n' "$(date -Is)" | put_file "$OWNER" "$OUT/host-helper"
# Hinweis „Helfer neu einrichten“ in der Oberfläche erledigt (rm entfernt auch einen Symlink nur selbst)
rm -f "$DATA/host-helper-erneuern"
echo "$(L "Erste Prüfung …" "First check …")"
if ((AUTO)); then
  # nicht warten: Läuft der Aufruf in einer der Units selbst, würde ein blockierendes start auf sich warten
  systemctl start --no-block agentdeck-docker-update-check.service || true
else
  systemctl start agentdeck-docker-update-check.service || true
fi
echo "$(L "Fertig. Repo: $REPO, Datenordner: $DATA, Ausgabe: $OUT, Benutzer: $OWNER" "Done. Repo: $REPO, data folder: $DATA, output: $OUT, user: $OWNER")"
grep -q '/var/lib/agentdeck/update-helper:ro' "$REPO/compose.yml" || echo "$(L "Achtung: compose.yml bindet $OUT noch nicht ein – zuerst ./update.sh ausführen." "Warning: compose.yml does not mount $OUT yet – run ./update.sh first.")"
id -nG "$OWNER" | grep -qw docker || [[ $OWNER == root ]] || echo "$(L "Achtung: $OWNER ist nicht in der Gruppe docker – „Jetzt einspielen“ braucht Docker-Rechte." "Warning: $OWNER is not in the group docker – “Install now” needs Docker permissions.")"
