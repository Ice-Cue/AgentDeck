# shellcheck shell=bash
# Ubuntu Server 26.04 LTS

# Pakete aus den offiziellen Ubuntu-Quellen (keine Snaps).
os_packages() {
  printf '%s\n' \
    git tmux ripgrep openssh-client build-essential python3 \
    curl ca-certificates gnupg gpgv xz-utils \
    qemu-guest-agent unattended-upgrades e2fsprogs util-linux dbus-user-session \
    bubblewrap
}

# Hinweise zu vorinstallierten Diensten
os_notes() {
  if command -v snap >/dev/null 2>&1; then
    info "$(L "Ubuntu bringt snapd mit. AgentDeck nutzt keine Snaps; die vorhandenen bleiben unangetastet." "Ubuntu ships with snapd. AgentDeck uses no snaps; existing ones are left untouched.")"
  fi
}
