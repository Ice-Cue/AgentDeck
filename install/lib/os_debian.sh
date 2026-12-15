# shellcheck shell=bash
# Debian 13 (Trixie)

# Pakete aus den offiziellen Debian-Quellen.
os_packages() {
  printf '%s\n' \
    git tmux ripgrep openssh-client build-essential python3 \
    curl ca-certificates gnupg gpgv xz-utils \
    qemu-guest-agent unattended-upgrades e2fsprogs util-linux dbus-user-session \
    bubblewrap
}

os_notes() {
  if ! command -v sudo >/dev/null 2>&1; then
    info "$(L "Debian ohne sudo erkannt. Das ist für AgentDeck in Ordnung (der Benutzer deck bekommt ohnehin kein sudo)." "Debian without sudo detected. That is fine for AgentDeck (the user deck gets no sudo anyway).")"
  fi
}
