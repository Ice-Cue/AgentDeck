# shellcheck shell=bash
# Programm bauen und einrichten: Code kopieren, npm ci + Build als eigener Bau-Benutzer,
# systemd-Dienst, Verwaltungskommando, Ersteinrichtung des Passworts.

# Gebaut wird NICHT als deck: deck (und damit jede KI-Sitzung) dürfte sonst während npm ci/build
# Code oder node_modules im Bauordner ändern, der nach dem chown root nach /opt/agentdeck/app geht,
# und root schriebe REVISION in einen Ordner, in dem deck Symlinks anlegen kann.
readonly BUILD_USER=agentdeck-build
readonly BUILD_HOME=/var/cache/agentdeck-build

ensure_build_user() {
  if ! id "$BUILD_USER" >/dev/null 2>&1; then
    run useradd --system --user-group --no-create-home --home-dir "$BUILD_HOME" --shell /usr/sbin/nologin --comment "AgentDeck (Bauen)" "$BUILD_USER"
  fi
  # npm-Zwischenspeicher des Bau-Benutzers; nur er selbst kommt hinein
  run install -d -m 700 -o "$BUILD_USER" -g "$BUILD_USER" "$BUILD_HOME"
}

# Befehl als Bau-Benutzer mit sauberer Umgebung (wie as_user)
as_build_user() {
  local dir=$1
  shift
  run_quiet runuser -u "$BUILD_USER" -- env -i -C "$dir" \
    HOME="$BUILD_HOME" USER="$BUILD_USER" LANG=C.UTF-8 \
    PATH="$NODE_DIR/bin:/usr/local/bin:/usr/bin:/bin" \
    npm_config_nodedir="$NODE_DIR" "$@"
}

deploy_app() {
  step "$(L "AgentDeck bauen" "Building AgentDeck")"
  local stage=$PREFIX/app.neu prev=$PREFIX/app.vorher rev=''

  if git -C "$SRC_DIR" rev-parse --git-dir >/dev/null 2>&1; then
    # Commit-Kürzel (nicht describe: ein annotierter Tag lieferte sonst den Tag-Namen statt der Revision)
    rev=$(git -C "$SRC_DIR" rev-parse --short HEAD 2>/dev/null || true)
    [[ -n $rev && -n $(git -C "$SRC_DIR" status --porcelain 2>/dev/null) ]] && rev+="-dirty"
    if [[ $rev == *-dirty ]]; then
      warn "$(L "Der Quellordner hat nicht eingecheckte Änderungen. Es wird nur der eingecheckte Stand ($rev) installiert." "The source folder has uncommitted changes. Only the committed state ($rev) will be installed.")"
    fi
  fi
  info "$(L "Quelle: $SRC_DIR ${rev:+(Stand $rev)}" "Source: $SRC_DIR ${rev:+(revision $rev)}")"

  ensure_build_user
  run rm -rf "$stage"
  # Bis zum Bauen gehört der Ordner root (0700): Entpacken und REVISION ohne fremde Symlinks
  run install -d -m 700 -o root -g root "$stage"
  if ((DRY_RUN)); then
    info "$(L "[dry-run] würde den Quellcode nach $stage kopieren" "[dry-run] would copy the source code to $stage")"
  elif [[ -n $rev ]]; then
    git -C "$SRC_DIR" archive --format=tar HEAD | tar -x -C "$stage" --no-same-owner
  else
    tar -c -C "$SRC_DIR" --exclude=node_modules --exclude=.git --exclude=web/dist . | tar -x -C "$stage" --no-same-owner
  fi
  ((DRY_RUN)) || printf '%s\n' "${rev:-unbekannt}" >"$stage/REVISION"
  run chown -R "$BUILD_USER:$BUILD_USER" "$stage"

  info "$(L "Pakete laden und Oberfläche bauen. Das ist einer der längsten Schritte, bitte warten …" "Downloading packages and building the web interface. This is one of the longest steps, please wait …")"
  as_build_user "$stage" npm ci --no-audit --no-fund --loglevel=error
  as_build_user "$stage" npm run build --silent
  as_build_user "$stage" npm prune --omit=dev --no-audit --no-fund --loglevel=error

  # Der Dienst darf seinen eigenen Code nicht verändern können.
  run chown -R root:root "$stage"
  run chmod -R u=rwX,go=rX "$stage"

  if [[ -d $APP_DIR ]]; then
    run rm -rf "$prev"
    run mv "$APP_DIR" "$prev"
  fi
  run mv "$stage" "$APP_DIR"
  ok "$(L "Programm installiert nach $APP_DIR ${rev:+($rev)}" "Program installed to $APP_DIR ${rev:+($rev)}")"
}

install_admin_command() {
  step "$(L "Verwaltungskommando agentdeck-admin" "Admin command agentdeck-admin")"
  write_file "$ADMIN_BIN" 755 root:root <"$SRC_DIR/install/templates/agentdeck-admin"
  ok "$ADMIN_BIN"
  # Update nur mit signiertem Stand (prüft gegen /etc/agentdeck/allowed_signers, siehe README „Update“)
  write_file /usr/local/sbin/agentdeck-deploy 755 root:root <"$SRC_DIR/install/templates/agentdeck-deploy"
  # Öffentliche Signier-Schlüssel des Projekts aus dem Repo übernehmen, wenn noch keine Liste da ist.
  # Eine vorhandene Liste (eigener Fork, eigener Schlüssel) wird nie überschrieben.
  if [[ -f $ETC_DIR/allowed_signers ]]; then
    ok "$(L "$ETC_DIR/allowed_signers vorhanden (bleibt unverändert)" "$ETC_DIR/allowed_signers present (left unchanged)")"
  elif [[ -f $SRC_DIR/allowed_signers ]]; then
    write_file "$ETC_DIR/allowed_signers" 644 root:root <"$SRC_DIR/allowed_signers"
    ok "$(L "Signier-Schlüssel für Updates übernommen ($ETC_DIR/allowed_signers)" "Signing keys for updates installed ($ETC_DIR/allowed_signers)")"
    # Fingerabdruck zum Vergleich mit README/Handbuch (allowed_signers: <wer> namespaces=… <typ> <schlüssel>)
    local fp
    if ((!DRY_RUN)) && fp=$(awk '{print $(NF-1), $NF}' "$ETC_DIR/allowed_signers" | ssh-keygen -lf - 2>/dev/null); then
      info "$(L "Fingerabdruck: $fp" "Fingerprint: $fp")"
    fi
  else
    todo "$(L "Für agentdeck-deploy $ETC_DIR/allowed_signers anlegen (öffentlicher Signier-Schlüssel, siehe README.de.md, Abschnitt Update)" "Create $ETC_DIR/allowed_signers for agentdeck-deploy (public signing key, see README, section Update)")"
  fi
  # GPU-Aufträge aus Sitzungen auf der VM (Phase 11/12), Projekte anlegen (deck-project)
  local t
  for t in deck-blender deck-comfy deck-video deck-project; do
    write_file "/usr/local/bin/$t" 755 root:root <"$SRC_DIR/install/templates/$t"
    ok "/usr/local/bin/$t"
  done
}

install_service() {
  step "$(L "systemd-Dienst $SERVICE" "systemd service $SERVICE")"
  write_file "$SERVICE_FILE" 644 root:root <"$SRC_DIR/install/templates/agentdeck.service"
  ((FILE_CHANGED)) && run systemctl daemon-reload
  if ! systemctl is-enabled --quiet "$SERVICE" 2>/dev/null; then
    run systemctl enable "$SERVICE"
  fi
  ok "$(L "Dienst eingerichtet" "Service set up")"
}

install_cleanup_timer() {
  step "$(L "Timer zum Aufräumen alter Anhänge" "Timer for cleaning up old attachments")"
  write_file /etc/systemd/system/agentdeck-cleanup.service 644 root:root <"$SRC_DIR/install/templates/agentdeck-cleanup.service"
  local changed=$FILE_CHANGED
  write_file /etc/systemd/system/agentdeck-cleanup.timer 644 root:root <"$SRC_DIR/install/templates/agentdeck-cleanup.timer"
  ((changed || FILE_CHANGED)) && run systemctl daemon-reload
  systemctl is-enabled --quiet agentdeck-cleanup.timer 2>/dev/null || run systemctl enable --now agentdeck-cleanup.timer
  ok "$(L "agentdeck-cleanup.timer (täglich)" "agentdeck-cleanup.timer (daily)")"
}

# Update-Hinweis in der Oberfläche: Timer sieht alle 6 h nach (nur git fetch), auf Wunsch
# „Jetzt prüfen“ und „Jetzt einspielen“ über Auftragsdateien von deck (eingespielt wird nur signiert)
install_update_units() {
  step "$(L "Hinweis auf neue Versionen" "Notice of new versions")"
  user_dir 700 "$DATA_DIR/requests"
  local changed=0 f
  write_file /usr/local/sbin/agentdeck-update-check 755 root:root <"$SRC_DIR/install/templates/agentdeck-update-check"
  write_file /usr/local/sbin/agentdeck-update-install 755 root:root <"$SRC_DIR/install/templates/agentdeck-update-install"
  write_file /usr/local/sbin/agentdeck-reboot 755 root:root <"$SRC_DIR/install/templates/agentdeck-reboot"
  write_file /usr/local/sbin/agentdeck-apt 755 root:root <"$SRC_DIR/install/templates/agentdeck-apt"
  for f in agentdeck-update-check.service agentdeck-update-check.timer agentdeck-update-check.path agentdeck-update-install.service agentdeck-update-install.path \
    agentdeck-reboot.service agentdeck-reboot.path agentdeck-apt.service agentdeck-apt.path; do
    write_file "/etc/systemd/system/$f" 644 root:root <"$SRC_DIR/install/templates/$f"
    ((FILE_CHANGED)) && changed=1
  done
  ((changed)) && run systemctl daemon-reload
  for f in agentdeck-update-check.timer agentdeck-update-check.path agentdeck-update-install.path agentdeck-reboot.path agentdeck-apt.path; do
    systemctl is-enabled --quiet "$f" 2>/dev/null || run systemctl enable --now "$f"
  done
  ok "$(L "agentdeck-update-check.timer (alle 6 h) und Aufträge aus der Oberfläche (Update, Systempakete, Neustart)" "agentdeck-update-check.timer (every 6 h) and requests from the web interface (update, system packages, restart)")"
}

setup_password() {
  step "$(L "Anmeldung (Ersteinrichtung)" "Sign-in (initial setup)")"
  if [[ -f $DATA_DIR/auth.json ]]; then
    ok "$(L "Passwort ist bereits gesetzt (ändern: agentdeck-admin set-password)" "Password is already set (change: agentdeck-admin set-password)")"
    return 0
  fi
  if ((DRY_RUN)); then
    info "$(L "[dry-run] würde agentdeck-admin set-password aufrufen" "[dry-run] would run agentdeck-admin set-password")"
    return 0
  fi
  if [[ -n ${CFG_PASSWORD_FILE:-} ]]; then
    [[ -r $CFG_PASSWORD_FILE ]] || die "$(L "PASSWORD_FILE $CFG_PASSWORD_FILE ist nicht lesbar." "PASSWORD_FILE $CFG_PASSWORD_FILE is not readable.")"
    local mode
    mode=$(stat -c %a "$CFG_PASSWORD_FILE")
    [[ $mode == 600 || $mode == 400 ]] || die "$(L "PASSWORD_FILE muss die Rechte 600 haben (ist $mode)." "PASSWORD_FILE must have permissions 600 (is $mode).")"
    "$ADMIN_BIN" set-password --stdin <"$CFG_PASSWORD_FILE" || die "$(L "Passwort konnte nicht gesetzt werden." "Could not set the password.")"
    info "$(L "Die Passwortdatei $CFG_PASSWORD_FILE kann jetzt gelöscht werden." "The password file $CFG_PASSWORD_FILE can be deleted now.")"
    todo "$(L "Passwortdatei löschen: rm $CFG_PASSWORD_FILE" "Delete the password file: rm $CFG_PASSWORD_FILE")"
  elif [[ -t 0 ]]; then
    info "$(L "Bitte das Passwort für die Weboberfläche festlegen (mindestens 12 Zeichen)." "Please set the password for the web interface (at least 12 characters).")"
    "$ADMIN_BIN" set-password || die "$(L "Passwort konnte nicht gesetzt werden." "Could not set the password.")"
  else
    warn "$(L "Kein Passwort gesetzt (kein Terminal, keine PASSWORD_FILE)." "No password set (no terminal, no PASSWORD_FILE).")"
    todo "$(L "Passwort setzen: agentdeck-admin set-password" "Set the password: agentdeck-admin set-password")"
  fi
}

start_service() {
  step "$(L "Dienst starten" "Starting the service")"
  if ((DRY_RUN)); then
    info "$(L "[dry-run] würde $SERVICE (neu) starten" "[dry-run] would (re)start $SERVICE")"
    return 0
  fi
  if systemctl is-active --quiet "$SERVICE"; then
    if [[ ${IS_UPDATE:-0} == 1 ]] && ! confirm "$(L "AgentDeck neu starten, damit das Update aktiv wird?" "Restart AgentDeck so the update takes effect?")" j; then
      warn "$(L "Dienst läuft weiter mit der alten Version. Später: systemctl restart $SERVICE" "The service keeps running the old version. Later: systemctl restart $SERVICE")"
      return 0
    fi
    run systemctl restart "$SERVICE"
  else
    run systemctl start "$SERVICE"
  fi
  if wait_healthy; then
    return 0
  fi
  journalctl -u "$SERVICE" -n 30 --no-pager >&2 || true
  # Update fehlgeschlagen: vorige Version wiederherstellen, damit AgentDeck erreichbar bleibt.
  if [[ ${IS_UPDATE:-0} == 1 && -d $PREFIX/app.vorher ]]; then
    warn "$(L "Neue Version startet nicht. Die vorige Version wird wiederhergestellt." "The new version does not start. Restoring the previous version.")"
    run rm -rf "$PREFIX/app.fehlerhaft"
    run mv "$APP_DIR" "$PREFIX/app.fehlerhaft"
    run mv "$PREFIX/app.vorher" "$APP_DIR"
    run systemctl restart "$SERVICE"
    wait_healthy && die "$(L "Update zurückgerollt; AgentDeck läuft mit der vorigen Version. Fehlerhafte Version: $PREFIX/app.fehlerhaft" "Update rolled back; AgentDeck is running the previous version. Faulty version: $PREFIX/app.fehlerhaft")"
  fi
  die "$(L "AgentDeck antwortet nicht. Protokoll oben, mehr mit: journalctl -u $SERVICE" "AgentDeck does not respond. Log above, more with: journalctl -u $SERVICE")"
}

wait_healthy() {
  local host=$CFG_BIND url i
  [[ $host == 0.0.0.0 ]] && host=127.0.0.1
  url="http://$host:$CFG_PORT/api/health"
  for ((i = 0; i < 30; i++)); do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then
      ok "$(L "AgentDeck antwortet ($url)" "AgentDeck responds ($url)")"
      return 0
    fi
    sleep 1
  done
  return 1
}
