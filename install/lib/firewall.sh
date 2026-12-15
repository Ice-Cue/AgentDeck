# shellcheck shell=bash
# Firewall in der VM (install.sh --with-firewall bzw. WITH_FIREWALL=yes).
# Eigene nftables-Tabelle "inet agentdeck"; andere Tabellen (z. B. von Docker) bleiben unberührt,
# /etc/nftables.conf wird nicht angefasst. Eingehend erlaubt:
#   - SSH aus LAN und WireGuard
#   - der AgentDeck-Port nur vom Reverse-Proxy (TRUST_PROXY)
#   - SMB (445) aus LAN und WireGuard, wenn Samba eingerichtet ist
#   - FIREWALL_EXTRA_PORTS (TCP) aus LAN und WireGuard, z. B. für Entwicklungs-Server
#   - Ports im Set "devports" aus LAN und WireGuard: Test-Server, die AgentDeck erkennt
#     (Einstellungen → Firewall); gefüllt vom Root-Helfer agentdeck-firewall-ports
#   - ICMP, DHCP-Antworten, Loopback, bestehende Verbindungen
# Alles andere wird verworfen (Broadcast/Multicast still, sonst mit begrenztem Protokoll
# "agentdeck-drop" im Journal).
#
# Neue oder geänderte Regeln laufen erst im Testmodus: Sie gelten sofort, werden aber nach
# FW_TEST_SECONDS automatisch zurückgenommen, wenn niemand "agentdeck-firewall confirm"
# aufruft. Erst die Bestätigung macht sie dauerhaft (Dienst agentdeck-firewall).

readonly FW_RULES=$ETC_DIR/firewall.nft
readonly FW_PENDING=$ETC_DIR/firewall.nft.neu
readonly FW_BIN=/usr/local/sbin/agentdeck-firewall
readonly FW_UNIT=/etc/systemd/system/agentdeck-firewall.service
readonly FW_TEST_SECONDS=180
readonly FW_PORTS_BIN=/usr/local/sbin/agentdeck-firewall-ports
readonly FW_PORTS_UNIT=/etc/systemd/system/agentdeck-firewall-ports

firewall_wanted() {
  [[ ${CFG_WITH_FIREWALL:-} == yes ]] || [[ -f $FW_RULES || -f $FW_PENDING ]]
}

valid_port_list() {
  local p
  for p in ${1//,/ }; do
    [[ $p =~ ^[0-9]{1,5}$ ]] || return 1
    ((10#$p >= 1 && 10#$p <= 65535)) || return 1
  done
}

# Komma-Liste → nft-Elemente "a, b"
fw_elements() {
  local out='' item
  for item in ${1//,/ }; do out+="${out:+, }$item"; done
  printf '%s' "$out"
}

# SSH-Port für die Freigabe: CFG_SSH_PORT (Docker: SSH_PORT aus der .env – im Container gibt es kein sshd,
# sshd -T fände nichts, und ein anderer Port des Hosts wäre gesperrt), sonst aus der sshd-Konfiguration, sonst 22
fw_ssh_port() {
  local port=${CFG_SSH_PORT:-}
  if [[ $port =~ ^[0-9]{1,5}$ ]] && ((port >= 1 && port <= 65535)); then
    printf '%s' "$port"
    return 0
  fi
  port=$(sshd -T 2>/dev/null | awk '$1 == "port" { print $2; exit }') || true
  printf '%s' "${port:-22}"
}

fw_rules() {
  local nets proxy ssh_port extra
  nets=$(fw_elements "${CFG_LAN_SUBNETS:-}${CFG_VPN_SUBNETS:+,$CFG_VPN_SUBNETS}")
  proxy=$(fw_elements "${CFG_TRUST_PROXY:-}")
  ssh_port=$(fw_ssh_port)
  extra=$(fw_elements "${CFG_FIREWALL_EXTRA_PORTS:-}")
  printf '%s\n' \
    '# AgentDeck – Firewall (von install.sh erzeugt, nicht von Hand ändern; Einstellungen in der Antwortdatei)' \
    '# Anlegen, Löschen, Neuanlegen: ersetzt die Tabelle in einem Schritt, auch wenn es sie noch nicht gibt.' \
    'table inet agentdeck' \
    'delete table inet agentdeck' \
    'table inet agentdeck {' \
    '  set erlaubt4 {' \
    '    type ipv4_addr' \
    '    flags interval' \
    "    elements = { $nets }" \
    '  }' \
    '  set proxy4 {' \
    '    type ipv4_addr' \
    "    elements = { $proxy }" \
    '  }' \
    '  # Test-Server, die AgentDeck automatisch öffnet (Root-Helfer agentdeck-firewall-ports)' \
    '  set devports {' \
    '    type inet_service' \
    '  }' \
    '' \
    '  chain input {' \
    '    type filter hook input priority filter; policy drop;' \
    '    iif "lo" accept' \
    '    ct state established,related accept' \
    '    ct state invalid drop' \
    '    meta l4proto icmp accept' \
    '    meta l4proto ipv6-icmp accept' \
    '    udp sport 67 udp dport 68 accept' \
    "    ip saddr @erlaubt4 tcp dport $ssh_port accept" \
    "    ip saddr @proxy4 tcp dport ${CFG_PORT:-8420} accept"
  if samba_wanted; then
    printf '    ip saddr @erlaubt4 tcp dport 445 accept\n'
  fi
  if [[ -n $extra ]]; then
    printf '    ip saddr @erlaubt4 tcp dport { %s } accept\n' "$extra"
  fi
  printf '    ip saddr @erlaubt4 tcp dport @devports accept\n'
  printf '%s\n' \
    '    meta pkttype { broadcast, multicast } drop'     '    limit rate 10/minute burst 20 packets log prefix "agentdeck-drop " level info' \
    '  }' \
    '}'
}

setup_firewall() {
  firewall_wanted || return 0
  step "$(L "Firewall (nftables, Tabelle inet agentdeck)" "Firewall (nftables, table inet agentdeck)")"
  [[ -n ${CFG_LAN_SUBNETS:-} ]] || die "$(L "Für die Firewall wird LAN_SUBNETS gebraucht." "The firewall needs LAN_SUBNETS.")"
  if [[ -z ${CFG_TRUST_PROXY:-} ]] || ! valid_ip_list "$CFG_TRUST_PROXY"; then
    die "$(L "Für die Firewall wird TRUST_PROXY (IP des Reverse-Proxys) gebraucht." "The firewall needs TRUST_PROXY (IP of the reverse proxy).")"
  fi
  if [[ -n ${CFG_FIREWALL_EXTRA_PORTS:-} ]] && ! valid_port_list "$CFG_FIREWALL_EXTRA_PORTS"; then
    die "$(L "FIREWALL_EXTRA_PORTS: TCP-Ports mit Komma, z. B. 8000,5173." "FIREWALL_EXTRA_PORTS: TCP ports separated by commas, e.g. 8000,5173.")"
  fi
  if ! command -v nft >/dev/null 2>&1; then
    run_quiet env DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends nftables
    ok "$(L "nftables installiert" "nftables installed")"
  fi
  write_file "$FW_BIN" 755 root:root <"$SRC_DIR/install/templates/agentdeck-firewall"
  local units_changed=0
  write_file "$FW_UNIT" 644 root:root <"$SRC_DIR/install/templates/agentdeck-firewall.service"
  ((FILE_CHANGED)) && units_changed=1
  # Ports von Test-Servern: AgentDeck legt die Liste ab, eine path-Unit startet den Helfer
  user_dir 700 "$DATA_DIR/requests"
  # alte Rückmeldung (bis 0.2.2 in requests/); rm folgt keinem Symlink
  run rm -f "$DATA_DIR/requests/firewall-ports.status"
  write_file "$FW_PORTS_BIN" 755 root:root <"$SRC_DIR/install/templates/agentdeck-firewall-ports"
  write_file "$FW_PORTS_UNIT.service" 644 root:root <"$SRC_DIR/install/templates/agentdeck-firewall-ports.service"
  ((FILE_CHANGED)) && units_changed=1
  write_file "$FW_PORTS_UNIT.path" 644 root:root <"$SRC_DIR/install/templates/agentdeck-firewall-ports.path"
  ((FILE_CHANGED)) && units_changed=1
  if ((units_changed)); then run systemctl daemon-reload; fi
  systemctl is-enabled --quiet agentdeck-firewall-ports.path 2>/dev/null || run systemctl enable --now agentdeck-firewall-ports.path

  local tmp
  tmp=$(mktemp)
  fw_rules >"$tmp"
  if ((!DRY_RUN)) && ! nft -c -f "$tmp" 2>>"$LOG_FILE"; then
    rm -f "$tmp"
    die "$(L "Die erzeugten Firewall-Regeln sind ungültig (Protokoll $LOG_FILE)." "The generated firewall rules are invalid (log $LOG_FILE).")"
  fi
  if [[ -f $FW_RULES ]] && cmp -s "$tmp" "$FW_RULES" && systemctl is-enabled --quiet agentdeck-firewall 2>/dev/null; then
    rm -f "$tmp"
    run systemctl start agentdeck-firewall
    ok "$(L "Firewall unverändert und aktiv" "Firewall unchanged and active")"
    return 0
  fi
  write_file "$FW_PENDING" 600 root:root <"$tmp"
  rm -f "$tmp"
  run "$FW_BIN" test "$FW_TEST_SECONDS"
  warn "$(L "Neue Firewall-Regeln laufen im Testmodus und werden in $((FW_TEST_SECONDS / 60)) Minuten zurückgenommen." "New firewall rules are running in test mode and will be reverted in $((FW_TEST_SECONDS / 60)) minutes.")"
  todo "$(L "Firewall prüfen (SSH, Oberfläche über den Proxy, Netzlaufwerke) und dann bestätigen: $FW_BIN confirm" "Check the firewall (SSH, web interface via the proxy, network drives) and then confirm: $FW_BIN confirm")"
}

# Für uninstall.sh
remove_firewall() {
  [[ -f $FW_UNIT || -f $FW_BIN || -f $FW_PORTS_UNIT.path ]] || return 0
  step "$(L "Firewall entfernen" "Removing the firewall")"
  if ((!DRY_RUN)); then
    systemctl stop agentdeck-firewall-rollback.timer agentdeck-firewall-rollback.service 2>/dev/null || true
  fi
  if [[ -f $FW_PORTS_UNIT.path ]]; then
    run systemctl disable --now agentdeck-firewall-ports.path
    run rm -f "$FW_PORTS_UNIT.path" "$FW_PORTS_UNIT.service"
  fi
  if [[ -f $FW_UNIT ]]; then
    run systemctl disable --now agentdeck-firewall
    run rm -f "$FW_UNIT"
  fi
  run systemctl daemon-reload
  if command -v nft >/dev/null 2>&1 && nft list table inet agentdeck >/dev/null 2>&1; then
    run nft delete table inet agentdeck
  fi
  run rm -f "$FW_BIN" "$FW_PORTS_BIN" "$FW_RULES" "$FW_PENDING" "$DATA_DIR/requests/firewall-ports.req" "$DATA_DIR/requests/firewall-ports.status" "$HELPER_DIR/firewall-ports.status"
  ok "$(L "Tabelle inet agentdeck, Dienst und Regeln entfernt (nftables selbst bleibt installiert)" "Table inet agentdeck, service and rules removed (nftables itself stays installed)")"
}
