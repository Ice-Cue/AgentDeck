# shellcheck shell=bash
# tmux-Server als Benutzerdienst von deck (mit Lingering), damit Terminal-Sitzungen
# Neustarts und Updates von AgentDeck überleben. Der Dienst wird bei Updates nie
# neu gestartet; Konfigurationsänderungen werden live per source-file übernommen.

readonly TMUX_UNIT=agentdeck-tmux.service
readonly TMUX_UNIT_FILE=/etc/systemd/user/$TMUX_UNIT
readonly TMUX_CONF=$ETC_DIR/tmux.conf
readonly TMUX_SOCKET=$DATA_DIR/tmux/tmux.sock

user_systemctl() {
  run systemctl --user -M "$APP_USER@" "$@"
}

setup_tmux() {
  step "$(L "tmux-Dienst für dauerhafte Terminals" "tmux service for persistent terminals")"
  user_dir 700 "$DATA_DIR/tmux"
  write_file "$TMUX_CONF" 640 "root:$APP_USER" <"$SRC_DIR/install/templates/tmux.conf"
  local conf_changed=$FILE_CHANGED
  write_file "$TMUX_UNIT_FILE" 644 root:root <"$SRC_DIR/install/templates/agentdeck-tmux.service"
  local unit_changed=$FILE_CHANGED

  if ((DRY_RUN)); then
    info "$(L "[dry-run] würde $TMUX_UNIT für $APP_USER aktivieren und starten (falls nicht aktiv)" "[dry-run] would enable and start $TMUX_UNIT for $APP_USER (if not active)")"
    return 0
  fi
  # systemctl --user -M braucht den D-Bus des Benutzers (dbus-user-session; fehlt z. B. in der Debian-Vorlage
  # für Proxmox-CTs). Lief der Benutzer-Manager schon vor dem Paket, hat er noch keinen Bus: einmal neu starten,
  # aber nur, wenn noch kein tmux-Server von AgentDeck läuft (sonst endeten alle Sitzungen).
  local uid
  uid=$(id -u "$APP_USER")
  if [[ ! -S /run/user/$uid/bus ]] && systemctl is-active --quiet "user@$uid.service"; then
    if pgrep -u "$APP_USER" -f "tmux -D -S $TMUX_SOCKET" >/dev/null 2>&1; then
      warn "$(L "Dem Benutzer-Manager von $APP_USER fehlt der D-Bus; tmux läuft schon, deshalb kein Neustart. Nach dem nächsten Neustart der VM erneut install.sh ausführen." "The user manager of $APP_USER has no D-Bus; tmux is already running, so no restart. Run install.sh again after the next reboot.")"
    else
      run systemctl restart "user@$uid.service"
    fi
  fi
  # Der Benutzer-Manager von deck läuft dank Lingering; kurz warten, falls gerade erst eingeschaltet
  local i
  for ((i = 0; i < 20; i++)); do
    systemctl --user -M "$APP_USER@" is-system-running >/dev/null 2>&1 && break
    [[ $(systemctl --user -M "$APP_USER@" is-system-running 2>/dev/null) == degraded ]] && break
    sleep 0.5
  done
  ((unit_changed)) && user_systemctl daemon-reload

  if systemctl --user -M "$APP_USER@" is-active --quiet "$TMUX_UNIT"; then
    ok "$(L "tmux-Dienst läuft (wird bei Updates nicht neu gestartet)" "tmux service is running (not restarted on updates)")"
    if ((conf_changed)); then
      runuser -u "$APP_USER" -- tmux -N -S "$TMUX_SOCKET" source-file "$TMUX_CONF" &&
        ok "$(L "tmux-Konfiguration live übernommen" "tmux configuration applied live")"
    fi
    if ((unit_changed)); then
      warn "$(L "Die Dienstdatei von tmux hat sich geändert. Sie gilt erst nach einem Neustart von $TMUX_UNIT oder der VM (beendet alle Sitzungen)." "The tmux unit file has changed. It takes effect only after restarting $TMUX_UNIT or the VM (ends all sessions).")"
    fi
  else
    user_systemctl enable --now "$TMUX_UNIT"
    ok "$(L "tmux-Dienst gestartet" "tmux service started")"
  fi
  systemctl --user -M "$APP_USER@" is-enabled --quiet "$TMUX_UNIT" || user_systemctl enable "$TMUX_UNIT"
}

# ssh-agent als Benutzerdienst von deck (Socket $XDG_RUNTIME_DIR/openssh_agent; Panel „SSH-Schlüssel“)
setup_ssh_agent() {
  step "$(L "ssh-agent für $APP_USER" "ssh-agent for $APP_USER")"
  if ((DRY_RUN)); then
    info "$(L "[dry-run] würde ssh-agent.socket für $APP_USER aktivieren" "[dry-run] would enable ssh-agent.socket for $APP_USER")"
    return 0
  fi
  # „systemctl cat“ geht mit -M nicht; daher die Unit-Datei suchen
  if [[ ! -f /usr/lib/systemd/user/ssh-agent.socket && ! -f /lib/systemd/user/ssh-agent.socket && ! -f /etc/systemd/user/ssh-agent.socket ]]; then
    warn "$(L "Diese Distribution bringt keinen ssh-agent-Benutzerdienst mit (ssh-agent.socket). Schlüssel mit Passphrase lassen sich dann nicht im Agent halten." "This distribution has no ssh-agent user service (ssh-agent.socket). Keys with a passphrase cannot be kept in the agent then.")"
    return 0
  fi
  if systemctl --user -M "$APP_USER@" is-active --quiet ssh-agent.socket; then
    ok "$(L "ssh-agent läuft" "ssh-agent is running")"
  else
    user_systemctl enable --now ssh-agent.socket
    ok "$(L "ssh-agent gestartet" "ssh-agent started")"
  fi
}
