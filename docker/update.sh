#!/usr/bin/env bash
# AgentDeck-Container bauen und (neu) starten – nur aus signierten Ständen. Liegt im Ordner docker/ des AgentDeck-Repos.
#   ./update.sh                      neuesten Stand des eingecheckten Zweigs holen, prüfen, bauen, starten
#   ./update.sh --keep               Stand behalten (nur prüfen und neu bauen, z. B. nach Änderungen an .env)
#   ./update.sh --ref <commit> [--branch <zweig>]
#                                    genau diesen Stand bauen (vorher geholt, z. B. vom Host-Helfer für einen Zweig
#                                    oder eine Version aus der Oberfläche); auch er muss signiert sein. Mit --branch
#                                    steht der Zweig danach auf diesem Stand (sonst ohne Zweig, „detached“).
# Laufende Terminal-Sitzungen enden beim Neustart des Containers.
#
# Signaturprüfung: Jeder neue Stand muss mit einem Schlüssel aus allowed_signers (Hauptordner des Repos) signiert sein (SSH-Signatur,
# git ≥ 2.34). Die Liste wird aus dem bereits geprüften Stand gelesen, bevor etwas Neues geholt wird. Grund: Wer nach
# GitHub pushen kann – z. B. eine KI-Sitzung mit dem GitHub-Schlüssel von deck –, brächte sonst beim nächsten Update
# eigenen Code in einen Container mit Host-Netz und NET_ADMIN.
# Das Repo bitte nur mit diesem Skript aktualisieren, nicht mit „git pull“.
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$(git rev-parse --show-toplevel)

# Sprache der Ausgaben (de|en): AGENTDECK_LANG aus .env, sonst aus der Umgebung, sonst Spracheinstellung der
# Oberfläche im Datenordner (vorhandene Installation ohne Eintrag: Deutsch), sonst LANG/LC_ALL („de…“ → de)
AD_LANG=$( { [[ -f .env ]] && sed -n 's/^AGENTDECK_LANG=//p' .env | tail -n1 | tr -d "\"' "; } || true)
[[ $AD_LANG == de* || $AD_LANG == en* ]] || AD_LANG=${AGENTDECK_LANG:-}
if [[ $AD_LANG != de* && $AD_LANG != en* ]]; then
  # Datenordner wie in compose.yml (HOST_DATA_DIR aus .env, sonst ./daten/data)
  ad_data=$( { [[ -f .env ]] && sed -n 's/^HOST_DATA_DIR=//p' .env | tail -n1 | tr -d "\"'"; } || true)
  ad_data=${ad_data:-./daten/data}
  if [[ -f $ad_data/config/settings.json && ! -L $ad_data/config/settings.json ]]; then
    AD_LANG=$({ timeout 5 head -c 1048576 "$ad_data/config/settings.json" 2>/dev/null || true; } | sed -n 's/.*"ui\.language"[[:space:]]*:[[:space:]]*"\([a-z]*\)".*/\1/p' | head -n1 || true)
  fi
  [[ -z $AD_LANG && -e $ad_data/agentdeck.db ]] && AD_LANG=de
fi
[[ $AD_LANG == de* || $AD_LANG == en* ]] || AD_LANG=${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}
# L "deutscher Text" "English text"
L() { if [[ $AD_LANG == de* ]]; then printf '%s' "$1"; else printf '%s' "$2"; fi; }

KEEP=0
SELF_DONE=0
REF=""
SET_BRANCH=""
while (($#)); do
  case $1 in
    --keep) KEEP=1 ;;
    --nach-selbst-update) SELF_DONE=1 ;;
    --ref) REF=${2:-}; shift ;;
    --branch) SET_BRANCH=${2:-}; shift ;;
    *) echo "$(L "Unbekannte Option: $1" "Unknown option: $1")" >&2; exit 2 ;;
  esac
  shift
done
[[ -z $REF || $REF =~ ^[0-9a-f]{40}$ ]] || { echo "$(L "--ref braucht eine vollständige Commit-ID." "--ref needs a full commit ID.")" >&2; exit 2; }
if [[ -n $SET_BRANCH ]] && ! [[ $SET_BRANCH =~ ^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$ && $SET_BRANCH != *..* && $SET_BRANCH != *.lock ]]; then
  echo "$(L "Ungültiger Zweig." "Invalid branch.")" >&2
  exit 2
fi

die() { echo "$(L FEHLER ERROR): $*" >&2; exit 1; }

[[ -f .env ]] || die "$(L "Zuerst .env anlegen: cp .env.example .env und anpassen (oder ./setup.sh)." "Create .env first: cp .env.example .env and adjust it (or ./setup.sh).")"
[[ -f $ROOT/allowed_signers ]] || die "$(L "allowed_signers fehlt (öffentliche Signier-Schlüssel)." "allowed_signers is missing (public signing keys).")"

# Liste der erlaubten Schlüssel aus dem bereits geprüften Stand festhalten, bevor etwas Neues geholt wird
SIGNERS=$(mktemp)
trap 'rm -f "$SIGNERS"' EXIT
cp "$ROOT/allowed_signers" "$SIGNERS"

# verify <commit>
verify() {
  local out
  if ! out=$(git -C "$ROOT" -c gpg.ssh.allowedSignersFile="$SIGNERS" -c gpg.program=/bin/false -c gpg.x509.program=/bin/false verify-commit "$1" 2>&1); then
    echo "$(L "ABGELEHNT: Stand $1 ist nicht mit einem erlaubten Schlüssel signiert." "REJECTED: revision $1 is not signed with an allowed key.")" >&2
    [[ -n $out ]] && echo "$out" >&2
    exit 1
  fi
}

# Keine lokalen Änderungen an Dateien, die ins Image kommen (sonst wäre der Bau nicht der geprüfte Stand).
# Einstellungen und Daten (docker/.env, docker/daten) stehen in .gitignore und zählen nicht.
clean_or_die() {
  local dirty
  dirty=$(git -C "$ROOT" status --porcelain --untracked-files=all)
  [[ -z $dirty ]] || die "$(L "Lokale Änderungen im Repo – bitte zurücksetzen (git -C $ROOT checkout -- . && git -C $ROOT clean -fd):" "Local changes in the repo – please reset them (git -C $ROOT checkout -- . && git -C $ROOT clean -fd):")"$'\n'"$dirty"
}

# auf einen geprüften Stand wechseln (Zweig darauf setzen oder ohne Zweig); danach mit dem neuen Skript weiter
switch_to() { # <commit> <zweig oder leer>
  clean_or_die
  if [[ -n $2 ]]; then
    git -C "$ROOT" checkout -q -B "$2" "$1"
  else
    git -C "$ROOT" checkout -q --detach "$1"
  fi
}

if ((!SELF_DONE)); then
  if [[ -n $REF ]]; then
    # 1a. Vorgegebener Stand (vom Host-Helfer schon geholt)
    git -C "$ROOT" cat-file -e "$REF^{commit}" 2>/dev/null || die "$(L "Stand $REF fehlt (zuerst holen)." "Revision $REF is missing (fetch it first).")"
    if [[ $REF != "$(git -C "$ROOT" rev-parse HEAD)" || -n $SET_BRANCH ]]; then
      verify "$REF"
      switch_to "$REF" "$SET_BRANCH"
      exec "$0" --nach-selbst-update
    fi
  elif ((!KEEP)); then
    # 1b. Neuester Stand des eingecheckten Zweigs. Auch ohne gemeinsame Geschichte (neu aufgesetztes Repo):
    # der Zweig wird auf den geprüften Stand gesetzt, nicht vorgespult.
    branch=$(git -C "$ROOT" symbolic-ref --short -q HEAD || true)
    [[ -n $branch ]] || die "$(L "Das Repo steht auf keinem Zweig (z. B. git checkout main, oder ./update.sh --keep)." "The repo is not on a branch (e.g. git checkout main, or ./update.sh --keep).")"
    git -C "$ROOT" fetch -q origin "+refs/heads/$branch:refs/agentdeck/update"
    new=$(git -C "$ROOT" rev-parse "refs/agentdeck/update^{commit}")
    if [[ $new != "$(git -C "$ROOT" rev-parse HEAD)" ]]; then
      verify "$new"
      switch_to "$new" "$branch"
      echo "$(L "Aktualisiert auf $(git -C "$ROOT" rev-parse --short HEAD) (signiert)" "Updated to $(git -C "$ROOT" rev-parse --short HEAD) (signed)")"
      exec "$0" --nach-selbst-update
    fi
  fi
fi
verify HEAD
clean_or_die
AGENTDECK_REV=$(git -C "$ROOT" rev-parse --short HEAD)
export AGENTDECK_REV
echo "$(L "AgentDeck-Stand: $AGENTDECK_REV (signiert)" "AgentDeck revision: $AGENTDECK_REV (signed)")"

mkdir -p daten
docker compose build --pull
docker compose up -d
docker compose ps

# Update-Helfer auf dem Host: Units ohne AGENTDECK_OUT (vor 2026-12-15) oder mit altem Pfad (früheres Docker-Repo)
# erneuern. Als root gleich selbst; sonst Markierung im Datenordner, AgentDeck zeigt dann den Befehl als Hinweis an.
helper_unit=/etc/systemd/system/agentdeck-docker-update-check.service
if [[ -f $helper_unit ]] && { ! grep -q '^Environment=AGENTDECK_OUT=' "$helper_unit" || ! grep -qxF "Environment=AGENTDECK_REPO=$PWD" "$helper_unit"; }; then
  if [[ $(id -u) -eq 0 ]]; then
    echo "$(L "Update-Helfer wird erneuert …" "Renewing the update helper …")"
    ./host/install-host-helper.sh --auto || echo "$(L "Hinweis: Erneuern fehlgeschlagen – bitte sudo ./host/install-host-helper.sh ausführen." "Note: renewing failed – please run sudo ./host/install-host-helper.sh.")"
  else
    hd=$(sed -n 's/^HOST_DATA_DIR=//p' .env | tail -n1 | tr -d "\"'")
    hd=${hd:-./daten/data}
    if tmp=$(mktemp "$hd/.host-helper-erneuern.XXXXXX" 2>/dev/null); then
      date -Is >"$tmp" && chmod 644 "$tmp" && mv -f "$tmp" "$hd/host-helper-erneuern" || true
    fi
    echo "$(L "Wichtig: Der Update-Helfer muss einmal neu eingerichtet werden: sudo ./host/install-host-helper.sh" "Important: the update helper has to be set up again once: sudo ./host/install-host-helper.sh")"
  fi
fi
