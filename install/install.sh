#!/usr/bin/env bash
# AgentDeck – Installation und Update. Als root ausführen:
#   sudo ./install/install.sh [Optionen]
# Ein erneuter Lauf erkennt die vorhandene Installation und aktualisiert sie.
# shellcheck source-path=SCRIPTDIR
set -Eeuo pipefail
shopt -s inherit_errexit lastpipe

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
SRC_DIR=$(cd -- "$SCRIPT_DIR/.." && pwd)
LIB_DIR=$SCRIPT_DIR/lib

# shellcheck source=lib/common.sh
source "$LIB_DIR/common.sh"
# shellcheck source=lib/os.sh
source "$LIB_DIR/os.sh"
# shellcheck source=lib/system.sh
source "$LIB_DIR/system.sh"
# shellcheck source=lib/node.sh
source "$LIB_DIR/node.sh"
# shellcheck source=lib/datadisk.sh
source "$LIB_DIR/datadisk.sh"
# shellcheck source=lib/config.sh
source "$LIB_DIR/config.sh"
# shellcheck source=lib/app.sh
source "$LIB_DIR/app.sh"
# shellcheck source=lib/tmux.sh
source "$LIB_DIR/tmux.sh"
# shellcheck source=lib/cli.sh
source "$LIB_DIR/cli.sh"
# shellcheck source=lib/samba.sh
source "$LIB_DIR/samba.sh"
# shellcheck source=lib/firewall.sh
source "$LIB_DIR/firewall.sh"
# shellcheck source=lib/devtools.sh
source "$LIB_DIR/devtools.sh"

usage() {
  if [[ $AD_LANG == en ]]; then
    cat <<'EOF'
Install or update AgentDeck

Usage: sudo ./install/install.sh [options]

  --config <file>       Read the basic settings from an answer file (see install.conf.example)
  --data-disk <device>  Empty data disk, e.g. /dev/sdb (formatted after confirmation)
  --reconfigure         Ask for the basic settings again and rewrite config.json
  --dry-run             Only show what would happen; change nothing
  --yes                 Answer questions with the suggestion (formatting still needs
                        FORMAT_DATA_DISK=yes or typing FORMAT)
  --lang <de|en>        Language of the installation (and of AgentDeck on a new installation)
  --with-samba          Network drives "wiki" and "projekte" (SMB3, LAN + WireGuard only);
                        stays active on later updates
  --with-dev-tools      Tools for the projects (node, gh, rsync, php, jq, zip) and an
                        SSH key for deck; stays active on later updates
  --with-firewall       Firewall in the VM (nftables): SSH/SMB only from LAN + WireGuard, the
                        web interface only from the proxy; new rules start in test mode (3 min),
                        then "agentdeck-firewall confirm"; stays active on later updates
  --with-cli <list>     Install AI CLIs, e.g. claude or claude,codex ("none" = nothing);
                        without it the first installation asks. Options: claude, codex, pi, antigravity
  -h, --help            This help
EOF
    return 0
  fi
  cat <<'EOF'
AgentDeck installieren oder aktualisieren

Aufruf: sudo ./install/install.sh [Optionen]

  --config <datei>      Grundeinstellungen aus einer Antwortdatei lesen (siehe install.conf.example)
  --data-disk <gerät>   Leere Daten-Disk, z. B. /dev/sdb (wird nach Bestätigung formatiert)
  --reconfigure         Grundeinstellungen neu abfragen und config.json neu schreiben
  --dry-run             Nur anzeigen, was passieren würde; nichts ändern
  --yes                 Rückfragen mit dem Vorschlag beantworten (Formatieren braucht trotzdem
                        FORMAT_DATA_DISK=yes oder die Eingabe FORMATIEREN)
  --lang <de|en>        Sprache der Installation (und von AgentDeck bei einer Neuinstallation)
  --with-samba          Netzlaufwerke "wiki" und "projekte" (SMB3, nur LAN + WireGuard);
                        bleibt bei späteren Updates aktiv
  --with-dev-tools      Werkzeuge für die Projekte (node, gh, rsync, php, jq, zip) und
                        SSH-Schlüssel für deck; bleibt bei späteren Updates aktiv
  --with-firewall       Firewall in der VM (nftables): SSH/SMB nur aus LAN + WireGuard, die
                        Oberfläche nur vom Proxy; neue Regeln erst im Testmodus (3 Min.),
                        dann "agentdeck-firewall confirm"; bleibt bei späteren Updates aktiv
  --with-cli <liste>    KI-CLIs installieren, z. B. claude oder claude,codex ("keine" = nichts);
                        ohne Angabe fragt die Erstinstallation nach. Möglich: claude, codex, pi, antigravity
  -h, --help            Diese Hilfe
EOF
}

ANSWER_FILE=''
WITH_CLI=''
RECONFIGURE=0
IS_UPDATE=0

while (($#)); do
  case $1 in
    --config) ANSWER_FILE=${2:?$(L '--config braucht eine Datei' '--config needs a file')}; shift ;;
    --data-disk) CFG_DATA_DISK=${2:?$(L '--data-disk braucht ein Gerät' '--data-disk needs a device')}; shift ;;
    --lang) CFG_LANG=${2:?$(L '--lang braucht de oder en' '--lang needs de or en')}; shift ;;
    --reconfigure) RECONFIGURE=1 ;;
    --dry-run) DRY_RUN=1 ;;
    --yes | -y) ASSUME_YES=1 ;;
    --with-samba) CFG_WITH_SAMBA=yes ;;
    --with-dev-tools) CFG_WITH_DEV_TOOLS=yes ;;
    --with-firewall) CFG_WITH_FIREWALL=yes ;;
    --with-cli) WITH_CLI=${2:?$(L '--with-cli braucht eine Liste, z. B. claude' '--with-cli needs a list, e.g. claude')}; shift ;;
    -h | --help) ad_detect_lang; usage; exit 0 ;;
    *) usage >&2; die "$(L "Unbekannte Option: $1" "Unknown option: $1")" ;;
  esac
  shift
done
# --lang (CFG_LANG) gilt ab hier für alle Ausgaben
ad_detect_lang
[[ -z ${CFG_LANG:-} || -n $(ad_norm_lang "$CFG_LANG") ]] || die "$(L "--lang: de oder en, nicht $CFG_LANG" "--lang: de or en, not $CFG_LANG")"

# Zeile und Befehl erst festhalten, dann übersetzen (in der Befehlsersetzung gälten sonst deren Werte)
trap 'ERR_LINE=$LINENO ERR_CMD=$BASH_COMMAND; die "$(L "Abbruch in Zeile $ERR_LINE (Befehl: $ERR_CMD). Protokoll: $LOG_FILE" "Aborted at line $ERR_LINE (command: $ERR_CMD). Log: $LOG_FILE")"' ERR

main() {
  require_root
  if ((DRY_RUN)); then
    printf '%s%s%s\n' "$C_BOLD" "$(L 'Probelauf: es wird nichts verändert.' 'Dry run: nothing will be changed.')" "$C_RESET"
  else
    touch "$LOG_FILE" && chmod 600 "$LOG_FILE"
    log "===== install.sh gestartet (Quelle $SRC_DIR) ====="
  fi

  detect_os
  local samba_flag=${CFG_WITH_SAMBA:-} devtools_flag=${CFG_WITH_DEV_TOOLS:-} firewall_flag=${CFG_WITH_FIREWALL:-} lang_flag=${CFG_LANG:-}
  [[ -n $ANSWER_FILE ]] && load_answer_file "$ANSWER_FILE"
  # --lang hat Vorrang vor LANG= aus der Antwortdatei
  [[ -n $lang_flag ]] && CFG_LANG=$lang_flag
  ad_detect_lang
  [[ -n $samba_flag ]] && CFG_WITH_SAMBA=$samba_flag
  [[ -n $devtools_flag ]] && CFG_WITH_DEV_TOOLS=$devtools_flag
  [[ -n $firewall_flag ]] && CFG_WITH_FIREWALL=$firewall_flag

  if [[ -f $CONFIG_FILE && -d $APP_DIR ]]; then
    IS_UPDATE=1
    info "$(L "Vorhandene Installation gefunden: Update-Modus" "Existing installation found: update mode")"
  fi
  ((IS_UPDATE)) || choose_language

  check_system
  ((IS_UPDATE)) && backup_existing
  install_packages
  check_unattended_upgrades
  setup_guest_agent
  setup_timezone
  install_node

  if [[ -f $CONFIG_FILE ]] && ((!RECONFIGURE)); then
    read_existing_config
  else
    collect_config
  fi

  setup_data_disk
  setup_user
  setup_directories
  setup_sysctl
  setup_tmux
  setup_ssh_agent
  if [[ ! -f $CONFIG_FILE ]] || ((RECONFIGURE)); then
    write_config
  fi
  deploy_app
  install_admin_command
  install_service
  install_cleanup_timer
  install_update_units
  [[ -z $WITH_CLI && -n ${CFG_WITH_CLI:-} ]] && WITH_CLI=$CFG_WITH_CLI
  # englische Eingabe „none“ = „keine“
  [[ $WITH_CLI == none ]] && WITH_CLI=keine
  if [[ -z $WITH_CLI ]] && ((!IS_UPDATE)); then
    choose_clis
  fi
  if [[ -n $WITH_CLI && $WITH_CLI != keine ]]; then
    install_clis "$WITH_CLI"
  elif ((IS_UPDATE)); then
    update_installed_clis
  fi
  setup_samba
  setup_devtools
  setup_password
  start_service
  setup_firewall
  summary
}

summary() {
  step "$(L "Zusammenfassung" "Summary")"
  if ((DRY_RUN)); then
    info "$(L "Probelauf beendet, es wurde nichts verändert." "Dry run finished, nothing was changed.")"
    return 0
  fi
  info "$(L "Adresse:      " "Address:      ")${CFG_PUBLIC_URL:-?}"
  info "$(L "Dienst:       " "Service:      ")$(systemctl is-active "$SERVICE" 2>/dev/null || true) (systemctl status $SERVICE)"
  info "$(L "Lauscht auf:  " "Listening on: ")$CFG_BIND:$CFG_PORT"
  info "$(L "Daten:        $DATA_DIR, Konfiguration: $CONFIG_FILE" "Data:         $DATA_DIR, configuration: $CONFIG_FILE")"
  info "$(L "Protokoll:    " "Log:          ")$LOG_FILE"
  if ((${#WARNINGS[@]})); then
    printf '\n    %s\n' "$(L 'Warnungen:' 'Warnings:')"
    printf '      - %s\n' "${WARNINGS[@]}"
  fi
  todo "$(L "Reverse-Proxy: ${CFG_PUBLIC_URL:-…} → http://<VM-IP>:$CFG_PORT, WebSockets an, Zugriffsliste nur LAN/WireGuard" "Reverse proxy: ${CFG_PUBLIC_URL:-…} → http://<VM-IP>:$CFG_PORT, WebSockets on, access list LAN/WireGuard only")"
  firewall_wanted || todo "$(L "Firewall (Proxmox oder VM, z. B. --with-firewall): Port $CFG_PORT nur vom Proxy ${CFG_TRUST_PROXY:-} erlauben" "Firewall (Proxmox or VM, e.g. --with-firewall): allow port $CFG_PORT only from the proxy ${CFG_TRUST_PROXY:-}")"
  printf '\n    %s\n' "$(L 'Offene Schritte:' 'Next steps:')"
  printf '      - %s\n' "${TODOS[@]}"
  log "===== install.sh fertig ====="
}

main
