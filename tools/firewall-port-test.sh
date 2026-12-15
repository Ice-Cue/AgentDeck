#!/usr/bin/env bash
# Test: Firewall gibt den SSH-Port aus CFG_SSH_PORT frei (Docker: SSH_PORT aus der .env).
# Aufruf (Linux, im Repo): bash tools/firewall-port-test.sh
set -uo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=/dev/null
source install/lib/common.sh
# shellcheck source=/dev/null
source install/lib/samba.sh
# shellcheck source=/dev/null
source install/lib/firewall.sh
export CFG_LAN_SUBNETS=192.168.1.0/24 CFG_TRUST_PROXY=192.168.1.2 CFG_PORT=8420
fail=0
out=$(CFG_SSH_PORT=2222 fw_rules)
grep -q 'dport 2222' <<<"$out" || { echo "FEHLER: Port 2222 fehlt in den Regeln"; fail=1; }
grep -q 'dport 22 ' <<<"$out" && { echo "FEHLER: Port 22 steht noch drin"; fail=1; }
[[ $(CFG_SSH_PORT=abc fw_ssh_port) =~ ^[0-9]+$ ]] || { echo "FEHLER: ungültiger Wert nicht abgefangen"; fail=1; }
((fail)) && exit 1
echo "OK: SSH-Port aus CFG_SSH_PORT"
