# shellcheck shell=bash
# Systemprüfung, Pakete, Sicherheitsupdates, Benutzer, Ordner, Kernel-Grenzen.

check_system() {
  step "$(L "Systemprüfung" "System check")"
  info "System: $OS_NAME ($(uname -m))"
  os_notes

  local free_mb
  free_mb=$(df -Pm / | awk 'NR==2 {print $4}')
  ((free_mb >= 3000)) || die "$(L "Zu wenig freier Speicher auf / (${free_mb} MB, mindestens 3000 MB nötig)." "Not enough free space on / (${free_mb} MB, at least 3000 MB needed).")"
  ok "$(L "Freier Speicher auf /: ${free_mb} MB" "Free space on /: ${free_mb} MB")"

  # curl braucht schon die Prüfung (frische Minimal-Systeme und Proxmox-CT-Vorlagen haben es oft nicht)
  if ! command -v curl >/dev/null 2>&1; then
    info "$(L "curl fehlt, wird aus den Paketquellen installiert …" "curl is missing, installing it from the package sources …")"
    if ((DRY_RUN)); then
      run apt-get install -y curl ca-certificates
    else
      DEBIAN_FRONTEND=noninteractive apt-get update -qq >>"$LOG_FILE" 2>&1 &&
        DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl ca-certificates >>"$LOG_FILE" 2>&1 ||
        die "$(L "curl ließ sich nicht installieren. Paketquellen und Internetzugang prüfen." "Could not install curl. Check the package sources and internet access.")"
      ok "$(L "curl installiert" "curl installed")"
    fi
  fi

  local url
  for url in https://nodejs.org/dist/index.json https://registry.npmjs.org/ https://github.com/; do
    curl -fsS -o /dev/null --max-time 15 "$url" || die "$(L "Keine Verbindung zu $url. Internetzugang und DNS prüfen." "No connection to $url. Check internet access and DNS.")"
  done
  ok "$(L "Internetzugang zu nodejs.org, registry.npmjs.org und github.com" "Internet access to nodejs.org, registry.npmjs.org and github.com")"

  systemctl --version >/dev/null 2>&1 || die "$(L "systemd wird benötigt." "systemd is required.")"
}

install_packages() {
  step "$(L "Pakete aus den offiziellen Paketquellen" "Packages from the official package sources")"
  local pkg missing=()
  while read -r pkg; do
    dpkg-query -W -f='${Status}' "$pkg" 2>/dev/null | grep -q 'install ok installed' || missing+=("$pkg")
  done < <(os_packages)

  if ((${#missing[@]} == 0)); then
    ok "$(L "Alle benötigten Pakete sind installiert" "All required packages are installed")"
    return 0
  fi
  info "$(L "Fehlend: ${missing[*]}" "Missing: ${missing[*]}")"
  run_quiet env DEBIAN_FRONTEND=noninteractive apt-get update -q
  run_quiet env DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends "${missing[@]}"
  ok "$(L "Pakete installiert" "Packages installed")"
}

check_unattended_upgrades() {
  step "$(L "Automatische Sicherheitsupdates" "Automatic security updates")"
  local enabled reboot
  enabled=$(apt-config dump APT::Periodic::Unattended-Upgrade 2>/dev/null | sed -n 's/.*"\(.*\)";/\1/p' | tail -n1)
  if [[ $enabled == 1 ]]; then
    ok "$(L "unattended-upgrades ist aktiv" "unattended-upgrades is active")"
  elif [[ ${CFG_ENABLE_UNATTENDED:-ask} == no ]]; then
    warn "$(L "Automatische Sicherheitsupdates sind aus (so gewählt)." "Automatic security updates are off (as chosen).")"
  elif [[ ${CFG_ENABLE_UNATTENDED:-ask} == yes ]] || confirm "$(L "Automatische Sicherheitsupdates einschalten?" "Turn on automatic security updates?")" j; then
    printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' |
      write_file /etc/apt/apt.conf.d/20auto-upgrades 644 root:root
    ok "$(L "Automatische Sicherheitsupdates eingeschaltet" "Automatic security updates turned on")"
  else
    warn "$(L "Automatische Sicherheitsupdates bleiben aus." "Automatic security updates stay off.")"
  fi

  reboot=$(apt-config dump Unattended-Upgrade::Automatic-Reboot 2>/dev/null | sed -n 's/.*"\(.*\)";/\1/p' | tail -n1)
  if [[ $reboot == true || $reboot == 1 ]]; then
    warn "$(L "Unattended-Upgrade::Automatic-Reboot ist an. Ein automatischer Neustart beendet laufende Terminal-Sitzungen; besser ausschalten." "Unattended-Upgrade::Automatic-Reboot is on. An automatic restart ends running terminal sessions; better turn it off.")"
  else
    ok "$(L "Automatischer Neustart ist aus (ein ausstehender Neustart wird in AgentDeck angezeigt)" "Automatic restart is off (a pending restart is shown in AgentDeck)")"
  fi
}

# Zeitzone (wichtig für Zeitangaben in Terminals und KI-Sitzungen) und Zeitsynchronisation
setup_timezone() {
  step "$(L "Zeitzone und Uhrzeit" "Time zone and clock")"
  local current wanted
  current=$(timedatectl show -p Timezone --value 2>/dev/null || echo UTC)
  wanted=${CFG_TIMEZONE:-}
  if [[ -z $wanted ]]; then
    if [[ $current == UTC || $current == Etc/UTC ]]; then
      ask wanted "$(L "Zeitzone" "Time zone")" "Europe/Berlin"
    else
      wanted=$current
    fi
  fi
  [[ -f /usr/share/zoneinfo/$wanted && $wanted =~ ^[A-Za-z_]+(/[A-Za-z_+-]+)*$ ]] || die "$(L "Unbekannte Zeitzone: $wanted" "Unknown time zone: $wanted")"
  if [[ $current != "$wanted" ]]; then
    run timedatectl set-timezone "$wanted"
    ok "$(L "Zeitzone $current → $wanted (laufende Sitzungen übernehmen sie erst nach einem Neustart)" "Time zone $current → $wanted (running sessions pick it up only after a restart)")"
  else
    ok "$(L "Zeitzone $current" "Time zone $current")"
  fi
  if [[ $(timedatectl show -p NTP --value 2>/dev/null) != yes ]]; then
    run timedatectl set-ntp true
  fi
  if [[ $(timedatectl show -p NTPSynchronized --value 2>/dev/null) == yes ]]; then
    ok "$(L "Uhrzeit per Zeitserver synchronisiert" "Clock synchronized with a time server")"
  else
    warn "$(L "Die Uhrzeit ist (noch) nicht mit einem Zeitserver synchronisiert." "The clock is not (yet) synchronized with a time server.")"
  fi
}

setup_guest_agent() {
  step "$(L "QEMU-Gast-Agent" "QEMU guest agent")"
  # Im Container (z. B. Proxmox-CT/LXC) gibt es keinen Gast-Agenten; Proxmox sieht den CT direkt
  if systemd-detect-virt --container --quiet 2>/dev/null; then
    ok "$(L "nicht nötig (läuft im Container: $(systemd-detect-virt --container 2>/dev/null))" "not needed (running in a container: $(systemd-detect-virt --container 2>/dev/null))")"
    return 0
  fi
  if systemctl is-active --quiet qemu-guest-agent; then
    ok "$(L "läuft" "running")"
  elif [[ -e /dev/virtio-ports/org.qemu.guest_agent.0 ]]; then
    run systemctl start qemu-guest-agent
    ok "$(L "gestartet" "started")"
  else
    warn "$(L "Kein Gast-Agent-Kanal gefunden. In Proxmox unter Optionen den QEMU Guest Agent aktivieren und die VM einmal neu starten." "No guest agent channel found. In Proxmox, enable the QEMU Guest Agent under Options and restart the VM once.")"
  fi
}

setup_user() {
  step "$(L "Benutzer $APP_USER (ohne sudo)" "User $APP_USER (without sudo)")"
  if id "$APP_USER" >/dev/null 2>&1; then
    ok "$(L "Benutzer $APP_USER existiert" "User $APP_USER exists")"
  else
    run useradd --home-dir "$APP_HOME" --no-create-home --shell /bin/bash --user-group --comment "AgentDeck" "$APP_USER"
    ok "$(L "Benutzer $APP_USER angelegt" "User $APP_USER created")"
  fi

  local group
  for group in sudo admin wheel; do
    if id -nG "$APP_USER" 2>/dev/null | tr ' ' '\n' | grep -qx "$group"; then
      warn "$(L "$APP_USER war in der Gruppe $group, wird entfernt (AgentDeck läuft ohne sudo)." "$APP_USER was in the group $group, removing it (AgentDeck runs without sudo).")"
      run gpasswd -d "$APP_USER" "$group"
    fi
  done

  run install -d -m 750 -o "$APP_USER" -g "$APP_USER" "$APP_HOME"
  local f
  # als App-Benutzer kopieren: $APP_HOME gehört ihm, root würde einem dort liegenden Symlink folgen
  for f in /etc/skel/.bashrc /etc/skel/.profile /etc/skel/.bash_logout; do
    [[ -f $f && ! -e $APP_HOME/${f##*/} && ! -L $APP_HOME/${f##*/} ]] && run runuser -u "$APP_USER" -- cp -- "$f" "$APP_HOME/${f##*/}"
  done
  # Lingering: Benutzerdienste (tmux, ssh-agent) laufen auch ohne Anmeldung.
  if [[ $(loginctl show-user "$APP_USER" -p Linger --value 2>/dev/null) != yes ]]; then
    run loginctl enable-linger "$APP_USER"
  fi
  ok "$(L "Lingering für $APP_USER aktiv" "Lingering active for $APP_USER")"
}

setup_directories() {
  step "$(L "Ordner" "Folders")"
  run install -d -m 750 -o root -g "$APP_USER" "$ETC_DIR"
  run install -d -m 700 -o "$APP_USER" -g "$APP_USER" "$DATA_DIR"
  mark_fresh_install
  run install -d -m 750 -o root -g "$APP_USER" "$HELPER_DIR"
  run install -d -m 700 -o root -g root "$BACKUP_DIR"
  run install -d -m 755 -o root -g root "$PREFIX"
  if [[ -n ${CFG_PROJECTS_PATH:-} ]]; then
    if [[ -d $CFG_PROJECTS_PATH ]]; then
      ok "$(L "Projektordner $CFG_PROJECTS_PATH existiert" "Projects folder $CFG_PROJECTS_PATH exists")"
    else
      user_dir 750 "$CFG_PROJECTS_PATH"
      ok "$(L "Projektordner $CFG_PROJECTS_PATH angelegt" "Projects folder $CFG_PROJECTS_PATH created")"
    fi
  fi
  ok "$ETC_DIR, $DATA_DIR, $BACKUP_DIR"
}

setup_sysctl() {
  step "$(L "Kernel-Grenzen für Dateiüberwachung" "Kernel limits for file watching")"
  printf '%s\n' \
    '# AgentDeck: Live-Aktualisierung im Explorer/Editor (chokidar/inotify)' \
    'fs.inotify.max_user_watches = 524288' \
    'fs.inotify.max_user_instances = 512' |
    write_file "$SYSCTL_FILE" 644 root:root
  ((FILE_CHANGED)) && { run sysctl -q -p "$SYSCTL_FILE" 2>/dev/null || true; }
  # Wirksame Werte prüfen: Im Container (Proxmox-CT/LXC) sind die Grenzen nur lesbar und gehören auf den Host
  local watches instances
  watches=$(cat /proc/sys/fs/inotify/max_user_watches 2>/dev/null || echo 0)
  instances=$(cat /proc/sys/fs/inotify/max_user_instances 2>/dev/null || echo 0)
  if ((watches >= 524288 && instances >= 512)); then
    ok "$(L "inotify-Grenzen ausreichend (Beobachtungen $watches, Instanzen $instances)" "inotify limits sufficient (watches $watches, instances $instances)")"
  else
    warn "$(L "inotify-Grenzen zu niedrig (Beobachtungen $watches, Instanzen $instances) und hier nicht änderbar. Im Container auf dem Host setzen: fs.inotify.max_user_watches=524288 und fs.inotify.max_user_instances=512 in /etc/sysctl.d/60-agentdeck.conf, dann sysctl --system." "inotify limits too low (watches $watches, instances $instances) and cannot be changed here. In a container, set them on the host: fs.inotify.max_user_watches=524288 and fs.inotify.max_user_instances=512 in /etc/sysctl.d/60-agentdeck.conf, then sysctl --system.")"
  fi
}

backup_existing() {
  [[ -f $CONFIG_FILE || -d $DATA_DIR ]] || return 0
  step "$(L "Sicherung vor dem Update" "Backup before the update")"
  local archive
  archive="$BACKUP_DIR/agentdeck-$(date +%Y%m%d-%H%M%S).tar.gz"
  run install -d -m 700 -o root -g root "$BACKUP_DIR"
  if ((DRY_RUN)); then
    info "$(L "[dry-run] würde $ETC_DIR und $DATA_DIR nach $archive sichern" "[dry-run] would back up $ETC_DIR and $DATA_DIR to $archive")"
    return 0
  fi
  # Wiki-Sicherungen (mehrere GB) nicht noch einmal sichern: sie sind selbst schon Kopien und liefen sonst bei jedem
  # Update zehnfach auf die Platte
  (umask 077 && tar -czf "$archive" --ignore-failed-read --anchored --exclude="${DATA_DIR#/}/wiki-sicherungen" -C / "${ETC_DIR#/}" "${DATA_DIR#/}" 2>/dev/null) ||
    die "$(L "Sicherung nach $archive fehlgeschlagen." "Backup to $archive failed.")"
  log "Sicherung $archive"
  ok "$(L "Gesichert nach $archive" "Backed up to $archive")"
  # Nur die letzten 10 Sicherungen behalten
  find "$BACKUP_DIR" -maxdepth 1 -name 'agentdeck-*.tar.gz' -printf '%T@ %p\n' | sort -rn | tail -n +11 | cut -d' ' -f2- |
    while read -r old; do rm -f -- "$old"; done
}
