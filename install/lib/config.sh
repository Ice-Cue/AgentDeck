# shellcheck shell=bash
# Grundeinstellungen: interaktiv abfragen oder aus einer Antwortdatei lesen
# und daraus /etc/agentdeck/config.json erzeugen.

# Erlaubte Schlüssel der Antwortdatei (install.conf)
readonly CFG_KEYS=(
  BIND PORT HTTPS_MODE PUBLIC_URL TRUST_PROXY LAN_SUBNETS VPN_SUBNETS
  VAULT_PATH WIKI_NAME PROJECTS_PATH DATA_DISK FORMAT_DATA_DISK ENABLE_UNATTENDED PASSWORD_FILE WITH_CLI TIMEZONE
  WITH_SAMBA SAMBA_USER SAMBA_PASSWORD_FILE WITH_DEV_TOOLS WITH_FIREWALL FIREWALL_EXTRA_PORTS LANG
)

# Die Antwortdatei wird geparst, nicht mit "source" ausgeführt.
load_answer_file() {
  local file=$1 line key value known k
  [[ -r $file ]] || die "$(L "Antwortdatei $file ist nicht lesbar." "Answer file $file is not readable.")"
  while IFS= read -r line || [[ -n $line ]]; do
    line=${line%$'\r'}
    [[ $line =~ ^[[:space:]]*(#|$) ]] && continue
    [[ $line =~ ^[[:space:]]*([A-Z_]+)=(.*)$ ]] || die "$(L "Antwortdatei: ungültige Zeile: $line" "Answer file: invalid line: $line")"
    key=${BASH_REMATCH[1]}
    value=${BASH_REMATCH[2]}
    value=${value%%[[:space:]]#*} # Kommentar am Zeilenende
    value=${value%"${value##*[![:space:]]}"}
    if [[ $value =~ ^\"(.*)\"$ || $value =~ ^\'(.*)\'$ ]]; then value=${BASH_REMATCH[1]}; fi
    known=0
    for k in "${CFG_KEYS[@]}"; do [[ $k == "$key" ]] && known=1; done
    ((known)) || die "$(L "Antwortdatei: unbekannter Schlüssel $key" "Answer file: unknown key $key")"
    printf -v "CFG_$key" '%s' "$value"
  done <"$file"
  info "$(L "Antwortdatei gelesen: $file" "Answer file read: $file")"
}

# Sprache bei einer Neuinstallation: aus CFG_LANG (Antwortdatei LANG=, --lang), sonst fragen (Vorgabe aus
# AGENTDECK_LANG bzw. LANG). Gilt für die Ausgaben und wird in der Merkdatei wiki-vorlage.neu an AgentDeck
# übergeben (Wiki-Vorlage und Startsprache der Oberfläche).
choose_language() {
  local lang
  if [[ -n ${CFG_LANG:-} ]]; then
    lang=$(ad_norm_lang "$CFG_LANG")
    [[ -n $lang ]] || die "$(L "LANG muss de oder en sein (ist $CFG_LANG)." "LANG must be de or en (is $CFG_LANG).")"
  else
    step "Sprache / Language"
    ask lang "Deutsch (de) / English (en)" "$AD_LANG"
    lang=$(ad_norm_lang "$lang")
    [[ -n $lang ]] || die "Bitte de oder en angeben. / Please enter de or en."
  fi
  CFG_LANG=$lang
  ad_detect_lang
}

valid_ipv4() {
  local ip=$1 part
  [[ $ip =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]] || return 1
  for part in "${BASH_REMATCH[@]:1}"; do ((10#$part <= 255)) || return 1; done
}

valid_cidr_list() {
  local item addr prefix
  for item in ${1//,/ }; do
    [[ $item =~ ^([0-9.]+)/([0-9]{1,2})$ ]] || return 1
    addr=${BASH_REMATCH[1]}
    prefix=${BASH_REMATCH[2]}
    valid_ipv4 "$addr" || return 1
    ((10#$prefix <= 32)) || return 1
  done
}

valid_ip_list() {
  local item
  for item in ${1//,/ }; do valid_ipv4 "$item" || return 1; done
}

valid_abs_path() {
  [[ $1 =~ ^/[A-Za-z0-9._/-]*$ && $1 != *..* ]]
}

# Netz der Standardroute, z. B. 192.168.1.0/24
detect_lan_subnet() {
  local dev
  dev=$(ip -4 route show default 2>/dev/null | awk '{for (i=1;i<NF;i++) if ($i=="dev") {print $(i+1); exit}}')
  [[ -n $dev ]] || return 0
  ip -4 route show dev "$dev" scope link 2>/dev/null | awk '$1 ~ /\// {print $1; exit}'
}

collect_config() {
  step "$(L "Grundeinstellungen" "Basic settings")"
  ask CFG_HTTPS_MODE "$(L "HTTPS-Variante (npm = über Nginx Proxy Manager)" "HTTPS mode (npm = via Nginx Proxy Manager)")" "${CFG_HTTPS_MODE:-npm}"
  [[ $CFG_HTTPS_MODE == npm ]] || die "$(L "HTTPS_MODE=$CFG_HTTPS_MODE wird nicht unterstützt. Derzeit nur: npm (Reverse-Proxy mit Zertifikat)." "HTTPS_MODE=$CFG_HTTPS_MODE is not supported. Currently only: npm (reverse proxy with certificate).")"

  ask CFG_PUBLIC_URL "$(L "Adresse im Browser (https://…)" "Address in the browser (https://…)")" "${CFG_PUBLIC_URL:-https://agentdeck.example.com}"
  [[ $CFG_PUBLIC_URL =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || die "$(L "PUBLIC_URL muss wie https://name.example.com aussehen (ohne Pfad)." "PUBLIC_URL must look like https://name.example.com (without a path).")"

  ask CFG_TRUST_PROXY "$(L "IP-Adresse des Reverse-Proxys (NPM)" "IP address of the reverse proxy (NPM)")" "${CFG_TRUST_PROXY:-}"
  if [[ -z $CFG_TRUST_PROXY ]] || ! valid_ip_list "$CFG_TRUST_PROXY"; then
    die "$(L "TRUST_PROXY muss die IPv4-Adresse des Proxys sein." "TRUST_PROXY must be the IPv4 address of the proxy.")"
  fi

  ask CFG_BIND "$(L "Bind-Adresse (0.0.0.0 = alle Schnittstellen, nur mit Firewall)" "Bind address (0.0.0.0 = all interfaces, only with a firewall)")" "${CFG_BIND:-0.0.0.0}"
  valid_ipv4 "$CFG_BIND" || die "$(L "BIND muss eine IPv4-Adresse sein." "BIND must be an IPv4 address.")"

  ask CFG_PORT "Port" "${CFG_PORT:-8420}"
  if ! [[ $CFG_PORT =~ ^[0-9]+$ ]] || ((CFG_PORT < 1024 || CFG_PORT > 65535)); then
    die "$(L "PORT muss zwischen 1024 und 65535 liegen." "PORT must be between 1024 and 65535.")"
  fi

  ask CFG_LAN_SUBNETS "$(L "LAN-Netz(e)" "LAN network(s)")" "${CFG_LAN_SUBNETS:-$(detect_lan_subnet)}"
  valid_cidr_list "$CFG_LAN_SUBNETS" || die "$(L "LAN_SUBNETS: Netze wie 192.168.1.0/24, mehrere mit Komma." "LAN_SUBNETS: networks like 192.168.1.0/24, several separated by commas.")"

  ask CFG_VPN_SUBNETS "$(L "WireGuard-Netz(e), leer wenn keins" "WireGuard network(s), empty if none")" "${CFG_VPN_SUBNETS:-}"
  valid_cidr_list "$CFG_VPN_SUBNETS" || die "$(L "VPN_SUBNETS: Netze wie 10.8.0.0/24, mehrere mit Komma." "VPN_SUBNETS: networks like 10.8.0.0/24, several separated by commas.")"

  ask CFG_VAULT_PATH "$(L "Pfad des Obsidian-Vaults" "Path of the Obsidian vault")" "${CFG_VAULT_PATH:-$APP_HOME/vault}"
  valid_abs_path "$CFG_VAULT_PATH" || die "$(L "VAULT_PATH muss ein absoluter Pfad ohne Sonderzeichen sein." "VAULT_PATH must be an absolute path without special characters.")"

  # Name des Wikis: nur bei einer Neuinstallation (AgentDeck legt dann im leeren Vault die Wiki-Vorlage an)
  if is_fresh_install; then
    ask CFG_WIKI_NAME "$(L "Name des Wikis (Überschrift, Meldungen der Hooks)" "Name of the wiki (heading, hook messages)")" "${CFG_WIKI_NAME:-Wiki}"
    valid_wiki_name "$CFG_WIKI_NAME" || die "$(L "WIKI_NAME: 1 bis 60 Zeichen, keine Steuerzeichen." "WIKI_NAME: 1 to 60 characters, no control characters.")"
  fi

  ask CFG_PROJECTS_PATH "$(L "Projektordner" "Projects folder")" "${CFG_PROJECTS_PATH:-$APP_HOME/projekte}"
  valid_abs_path "$CFG_PROJECTS_PATH" || die "$(L "PROJECTS_PATH muss ein absoluter Pfad ohne Sonderzeichen sein." "PROJECTS_PATH must be an absolute path without special characters.")"
}

write_config() {
  step "$(L "Konfiguration $CONFIG_FILE" "Configuration $CONFIG_FILE")"
  if ((DRY_RUN)) && [[ ! -x $NODE_DIR/bin/node ]]; then
    info "$(L "[dry-run] würde $CONFIG_FILE erzeugen (bind $CFG_BIND:$CFG_PORT, $CFG_PUBLIC_URL, Proxy $CFG_TRUST_PROXY)" "[dry-run] would create $CONFIG_FILE (bind $CFG_BIND:$CFG_PORT, $CFG_PUBLIC_URL, proxy $CFG_TRUST_PROXY)")"
    return 0
  fi
  # JSON sicher mit Node erzeugen (keine Zeichenketten-Bastelei in Bash).
  env -i \
    CFG_BIND="$CFG_BIND" CFG_PORT="$CFG_PORT" CFG_PUBLIC_URL="$CFG_PUBLIC_URL" CFG_TRUST_PROXY="$CFG_TRUST_PROXY" \
    CFG_LAN_SUBNETS="$CFG_LAN_SUBNETS" CFG_VPN_SUBNETS="$CFG_VPN_SUBNETS" \
    CFG_VAULT_PATH="$CFG_VAULT_PATH" CFG_PROJECTS_PATH="$CFG_PROJECTS_PATH" DATA_DIR="$DATA_DIR" \
    "$NODE_DIR/bin/node" -e '
      const e = process.env;
      const list = (s) => (s || "").split(/[\s,]+/).filter(Boolean);
      const config = {
        server: { bind: e.CFG_BIND, port: Number(e.CFG_PORT), trustProxy: list(e.CFG_TRUST_PROXY), publicOrigins: list(e.CFG_PUBLIC_URL) },
        paths: { data: e.DATA_DIR, vault: e.CFG_VAULT_PATH, projects: e.CFG_PROJECTS_PATH },
        network: { lanSubnets: list(e.CFG_LAN_SUBNETS), vpnSubnets: list(e.CFG_VPN_SUBNETS) },
        auth: { sessionHours: 12 },
      };
      process.stdout.write(JSON.stringify(config, null, 2) + "\n");
    ' | write_file "$CONFIG_FILE" 640 "root:$APP_USER"
  if ((FILE_CHANGED)); then ok "$(L "$CONFIG_FILE geschrieben" "$CONFIG_FILE written")"; else ok "$(L "$CONFIG_FILE unverändert" "$CONFIG_FILE unchanged")"; fi
}

# Liest Werte aus einer vorhandenen config.json (für Update-Läufe).
read_existing_config() {
  [[ -f $CONFIG_FILE && -x $NODE_DIR/bin/node ]] || return 0
  local key value
  while IFS='=' read -r key value; do
    printf -v "CFG_$key" '%s' "$value"
  done < <("$NODE_DIR/bin/node" -e '
    const c = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    const s = c.server || {}, p = c.paths || {}, n = c.network || {};
    console.log("BIND=" + (s.bind || "127.0.0.1"));
    console.log("PORT=" + (s.port || 8420));
    console.log("PUBLIC_URL=" + ((s.publicOrigins || [])[0] || ""));
    console.log("TRUST_PROXY=" + (s.trustProxy || []).join(","));
    console.log("PROJECTS_PATH=" + (p.projects || ""));
    console.log("VAULT_PATH=" + (p.vault || ""));
    console.log("LAN_SUBNETS=" + (n.lanSubnets || []).join(","));
    console.log("VPN_SUBNETS=" + (n.vpnSubnets || []).join(","));
  ' "$CONFIG_FILE")
}
