# shellcheck shell=bash
# Werkzeuge für die Arbeit in den Projekten (install.sh --with-dev-tools bzw. WITH_DEV_TOOLS=yes):
#   - Pakete, die Projekte zum Testen, Bauen und Deployen brauchen (node, gh, rsync, php …)
#   - git-Grundeinstellungen für deck (Projekte kommen oft von Windows: CRLF beim Lesen tolerieren)
#   - eigener SSH-Schlüssel für deck (wird nie überschrieben; Eintragen auf Servern/GitHub macht der Mensch)
# Bleibt bei späteren Updates aktiv (Merkdatei in /etc/agentdeck).

readonly DEVTOOLS_MARK=$ETC_DIR/devtools.enabled
readonly DEVTOOLS_PACKAGES=(rsync jq zip unzip nodejs npm php-cli gh)

devtools_wanted() {
  [[ ${CFG_WITH_DEV_TOOLS:-} == yes ]] || [[ -f $DEVTOOLS_MARK ]]
}

# git-Einstellung für deck nur setzen, wenn sie noch fehlt (eigene Werte des Nutzers bleiben).
devtools_git_default() {
  local key=$1 value=$2
  if runuser -u "$APP_USER" -- env HOME="$APP_HOME" git config --global --get "$key" >/dev/null 2>&1; then
    return 0
  fi
  run runuser -u "$APP_USER" -- env HOME="$APP_HOME" git config --global "$key" "$value"
}

devtools_ssh_key() {
  local key=$APP_HOME/.ssh/id_ed25519
  if [[ -f $key ]]; then
    ok "$(L "SSH-Schlüssel von $APP_USER vorhanden ($(ssh-keygen -lf "$key.pub" 2>/dev/null | awk '{print $2}'))" "SSH key of $APP_USER exists ($(ssh-keygen -lf "$key.pub" 2>/dev/null | awk '{print $2}'))")"
    return 0
  fi
  user_dir 700 "$APP_HOME/.ssh"
  run runuser -u "$APP_USER" -- ssh-keygen -q -t ed25519 -N '' -C "$APP_USER@agentdeck" -f "$key"
  ok "$(L "SSH-Schlüssel für $APP_USER erzeugt" "SSH key for $APP_USER created")"
  todo "$(L "Öffentlichen Schlüssel $key.pub auf den Servern (authorized_keys) und bei GitHub eintragen" "Add the public key $key.pub to the servers (authorized_keys) and to GitHub")"
}

setup_devtools() {
  devtools_wanted || return 0
  step "$(L "Werkzeuge für Projekte" "Tools for projects")"
  local pkg missing=()
  for pkg in "${DEVTOOLS_PACKAGES[@]}"; do
    dpkg-query -W -f='${Status}' "$pkg" 2>/dev/null | grep -q 'install ok installed' || missing+=("$pkg")
  done
  if ((${#missing[@]})); then
    info "$(L "Fehlend: ${missing[*]}" "Missing: ${missing[*]}")"
    run_quiet env DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends "${missing[@]}"
    ok "$(L "Pakete installiert" "Packages installed")"
  else
    ok "$(L "Alle Projekt-Werkzeuge sind installiert" "All project tools are installed")"
  fi

  devtools_git_default core.autocrlf input
  devtools_git_default init.defaultBranch main
  ok "$(L "git-Grundeinstellungen für $APP_USER gesetzt (vorhandene Werte bleiben)" "Basic git settings for $APP_USER set (existing values are kept)")"

  devtools_ssh_key

  if ((!DRY_RUN)) && [[ ! -f $DEVTOOLS_MARK ]]; then
    printf 'Projekt-Werkzeuge aktiv (install.sh --with-dev-tools)\n' | write_file "$DEVTOOLS_MARK" 644 root:root
  fi
}
