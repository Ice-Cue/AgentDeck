#!/usr/bin/env bash
# AgentDeck (Docker) – erste Einrichtung im Ordner docker/ des AgentDeck-Repos: fragt die Einstellungen ab, schreibt .env, baut und startet den
# Container (./update.sh) und setzt das Passwort der Weboberfläche.
#   ./setup.sh            Einrichtung im Terminal
#   ./setup.sh --nur-env  nur die Fragen beantworten und .env schreiben (nichts bauen, kein Passwort)
# Spätere Updates: ./update.sh (oder aus der Oberfläche). Einstellungen ändern: .env bearbeiten, ./update.sh --keep.
set -euo pipefail
cd "$(dirname "$0")"

# ---------- Sprache (de|en) ----------
# AGENTDECK_LANG aus einer vorhandenen .env, sonst aus der Umgebung, sonst LANG/LC_ALL („de…“ → de, sonst en).
# Steht sie noch nicht in der .env, fragt die Einrichtung (Vorschlag wie eben bestimmt) und trägt sie ein.
norm_lang() {
  case ${1,,} in
    de*) printf de ;;
    en*) printf en ;;
  esac
  return 0
}
LANG_IN_ENV=''
[[ -f .env ]] && LANG_IN_ENV=$(norm_lang "$(sed -n 's/^AGENTDECK_LANG=//p' .env | tail -n1 | tr -d "\"' ")")
AD_LANG=$LANG_IN_ENV
[[ -n $AD_LANG ]] || AD_LANG=$(norm_lang "${AGENTDECK_LANG:-}")
[[ -n $AD_LANG ]] || AD_LANG=$(norm_lang "${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}")
[[ -n $AD_LANG ]] || AD_LANG=en
# L "deutscher Text" "English text"
L() { if [[ $AD_LANG == en ]]; then printf '%s' "$2"; else printf '%s' "$1"; fi; }

ONLY_ENV=0
case ${1:-} in
  --nur-env) ONLY_ENV=1 ;;
  "") ;;
  *) echo "$(L "Unbekannte Option: $1" "Unknown option: $1")" >&2; exit 2 ;;
esac

die() { echo "$(L FEHLER ERROR): $*" >&2; exit 1; }
step() { printf '\n==> %s\n' "$*"; }
[[ -t 0 ]] || die "$(L "Bitte im Terminal ausführen (die Einrichtung stellt Fragen)." "Please run in a terminal (the setup asks questions).")"
[[ -f .env.example ]] || die "$(L ".env.example fehlt – im Ordner docker/ des AgentDeck-Repos ausführen." ".env.example is missing – run it in the docker/ folder of the AgentDeck repo.")"

# ask <variable> <frage> <vorgabe> [prüf-regex] [fehlertext]
ask() {
  local var=$1 prompt=$2 default=$3 re=${4:-} err=${5:-$(L "Ungültige Eingabe." "Invalid input.")} answer
  while :; do
    read -r -p "    $prompt [$default]: " answer
    answer=${answer:-$default}
    if [[ -z $re || $answer =~ $re ]]; then
      printf -v "$var" '%s' "$answer"
      return 0
    fi
    echo "    $err"
  done
}
# yes_no <variable> <frage> <j|n>  → setzt yes/no
yes_no() {
  local var=$1 prompt=$2 default=$3 answer hint
  hint=$(L '[j/N]' '[y/N]')
  [[ $default == j ]] && hint=$(L '[J/n]' '[Y/n]')
  read -r -p "    $prompt $hint: " answer
  answer=${answer:-$default}
  [[ $answer =~ ^[jJyY] ]] && printf -v "$var" yes || printf -v "$var" no
}
# Wert in .env setzen (Zeile KEY=… ersetzen, auskommentierte #KEY=… aktivieren, sonst anhängen)
set_env() {
  local key=$1 value=$2 tmp
  tmp=$(mktemp)
  awk -v k="$key" -v v="$value" 'BEGIN { done = 0 }
    $0 ~ "^#?" k "=" && !done { print k "=" v; done = 1; next } { print }
    END { if (!done) print k "=" v }' .env >"$tmp"
  cat "$tmp" >.env
  rm -f "$tmp"
}
detect_lan_subnet() {
  local dev
  dev=$(ip -4 route show default 2>/dev/null | awk '{for (i=1;i<NF;i++) if ($i=="dev") {print $(i+1); exit}}')
  [[ -n $dev ]] && ip -4 route show dev "$dev" scope link 2>/dev/null | awk '$1 ~ /\// {print $1; exit}'
}
host_ip() { ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i=1;i<NF;i++) if ($i=="src") {print $(i+1); exit}}'; }

IP_RE='^([0-9]{1,3}\.){3}[0-9]{1,3}(,([0-9]{1,3}\.){3}[0-9]{1,3})*$'
NET='([0-9]{1,3}\.){3}[0-9]{1,3}/[0-9]{1,2}'
NET_RE="^$NET(,$NET)*\$"
VPN_RE="^($NET(,$NET)*)?\$"

# Sprache abfragen, solange sie nicht in der .env steht
if [[ -z $LANG_IN_ENV ]]; then
  ask AD_LANG "Sprache / Language: Deutsch (de) / English (en)" "$AD_LANG" '^(de|en)$' "de / en"
fi

echo "$(L "AgentDeck (Docker) – Einrichtung" "AgentDeck (Docker) – setup")"

# Root-Rechte für Installationen: als root direkt, sonst über sudo
SUDO=()
if [[ $(id -u) -ne 0 ]]; then
  command -v sudo >/dev/null || die "$(L "Für die Installation von Docker braucht es root oder sudo." "Installing Docker needs root or sudo.")"
  SUDO=(sudo)
fi
have_compose() { command -v docker >/dev/null && "${SUDO[@]}" docker compose version >/dev/null 2>&1; }
# Befehl mit Docker-Zugriff: als root oder mit Gruppe direkt, sonst mit der (eben erst erhaltenen) Gruppe per sg –
# so gehören die Dateien im Repo weiter dem Benutzer und nicht root
with_docker() {
  if [[ $(id -u) -eq 0 ]] || docker info >/dev/null 2>&1; then "$@"; else sg docker -c "$(printf '%q ' "$@")"; fi
}

# Docker + compose-Plugin aus den Paketquellen des Systems, sonst mit dem offiziellen Skript von Docker
install_docker() {
  step "$(L "Docker installieren" "Installing Docker")"
  if command -v apt-get >/dev/null; then
    "${SUDO[@]}" env DEBIAN_FRONTEND=noninteractive apt-get update -qq
    command -v docker >/dev/null || "${SUDO[@]}" env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io
    # Name des compose-Plugins je nach System: Ubuntu docker-compose-v2, Docker-Paketquelle docker-compose-plugin,
    # Debian/Raspberry Pi OS docker-compose (ab Version 2 als Plugin)
    for pkg in docker-compose-v2 docker-compose-plugin docker-compose; do
      have_compose && break
      apt-cache show "$pkg" >/dev/null 2>&1 && "${SUDO[@]}" env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "$pkg" || true
    done
  fi
  if ! have_compose; then
    command -v curl >/dev/null || die "$(L "Docker ließ sich nicht aus den Paketquellen installieren, und curl fehlt für das Skript von Docker." "Docker could not be installed from the package sources, and curl is missing for Docker's script.")"
    echo "    $(L "Paketquellen reichen nicht; nehme das offizielle Installationsskript von Docker (get.docker.com)." "The package sources are not enough; using Docker's official install script (get.docker.com).")"
    curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
    "${SUDO[@]}" sh /tmp/get-docker.sh
    rm -f /tmp/get-docker.sh
  fi
  "${SUDO[@]}" systemctl enable --now docker >/dev/null 2>&1 || true
  have_compose || die "$(L "Docker mit compose-Plugin ließ sich nicht installieren." "Could not install Docker with the compose plugin.")"
  if [[ $(id -u) -ne 0 ]] && ! id -nG | grep -qw docker; then
    "${SUDO[@]}" usermod -aG docker "$(id -un)"
    echo "    $(L "$(id -un) ist jetzt in der Gruppe docker (in neuen Terminals nach dem nächsten Anmelden)." "$(id -un) is now in the group docker (in new terminals after the next sign-in).")"
  fi
  echo "    ✓ $("${SUDO[@]}" docker --version), $("${SUDO[@]}" docker compose version | head -n1)"
}

# Höhere inotify-Grenzen (Explorer, Wiki, Melde-Dienst). In einem Container (LXC) gehört das auf den Host.
set_inotify() {
  local f=/etc/sysctl.d/60-agentdeck.conf
  [[ -f $f ]] && return 0
  if printf 'fs.inotify.max_user_watches=524288\nfs.inotify.max_user_instances=512\n' | "${SUDO[@]}" tee "$f" >/dev/null 2>&1 &&
    "${SUDO[@]}" sysctl -q -p "$f" >/dev/null 2>&1; then
    echo "    $(L "✓ inotify-Grenzen gesetzt ($f)" "✓ inotify limits set ($f)")"
  else
    "${SUDO[@]}" rm -f "$f" 2>/dev/null || true
    echo "    $(L "Hinweis: inotify-Grenzen ließen sich hier nicht setzen (läuft das in einem Container?). Auf dem Host:" "Note: the inotify limits could not be set here (is this running in a container?). On the host:")"
    printf '      echo -e %s > %s && sysctl --system\n' "'fs.inotify.max_user_watches=524288\nfs.inotify.max_user_instances=512'" "$f"
  fi
}

inst=no
if ((!ONLY_ENV)); then
  if ! have_compose; then
    yes_no inst "$(L "Docker mit compose-Plugin fehlt. Jetzt installieren?" "Docker with the compose plugin is missing. Install it now?")" j
    [[ $inst == yes ]] || die "$(L "Ohne Docker geht es nicht." "It does not work without Docker.")"
    install_docker
  fi
  set_inotify
fi

# 1. Einstellungen
write_env=1
keep=no
if [[ -f .env ]]; then
  yes_no keep "$(L "Es gibt schon eine .env. Diese verwenden (sonst neu abfragen)?" "There is already a .env. Use it (otherwise ask again)?")" j
  [[ $keep == yes ]] && write_env=0
fi
# vorhandene .env behalten, aber ohne Sprache: die eben gewählte eintragen
((write_env)) || [[ -n $LANG_IN_ENV ]] || set_env AGENTDECK_LANG "$AD_LANG"
if ((write_env)); then
  step "$(L "Einstellungen" "Settings")"
  echo "    $(L "AgentDeck läuft hinter einem Reverse-Proxy mit HTTPS (z. B. Nginx Proxy Manager); ohne ihn klappt die Anmeldung nicht." "AgentDeck runs behind a reverse proxy with HTTPS (e.g. Nginx Proxy Manager); without it, signing in does not work.")"
  ask PUBLIC_URL "$(L "Adresse im Browser" "Address in the browser")" "https://agentdeck.example.com" '^https://[A-Za-z0-9.-]+(:[0-9]+)?$' "$(L "Bitte wie https://name.example.com (ohne Pfad)." "Please like https://name.example.com (without a path).")"
  ask TRUST_PROXY "$(L "IP des Reverse-Proxys (mehrere mit Komma; Proxy auf diesem Gerät: 127.0.0.1)" "IP of the reverse proxy (several separated by commas; proxy on this device: 127.0.0.1)")" "" "$IP_RE" "$(L "Bitte IP-Adresse(n), z. B. 192.168.1.10." "Please enter IP address(es), e.g. 192.168.1.10.")"
  ask LAN_SUBNETS "$(L "LAN-Netz(e)" "LAN network(s)")" "$(detect_lan_subnet || true)" "$NET_RE" "$(L "Bitte wie 192.168.1.0/24." "Please like 192.168.1.0/24.")"
  ask VPN_SUBNETS "$(L "VPN-Netz(e), leer wenn keins" "VPN network(s), empty if none")" "" "$VPN_RE" "$(L "Bitte wie 10.8.0.0/24 oder leer." "Please like 10.8.0.0/24 or empty.")"
  ask WIKI_NAME "$(L "Name des Wikis" "Name of the wiki")" "Wiki" '^[^"=$`\\]{1,60}$' "$(L "Bitte ohne Anführungszeichen, = und \$ (bis 60 Zeichen)." "Please without quotes, = and \$ (up to 60 characters).")"
  yes_no WITH_SAMBA "$(L "Netzlaufwerke (Samba, Port 445) für Wiki und Projekte?" "Network drives (Samba, port 445) for the wiki and projects?")" n
  yes_no WITH_FIREWALL "$(L "Firewall für das ganze Gerät (sperrt alles andere Eingehende!)?" "Firewall for the whole device (blocks all other incoming traffic!)?")" n
  if [[ $(id -u) -eq 0 ]]; then uid=1000 gid=1000; else uid=$(id -u) gid=$(id -g); fi
  ask DECK_UID "$(L "Benutzer-ID für die Daten (Besitzer der Ordner auf dem Gerät)" "User ID for the data (owner of the folders on the device)")" "$uid" '^[0-9]{1,6}$'
  ask DECK_GID "$(L "Gruppen-ID" "Group ID")" "$gid" '^[0-9]{1,6}$'

  [[ -f .env ]] && cp .env ".env.vorher-$(date +%Y%m%d-%H%M%S)"
  cp .env.example .env
  chmod 600 .env
  AGENTDECK_LANG=$AD_LANG
  for k in AGENTDECK_LANG PUBLIC_URL TRUST_PROXY LAN_SUBNETS VPN_SUBNETS WIKI_NAME WITH_SAMBA WITH_FIREWALL DECK_UID DECK_GID; do set_env "$k" "${!k}"; done
  echo "    ✓ $(L ".env geschrieben" ".env written")"
fi
((ONLY_ENV)) && { echo "$(L "Fertig (nur .env)." "Done (.env only).")"; exit 0; }

# 2. Passwort (nur im Speicher, wird nach dem Start im Container gesetzt)
step "$(L "Passwort der Weboberfläche" "Password of the web interface")"
while :; do
  read -r -s -p "    $(L "Passwort (mindestens 12 Zeichen):" "Password (at least 12 characters):") " PW; echo
  ((${#PW} >= 12)) || { echo "    $(L "Zu kurz." "Too short.")"; continue; }
  read -r -s -p "    $(L "Noch einmal:" "Once more:") " PW2; echo
  [[ $PW == "$PW2" ]] && break
  echo "    $(L "Die beiden Eingaben stimmen nicht überein." "The two entries do not match.")"
done
unset PW2

# 3. Zweig: main = normale Versionen, beta = Vorabstände (später jederzeit in der Oberfläche umstellbar)
step "$(L "Welcher Stand?" "Which release?")"
echo "    $(L "main = normale Versionen, beta = Vorabstände zum Ausprobieren (später unter Einstellungen → System & Updates umstellbar)" "main = regular versions, beta = pre-releases to try out (can be changed later under Settings → System & updates)")"
ask BRANCH "$(L "Zweig" "Branch")" "main" '^(main|beta)$' "$(L "Bitte main oder beta." "Please main or beta.")"
yes_no HELPER "$(L "Updates und Zweig-/Versionswahl aus der Oberfläche einrichten (Update-Helfer, braucht root/sudo)?" "Set up updates and branch/version choice from the web interface (update helper, needs root/sudo)?")" j

# 4. Bauen und starten
step "$(L "Container bauen und starten (dauert, auf einem Pi 10–15 Minuten)" "Building and starting the container (takes a while, 10–15 minutes on a Pi)")"
if [[ $(git symbolic-ref --short -q HEAD || true) == "$BRANCH" ]]; then
  with_docker ./update.sh
else
  # neuesten Stand des Zweigs holen und genau den bauen (update.sh prüft auch ihn auf die Signatur)
  git fetch -q origin "+refs/heads/$BRANCH:refs/agentdeck/setup" || die "$(L "Zweig $BRANCH nicht gefunden." "Branch $BRANCH not found.")"
  with_docker ./update.sh --ref "$(git rev-parse 'refs/agentdeck/setup^{commit}')" --branch "$BRANCH"
fi

# Datenordner wie in compose.yml/install-host-helper.sh (HOST_DATA_DIR aus .env, sonst ./daten/data)
DATA=$(sed -n 's/^HOST_DATA_DIR=//p' .env | tail -n1 | tr -d "\"'")
DATA=${DATA:-./daten/data}
[[ $DATA == /* ]] || DATA=$PWD/${DATA#./}

# 5. Passwort setzen, sobald der Container bereit ist
step "$(L "Passwort setzen" "Setting the password")"
ok=0
for _ in $(seq 1 60); do
  if printf '%s\n' "$PW" | with_docker docker compose exec -T agentdeck agentdeck-admin set-password --stdin >/dev/null 2>&1; then ok=1; break; fi
  sleep 5
done
unset PW
((ok)) || die "$(L "Passwort konnte nicht gesetzt werden (Container nicht bereit?). Später: docker compose exec agentdeck agentdeck-admin set-password" "Could not set the password (container not ready?). Later: docker compose exec agentdeck agentdeck-admin set-password")"
echo "    $(L "✓ Passwort gesetzt" "✓ Password set")"

# 6. Update-Helfer auf dem Host; der gewählte Zweig gilt dort als eingespielt und gewählt
helper_ok=0
if [[ $HELPER == yes ]]; then
  step "$(L "Update-Helfer einrichten" "Setting up the update helper")"
  # Ausgabe des Helfers wie in compose.yml/install-host-helper.sh (HOST_HELPER_DIR, sonst ./daten/update-helper)
  out=$(sed -n 's/^HOST_HELPER_DIR=//p' .env | tail -n1 | tr -d "\"'")
  out=${out:-./daten/update-helper}
  [[ $out == /* ]] || out=$PWD/${out#./}
  owner=$(stat -c %U .)
  "${SUDO[@]}" install -d -m 755 -o "$owner" "$out"
  for f in deployed-branch update-branch; do
    # vorher löschen: install (uutils) scheitert mit /dev/stdin, wenn das Ziel schon existiert
    "${SUDO[@]}" rm -f "$out/$f"
    printf '%s\n' "$BRANCH" | "${SUDO[@]}" install -m 644 -o "$owner" /dev/stdin "$out/$f"
  done
  if "${SUDO[@]}" ./host/install-host-helper.sh; then
    helper_ok=1
  else
    echo "    $(L "Hinweis: Update-Helfer nicht eingerichtet (später: sudo ./host/install-host-helper.sh)." "Note: update helper not set up (later: sudo ./host/install-host-helper.sh).")"
  fi
fi

# 7. Was noch fehlt
url=$(sed -n 's/^PUBLIC_URL=//p' .env | tail -n1)
port=$(sed -n 's/^PORT=//p' .env | tail -n1)
step "$(L "Fertig" "Done")"
if [[ $AD_LANG == en ]]; then
  cat <<EOF
    Add to the reverse proxy (e.g. Nginx Proxy Manager):
      Domain:  ${url#https://}
      Target:  http://$(host_ip || echo '<IP of this device>'):${port:-8420}   (WebSockets on)
      SSL:     certificate, Force SSL; Advanced: proxy_read_timeout 1d; client_max_body_size 100m;
    Then in the browser: $url
EOF
else
  cat <<EOF
    Im Reverse-Proxy (z. B. Nginx Proxy Manager) eintragen:
      Domain:  ${url#https://}
      Ziel:    http://$(host_ip || echo '<IP dieses Geräts>'):${port:-8420}   (WebSockets an)
      SSL:     Zertifikat, Force SSL; Advanced: proxy_read_timeout 1d; client_max_body_size 100m;
    Danach im Browser: $url
EOF
fi
if ((helper_ok)); then
  echo "    $(L "Updates, Zweig (main/beta) und Version: in der Oberfläche unter Einstellungen → System & Updates (installiert: $BRANCH)." "Updates, branch (main/beta) and version: in the web interface under Settings → System & updates (installed: $BRANCH).")"
else
  echo "    $(L "Updates aus der Oberfläche einrichten: sudo ./host/install-host-helper.sh" "Set up updates from the web interface: sudo ./host/install-host-helper.sh")"
fi
