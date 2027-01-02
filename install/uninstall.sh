#!/usr/bin/env bash
# AgentDeck – Deinstallation. Als root ausführen:
#   sudo ./install/uninstall.sh [--dry-run] [--purge]
# Standard: Dienst, Programm und Hilfsdateien werden entfernt; alle Daten bleiben.
# shellcheck source-path=SCRIPTDIR
set -Eeuo pipefail
shopt -s inherit_errexit lastpipe

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
LIB_DIR=$SCRIPT_DIR/lib

# shellcheck source=lib/common.sh
source "$LIB_DIR/common.sh"
# shellcheck source=lib/samba.sh
source "$LIB_DIR/samba.sh"
# shellcheck source=lib/firewall.sh
source "$LIB_DIR/firewall.sh"

usage() {
  cat <<'EOF'
AgentDeck deinstallieren

Aufruf: sudo ./install/uninstall.sh [Optionen]

  --dry-run   Nur anzeigen, was passieren würde
  --purge     Zusätzlich Konfiguration, App-Daten und Sicherungen löschen
              (/etc/agentdeck, /var/lib/agentdeck, /var/backups/agentdeck).
              Doppelte Bestätigung nötig.
  -h, --help  Diese Hilfe

Nie gelöscht werden: der Benutzer deck und sein Home /home/deck mit Vault,
Projekten, ~/.ssh und ~/.ai-profiles, sowie die Daten-Disk und ihr fstab-Eintrag.
Wer das wirklich will, entfernt es von Hand (userdel, fstab, Disk).
EOF
}

PURGE=0
while (($#)); do
  case $1 in
    --dry-run) DRY_RUN=1 ;;
    --purge) PURGE=1 ;;
    -h | --help) usage; exit 0 ;;
    *) usage >&2; die "Unbekannte Option: $1" ;;
  esac
  shift
done

main() {
  require_root
  ((DRY_RUN)) && printf '%sProbelauf: es wird nichts verändert.%s\n' "$C_BOLD" "$C_RESET"
  log "===== uninstall.sh gestartet (purge=$PURGE) ====="

  if ((PURGE)); then
    printf '\n%s--purge löscht %s, %s und %s endgültig.%s\n' "$C_RED" "$ETC_DIR" "$DATA_DIR" "$BACKUP_DIR" "$C_RESET"
    confirm "Wirklich alle AgentDeck-Einstellungen, Sitzungen und Sicherungen löschen?" n || die "Abgebrochen."
    if ((!DRY_RUN)); then
      local answer
      read -r -p "    Zur zweiten Bestätigung LÖSCHEN eintippen: " answer
      [[ $answer == LÖSCHEN ]] || die "Abgebrochen."
    fi
  fi

  step "Dienst stoppen und entfernen"
  if systemctl list-unit-files "$SERVICE.service" >/dev/null 2>&1 && [[ -f $SERVICE_FILE ]]; then
    run systemctl disable --now "$SERVICE"
    run rm -f "$SERVICE_FILE"
    run systemctl daemon-reload
    ok "Dienst entfernt"
  else
    ok "Kein Dienst vorhanden"
  fi

  step "tmux-Dienst (Terminal-Sitzungen)"
  if [[ -f /etc/systemd/user/agentdeck-tmux.service ]]; then
    if systemctl --user -M "$APP_USER@" is-active --quiet agentdeck-tmux.service 2>/dev/null; then
      warn "Der tmux-Dienst läuft. Ihn zu stoppen beendet ALLE Terminal-Sitzungen (auch laufende KI-Sitzungen)."
      if confirm "tmux-Dienst jetzt stoppen?" n; then
        run systemctl --user -M "$APP_USER@" disable --now agentdeck-tmux.service
      else
        info "tmux-Dienst läuft weiter; Sitzungen bleiben erhalten, bis die VM neu startet."
        run systemctl --user -M "$APP_USER@" disable agentdeck-tmux.service
      fi
    fi
    run rm -f /etc/systemd/user/agentdeck-tmux.service
    run systemctl --user -M "$APP_USER@" daemon-reload
    ok "tmux-Dienst entfernt"
  else
    ok "Kein tmux-Dienst vorhanden"
  fi

  step "Aufräum-Timer entfernen"
  if [[ -f /etc/systemd/system/agentdeck-cleanup.timer ]]; then
    run systemctl disable --now agentdeck-cleanup.timer
    run rm -f /etc/systemd/system/agentdeck-cleanup.timer /etc/systemd/system/agentdeck-cleanup.service
    run systemctl daemon-reload
  fi
  local u
  for u in agentdeck-update-check.timer agentdeck-update-check.path agentdeck-update-install.path agentdeck-reboot.path agentdeck-apt.path; do
    if [[ -f /etc/systemd/system/$u ]]; then run systemctl disable --now "$u"; fi
  done
  run rm -f /etc/systemd/system/agentdeck-update-check.{service,timer,path} /etc/systemd/system/agentdeck-update-install.{service,path} \
    /etc/systemd/system/agentdeck-reboot.{service,path} /etc/systemd/system/agentdeck-apt.{service,path} \
    /usr/local/sbin/agentdeck-update-check /usr/local/sbin/agentdeck-update-install /usr/local/sbin/agentdeck-reboot /usr/local/sbin/agentdeck-apt
  run systemctl daemon-reload
  ok "Timer entfernt"
  info "KI-CLIs pro Benutzer (z. B. $APP_HOME/.local/bin/claude) bleiben im Home von $APP_USER."

  remove_samba
  remove_firewall

  step "Programm entfernen"
  run rm -rf "$PREFIX"
  run rm -f "$ADMIN_BIN" /usr/local/sbin/agentdeck-deploy /usr/local/bin/deck-blender /usr/local/bin/deck-comfy /usr/local/bin/deck-video /usr/local/bin/deck-project "$SYSCTL_FILE" "$ETC_DIR/tmux.conf"
  ok "$PREFIX, $ADMIN_BIN, deck-blender, deck-comfy, deck-video, deck-project, $SYSCTL_FILE entfernt"

  if ((PURGE)); then
    step "Daten löschen (--purge)"
    run rm -rf "$ETC_DIR" "$DATA_DIR" "$BACKUP_DIR" "$HELPER_DIR"
    ok "$ETC_DIR, $DATA_DIR, $BACKUP_DIR gelöscht"
  else
    step "Daten bleiben erhalten"
    info "$ETC_DIR, $DATA_DIR, $BACKUP_DIR und $APP_HOME sind unverändert."
    info "Eine spätere Neuinstallation übernimmt sie automatisch."
  fi
  log "===== uninstall.sh fertig ====="
}

main
