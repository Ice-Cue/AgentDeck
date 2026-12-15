# shellcheck shell=bash
# Node.js LTS in fester Hauptversion aus der offiziellen Quelle (nodejs.org),
# geprüft per GPG-Signatur der Prüfsummenliste und SHA-256 des Archivs.

readonly NODE_MAJOR=26
readonly NODE_DIST=https://nodejs.org/dist
# Schlüsselbund der aktiven Node.js-Release-Schlüssel (offizielles Repo nodejs/release-keys)
readonly NODE_KEYRING_URL=https://github.com/nodejs/release-keys/raw/HEAD/gpg-only-active-keys/pubring.kbx

node_arch() {
  case $(uname -m) in
    x86_64) printf 'x64' ;;
    aarch64) printf 'arm64' ;;
    *) die "$(L "Prozessorarchitektur $(uname -m) wird nicht unterstützt (x86_64 oder aarch64)." "Processor architecture $(uname -m) is not supported (x86_64 or aarch64).")" ;;
  esac
}

# Neueste LTS-Version der festen Hauptversion, z. B. v26.13.1
node_latest_version() {
  curl -fsSL --max-time 30 "$NODE_DIST/index.json" | python3 -c '
import json, sys
major = sys.argv[1]
for rel in json.load(sys.stdin):
    if rel["version"].startswith("v" + major + ".") and rel["lts"]:
        print(rel["version"])
        break
' "$NODE_MAJOR"
}

install_node() {
  step "Node.js $NODE_MAJOR LTS"
  local version arch current='' tmp tarball base target
  version=$(node_latest_version) || true
  [[ $version =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "$(L "Konnte die aktuelle Node.js-$NODE_MAJOR-Version nicht ermitteln ($NODE_DIST/index.json)." "Could not determine the current Node.js $NODE_MAJOR version ($NODE_DIST/index.json).")"
  arch=$(node_arch)
  [[ -x $NODE_DIR/bin/node ]] && current=$("$NODE_DIR/bin/node" -v)

  if [[ $current == "$version" ]]; then
    ok "$(L "Node.js $version ist bereits installiert" "Node.js $version is already installed")"
    return 0
  fi
  info "$(L "Node.js ${current:-(keins)} → $version ($arch) von $NODE_DIST" "Node.js ${current:-(none)} → $version ($arch) from $NODE_DIST")"
  if ((DRY_RUN)); then
    info "$(L "[dry-run] Download, Prüfung von Signatur und Prüfsumme, Entpacken nach $PREFIX/node-$version" "[dry-run] download, signature and checksum check, unpacking to $PREFIX/node-$version")"
    return 0
  fi

  tmp=$(mktemp -d)
  tarball="node-$version-linux-$arch.tar.xz"
  base="$NODE_DIST/$version"
  curl -fsSL --max-time 600 -o "$tmp/$tarball" "$base/$tarball" || die "$(L "Download von $tarball fehlgeschlagen." "Download of $tarball failed.")"
  curl -fsSL --max-time 60 -o "$tmp/SHASUMS256.txt" "$base/SHASUMS256.txt" || die "$(L "Download der Prüfsummen fehlgeschlagen." "Download of the checksums failed.")"
  curl -fsSL --max-time 60 -o "$tmp/SHASUMS256.txt.sig" "$base/SHASUMS256.txt.sig" || die "$(L "Download der Signatur fehlgeschlagen." "Download of the signature failed.")"
  curl -fsSL --max-time 60 -o "$tmp/pubring.kbx" "$NODE_KEYRING_URL" || die "$(L "Download der Node.js-Release-Schlüssel fehlgeschlagen." "Download of the Node.js release keys failed.")"

  if ! gpgv --keyring "$tmp/pubring.kbx" "$tmp/SHASUMS256.txt.sig" "$tmp/SHASUMS256.txt" >/dev/null 2>&1; then
    rm -rf "$tmp"
    die "$(L "Die GPG-Signatur der Node.js-Prüfsummen ist ungültig. Abbruch." "The GPG signature of the Node.js checksums is invalid. Aborting.")"
  fi
  ok "$(L "Signatur der Prüfsummenliste gültig (Node.js-Release-Schlüssel)" "Signature of the checksum list valid (Node.js release keys)")"

  if ! (cd "$tmp" && grep -E "^[0-9a-f]{64}  $tarball\$" SHASUMS256.txt | sha256sum -c --status); then
    rm -rf "$tmp"
    die "$(L "Die SHA-256-Prüfsumme von $tarball stimmt nicht. Abbruch." "The SHA-256 checksum of $tarball does not match. Aborting.")"
  fi
  ok "$(L "SHA-256 des Archivs stimmt" "SHA-256 of the archive matches")"

  target="$PREFIX/node-$version"
  install -d -m 755 "$PREFIX"
  rm -rf "$target"
  install -d -m 755 "$target"
  tar -xJf "$tmp/$tarball" -C "$target" --strip-components=1 --no-same-owner
  rm -rf "$tmp"
  ln -sfn "node-$version" "$NODE_DIR"
  log "Node.js $version installiert"
  ok "$(L "Node.js $version installiert ($NODE_DIR)" "Node.js $version installed ($NODE_DIR)")"

  # Ältere Versionen aufräumen
  local old
  for old in "$PREFIX"/node-v*; do
    [[ $old == "$target" ]] || rm -rf "$old"
  done
}
