#!/usr/bin/env bash
# Umzug einer Installation aus dem früheren Repo AgentDeck-Docker (mit Submodul agentdeck/) in den Ordner docker/
# dieses Repos. Einmal je Installation, jederzeit nachholbar.
#   ./migrate-from-docker-repo.sh <alter-ordner> [--ja]
#     <alter-ordner>  bisherige Installation, z. B. ~/AgentDeck-Docker (dort liegen .env, compose.yml und daten/)
#     --ja            ohne Rückfrage
#
# Ablauf:
#   1. prüft die Signatur des Stands hier mit der Schlüsselliste der ALTEN Installation (ohne gültige Signatur
#      wird nichts geändert)
#   2. stoppt den alten Container (docker compose down; Daten bleiben)
#   3. übernimmt .env und die Daten: der Ordner daten/ wird hierher verschoben (gleiches Dateisystem: sofort),
#      andere relative Pfade aus der .env werden auf den alten Ort umgeschrieben, absolute bleiben
#   4. benennt den alten Ordner in <alter-ordner>.vor-umzug um (Rückweg, nichts wird gelöscht)
#   5. baut und startet aus diesem Stand (./update.sh --keep) und richtet den Update-Helfer neu ein (als root)
set -euo pipefail
cd "$(dirname "$0")"
NEW=$PWD
ROOT=$(git rev-parse --show-toplevel)

AD_LANG=${AGENTDECK_LANG:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}
L() { if [[ $AD_LANG == de* ]]; then printf '%s' "$1"; else printf '%s' "$2"; fi; }
die() { echo "$(L FEHLER ERROR): $*" >&2; exit 1; }
step() { printf '\n==> %s\n' "$*"; }

OLD="" YES=0
while (($#)); do
  case $1 in
    --ja | --yes) YES=1 ;;
    -*) die "$(L "Unbekannte Option: $1" "Unknown option: $1")" ;;
    *) [[ -z $OLD ]] || die "$(L "Nur ein alter Ordner." "Only one old folder.")"; OLD=$1 ;;
  esac
  shift
done
[[ -n $OLD ]] || die "$(L "Aufruf: $0 <alter-ordner> [--ja]" "Usage: $0 <old-folder> [--yes]")"
OLD=$(cd "$OLD" 2>/dev/null && pwd) || die "$(L "Ordner $1 gibt es nicht." "Folder does not exist.")"

# Sprache aus der alten .env, wenn dort eingetragen
v=$(sed -n 's/^AGENTDECK_LANG=//p' "$OLD/.env" 2>/dev/null | tail -n1 | tr -d "\"' " || true)
[[ $v == de* || $v == en* ]] && AD_LANG=$v

# ---------- Prüfungen (noch nichts geändert) ----------
[[ -f $OLD/.gitmodules && -d $OLD/agentdeck && -f $OLD/compose.yml ]] || die "$(L "$OLD ist keine Installation aus dem früheren Repo AgentDeck-Docker (.gitmodules, agentdeck/, compose.yml fehlen)." "$OLD is not an installation from the former AgentDeck-Docker repo (.gitmodules, agentdeck/, compose.yml missing).")"
[[ -f $OLD/.env ]] || die "$(L "$OLD/.env fehlt." "$OLD/.env is missing.")"
[[ -f $OLD/allowed_signers ]] || die "$(L "$OLD/allowed_signers fehlt." "$OLD/allowed_signers is missing.")"
[[ $OLD != "$ROOT" && $NEW != "$OLD"/* ]] || die "$(L "Das neue Repo darf nicht im alten Ordner liegen." "The new repo must not be inside the old folder.")"
[[ ! -e $NEW/.env ]] || die "$(L "Hier gibt es schon eine .env – ist die Installation schon umgezogen?" "There already is a .env here – has the installation already been moved?")"
[[ ! -e $NEW/daten ]] || die "$(L "Hier gibt es schon einen Ordner daten/ – bitte prüfen." "There already is a folder daten/ here – please check.")"
[[ ! -e $OLD.vor-umzug ]] || die "$(L "$OLD.vor-umzug gibt es schon." "$OLD.vor-umzug already exists.")"
command -v docker >/dev/null || die "$(L "docker fehlt." "docker is missing.")"

# Signatur des Stands hier mit der Schlüsselliste der alten (bereits vertrauten) Installation
if ! out=$(git -C "$ROOT" -c gpg.ssh.allowedSignersFile="$OLD/allowed_signers" -c gpg.program=/bin/false -c gpg.x509.program=/bin/false verify-commit HEAD 2>&1); then
  echo "$out" >&2
  die "$(L "Der Stand $(git -C "$ROOT" rev-parse --short HEAD) ist nicht mit einem Schlüssel aus $OLD/allowed_signers signiert. Nichts geändert." "Revision $(git -C "$ROOT" rev-parse --short HEAD) is not signed with a key from $OLD/allowed_signers. Nothing changed.")"
fi
dirty=$(git -C "$ROOT" status --porcelain --untracked-files=all)
[[ -z $dirty ]] || die "$(L "Lokale Änderungen im neuen Repo:" "Local changes in the new repo:")"$'\n'"$dirty"
branch=$(git -C "$ROOT" symbolic-ref --short -q HEAD || echo "-")

with_docker() {
  if [[ $(id -u) -eq 0 ]] || docker info >/dev/null 2>&1; then "$@"; else sg docker -c "$(printf '%q ' "$@")"; fi
}

# Pfade aus der alten .env: relativ unter ./daten/ wandern mit, andere relative werden absolut, absolute bleiben
envval() { sed -n "s/^$1=//p" "$OLD/.env" | tail -n1 | tr -d "\"'"; }
rewrites=()
for name in HOST_HOME_DIR HOST_DATA_DIR HOST_CONFIG_DIR HOST_SAMBA_DIR HOST_HELPER_DIR PASSWORD_FILE; do
  val=$(envval "$name")
  [[ -z $val || $val == /* ]] && continue
  rel=${val#./}
  [[ $rel == daten || $rel == daten/* ]] && continue
  [[ $name == PASSWORD_FILE ]] && continue # Pfad im Container
  rewrites+=("$name=$OLD/$rel")
done

echo "$(L "Umzug der Docker-Installation" "Moving the Docker installation")"
echo "  $(L "alt" "old"):   $OLD"
echo "  $(L "neu" "new"):   $NEW  ($(L "Zweig" "branch") $branch, $(git -C "$ROOT" rev-parse --short HEAD), $(L "signiert" "signed"))"
[[ -d $OLD/daten ]] && echo "  $(L "Daten" "data"):  $OLD/daten → $NEW/daten"
for r in "${rewrites[@]}"; do echo "  .env:  ${r%%=*} → ${r#*=}"; done
echo "  $(L "danach" "then"):  $OLD → $OLD.vor-umzug"
echo "  $(L "Laufende Terminal-Sitzungen im Container enden dabei." "Running terminal sessions in the container end.")"
if ((!YES)); then
  [[ -t 0 ]] || die "$(L "Ohne Terminal bitte mit --ja aufrufen." "Without a terminal please call with --yes.")"
  read -r -p "$(L "Jetzt umziehen? [j/N] " "Move now? [y/N] ")" a
  [[ $a =~ ^[jJyY] ]] || { echo "$(L "Abgebrochen, nichts geändert." "Cancelled, nothing changed.")"; exit 0; }
fi

# ---------- Umzug ----------
step "$(L "Alten Container stoppen" "Stopping the old container")"
(cd "$OLD" && with_docker docker compose down)

step "$(L ".env und Daten übernehmen" ".env and data")"
cp -p "$OLD/.env" "$NEW/.env"
chmod 600 "$NEW/.env"
for r in "${rewrites[@]}"; do
  tmp=$(mktemp)
  awk -v k="${r%%=*}" -v v="${r#*=}" '$0 ~ "^" k "=" { print k "=" v; next } { print }' "$NEW/.env" >"$tmp"
  cat "$tmp" >"$NEW/.env"
  rm -f "$tmp"
done
if [[ -d $OLD/daten ]]; then
  mv "$OLD/daten" "$NEW/daten"
fi
[[ -f $OLD/passwort.txt ]] && cp -p "$OLD/passwort.txt" "$NEW/passwort.txt"
mv "$OLD" "$OLD.vor-umzug"
echo "    ✓ $(L "übernommen; alter Ordner jetzt $OLD.vor-umzug" "done; old folder is now $OLD.vor-umzug")"

step "$(L "Bauen und starten" "Building and starting")"
if ! with_docker ./update.sh --keep; then
  cat >&2 <<EOF

$(L "Bauen/Starten fehlgeschlagen. Zurück zum alten Stand:" "Building/starting failed. Back to the old state:")
  (cd "$NEW" && docker compose down)
  mv "$NEW/daten" "$OLD.vor-umzug/daten"; rm "$NEW/.env"
  mv "$OLD.vor-umzug" "$OLD" && (cd "$OLD" && ./update.sh --keep)
EOF
  exit 1
fi

# Update-Helfer: update.sh erneuert ihn als root selbst, wenn seine Units noch auf den alten Ordner zeigen
if [[ -f /etc/systemd/system/agentdeck-docker-update-check.service ]] && ! grep -qxF "Environment=AGENTDECK_REPO=$NEW" /etc/systemd/system/agentdeck-docker-update-check.service; then
  echo "$(L "Update-Helfer noch einmal neu einrichten: sudo $NEW/host/install-host-helper.sh" "Set up the update helper again once: sudo $NEW/host/install-host-helper.sh")"
fi

step "$(L "Fertig" "Done")"
echo "  $(L "AgentDeck läuft jetzt aus" "AgentDeck now runs from") $NEW"
echo "  $(L "Updates: hier ./update.sh oder in der Oberfläche. Den alten Ordner $OLD.vor-umzug kannst du löschen, wenn alles läuft." "Updates: ./update.sh here or in the web interface. You can delete the old folder $OLD.vor-umzug once everything works.")"
