# shellcheck shell=bash
# Daten-Disk: eine leere zweite Disk wird (nach Bestätigung) als /home/deck eingehängt.
# Eine Disk mit Partitionen, Dateisystem oder sonstiger Signatur wird nie angefasst.

disk_is_empty() {
  local disk=$1
  [[ -b $disk ]] || return 1
  [[ $(lsblk -nro NAME "$disk" | wc -l) -eq 1 ]] || return 1 # hat Partitionen
  [[ -z $(lsblk -ndro MOUNTPOINTS "$disk" 2>/dev/null) ]] || return 1
  [[ -z $(blkid -p "$disk" 2>/dev/null) ]] || return 1 # Dateisystem/Partitionstabelle
}

find_empty_disks() {
  local name type
  while read -r name type; do
    [[ $type == disk ]] || continue
    disk_is_empty "$name" && printf '%s\n' "$name"
  done < <(lsblk -dnpo NAME,TYPE)
}

setup_data_disk() {
  step "$(L "Daten-Disk für $APP_HOME" "Data disk for $APP_HOME")"
  if mountpoint -q "$APP_HOME"; then
    ok "$(L "$APP_HOME ist eingehängt ($(findmnt -no SOURCE "$APP_HOME"))" "$APP_HOME is mounted ($(findmnt -no SOURCE "$APP_HOME"))")"
    return 0
  fi

  local disk=${CFG_DATA_DISK:-} candidates=()
  if [[ $disk == none ]]; then
    warn "$(L "Ohne Daten-Disk: $APP_HOME liegt auf der System-Disk." "Without a data disk: $APP_HOME is on the system disk.")"
    return 0
  fi
  if [[ -z $disk ]]; then
    mapfile -t candidates < <(find_empty_disks)
    if ((${#candidates[@]} == 0)); then
      warn "$(L "Keine leere Daten-Disk gefunden: $APP_HOME liegt auf der System-Disk. Für Backup und Umzug ist eine eigene Disk besser." "No empty data disk found: $APP_HOME is on the system disk. A separate disk is better for backups and moving.")"
      return 0
    fi
    if ((${#candidates[@]} > 1)); then
      warn "$(L "Mehrere leere Disks gefunden (${candidates[*]}). Bitte DATA_DISK in der Antwortdatei oder --data-disk angeben." "Several empty disks found (${candidates[*]}). Please set DATA_DISK in the answer file or use --data-disk.")"
      return 0
    fi
    disk=${candidates[0]}
  fi

  disk_is_empty "$disk" || die "$(L "$disk ist kein leeres Blockgerät (Partitionen, Dateisystem oder eingehängt). Es wird nichts verändert." "$disk is not an empty block device (partitions, file system or mounted). Nothing will be changed.")"
  if [[ -d $APP_HOME ]] && [[ -n $(ls -A "$APP_HOME" 2>/dev/null) ]]; then
    die "$(L "$APP_HOME existiert schon und ist nicht leer. Die Daten-Disk wird nicht darüber eingehängt." "$APP_HOME already exists and is not empty. The data disk will not be mounted over it.")"
  fi

  info "$(L "Leere Disk gefunden: $disk ($(lsblk -dnro SIZE "$disk"))" "Empty disk found: $disk ($(lsblk -dnro SIZE "$disk"))")"
  info "$(L "Sie wird mit ext4 (Label deck-data) formatiert und dauerhaft als $APP_HOME eingehängt." "It will be formatted with ext4 (label deck-data) and mounted permanently as $APP_HOME.")"
  if [[ ${CFG_FORMAT_DATA_DISK:-} != yes ]]; then
    if [[ ! -t 0 ]]; then
      warn "$(L "Formatieren braucht eine Bestätigung (interaktiv oder FORMAT_DATA_DISK=yes). Daten-Disk wird nicht eingerichtet." "Formatting needs a confirmation (interactive or FORMAT_DATA_DISK=yes). The data disk will not be set up.")"
      return 0
    fi
    local answer word
    # Bestätigungswort je nach Sprache (Deutsch wie bisher FORMATIEREN)
    word=$(L FORMATIEREN FORMAT)
    read -r -p "    $(L "Alle Daten auf $disk gehen verloren. Zum Formatieren $word eintippen:" "All data on $disk will be lost. Type $word to format:") " answer
    if [[ $answer != "$word" ]]; then
      warn "$(L "Nicht bestätigt: Daten-Disk wird nicht eingerichtet." "Not confirmed: the data disk will not be set up.")"
      return 0
    fi
  fi

  run mkfs.ext4 -q -L deck-data -m 1 "$disk"
  local uuid='<UUID>'
  ((DRY_RUN)) || uuid=$(blkid -s UUID -o value "$disk")
  [[ -n $uuid ]] || die "$(L "UUID von $disk nicht lesbar." "Cannot read the UUID of $disk.")"

  if ! grep -q "UUID=$uuid" /etc/fstab; then
    run cp -a /etc/fstab "/etc/fstab.vor-agentdeck-$(date +%Y%m%d-%H%M%S)"
    if ((DRY_RUN)); then
      info "[dry-run] /etc/fstab: UUID=$uuid $APP_HOME ext4 defaults,noatime,nofail,x-systemd.device-timeout=30s 0 2"
    else
      printf '# AgentDeck Daten-Disk (install.sh)\nUUID=%s %s ext4 defaults,noatime,nofail,x-systemd.device-timeout=30s 0 2\n' \
        "$uuid" "$APP_HOME" >>/etc/fstab
      log "fstab ergänzt: $uuid → $APP_HOME"
    fi
  fi
  run install -d -m 750 "$APP_HOME"
  run systemctl daemon-reload
  run mount "$APP_HOME"
  ok "$(L "$disk als $APP_HOME eingehängt" "$disk mounted as $APP_HOME")"
}
