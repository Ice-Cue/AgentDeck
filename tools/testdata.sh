#!/usr/bin/env bash
# Beispielinhalte für die Test-Instanz (als Benutzer deck ausführen):
#   testdata.sh <vault> <projekte>
# Notizen mit Obsidian-Syntax, ein git-Projekt, ein PNG mit Textdaten,
# ein privater Schlüssel (muss unsichtbar bleiben) und ein Symlink nach außen.
set -euo pipefail
V=$1
P=$2
mkdir -p "$V/wiki/concepts" "$V/raw/assets" "$P/demo-projekt/src" "$P/bilder"

cat >"$V/index.md" <<'EOF'
---
type: index
tags: [wiki, test]
updated: 2026-11-18
---
# Startseite

Willkommen. Siehe [[Erste Notiz]] und [[Erste Notiz|mit Alias]], dazu [[Fehlt noch]].
Ein #tag und ==markierter Text==. Normaler Link: [Konzept](wiki/concepts/Konzept.md).

> [!warning] Achtung
> Das ist ein Callout mit **fett**.

> [!tip]- Eingeklappt
> Versteckter Inhalt.

- [ ] offen
- [x] erledigt

```ts
const x: number = 42; // Kommentar
```

![[Erste Notiz#Abschnitt]]

![[bild.png|200]]
EOF

cat >"$V/wiki/concepts/Erste Notiz.md" <<'EOF'
# Erste Notiz

Text vor dem Abschnitt.

## Abschnitt

Eingebetteter Abschnitt mit Link zurück zur [[index|Startseite]].

## Anderes

Nicht eingebettet.
EOF

printf '# Konzept\n\nVerweist auf [[Erste Notiz]].\n' >"$V/wiki/concepts/Konzept.md"

# PNG 1x1 mit tEXt "prompt" (ComfyUI-Format)
python3 - "$V/raw/assets/bild.png" "$P/bilder" <<'EOF'
import json, struct, sys, zlib
def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
def png(text):
    ihdr = struct.pack(">IIBBBBB", 2, 2, 8, 2, 0, 0, 0)
    raw = b"".join(b"\x00" + b"\xd0\x60\x30" * 2 for _ in range(2))
    out = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr)
    for k, v in text.items():
        out += chunk(b"tEXt", k.encode() + b"\x00" + v.encode("latin1"))
    return out + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")
prompt = {"3": {"class_type": "KSampler", "inputs": {"seed": 123456, "steps": 20, "cfg": 7, "sampler_name": "euler", "scheduler": "normal", "positive": ["6", 0], "negative": ["7", 0]}},
          "4": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "sdxl.safetensors"}},
          "6": {"class_type": "CLIPTextEncode", "inputs": {"text": "a lighthouse at sunset"}},
          "7": {"class_type": "CLIPTextEncode", "inputs": {"text": "blurry"}}}
open(sys.argv[1], "wb").write(png({"prompt": json.dumps(prompt)}))
for i in range(3):
    open(f"{sys.argv[2]}/ergebnis-{i}.png", "wb").write(png({"prompt": json.dumps(prompt)}))
EOF

# git-Projekt mit einer Änderung
cd "$P/demo-projekt"
git init -q -b main
printf 'console.log("hallo");\n' >src/app.js
printf 'root = true\n\n[*]\nindent_style = space\nindent_size = 2\ninsert_final_newline = true\n' >.editorconfig
git add -A && git -c user.name=Test -c user.email=test@example.invalid commit -qm start
printf 'console.log("hallo welt");\n' >src/app.js
printf 'neu\n' >neu.txt
mkdir -p node_modules/x && touch node_modules/x/index.js

# privater Schlüssel (Name und Inhalt) – darf nie erscheinen
printf -- '-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n-----END OPENSSH PRIVATE KEY-----\n' >"$P/demo-projekt/id_ed25519"
printf -- '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n' >"$P/demo-projekt/schluessel"
printf 'ssh-ed25519 AAAA test\n' >"$P/demo-projekt/id_ed25519.pub"
# Symlink nach außen (sichtbar, aber gesperrt) und nach innen
ln -sfn /etc "$P/demo-projekt/nach-aussen"
ln -sfn src "$P/demo-projekt/src-link"
# HTML-Seite mit eigenem CSS und Skript (prüft auch, dass die API gesperrt bleibt)
mkdir -p "$P/demo-projekt/web"
printf 'body{font-family:sans-serif;background:#fdf6e3}h1{color:#c0392b}\n' >"$P/demo-projekt/web/style.css"
cat >"$P/demo-projekt/web/index.html" <<'HTML'
<!doctype html>
<html><head><meta charset="utf-8"><link rel="stylesheet" href="style.css"><title>Demo</title></head>
<body><h1 style="font-size:40px">Hallo HTML</h1><p id="js">kein Skript</p><p id="api">API: ?</p>
<script>
document.getElementById("js").textContent = "Skript läuft";
fetch("/api/files/roots").then(r => r.status).catch(() => "blockiert").then(s => document.getElementById("api").textContent = "API: " + s);
</script></body></html>
HTML
# Wiki mit Todo.md, log.md und git (Phase 9: Vorab-Sicherung, Sitzungsänderungen, Verlauf)
cat >"$V/Todo.md" <<'EOF'
# Todo

## Offene Fragen

- [ ] **Soll die Startseite ein Bild bekommen?** ➕ 2026-11-18 #wiki #nutzer

## Offen

- [ ] **Konzept ausbauen** ➕ 2026-11-17 #wiki #claude
- [ ] **Abgabe vorbereiten** ➕ 2026-11-10 📅 2026-11-15 #nutzer

## Erledigt

- [x] **Erste Notiz anlegen** ✅ 2026-11-16
EOF
printf '# Log\n\n## [2026-11-17] ingest | Erste Notiz\nAngelegt.\n\n## [2026-11-18] query | Konzept\nGefragt.\n' >"$V/log.md"
(
  cd "$V"
  git init -q -b main
  git add -A && git -c user.name=Test -c user.email=test@example.invalid commit -qm "Ausgangsstand Testwiki"
  # ungesicherte Änderung (Vorab-Sicherung muss sie anzeigen)
  printf '\nNachtrag von Hand.\n' >>"wiki/concepts/Konzept.md"
)
echo "Testdaten angelegt"
