# shellcheck shell=bash
# Gemeinsame Hilfsfunktionen für install.sh und uninstall.sh.

# Feste Pfade (müssen zu templates/ und zur README passen)
readonly PREFIX=/opt/agentdeck
readonly APP_DIR=$PREFIX/app
readonly NODE_DIR=$PREFIX/node
readonly ETC_DIR=/etc/agentdeck
readonly CONFIG_FILE=$ETC_DIR/config.json
readonly DATA_DIR=/var/lib/agentdeck
readonly BACKUP_DIR=/var/backups/agentdeck
# Rückmeldungen der Root-Helfer (root:deck 0750): deck liest, kann aber nichts anlegen oder ersetzen
readonly HELPER_DIR=/var/lib/agentdeck-helper
readonly APP_USER=deck
readonly APP_HOME=/home/deck
readonly SERVICE=agentdeck
readonly SERVICE_FILE=/etc/systemd/system/$SERVICE.service
readonly ADMIN_BIN=/usr/local/bin/agentdeck-admin
readonly SYSCTL_FILE=/etc/sysctl.d/60-agentdeck.conf

DRY_RUN=${DRY_RUN:-0}
ASSUME_YES=${ASSUME_YES:-0}
LOG_FILE=${LOG_FILE:-/var/log/agentdeck-install.log}
FILE_CHANGED=0
WARNINGS=()
TODOS=()

# ---------- Sprache der Ausgaben (de|en) ----------
# Reihenfolge: CFG_LANG (Antwortdatei LANG=, --lang) → Umgebung AGENTDECK_LANG → Sprache der Oberfläche
# einer vorhandenen Installation (globale Einstellung ui.language; ohne Eintrag Deutsch, der Standard von
# AgentDeck) → LC_ALL/LC_MESSAGES/LANG beginnt mit „de“ → de, sonst en.
AD_LANG=de

# ad_norm_lang <wert>: gibt de oder en aus, sonst nichts
ad_norm_lang() {
  case ${1,,} in
    de*) printf 'de' ;;
    en*) printf 'en' ;;
  esac
  return 0
}

# Sprache einer vorhandenen Installation (nur lesen; leer bei Neuinstallation)
ad_lang_from_install() {
  local f=$DATA_DIR/config/settings.json v=''
  # Datei gehört dem App-Benutzer: nur als reguläre Datei (kein Symlink) und mit Zeitgrenze lesen
  if [[ -f $f && ! -L $f ]]; then
    v=$({ timeout 5 head -c 1048576 "$f" 2>/dev/null || true; } | sed -n 's/.*"ui\.language"[[:space:]]*:[[:space:]]*"\([A-Za-z-]*\)".*/\1/p' | head -n1 || true)
  fi
  v=$(ad_norm_lang "$v")
  [[ -z $v && -e $DATA_DIR/agentdeck.db ]] && v=de
  printf '%s' "$v"
  return 0
}

ad_detect_lang() {
  local l
  l=$(ad_norm_lang "${CFG_LANG:-}")
  [[ -n $l ]] || l=$(ad_norm_lang "${AGENTDECK_LANG:-}")
  [[ -n $l ]] || l=$(ad_lang_from_install)
  [[ -n $l ]] || l=$(ad_norm_lang "${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}")
  [[ $l == de ]] || l=en
  AD_LANG=$l
  return 0
}

# L "deutscher Text" "English text": gibt den Text in der gewählten Sprache aus (ohne Zeilenumbruch)
L() {
  if [[ $AD_LANG == en ]]; then printf '%s' "$2"; else printf '%s' "$1"; fi
}

ad_detect_lang

if [[ -t 1 ]]; then
  C_BOLD=$'\e[1m' C_BLUE=$'\e[34m' C_GREEN=$'\e[32m' C_YELLOW=$'\e[33m' C_RED=$'\e[31m' C_RESET=$'\e[0m'
else
  C_BOLD='' C_BLUE='' C_GREEN='' C_YELLOW='' C_RED='' C_RESET=''
fi

# Protokoll ohne Geheimnisse: Passwörter werden nie an log/run übergeben.
log() {
  ((DRY_RUN)) && return 0
  printf '%s %s\n' "$(date '+%F %T')" "$*" >>"$LOG_FILE" 2>/dev/null || true
}

step() {
  printf '\n%s==> %s%s\n' "$C_BOLD$C_BLUE" "$*" "$C_RESET"
  log "SCHRITT $*"
}

info() {
  printf '    %s\n' "$*"
  log "INFO $*"
}

ok() {
  printf '    %s✓%s %s\n' "$C_GREEN" "$C_RESET" "$*"
  log "OK $*"
}

warn() {
  printf '    %s!%s %s\n' "$C_YELLOW" "$C_RESET" "$*" >&2
  log "WARNUNG $*"
  WARNINGS+=("$*")
}

todo() {
  TODOS+=("$*")
  log "OFFEN $*"
}

die() {
  printf '%s%s%s %s\n' "$C_RED" "$(L 'FEHLER:' 'ERROR:')" "$C_RESET" "$*" >&2
  log "FEHLER $*"
  exit 1
}

quote_cmd() {
  local out=() arg
  for arg in "$@"; do out+=("$(printf '%q' "$arg")"); done
  printf '%s' "${out[*]}"
}

# Führt einen Befehl aus (im Probelauf nur anzeigen). Immer als Argumentliste.
run() {
  if ((DRY_RUN)); then
    printf '    [dry-run] %s\n' "$(quote_cmd "$@")"
    return 0
  fi
  log "AUSFÜHREN $(quote_cmd "$@")"
  "$@"
}

# Wie run, aber die Ausgabe landet nur im Protokoll (bei Fehler die letzten Zeilen anzeigen).
run_quiet() {
  if ((DRY_RUN)); then
    run "$@"
    return 0
  fi
  log "AUSFÜHREN $(quote_cmd "$@")"
  if ! "$@" >>"$LOG_FILE" 2>&1; then
    tail -n 25 "$LOG_FILE" >&2
    return 1
  fi
}

# Neuinstallation = Datenordner noch ohne Datenbank, Passwort und Merkdatei der Wiki-Vorlage
is_fresh_install() {
  [[ ! -e $DATA_DIR/agentdeck.db && ! -e $DATA_DIR/auth.json && ! -e $DATA_DIR/wiki-vorlage.done ]]
}

# Name des Wikis: 1–60 Zeichen, keine Steuerzeichen
valid_wiki_name() {
  local n=$1
  [[ -n ${n//[[:space:]]/} && ${#n} -le 60 && $n != *[[:cntrl:]]* ]]
}

# Bei einer Neuinstallation darf AgentDeck beim ersten Start im leeren Vault die Wiki-Vorlage anlegen; die Merkdatei
# enthält in Zeile 1 den Namen des Wikis (CFG_WIKI_NAME), in Zeile 2 den Sprachcode (de|en) für die Wiki-Vorlage und
# die Startsprache der Oberfläche. Bei Updates bleibt sie weg, dann legt AgentDeck im Wiki nie etwas an.
mark_fresh_install() {
  is_fresh_install || return 0
  local name=${CFG_WIKI_NAME:-Wiki}
  valid_wiki_name "$name" || name=Wiki
  if ((DRY_RUN)); then
    run touch "$DATA_DIR/wiki-vorlage.neu"
    return 0
  fi
  printf '%s\n%s\n' "$name" "$AD_LANG" | runuser -u "$APP_USER" -- tee "$DATA_DIR/wiki-vorlage.neu" >/dev/null
}

# user_dir <modus> <ordner>: Ordner des App-Benutzers anlegen bzw. Rechte setzen – als dieser Benutzer,
# nicht als root. Liegt der Ordner in einem Ordner, der dem App-Benutzer gehört, könnte er ihn durch
# einen Symlink ersetzen; root würde dann Besitz und Rechte auf das Ziel setzen (z. B. /usr/local/sbin).
# Darf der App-Benutzer dort nicht anlegen (Ordner außerhalb seines Bereichs), legt root ihn an,
# aber nur, wenn kein vorhandener Teil des Pfads dem App-Benutzer gehört oder ein Symlink ist.
user_dir() {
  local mode=$1 dir=$2 p
  if ((DRY_RUN)); then
    run runuser -u "$APP_USER" -- mkdir -p -m "$mode" -- "$dir"
    return 0
  fi
  log "AUSFÜHREN user_dir $mode $dir"
  if runuser -u "$APP_USER" -- mkdir -p -m "$mode" -- "$dir" 2>>"$LOG_FILE"; then
    runuser -u "$APP_USER" -- chmod "$mode" -- "$dir" 2>>"$LOG_FILE" || warn "$(L "Rechte von $dir nicht gesetzt (gehört nicht $APP_USER?)" "Could not set permissions of $dir (not owned by $APP_USER?)")"
    return 0
  fi
  p=$dir
  while [[ $p != / && $p != . ]]; do
    if [[ -L $p ]] || { [[ -e $p ]] && [[ $(stat -c %U -- "$p") == "$APP_USER" ]]; }; then
      die "$(L "$dir lässt sich nicht sicher anlegen ($p ist ein Symlink oder gehört $APP_USER)." "$dir cannot be created safely ($p is a symlink or owned by $APP_USER).")"
    fi
    p=$(dirname -- "$p")
  done
  install -d -m "$mode" -o "$APP_USER" -g "$APP_USER" -- "$dir"
}

# Befehl als App-Benutzer mit sauberer Umgebung.
# as_user <arbeitsordner> <befehl> [argumente …]
as_user() {
  local dir=$1
  shift
  run_quiet runuser -u "$APP_USER" -- env -i -C "$dir" \
    HOME="$APP_HOME" USER="$APP_USER" LANG=C.UTF-8 \
    PATH="$NODE_DIR/bin:/usr/local/bin:/usr/bin:/bin" \
    npm_config_nodedir="$NODE_DIR" "$@"
}

# ask <variable> <frage> <vorgabe>: fragt nur interaktiv, sonst gilt die Vorgabe.
ask() {
  local var=$1 prompt=$2 default=$3 answer
  if ((ASSUME_YES)) || [[ ! -t 0 ]]; then
    printf -v "$var" '%s' "$default"
    return 0
  fi
  read -r -p "    $prompt [$default]: " answer
  printf -v "$var" '%s' "${answer:-$default}"
}

# confirm <frage> [j|n]: Ja/Nein-Frage. Ohne Terminal gilt die Vorgabe.
confirm() {
  local prompt=$1 default=${2:-n} answer hint
  hint=$(L '[j/N]' '[y/N]')
  [[ $default == j ]] && hint=$(L '[J/n]' '[Y/n]')
  ((ASSUME_YES)) && return 0
  if [[ ! -t 0 ]]; then
    [[ $default == j ]]
    return
  fi
  read -r -p "    $prompt $hint " answer
  answer=${answer:-$default}
  [[ ${answer,,} == j* || ${answer,,} == y* ]]
}

# write_file <ziel> <modus> <besitzer:gruppe>   (Inhalt über stdin)
# Schreibt nur, wenn sich der Inhalt ändert; setzt dann FILE_CHANGED=1.
write_file() {
  local dest=$1 mode=$2 owner=$3 tmp
  tmp=$(mktemp)
  cat >"$tmp"
  FILE_CHANGED=0
  if [[ -f $dest ]] && cmp -s "$tmp" "$dest"; then
    rm -f "$tmp"
    if ((!DRY_RUN)); then
      chmod "$mode" "$dest"
      chown "$owner" "$dest"
    fi
    return 0
  fi
  FILE_CHANGED=1
  if ((DRY_RUN)); then
    printf "    [dry-run] $(L 'würde %s schreiben (%s, %s)' 'would write %s (%s, %s)')\n" "$dest" "$mode" "$owner"
    rm -f "$tmp"
    return 0
  fi
  install -m "$mode" -o "${owner%%:*}" -g "${owner##*:}" "$tmp" "$dest"
  rm -f "$tmp"
  log "GESCHRIEBEN $dest"
}

require_root() {
  [[ $(id -u) -eq 0 ]] || die "$(L "Bitte als root ausführen (z. B. sudo $0)." "Please run as root (e.g. sudo $0).")"
}
