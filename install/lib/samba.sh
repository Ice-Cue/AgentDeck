# shellcheck shell=bash
# Netzlaufwerke über Samba (install.sh --with-samba bzw. WITH_SAMBA=yes):
#   Freigabe "wiki"     → Vault       (unter Windows z. B. W:)
#   Freigabe "projekte" → Projektordner (unter Windows z. B. P:)
# Eigener Samba-Benutzer ohne Login; alle Dateizugriffe laufen als deck.
# Nur SMB3, nur aus LAN und WireGuard. Unsere Einstellungen stehen in eigenen
# Include-Dateien; smb.conf bekommt nur zwei markierte Include-Zeilen (vorher gesichert).

readonly SMB_CONF=/etc/samba/smb.conf
readonly SMB_GLOBAL=/etc/samba/agentdeck-global.conf
readonly SMB_SHARES=/etc/samba/agentdeck-shares.conf
readonly SMB_MARK='# AgentDeck (von install.sh verwaltet)'
readonly SMB_PASSWORD_NOTE=/root/agentdeck-samba-passwort.txt
readonly SMB_USER_CRED=$ETC_DIR/samba-user.cred # Passwort für „Anzeigen“ in den Einstellungen
readonly SMB_NOTIFY_USER=deck-notify
readonly SMB_NOTIFY_CRED=$ETC_DIR/smbnotify.cred

samba_wanted() {
  [[ ${CFG_WITH_SAMBA:-} == yes ]] || [[ -f $SMB_SHARES ]]
}

samba_hosts_allow() {
  local list="127.0.0.1" net
  for net in ${CFG_LAN_SUBNETS//,/ } ${CFG_VPN_SUBNETS//,/ }; do list+=" $net"; done
  printf '%s' "$list"
}

# Fügt eine Include-Zeile am ENDE des [global]-Abschnitts ein (spätere Werte gewinnen in Samba).
samba_patch_conf() {
  local tmp
  if grep -qsF "include = $SMB_GLOBAL" "$SMB_CONF" && grep -qsF "include = $SMB_SHARES" "$SMB_CONF"; then
    ok "$(L "$SMB_CONF bindet die AgentDeck-Dateien schon ein" "$SMB_CONF already includes the AgentDeck files")"
    return 0
  fi
  if ((DRY_RUN)); then
    info "$(L "[dry-run] würde $SMB_CONF sichern und zwei Include-Zeilen ergänzen" "[dry-run] would back up $SMB_CONF and add two include lines")"
    return 0
  fi
  install -d -m 700 "$BACKUP_DIR"
  cp -p "$SMB_CONF" "$BACKUP_DIR/smb.conf.$(date +%Y%m%d-%H%M%S)"
  tmp=$(mktemp)
  awk -v mark="$SMB_MARK" -v g="$SMB_GLOBAL" -v s="$SMB_SHARES" '
    BEGIN { inglobal = 0; done = 0 }
    /^[[:space:]]*\[/ {
      if (inglobal && !done) { print "   " mark; print "   include = " g; print ""; done = 1 }
      inglobal = ($0 ~ /^[[:space:]]*\[global\]/)
    }
    { print }
    END {
      if (!done) { print "[global]"; print "   " mark; print "   include = " g }
      print ""; print mark; print "include = " s
    }' "$SMB_CONF" >"$tmp"
  install -m 644 -o root -g root "$tmp" "$SMB_CONF"
  rm -f "$tmp"
  ok "$(L "$SMB_CONF ergänzt (Sicherung in $BACKUP_DIR)" "$SMB_CONF extended (backup in $BACKUP_DIR)")"
}

SMB_CHANGED=0
samba_write_files() {
  local allow user=$CFG_SAMBA_USER
  allow=$(samba_hosts_allow)
  write_file "$SMB_GLOBAL" 644 root:root <<EOF
# AgentDeck – globale Samba-Einstellungen (von install.sh verwaltet, nicht von Hand ändern)
   server min protocol = SMB3
   smb encrypt = desired
   disable netbios = yes
   smb ports = 445
   map to guest = never
   restrict anonymous = 2
   usershare allow guests = no
   load printers = no
   printing = bsd
   printcap name = /dev/null
   disable spoolss = yes
   hosts allow = $allow
   hosts deny = 0.0.0.0/0
EOF
  ((FILE_CHANGED)) && SMB_CHANGED=1
  # Gemeinsame Werte beider Freigaben
  local common
  common=$(
    cat <<EOF
   valid users = $user $SMB_NOTIFY_USER
   force user = $APP_USER
   force group = $APP_USER
   read only = no
   browseable = yes
   guest ok = no
   create mask = 0664
   directory mask = 0775
   # Dateimodus nicht über DOS-Attribute verändern (+x bleibt erhalten)
   map archive = no
   map hidden = no
   map system = no
   store dos attributes = yes
   # Windows darf Dateien ausführen, auch ohne Linux-+x (z. B. auf der VM gebaute .exe)
   acl allow execute always = yes
   # .obsidian, .git usw. müssen für Windows-Programme sichtbar bleiben
   hide dot files = no
   hide files = /.deck-anhaenge/.deck-papierkorb/
   veto files = /.ssh/.ai-profiles/
   delete veto files = no
EOF
  )
  write_file "$SMB_SHARES" 644 root:root <<EOF
# AgentDeck – Freigaben (von install.sh verwaltet, nicht von Hand ändern)
[wiki]
   comment = AgentDeck Wiki (Obsidian-Vault)
   path = $CFG_VAULT_PATH
$common

[projekte]
   comment = AgentDeck Projekte
   path = $CFG_PROJECTS_PATH
$common
EOF
  ((FILE_CHANGED)) && SMB_CHANGED=1
  return 0
}

samba_user() {
  local user=$CFG_SAMBA_USER pw=''
  if ! id "$user" >/dev/null 2>&1; then
    run useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin --gid "$APP_USER" "$user"
    ok "$(L "Systembenutzer $user angelegt (ohne Login)" "System user $user created (without login)")"
  fi
  if ((!DRY_RUN)) && pdbedit -L -u "$user" >/dev/null 2>&1; then
    ok "$(L "Samba-Konto $user vorhanden (Passwort ändern: smbpasswd $user)" "Samba account $user exists (change password: smbpasswd $user)")"
    return 0
  fi
  if [[ -n ${CFG_SAMBA_PASSWORD_FILE:-} ]]; then
    [[ -r $CFG_SAMBA_PASSWORD_FILE ]] || die "$(L "SAMBA_PASSWORD_FILE $CFG_SAMBA_PASSWORD_FILE ist nicht lesbar." "SAMBA_PASSWORD_FILE $CFG_SAMBA_PASSWORD_FILE is not readable.")"
    IFS= read -r pw <"$CFG_SAMBA_PASSWORD_FILE" || true
  elif [[ -t 0 ]] && ((!ASSUME_YES)); then
    local pw2
    read -r -s -p "    $(L "Passwort für das Netzlaufwerk ($user), leer = zufällig erzeugen:" "Password for the network drive ($user), empty = generate randomly:") " pw
    printf '\n'
    if [[ -n $pw ]]; then
      read -r -s -p "    $(L "Passwort wiederholen:" "Repeat password:") " pw2
      printf '\n'
      [[ $pw == "$pw2" ]] || die "$(L "Die Eingaben stimmen nicht überein." "The entries do not match.")"
    fi
  fi
  local generated=0
  if [[ -z $pw ]]; then
    pw=$(head -c 18 /dev/urandom | base64 | tr -d '/+=' | head -c 20)
    generated=1
  fi
  ((${#pw} >= 12)) || die "$(L "Das Samba-Passwort braucht mindestens 12 Zeichen." "The Samba password needs at least 12 characters.")"
  if ((DRY_RUN)); then
    info "$(L "[dry-run] würde das Samba-Konto $user anlegen" "[dry-run] would create the Samba account $user")"
    return 0
  fi
  printf '%s\n%s\n' "$pw" "$pw" | smbpasswd -s -a "$user" >>"$LOG_FILE" 2>&1 || die "$(L "smbpasswd fehlgeschlagen (Protokoll $LOG_FILE)." "smbpasswd failed (log $LOG_FILE).")"
  printf 'username = %s\npassword = %s\n' "$user" "$pw" | write_file "$SMB_USER_CRED" 640 "root:$APP_USER"
  if ((generated)); then
    # Notiz für den Menschen; anzeigen lässt es sich auch in den Einstellungen → Netzlaufwerke
    (umask 077 && printf "$(L 'Netzlaufwerk-Benutzer: %s\nPasswort: %s\n\nIn Windows einmal mit "Anmeldedaten speichern" eintragen, danach diese Datei löschen.\nÄndern: smbpasswd %s\n' 'Network drive user: %s\nPassword: %s\n\nEnter it once in Windows with "Remember my credentials", then delete this file.\nChange: smbpasswd %s\n')" "$user" "$pw" "$user" >"$SMB_PASSWORD_NOTE")
    ok "$(L "Samba-Konto $user angelegt; Passwort zufällig erzeugt, steht in $SMB_PASSWORD_NOTE (nur root)" "Samba account $user created; password generated randomly, stored in $SMB_PASSWORD_NOTE (root only)")"
    todo "$(L "Samba-Passwort aus $SMB_PASSWORD_NOTE in Windows eintragen und die Datei danach löschen" "Enter the Samba password from $SMB_PASSWORD_NOTE in Windows and delete the file afterwards")"
  else
    ok "$(L "Samba-Konto $user angelegt" "Samba account $user created")"
  fi
}

setup_samba() {
  samba_wanted || return 0
  step "$(L "Netzlaufwerke (Samba)" "Network drives (Samba)")"
  CFG_SAMBA_USER=${CFG_SAMBA_USER:-deck-smb}
  [[ $CFG_SAMBA_USER =~ ^[a-z][a-z0-9-]{1,30}$ ]] || die "$(L "SAMBA_USER: nur Kleinbuchstaben, Ziffern und -." "SAMBA_USER: only lowercase letters, digits and -.")"
  [[ -n ${CFG_LAN_SUBNETS:-} ]] || die "$(L "Für Samba wird LAN_SUBNETS gebraucht (Netze, aus denen zugegriffen werden darf)." "Samba needs LAN_SUBNETS (networks allowed to access it).")"
  local pkg
  for pkg in samba smbclient; do
    if ! dpkg-query -W -f='${Status}' "$pkg" 2>/dev/null | grep -q 'install ok installed'; then
      run_quiet env DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends "$pkg"
      ok "$(L "$pkg installiert" "$pkg installed")"
    fi
  done
  samba_user
  samba_write_files
  samba_patch_conf
  if ((!DRY_RUN)); then
    testparm -s "$SMB_CONF" >/dev/null 2>>"$LOG_FILE" || die "$(L "testparm meldet Fehler in der Samba-Konfiguration (Protokoll $LOG_FILE)." "testparm reports errors in the Samba configuration (log $LOG_FILE).")"
  fi
  # NetBIOS ist aus; nmbd wird nicht gebraucht
  if systemctl list-unit-files nmbd.service >/dev/null 2>&1 && systemctl is-enabled --quiet nmbd 2>/dev/null; then
    run systemctl disable --now nmbd
  fi
  run systemctl enable --now smbd
  if ((SMB_CHANGED)); then run systemctl reload smbd; fi
  samba_password_helper
  samba_notify_service
  ok "$(L "Freigaben: \\\\<VM-IP>\\wiki → $CFG_VAULT_PATH, \\\\<VM-IP>\\projekte → $CFG_PROJECTS_PATH" "Shares: \\\\<VM-IP>\\wiki → $CFG_VAULT_PATH, \\\\<VM-IP>\\projekte → $CFG_PROJECTS_PATH")"
  info "$(L "Zugriff nur aus: $(samba_hosts_allow)" "Access only from: $(samba_hosts_allow)")"
  todo "$(L "Firewall (Proxmox): TCP 445 aus ${CFG_LAN_SUBNETS}${CFG_VPN_SUBNETS:+ und $CFG_VPN_SUBNETS} erlauben" "Firewall (Proxmox): allow TCP 445 from ${CFG_LAN_SUBNETS}${CFG_VPN_SUBNETS:+ and $CFG_VPN_SUBNETS}")"
  todo "$(L "Windows: Laufwerke verbinden, siehe README.de.md „Netzlaufwerke unter Windows“" "Windows: map the drives, see README “Network drives on Windows (Samba)”")"
}

# Passwort aus der Oberfläche ändern: AgentDeck legt einen Auftrag ab,
# eine path-Unit startet den Root-Helfer, der nur smbpasswd für das Samba-Konto aufruft.
samba_password_helper() {
  user_dir 700 "$DATA_DIR/requests"
  run rm -f "$DATA_DIR/requests/samba-password.result"
  write_file /usr/local/sbin/agentdeck-samba-passwd 755 root:root <"$SRC_DIR/install/templates/agentdeck-samba-passwd"
  write_file /etc/systemd/system/agentdeck-samba-passwd.service 644 root:root <"$SRC_DIR/install/templates/agentdeck-samba-passwd.service"
  local changed=$FILE_CHANGED
  write_file /etc/systemd/system/agentdeck-samba-passwd.path 644 root:root <"$SRC_DIR/install/templates/agentdeck-samba-passwd.path"
  if ((changed || FILE_CHANGED)); then run systemctl daemon-reload; fi
  systemctl is-enabled --quiet agentdeck-samba-passwd.path 2>/dev/null || run systemctl enable --now agentdeck-samba-passwd.path
  ok "$(L "Samba-Passwort lässt sich in den Einstellungen ändern (agentdeck-samba-passwd.path)" "The Samba password can be changed in the settings (agentdeck-samba-passwd.path)")"
}

# Melde-Dienst: Samba meldet lokale Änderungen (KI, AgentDeck) nur für den obersten
# Ordner einer Freigabe. agentdeck-smbnotify schaltet bei Änderungen in Unterordnern
# über SMB kurz ein Attribut um, damit Explorer und Obsidian unter Windows sie mitbekommen.
samba_notify_service() {
  if ! id "$SMB_NOTIFY_USER" >/dev/null 2>&1; then
    run useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin --gid "$APP_USER" "$SMB_NOTIFY_USER"
  fi
  if ((!DRY_RUN)) && { [[ ! -s $SMB_NOTIFY_CRED ]] || ! pdbedit -L -u "$SMB_NOTIFY_USER" >/dev/null 2>&1; }; then
    local pw
    pw=$(head -c 24 /dev/urandom | base64 | tr -d '/+=' | head -c 28)
    printf '%s\n%s\n' "$pw" "$pw" | smbpasswd -s -a "$SMB_NOTIFY_USER" >>"$LOG_FILE" 2>&1 || die "$(L "smbpasswd für $SMB_NOTIFY_USER fehlgeschlagen." "smbpasswd for $SMB_NOTIFY_USER failed.")"
    printf 'username = %s\npassword = %s\n' "$SMB_NOTIFY_USER" "$pw" | write_file "$SMB_NOTIFY_CRED" 640 "root:$APP_USER"
    ok "$(L "Samba-Konto $SMB_NOTIFY_USER für den Melde-Dienst angelegt" "Samba account $SMB_NOTIFY_USER for the notify service created")"
  fi
  write_file /etc/systemd/system/agentdeck-smbnotify.service 644 root:root <"$SRC_DIR/install/templates/agentdeck-smbnotify.service"
  ((FILE_CHANGED)) && run systemctl daemon-reload
  systemctl is-enabled --quiet agentdeck-smbnotify 2>/dev/null || run systemctl enable agentdeck-smbnotify
  # nach jedem Update mit dem neuen Programmstand starten
  run systemctl restart agentdeck-smbnotify
  ok "$(L "Melde-Dienst agentdeck-smbnotify läuft (Änderungen in W: und P: → Windows)" "Notify service agentdeck-smbnotify is running (changes in W: and P: → Windows)")"
}

# Für uninstall.sh: Include-Zeilen und eigene Dateien entfernen, Samba selbst bleibt.
remove_samba() {
  [[ -f $SMB_SHARES || -f $SMB_GLOBAL ]] || return 0
  step "$(L "Samba-Freigaben entfernen" "Removing Samba shares")"
  if ((!DRY_RUN)); then
    install -d -m 700 "$BACKUP_DIR"
    cp -p "$SMB_CONF" "$BACKUP_DIR/smb.conf.$(date +%Y%m%d-%H%M%S)"
    local tmp
    tmp=$(mktemp)
    grep -vF -e "$SMB_MARK" -e "include = $SMB_GLOBAL" -e "include = $SMB_SHARES" "$SMB_CONF" >"$tmp" || true
    install -m 644 -o root -g root "$tmp" "$SMB_CONF"
    rm -f "$tmp"
  fi
  run rm -f "$SMB_GLOBAL" "$SMB_SHARES" "$SMB_USER_CRED"
  if [[ -f /etc/systemd/system/agentdeck-smbnotify.service ]]; then
    run systemctl disable --now agentdeck-smbnotify
    run rm -f /etc/systemd/system/agentdeck-smbnotify.service "$SMB_NOTIFY_CRED"
  fi
  if [[ -f /etc/systemd/system/agentdeck-samba-passwd.path ]]; then
    run systemctl disable --now agentdeck-samba-passwd.path
    run rm -f /etc/systemd/system/agentdeck-samba-passwd.path /etc/systemd/system/agentdeck-samba-passwd.service /usr/local/sbin/agentdeck-samba-passwd
    run systemctl daemon-reload
  fi
  run systemctl reload smbd
  ok "$(L "Freigaben wiki/projekte entfernt (Samba-Paket und Konto bleiben; Konto löschen: smbpasswd -x <benutzer>)" "Shares wiki/projekte removed (Samba package and account stay; delete the account: smbpasswd -x <user>)")"
}
