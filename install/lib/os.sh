# shellcheck shell=bash source-path=SCRIPTDIR
# Erkennt das Betriebssystem und lädt die passende OS-Datei.
# Alle Unterschiede zwischen Ubuntu und Debian stehen in os_ubuntu.sh / os_debian.sh.

OS_ID=''
OS_VERSION=''
OS_NAME=''

detect_os() {
  [[ -r /etc/os-release ]] || die "$(L "/etc/os-release fehlt, das System ist unbekannt." "/etc/os-release is missing, the system is unknown.")"
  OS_ID=$(. /etc/os-release && printf '%s' "${ID:-}")
  OS_VERSION=$(. /etc/os-release && printf '%s' "${VERSION_ID:-}")
  OS_NAME=$(. /etc/os-release && printf '%s' "${PRETTY_NAME:-$ID}")

  case "$OS_ID:$OS_VERSION" in
    ubuntu:26.04)
      # shellcheck source=os_ubuntu.sh
      source "$LIB_DIR/os_ubuntu.sh"
      ;;
    debian:13)
      # shellcheck source=os_debian.sh
      source "$LIB_DIR/os_debian.sh"
      ;;
    *)
      die "$(L "Nicht unterstütztes System: $OS_NAME. Unterstützt werden Ubuntu Server 26.04 LTS und Debian 13 (Trixie)." "Unsupported system: $OS_NAME. Supported are Ubuntu Server 26.04 LTS and Debian 13 (Trixie).")"
      ;;
  esac
}
