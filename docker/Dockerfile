# syntax=docker/dockerfile:1
# AgentDeck als Container (amd64 und arm64, z. B. Raspberry Pi 5).
# Gebaut vom Hauptordner des Repos aus (compose.yml: context ..), der Programmcode ist das Repo selbst.
# Gleiches Dateilayout wie bei install.sh auf der VM, damit dessen Hilfsskripte unverändert laufen.

ARG DEBIAN=debian:trixie-slim

# ---------- Build: Node.js + AgentDeck bauen (node-pty wird nativ kompiliert) ----------
FROM ${DEBIAN} AS build
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl gpgv python3 xz-utils build-essential git \
 && rm -rf /var/lib/apt/lists/*

COPY . /src
# Node.js 26 LTS wie auf der VM: offizieller Download, GPG-Signatur + SHA-256 (install/lib/node.sh)
RUN bash -c 'set -euo pipefail; LOG_FILE=/dev/null; source /src/install/lib/common.sh; source /src/install/lib/node.sh; install_node'

ARG AGENTDECK_REV=unbekannt
ENV PATH=/opt/agentdeck/node/bin:$PATH npm_config_nodedir=/opt/agentdeck/node
WORKDIR /opt/agentdeck/app
RUN cp -a /src/. . \
 && rm -rf .git node_modules web/dist docker \
 && npm ci --no-audit --no-fund --loglevel=error \
 && npm run build --silent \
 && npm prune --omit=dev --no-audit --no-fund --loglevel=error \
 && printf '%s\n' "$AGENTDECK_REV" > REVISION \
 && chown -R root:root /opt/agentdeck && chmod -R u=rwX,go=rX /opt/agentdeck

# ---------- Laufzeit ----------
FROM ${DEBIAN}
ARG WITH_DEV_TOOLS=yes
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl tini supervisor inotify-tools procps iproute2 less nano \
      tmux git ripgrep openssh-client gnupg gpgv python3 xz-utils build-essential tzdata locales \
      nftables samba smbclient \
 && if [ "$WITH_DEV_TOOLS" = yes ]; then \
      apt-get install -y --no-install-recommends rsync jq zip unzip gh php-cli; \
    fi \
 && sed -i 's/^# *\(de_DE.UTF-8\|en_US.UTF-8\)/\1/' /etc/locale.gen && locale-gen \
 && rm -rf /var/lib/apt/lists/*

# Benutzer deck (UID/GID beim Start über DECK_UID/DECK_GID anpassbar)
RUN groupadd -g 1000 deck && useradd -m -u 1000 -g deck -s /bin/bash deck \
 && install -d -m 750 -o root -g deck /etc/agentdeck \
 && install -d -m 700 -o deck -g deck /var/lib/agentdeck

COPY --from=build /opt/agentdeck /opt/agentdeck

# Hilfsprogramme aus dem Haupt-Repo (unverändert)
RUN T=/opt/agentdeck/app/install/templates \
 && install -m 755 "$T/agentdeck-admin" "$T/deck-blender" "$T/deck-comfy" "$T/deck-video" "$T/deck-project" /usr/local/bin/ \
 && install -m 755 "$T/agentdeck-firewall-ports" "$T/agentdeck-samba-passwd" /usr/local/sbin/ \
 && git config --system core.autocrlf input && git config --system init.defaultBranch main

COPY docker/rootfs/ /
RUN chmod 755 /usr/local/sbin/agentdeck-entrypoint /usr/local/sbin/agentdeck-watch-requests \
 && chmod 644 /etc/profile.d/agentdeck.sh /etc/samba/smb.conf /etc/supervisor/agentdeck.conf

ENV LANG=C.UTF-8 TZ=Europe/Berlin
VOLUME ["/home/deck", "/var/lib/agentdeck", "/etc/agentdeck", "/var/lib/samba"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD h="${BIND:-127.0.0.1}"; [ "$h" = 0.0.0.0 ] && h=127.0.0.1; curl -fsS --max-time 4 "http://$h:${PORT:-8420}/api/health" >/dev/null || exit 1
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/sbin/agentdeck-entrypoint"]
