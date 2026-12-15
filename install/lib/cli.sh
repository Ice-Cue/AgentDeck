# shellcheck shell=bash
# KI-CLIs installieren (--with-cli). Installiert wird pro Benutzer als "deck" (ohne Root),
# mit derselben Logik wie der Knopf "Installieren" in der Oberfläche:
#   agentdeck-admin install-cli <name>
# Claude Code: offizieller Download, Manifest-Signatur gegen den Anthropic-Schlüssel
# (Fingerabdruck 31DDDE24DDFAB679F42D7BD2BAA929FF1A7ECACE) und SHA-256 geprüft.

readonly OLD_CLAUDE_LIST=/etc/apt/sources.list.d/claude-code.list
readonly OLD_CLAUDE_KEYRING=/etc/apt/keyrings/claude-code.asc

install_cli_claude() {
  step "$(L "Claude Code (pro Benutzer $APP_USER, geprüfter offizieller Download)" "Claude Code (per user $APP_USER, verified official download)")"
  if ((DRY_RUN)); then
    info "$(L "[dry-run] würde agentdeck-admin install-cli claude ausführen" "[dry-run] would run agentdeck-admin install-cli claude")"
    return 0
  fi
  info "$(L "Lädt und prüft Claude Code neu. Das dauert oft einige Minuten, bitte warten …" "Downloading and verifying Claude Code. This often takes a few minutes, please wait …")"
  "$ADMIN_BIN" install-cli claude || die "$(L "Claude Code konnte nicht installiert werden." "Could not install Claude Code.")"
  ok "$(L "Claude Code installiert ($APP_HOME/.local/bin/claude)" "Claude Code installed ($APP_HOME/.local/bin/claude)")"
}

# OpenAI Codex CLI: GitHub-Release, SHA-256 gegen die Angabe von GitHub geprüft.
# Die Sandbox braucht bubblewrap (steht in os_packages).
install_cli_codex() {
  step "$(L "OpenAI Codex CLI (pro Benutzer $APP_USER, GitHub-Release mit SHA-256-Prüfung)" "OpenAI Codex CLI (per user $APP_USER, GitHub release with SHA-256 check)")"
  if ((DRY_RUN)); then
    info "$(L "[dry-run] würde agentdeck-admin install-cli codex ausführen" "[dry-run] would run agentdeck-admin install-cli codex")"
    return 0
  fi
  info "$(L "Lädt und prüft Codex neu. Das kann einen Moment dauern …" "Downloading and verifying Codex. This may take a moment …")"
  "$ADMIN_BIN" install-cli codex || die "$(L "Codex konnte nicht installiert werden." "Could not install Codex.")"
  ok "$(L "Codex installiert ($APP_HOME/.local/bin/codex)" "Codex installed ($APP_HOME/.local/bin/codex)")"
}

# pi (Coding-Agent für eigene Modelle per API): npm-Paket, Prüfsummen und Registry-Signaturen geprüft.
install_cli_pi() {
  step "$(L "pi (pro Benutzer $APP_USER, npm-Paket mit Prüfsummen- und Signaturprüfung)" "pi (per user $APP_USER, npm package with checksum and signature check)")"
  if ((DRY_RUN)); then
    info "$(L "[dry-run] würde agentdeck-admin install-cli pi ausführen" "[dry-run] would run agentdeck-admin install-cli pi")"
    return 0
  fi
  info "$(L "Lädt und prüft pi neu. Das kann einen Moment dauern …" "Downloading and verifying pi. This may take a moment …")"
  "$ADMIN_BIN" install-cli pi || die "$(L "pi konnte nicht installiert werden." "Could not install pi.")"
  ok "$(L "pi installiert ($APP_HOME/.local/bin/pi)" "pi installed ($APP_HOME/.local/bin/pi)")"
}

# Google Antigravity CLI (agy): offizielles Paket von Google, SHA-512 gegen das Manifest geprüft.
install_cli_antigravity() {
  step "$(L "Google Antigravity CLI (pro Benutzer $APP_USER, offizielles Paket mit SHA-512-Prüfung)" "Google Antigravity CLI (per user $APP_USER, official package with SHA-512 check)")"
  if ((DRY_RUN)); then
    info "$(L "[dry-run] würde agentdeck-admin install-cli antigravity ausführen" "[dry-run] would run agentdeck-admin install-cli antigravity")"
    return 0
  fi
  info "$(L "Lädt und prüft die Antigravity CLI neu. Das kann einen Moment dauern …" "Downloading and verifying the Antigravity CLI. This may take a moment …")"
  "$ADMIN_BIN" install-cli antigravity || die "$(L "Die Antigravity CLI konnte nicht installiert werden." "Could not install the Antigravity CLI.")"
  ok "$(L "Antigravity CLI installiert ($APP_HOME/.local/bin/agy)" "Antigravity CLI installed ($APP_HOME/.local/bin/agy)")"
}

# Erstinstallation ohne --with-cli: den Benutzer fragen, welche KI-CLIs installiert werden.
choose_clis() {
  step "$(L "KI-Programme (CLIs)" "AI programs (CLIs)")"
  info "$(L "Verfügbar: claude (Claude Code), codex (OpenAI Codex, Anmeldung mit ChatGPT-Konto), pi (eigene Modelle per API), antigravity (Google Gemini, Anmeldung mit Google-Konto)." "Available: claude (Claude Code), codex (OpenAI Codex, sign in with a ChatGPT account), pi (your own models via API), antigravity (Google Gemini, sign in with a Google account).")"
  info "$(L "Mehrere mit Komma trennen, \"keine\" für keines. Später jederzeit in der Oberfläche (Profile → Anbieter) oder mit install.sh --with-cli <liste>." "Separate several with commas, \"none\" for none. Later at any time in the web interface (Profiles → Provider) or with install.sh --with-cli <list>.")"
  if [[ ! -t 0 ]] || ((ASSUME_YES)); then
    info "$(L "Keine Auswahl (kein Terminal oder --yes): es wird nichts installiert." "No selection (no terminal or --yes): nothing will be installed.")"
    WITH_CLI=keine
    return 0
  fi
  local answer
  read -r -p "    $(L "Welche KI-CLIs installieren?" "Which AI CLIs should be installed?") [claude]: " answer
  WITH_CLI=${answer:-claude}
  # englische Eingabe „none“ = „keine“
  [[ $WITH_CLI == none ]] && WITH_CLI=keine
  [[ $WITH_CLI =~ ^[a-z,[:space:]]+$ ]] || die "$(L "Ungültige Auswahl: $WITH_CLI" "Invalid selection: $WITH_CLI")"
}

install_clis() {
  local list=$1 cli
  for cli in ${list//,/ }; do
    case $cli in
      keine) ;;
      claude) install_cli_claude ;;
      codex) install_cli_codex ;;
      pi) install_cli_pi ;;
      antigravity) install_cli_antigravity ;;
      gemini) warn "$(L "gemini: ersetzt durch antigravity (Google Antigravity CLI). Übersprungen." "gemini: replaced by antigravity (Google Antigravity CLI). Skipped.")" ;;
      *) die "$(L "--with-cli: unbekanntes Programm $cli (möglich: claude, codex, pi, antigravity)" "--with-cli: unknown program $cli (possible: claude, codex, pi, antigravity)")" ;;
    esac
  done
}

# Frühere Fassung: Claude Code aus der apt-Quelle. Auf die Installation pro Benutzer umstellen.
migrate_apt_claude() {
  [[ -f $OLD_CLAUDE_LIST ]] || return 0
  step "$(L "Claude Code: Umstellung von der apt-Quelle auf Installation pro Benutzer" "Claude Code: switching from the apt source to a per-user installation")"
  if dpkg-query -W -f='${Status}' claude-code 2>/dev/null | grep -q 'install ok installed'; then
    run_quiet env DEBIAN_FRONTEND=noninteractive apt-get remove -y -q claude-code
  fi
  run rm -f "$OLD_CLAUDE_LIST" "$OLD_CLAUDE_KEYRING"
  ok "$(L "apt-Paket und Paketquelle entfernt" "apt package and package source removed")"
  install_cli_claude
}

# Beim Update: pro Benutzer installierte CLIs mit aktualisieren
update_installed_clis() {
  migrate_apt_claude
  if [[ -x $APP_HOME/.local/bin/claude ]]; then
    install_cli_claude
  fi
  if [[ -x $APP_HOME/.local/bin/codex ]]; then
    install_cli_codex
  fi
  if [[ -x $APP_HOME/.local/bin/pi ]]; then
    install_cli_pi
  fi
  if [[ -x $APP_HOME/.local/bin/agy && -d $APP_HOME/.local/share/agy ]]; then
    install_cli_antigravity
  fi
}
