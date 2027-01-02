<#
.SYNOPSIS
  AgentDeck GPU-Worker für den Windows-PC: Worker, Einrichtung und Entfernen in einer Datei
  (Pull-Prinzip, nur PowerShell-5.1-Bordmittel, keine Adminrechte).

.DESCRIPTION
  Ohne Schalter läuft der Worker mit einem kleinen Fenster (Verbindung, Blender, ComfyUI, ffmpeg, Laufwerk,
  aktueller Auftrag, Log). Schließen blendet es aus; der Worker läuft weiter, sein Symbol sitzt im
  Infobereich der Taskleiste (unten rechts, Doppelklick öffnet, Rechtsklick: Pausieren, Beenden …).
  Er fragt AgentDeck regelmäßig nach freigegebenen GPU-Aufträgen,
  meldet einen Herzschlag (Blender-Version, ComfyUI erreichbar, aktueller Auftrag) und schickt
  Status, Log und Ergebnis zurück. Der PC öffnet dafür keinen Port; alle Verbindungen gehen von hier aus.

  -Install richtet den Worker ein (vorher wird alles angezeigt und bestätigt):
   1. Werte abfragen: AgentDeck-Adresse, Laufwerk der Projekte (P:), blender.exe, ffmpeg.exe,
      ComfyUI-Adresse und -Ausgabeordner, Abfrageintervall, Worker-Token (aus dem GPU-Panel).
   2. Ordner %LOCALAPPDATA%\AgentDeck-Worker anlegen, diese Datei dorthin kopieren,
      config.json schreiben, Token per DPAPI verschlüsselt als token.dat speichern.
   3. Verbindung testen (ein Herzschlag, keine Aufträge).
   4. Geplante Aufgabe „AgentDeck-Worker“ anlegen: startet bei der Anmeldung, nur für diesen Benutzer,
      ohne erhöhte Rechte.

  -Uninstall beendet den Worker, löscht die geplante Aufgabe und den Ordner (Konfiguration, Token, Log).

  Aufträge: Blender (blender.exe mit den Argumenten, die AgentDeck vor der Freigabe zeigt; Ausgabe
  ins Projekt auf P:) und ComfyUI (Eingabebilder hochladen, Workflow an /prompt, Ergebnisse über /view
  ins Projekt). Vor jedem Auftrag prüft der Worker die Prüfsummen der Eingaben. Abbruch aus dem
  GPU-Panel beendet Blender bzw. unterbricht ComfyUI (/interrupt). Die Modellliste von ComfyUI meldet
  er beim Start, stündlich und auf Anforderung.

  ComfyUI bei Bedarf: Kommt ein ComfyUI-Auftrag und ist kein ComfyUI erreichbar, startet der Worker den
  ComfyUI-Server der Comfy-Desktop-Installation selbst – ohne Oberfläche, nur auf 127.0.0.1, mit denselben
  Modellen, Erweiterungen und Ordnern (Pfade aus %APPDATA%\Comfy Desktop\installations.json). Nach
  comfyIdleMinutes ohne Auftrag (Standard 10) beendet er ihn wieder. Läuft Comfy Desktop, nutzt er dessen
  ComfyUI (auch wenn es wegen eines Portkonflikts auf einen anderen Port ausgewichen ist) und startet nichts.
  Abschalten: "comfyAutostart": false in config.json.

  Videoschnitt (ab 0.17): ffmpeg.exe rechnet die festen Schritte eines Schnittplans aus dem Projekt (Kamerafahrt,
  Überblendung, Verkleinern). Der Worker prüft jeden Aufruf gegen eine Liste erlaubter Optionen und Filter; eigene
  Befehle oder Skripte nimmt er nicht an. Unabhängige Schritte laufen gleichzeitig ("ffmpegParallel" in config.json).

  Der Worker startet ausschließlich blender.exe, ffmpeg.exe und den ComfyUI-Server (python.exe aus der Comfy-Desktop-
  Installation) und spricht ComfyUI nur auf 127.0.0.1/localhost an. Er aktualisiert sich nie selbst.
  Blender und ComfyUI werden nicht verändert.

.PARAMETER Install
  Worker einrichten (fragt alle Werte ab, mit Zusammenfassung und Bestätigung).

.PARAMETER Uninstall
  Worker entfernen (Aufgabe, Prozesse, Ordner mit Konfiguration, Token und Log).

.PARAMETER DryRun
  Mit -Install: nur anzeigen, was passieren würde; nichts schreiben.

.PARAMETER NoTask
  Mit -Install: keine geplante Aufgabe anlegen (Worker dann von Hand starten).

.PARAMETER Yes
  Mit -Uninstall: ohne Rückfrage entfernen.

.PARAMETER Minimized
  Nur mit dem Symbol im Infobereich starten (so startet die geplante Aufgabe bei der Anmeldung).

.PARAMETER Console
  Ohne Fenster in der Konsole laufen (Ausgabe dort und im Log).

.PARAMETER ConfigDir
  Ordner mit config.json und token.dat.

.PARAMETER Lang
  Sprache der Meldungen und des Fensters: de oder en. Ohne Angabe: "lang" aus config.json, sonst
  die Windows-Anzeigesprache (Deutsch → de, alles andere → en). -Install speichert sie in config.json.

.PARAMETER Once
  Nur ein Durchlauf (Herzschlag, ggf. ein Auftrag), danach Ende. Zum Testen.

.PARAMETER NoClaim
  Keine Aufträge abholen, nur Herzschlag senden. Zum Testen der Verbindung.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\AgentDeck-Worker.ps1 -Install -DryRun
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\AgentDeck-Worker.ps1 -Install
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\AgentDeck-Worker\AgentDeck-Worker.ps1" -Uninstall
#>
[CmdletBinding()]
param(
    [switch]$Install,
    [switch]$Uninstall,
    [switch]$DryRun,
    [switch]$NoTask,
    [switch]$Yes,
    [string]$Url,   # mit -Install: vorgeschlagene AgentDeck-Adresse (setzt der Befehl aus dem GPU-Panel)
    [string]$ConfigDir = (Join-Path $env:LOCALAPPDATA 'AgentDeck-Worker'),
    [switch]$Once,
    [switch]$NoClaim,
    [switch]$Minimized,
    [switch]$Console,
    [string]$Lang,   # Sprache der Meldungen: de oder en (anderes → Englisch; sonst config.json "lang", sonst Windows-Sprache)
    [switch]$LoadOnly   # intern: nur Funktionen laden (Worker im Hintergrund des Fensters)
)

$ErrorActionPreference = 'Stop'
$TaskName = 'AgentDeck-Worker'

# ---------- Sprache (Deutsch/Englisch) ----------
# Reihenfolge: -Lang > "lang" in config.json > Windows-Anzeigesprache (de → Deutsch, sonst Englisch).
# Muss feststehen, bevor die erste Meldung erscheint; config.json wird dafür still gelesen.
# Den Worker gibt es nur auf Deutsch und Englisch: Jede andere Angabe (z. B. -Lang fr, falls AgentDeck später
# weitere Sprachen bekommt) ergibt Englisch statt eines Abbruchs.
$script:LangFromParam = $PSBoundParameters.ContainsKey('Lang') -and $Lang
if ($script:LangFromParam) { $Lang = if ($Lang.Trim().ToLowerInvariant().StartsWith('de')) { 'de' } else { 'en' } }
if (-not $script:LangFromParam) {
    $fromConfig = $null
    try {
        $cf = Join-Path $ConfigDir 'config.json'
        if (Test-Path -LiteralPath $cf) {
            $lc = [string](Get-Content -Raw -Encoding UTF8 -LiteralPath $cf | ConvertFrom-Json).lang
            if ($lc -in @('de', 'en')) { $fromConfig = $lc }
        }
    } catch { }
    $Lang = if ($fromConfig) { $fromConfig } elseif ((Get-UICulture).TwoLetterISOLanguageName -eq 'de') { 'de' } else { 'en' }
}
$script:Lang = $Lang

# Text in der gewählten Sprache; Platzhalter über -f, z. B. (L 'Auftrag {0}' 'Job {0}') -f $id
function L([string]$De, [string]$En) { if ($script:Lang -eq 'en') { return $En } return $De }

# Läuft dieser Prozess mit Administratorrechten (erhöht)? Windows trennt Netzlaufwerke zwischen normalem
# und erhöhtem Modus: Ein erhöhter Worker sieht P: nicht, obwohl es im Explorer verbunden ist.
function Test-Elevated {
    try { return ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) } catch { return $false }
}

# Ein Worker je Konfigurationsordner (Sperre und „Fenster nach vorn“ hängen daran)
function Get-InstanceKey([string]$Dir) {
    $full = [IO.Path]::GetFullPath($Dir).TrimEnd([char]92).ToLowerInvariant()
    $sha = [Security.Cryptography.SHA1]::Create()
    return (-join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($full))[0..5] | ForEach-Object { $_.ToString('x2') }))
}
$InstanceKey = Get-InstanceKey $ConfigDir
$script:Elevated = Test-Elevated

$WorkerVersion = '0.17.0'
$script:CurrentJob = $null
$script:Sync = $null
$script:LastComfy = @{ reachable = $null; info = ''; autostart = $false; byWorker = $false }
$script:ComfyBase = $null        # Adresse des gerade genutzten ComfyUI (eigene oder die von Comfy Desktop)
$script:ComfyProc = $null        # vom Worker gestarteter ComfyUI-Server (Process)
$script:ComfyLastUse = $null     # Zeitpunkt der letzten Nutzung (für das Beenden nach Leerlauf)
$script:BlenderVersion = $null
$script:BlenderChecked = $null
$script:FfmpegVersion = $null
$script:FfmpegChecked = $null
$script:BlenderDevices = $null   # von Blender erkannte Grafikkarten (@{ type; name }), $null = unbekannt
$script:DevicesChecked = $null

# ---------- Hilfen ----------
function Write-WorkerLog([string]$Text) {
    $line = '{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Text
    Write-Host $line
    if ($script:Sync) { [void]$script:Sync.log.Add($line) }
    try {
        $file = Join-Path $ConfigDir 'worker.log'
        if ((Test-Path $file) -and (Get-Item $file).Length -gt 1MB) { Move-Item -Force $file "$file.1" }
        Add-Content -Path $file -Value $line -Encoding UTF8
    } catch { }
}

function Read-WorkerConfig {
    $file = Join-Path $ConfigDir 'config.json'
    if (-not (Test-Path $file)) { throw ((L 'Konfiguration fehlt: {0} (zuerst mit -Install einrichten)' 'Configuration missing: {0} (set up with -Install first)') -f $file) }
    $c = Get-Content -Raw -Encoding UTF8 $file | ConvertFrom-Json
    # Sprache aus config.json, falls nicht per -Lang vorgegeben
    if (-not $script:LangFromParam -and ([string]$c.lang) -in @('de', 'en')) { $script:Lang = [string]$c.lang }
    if (-not $c.url) { throw (L 'config.json: "url" fehlt.' 'config.json: "url" is missing.') }
    # Das Token geht als Kopfzeile mit: nur https (http nur zum Testen auf diesem PC)
    if ($c.url -notmatch '^(https://[^/\s]+|http://(127\.0\.0\.1|localhost)(:\d+)?)/?$') { throw (L 'config.json: "url" muss wie https://agentdeck.example.de aussehen (ohne Pfad, nur https).' 'config.json: "url" must look like https://agentdeck.example.com (no path, https only).') }
    $comfy = [string]$c.comfyUrl
    if ($comfy -and $comfy -notmatch '^http://(127\.0\.0\.1|localhost)(:\d+)?/?$') { throw (L 'config.json: "comfyUrl" muss auf 127.0.0.1 oder localhost zeigen.' 'config.json: "comfyUrl" must point to 127.0.0.1 or localhost.') }
    if (-not $c.projectsDrive -or $c.projectsDrive -notmatch '^[A-Za-z]:$') { throw (L 'config.json: "projectsDrive" muss ein Laufwerk wie P: sein.' 'config.json: "projectsDrive" must be a drive like P:.') }
    return $c
}

function Read-WorkerToken {
    if ($env:AGENTDECK_WORKER_TOKEN) { return $env:AGENTDECK_WORKER_TOKEN }   # nur für Tests
    $file = Join-Path $ConfigDir 'token.dat'
    if (-not (Test-Path $file)) { throw ((L 'Token fehlt: {0} (mit -Install einrichten)' 'Token missing: {0} (set up with -Install)') -f $file) }
    $secure = (Get-Content -Raw $file).Trim() | ConvertTo-SecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function Invoke-Deck([string]$Path, $Body) {
    $json = if ($null -eq $Body) { '{}' } else { $Body | ConvertTo-Json -Depth 20 -Compress }
    $params = @{
        Uri         = ($script:Config.url.TrimEnd('/') + $Path)
        Method      = 'Post'
        # X-AgentDeck-Token: der Nginx Proxy Manager reicht Authorization bei Zugriffslisten nicht weiter
        Headers     = @{ 'X-AgentDeck-Token' = $script:Token; Authorization = "Bearer $script:Token" }
        ContentType = 'application/json; charset=utf-8'
        Body        = [Text.Encoding]::UTF8.GetBytes($json)
        TimeoutSec  = 30
    }
    try {
        return Invoke-RestMethod @params
    } catch {
        $msg = $_.Exception.Message
        $resp = $_.Exception.Response
        if ($resp) {
            try {
                $reader = New-Object IO.StreamReader($resp.GetResponseStream())
                $msg = "HTTP $([int]$resp.StatusCode): " + $reader.ReadToEnd()
            } catch { }
        }
        throw "AgentDeck $Path : $msg"
    }
}

function Get-BlenderVersion {
    $exe = [string]$script:Config.blenderPath
    if (-not $exe -or -not (Test-Path -LiteralPath $exe -PathType Leaf)) { return $null }
    $stamp = (Get-Item -LiteralPath $exe).LastWriteTimeUtc.Ticks.ToString() + $exe
    if ($script:BlenderChecked -eq $stamp) { return $script:BlenderVersion }
    try {
        $out = & $exe '--version' 2>$null | Select-Object -First 1
        $script:BlenderVersion = ([string]$out).Trim()
    } catch {
        $script:BlenderVersion = $null
    }
    $script:BlenderChecked = $stamp
    return $script:BlenderVersion
}

function Get-FfmpegVersion {
    $exe = [string]$script:Config.ffmpegPath
    if (-not $exe -or -not (Test-Path -LiteralPath $exe -PathType Leaf)) { return $null }
    $stamp = (Get-Item -LiteralPath $exe).LastWriteTimeUtc.Ticks.ToString() + $exe
    if ($script:FfmpegChecked -eq $stamp) { return $script:FfmpegVersion }
    $script:FfmpegVersion = $null
    try {
        $out = [string](& $exe '-hide_banner' '-version' 2>$null | Select-Object -First 1)
        if ($out -match '^ffmpeg version (\S+)') { $script:FfmpegVersion = $Matches[1] }
    } catch { }
    $script:FfmpegChecked = $stamp
    return $script:FfmpegVersion
}

# Grafikkarten, mit denen Blender (Cycles) rendern kann: einmal je blender.exe (wie die Version) Blender ohne
# Oberfläche starten und die Geräte je Verfahren abfragen (OPTIX, CUDA, HIP, ONEAPI, METAL; dauert ein paar
# Sekunden). AgentDeck wählt daraus bei „Automatisch“ das Render-Gerät. Ergebnis steht in
# $script:BlenderDevices: ein Array (auch leer = keine Grafikkarte) oder $null, wenn Blender fehlt oder die
# Abfrage scheitert. Absichtlich kein Rückgabewert: PowerShell 5.1 würde ein Array beim Zurückgeben
# entpacken bzw. mit -NoEnumerate als {"value":…,"Count":…} in JSON schreiben.
function Update-BlenderDevices {
    # Meldungen von Blender auf stderr dürfen unter PowerShell 5.1 keinen Abbruch auslösen
    $ErrorActionPreference = 'Continue'
    $exe = [string]$script:Config.blenderPath
    if (-not $exe -or -not (Test-Path -LiteralPath $exe -PathType Leaf)) { $script:BlenderDevices = $null; $script:DevicesChecked = $null; return }
    $stamp = (Get-Item -LiteralPath $exe).LastWriteTimeUtc.Ticks.ToString() + $exe
    if ($script:DevicesChecked -ne $stamp) {
        $script:DevicesChecked = $stamp
        $script:BlenderDevices = $null
        $py = Join-Path $ConfigDir 'blender-geraete.py'
        $code = @(
            'import bpy, json',
            'out = []',
            'prefs = bpy.context.preferences.addons["cycles"].preferences',
            'for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):',
            '    try:',
            '        devices = prefs.get_devices_for_type(kind)',
            '    except Exception:',
            '        continue',
            '    for d in devices:',
            '        if d.type != "CPU":',
            '            out.append({"type": kind, "name": d.name[:200]})',
            'print("AGENTDECK_DEVICES=" + json.dumps(out))'
        ) -join "`n"
        try {
            [IO.File]::WriteAllText($py, $code, (New-Object Text.UTF8Encoding($false)))
            $line = & $exe '-b' '--factory-startup' '-noaudio' '--python-exit-code' '1' '-P' $py 2>$null | Where-Object { $_ -like 'AGENTDECK_DEVICES=*' } | Select-Object -First 1
            if ($line) {
                # PowerShell 5.1 liefert ein JSON-Array als EIN Objekt; erst die Zuweisung entpackt es
                $parsed = ConvertFrom-Json ([string]$line).Substring(18)
                $list = @($parsed | Where-Object { $_ -and @('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL') -contains [string]$_.type } |
                    ForEach-Object { @{ type = [string]$_.type; name = [string]$_.name } } | Select-Object -First 32)
                $script:BlenderDevices = $list
                $names = if ($list.Count) { ($list | ForEach-Object { $_.name + ' (' + $_.type + ')' }) -join ', ' } else { (L 'keine' 'none') }
                Write-WorkerLog ((L 'Grafikkarten für Blender: {0}' 'Graphics cards for Blender: {0}') -f $names)
            }
        } catch {
            Write-WorkerLog ((L 'Grafikkarten für Blender nicht ermittelt: {0}' 'Could not detect graphics cards for Blender: {0}') -f $_.Exception.Message)
        } finally {
            Remove-Item -LiteralPath $py -Force -ErrorAction SilentlyContinue
        }
    }
}

# ---------- ComfyUI bei Bedarf starten (Phase 12, Nachtrag 0.13) ----------
# Installation von Comfy Desktop: zuletzt gestartete lokale Installation aus installations.json
function Get-ComfyDesktopInstall {
    $file = Join-Path $env:APPDATA 'Comfy Desktop\installations.json'
    if (-not (Test-Path -LiteralPath $file)) { return $null }
    # PowerShell 5.1 liefert ein JSON-Array als EIN Objekt; erst die Zuweisung entpackt es
    try { $parsed = ConvertFrom-Json (Get-Content -Raw -Encoding UTF8 -LiteralPath $file); $list = @($parsed) } catch { return $null }
    $best = $null
    foreach ($i in $list) {
        if ([string]$i.status -ne 'installed' -or -not $i.installPath -or -not $i.id) { continue }
        $py = Join-Path ([string]$i.installPath) 'ComfyUI\.venv\Scripts\python.exe'
        $main = Join-Path ([string]$i.installPath) 'ComfyUI\main.py'
        if (-not (Test-Path -LiteralPath $py) -or -not (Test-Path -LiteralPath $main)) { continue }
        $t = 0.0; try { $t = [double]$i.lastLaunchedAt } catch { }
        if (-not $best -or $t -gt $best.t) {
            $best = @{ t = $t; id = [string]$i.id; name = [string]$i.name; installPath = [string]$i.installPath; python = $py; launchArgs = [string]$i.launchArgs }
        }
    }
    return $best
}

function Get-ComfyAutostartEnabled {
    if (-not $script:Config.comfyUrl) { return $false }
    if ($null -ne $script:Config.comfyAutostart -and -not [bool]$script:Config.comfyAutostart) { return $false }
    return [bool](Get-ComfyDesktopInstall)
}

function Test-OwnComfy {
    return ($script:ComfyProc -and -not $script:ComfyProc.HasExited)
}

# Läuft das ComfyUI von Comfy Desktop? Dann dessen Port (Desktop weicht bei Portkonflikt aus).
function Get-DesktopComfyPort {
    try {
        $desk = @(Get-CimInstance Win32_Process -Filter "Name='Comfy Desktop.exe'" -ErrorAction Stop | ForEach-Object { [int]$_.ProcessId })
        if (-not $desk.Count) { return $null }
        $own = if (Test-OwnComfy) { $script:ComfyProc.Id } else { -1 }
        $py = @(Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction Stop | Where-Object { $_.CommandLine -match 'ComfyUI\\main\.py' })
        # Kette Comfy Desktop.exe -> python (venv-Starter) -> python (Server)
        $ids = @($py | Where-Object { $desk -contains [int]$_.ParentProcessId } | ForEach-Object { [int]$_.ProcessId })
        $ids += @($py | Where-Object { $ids -contains [int]$_.ParentProcessId } | ForEach-Object { [int]$_.ProcessId })
        $ids = @($ids | Where-Object { $_ -ne $own })
        if (-not $ids.Count) { return $null }
        $c = Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $ids -contains [int]$_.OwningProcess } | Select-Object -First 1
        if ($c) { return [int]$c.LocalPort }
    } catch { }
    return $null
}

function Get-ComfyStatus {
    $url = [string]$script:Config.comfyUrl
    $auto = Get-ComfyAutostartEnabled
    $own = Test-OwnComfy
    if (-not $url) { return @{ reachable = $null; info = (L 'nicht eingerichtet' 'not set up'); autostart = $false; byWorker = $false } }
    $candidates = @($url.TrimEnd('/'))
    $deskPort = Get-DesktopComfyPort
    if ($deskPort) {
        $alt = 'http://127.0.0.1:' + $deskPort
        if ($candidates -notcontains $alt) { $candidates += $alt }
    }
    $err = ''
    foreach ($base in $candidates) {
        try {
            $s = Invoke-RestMethod -Uri ($base + '/system_stats') -TimeoutSec 3
            $script:ComfyBase = $base
            $info = 'ComfyUI ' + [string]$s.system.comfyui_version
            if ($s.devices -and $s.devices[0].vram_free) { $info += ((L ', VRAM frei {0:N1} GB' ', VRAM free {0:N1} GB') -f ($s.devices[0].vram_free / 1GB)) }
            if ($own) { $info += (L ', vom Worker gestartet' ', started by the worker') } elseif ($base -ne $candidates[0]) { $info += ((L ', Comfy Desktop auf Port {0}' ', Comfy Desktop on port {0}') -f $deskPort) }
            return @{ reachable = $true; info = $info; autostart = $auto; byWorker = $own }
        } catch { $err = $_.Exception.Message }
    }
    $script:ComfyBase = $url.TrimEnd('/')
    $info = if ($auto) { (L 'aus, startet bei Bedarf' 'off, starts on demand') } else { $err }
    return @{ reachable = $false; info = $info; autostart = $auto; byWorker = $false }
}

# ComfyUI-Server der Desktop-Installation ohne Oberfläche starten und warten, bis er antwortet
function Start-ComfyServer([string]$JobId) {
    if (Test-OwnComfy) { return $true }
    $inst = Get-ComfyDesktopInstall
    if (-not $inst) { throw (L 'Keine Comfy-Desktop-Installation gefunden (installations.json).' 'No Comfy Desktop installation found (installations.json).') }
    if (Get-DesktopComfyPort) { throw (L 'Comfy Desktop startet gerade sein eigenes ComfyUI.' 'Comfy Desktop is starting its own ComfyUI right now.') }
    $port = 8188
    if ([string]$script:Config.comfyUrl -match ':(\d+)/?$') { $port = [int]$Matches[1] }
    $shared = Join-Path $env:LOCALAPPDATA 'Comfy-Desktop\ComfyUI-Shared'
    $out = if ($script:Config.comfyOutputDir) { [string]$script:Config.comfyOutputDir } else { Join-Path $shared 'output' }
    $argList = @('-s', 'ComfyUI\main.py', '--listen', '127.0.0.1', '--port', [string]$port,
        '--input-directory', (Join-Path $shared 'input'), '--output-directory', $out)
    $yaml = Join-Path $env:APPDATA ('Comfy Desktop\instance-model-paths\' + $inst.id + '.yaml')
    if (Test-Path -LiteralPath $yaml) { $argList += @('--extra-model-paths-config', $yaml) }
    # Startargumente aus Comfy Desktop übernehmen (z. B. --enable-manager), nur einfache Schalter
    foreach ($a in ($inst.launchArgs -split '\s+')) { if ($a -match '^--[a-z0-9-]+$' -and $argList -notcontains $a) { $argList += $a } }
    $logOut = Join-Path $ConfigDir 'comfy-server.log'
    $logErr = Join-Path $ConfigDir 'comfy-server-fehler.log'
    foreach ($f in $logOut, $logErr) { if ((Test-Path $f) -and (Get-Item $f).Length -gt 5MB) { Move-Item -Force $f "$f.1" } }
    $line = (L '[Worker] Starte ComfyUI ({0}) ohne Oberfläche auf Port {1} …' '[Worker] Starting ComfyUI ({0}) without UI on port {1} …') -f $inst.name, $port
    Write-WorkerLog $line
    if ($JobId) { [void](Send-JobLog $JobId ($line + "`n")) }
    if ($script:Sync) { $script:Sync.comfyInfo = (L 'wird gestartet …' 'starting …') }
    $p = Start-Process -FilePath $inst.python -ArgumentList ($argList | ForEach-Object { ConvertTo-WinArg $_ }) -WorkingDirectory $inst.installPath `
        -NoNewWindow -PassThru -RedirectStandardOutput $logOut -RedirectStandardError $logErr
    $script:ComfyProc = $p
    Set-Content -LiteralPath (Join-Path $ConfigDir 'comfy-server.pid') -Value $p.Id -Encoding ASCII
    $limit = [int]$script:Config.comfyStartSeconds
    if ($limit -lt 30) { $limit = 240 }
    $deadline = (Get-Date).AddSeconds($limit)
    $base = ([string]$script:Config.comfyUrl).TrimEnd('/')
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 2
        if ($p.HasExited) {
            $tail = (Get-Content -LiteralPath $logErr -Tail 5 -ErrorAction SilentlyContinue) -join ' | '
            $script:ComfyProc = $null
            throw ((L 'ComfyUI hat sich beim Start beendet (Code {0}). {1}' 'ComfyUI exited during startup (code {0}). {1}') -f $p.ExitCode, $tail)
        }
        try { [void](Invoke-RestMethod -Uri ($base + '/system_stats') -TimeoutSec 3); $script:ComfyBase = $base; break } catch { }
        if ($JobId -and (Test-JobCancel $JobId)) {
            Stop-ComfyServer (L 'Auftrag abgebrochen' 'job canceled')
            # Kennung für Invoke-ComfyJob (Status „abgebrochen“ statt „fehler“), unabhängig von der Sprache
            $ex = New-Object Exception (L 'Abgebrochen, während ComfyUI startete.' 'Canceled while ComfyUI was starting.')
            $ex.Data['agentdeckCanceled'] = $true
            throw $ex
        }
    }
    if ((Get-Date) -ge $deadline) { Stop-ComfyServer (L 'Start dauerte zu lange' 'startup took too long'); throw ((L 'ComfyUI hat nach {0} s noch nicht geantwortet (Log: {1}).' 'ComfyUI has not responded after {0} s (log: {1}).') -f $limit, $logErr) }
    $script:ComfyLastUse = Get-Date
    $secs = [int]($limit - ($deadline - (Get-Date)).TotalSeconds)
    $msg = (L '[Worker] ComfyUI läuft (nach {0} s).' '[Worker] ComfyUI is running (after {0} s).') -f $secs
    Write-WorkerLog $msg
    if ($JobId) { [void](Send-JobLog $JobId ($msg + "`n")) }
    $script:LastComfy = Get-ComfyStatus
    return $true
}

# Eigenen ComfyUI-Server beenden (ganzer Prozessbaum: venv-Starter und Server)
function Stop-ComfyServer([string]$Reason) {
    $id = $null
    if ($script:ComfyProc) { $id = $script:ComfyProc.Id }
    if (-not $id) { return }
    try { & taskkill.exe /PID $id /T /F 2>&1 | Out-Null } catch { }
    $script:ComfyProc = $null
    Remove-Item -LiteralPath (Join-Path $ConfigDir 'comfy-server.pid') -Force -ErrorAction SilentlyContinue
    Write-WorkerLog ((L 'ComfyUI (vom Worker gestartet) beendet: {0}.' 'ComfyUI (started by the worker) stopped: {0}.') -f $Reason)
}

# Nach einem Absturz des Workers: noch laufenden eigenen Server wieder übernehmen
function Restore-OwnComfy {
    $pidFile = Join-Path $ConfigDir 'comfy-server.pid'
    if (-not (Test-Path -LiteralPath $pidFile)) { return }
    try {
        $id = [int](Get-Content -LiteralPath $pidFile -Raw).Trim()
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$id" -ErrorAction Stop
        if ($proc -and $proc.CommandLine -match 'ComfyUI\\main\.py' -and $proc.CommandLine -match '--listen 127\.0\.0\.1') {
            $script:ComfyProc = Get-Process -Id $id -ErrorAction Stop
            $script:ComfyLastUse = Get-Date
            Write-WorkerLog ((L 'Vom Worker gestartetes ComfyUI (PID {0}) läuft noch und wird weiter verwaltet.' 'ComfyUI started by the worker (PID {0}) is still running and stays managed.') -f $id)
            return
        }
    } catch { }
    Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
}

# Leerlauf: eigenen Server nach comfyIdleMinutes beenden; sofort, wenn Comfy Desktop gestartet wurde
function Test-ComfyIdle {
    if (-not (Test-OwnComfy)) { if ($script:ComfyProc) { $script:ComfyProc = $null }; return }
    if ($script:CurrentJob) { return }
    $idle = [double]$script:Config.comfyIdleMinutes
    if ($idle -le 0) { $idle = 10 }
    if ($script:ComfyLastUse -and ((Get-Date) - $script:ComfyLastUse).TotalMinutes -ge $idle) { Stop-ComfyServer ((L '{0} min ohne Auftrag' '{0} min without a job') -f $idle); return }
    try {
        if (@(Get-CimInstance Win32_Process -Filter "Name='Comfy Desktop.exe'" -ErrorAction Stop).Count) { Stop-ComfyServer (L 'Comfy Desktop wurde gestartet' 'Comfy Desktop was started') }
    } catch { }
}

# MAC-Adresse der Netzwerkkarte, über die AgentDeck erreicht wird (für Wake on LAN); $null, wenn unklar (z. B. VPN)
function Get-WorkerMac {
    $udp = $null
    try {
        $udp = New-Object Net.Sockets.UdpClient([Net.Sockets.AddressFamily]::InterNetwork)
        $udp.Connect(([Uri]$script:Config.url).Host, 9)   # sendet nichts, wählt nur die Route
        $local = ([Net.IPEndPoint]$udp.Client.LocalEndPoint).Address.ToString()
        foreach ($nic in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
            if (@($nic.GetIPProperties().UnicastAddresses | ForEach-Object { $_.Address.ToString() }) -notcontains $local) { continue }
            $bytes = $nic.GetPhysicalAddress().GetAddressBytes()
            if ($bytes.Length -eq 6) { return (($bytes | ForEach-Object { $_.ToString('x2') }) -join ':') }
        }
    } catch { } finally { if ($udp) { $udp.Close() } }
    return $null
}

function Invoke-ShutdownExe([string]$Arguments) {
    $p = Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\shutdown.exe') -ArgumentList $Arguments -WindowStyle Hidden -Wait -PassThru
    return $p.ExitCode
}

# Befehl aus dem GPU-Panel: PC mit Vorwarnzeit herunterfahren bzw. das wieder abbrechen. Läuft nur zwischen
# zwei Aufträgen. AgentDeck wiederholt den Befehl bis zur Bestätigung; „läuft schon“ (1190) und „nichts
# abzubrechen“ (1116) zählen deshalb als Erfolg.
function Invoke-PowerCommand($Command) {
    $problem = $null
    try {
        if ($Command.action -eq 'shutdown') {
            $delay = [Math]::Min(600, [Math]::Max(30, [int]$Command.delaySeconds))
            $text = (L 'AgentDeck fährt diesen PC in {0} Sekunden herunter. Bitte Arbeit speichern. Abbrechen: im GPU-Panel oder mit shutdown /a' 'AgentDeck will shut down this PC in {0} seconds. Please save your work. Cancel in the GPU panel or with shutdown /a') -f $delay
            $code = Invoke-ShutdownExe ('/s /t {0} /c "{1}"' -f $delay, $text)
            if ($code -notin 0, 1190) { $problem = (L 'Windows hat das Herunterfahren abgelehnt (Code {0}).' 'Windows refused to shut down (code {0}).') -f $code }
            else { Write-WorkerLog ((L 'PC fährt in {0} s herunter (angefordert in AgentDeck).' 'PC shuts down in {0} s (requested in AgentDeck).') -f $delay) }
        } elseif ($Command.action -eq 'abort') {
            $code = Invoke-ShutdownExe '/a'
            if ($code -notin 0, 1116) { $problem = (L 'Das Herunterfahren ließ sich nicht abbrechen (Code {0}).' 'Could not cancel the shutdown (code {0}).') -f $code }
            else { Write-WorkerLog (L 'Herunterfahren abgebrochen.' 'Shutdown cancelled.') }
        } else { $problem = (L 'Unbekannter Befehl: {0}' 'Unknown command: {0}') -f $Command.action }
    } catch { $problem = $_.Exception.Message }
    if ($problem) { Write-WorkerLog $problem }
    Invoke-Deck '/api/worker/power' @{ id = [string]$Command.id; error = $problem } | Out-Null
}

function Send-Heartbeat {
    $comfy = Get-ComfyStatus
    $script:LastComfy = $comfy
    Update-BlenderDevices
    $body = @{
        workerVersion  = $WorkerVersion
        hostname       = $env:COMPUTERNAME
        blenderVersion = (Get-BlenderVersion)
        blenderDevices = $script:BlenderDevices
        comfyReachable = $comfy.reachable
        comfyInfo      = $comfy.info
        comfyAutostart = [bool]$comfy.autostart
        comfyByWorker  = [bool]$comfy.byWorker
        ffmpegVersion  = (Get-FfmpegVersion)
        currentJob     = $script:CurrentJob
        mac            = (Get-WorkerMac)
    }
    return Invoke-Deck '/api/worker/heartbeat' $body
}

# Projektpfad auf dem PC (z. B. P:\Projekt\szenen\a.blend); nur gültige, relative Pfade
function Resolve-ProjectFile([string]$Project, [string]$Rel) {
    if (-not $Project -or $Project -match '[\\/:*?"<>|]' -or $Project.StartsWith('.')) { throw ((L 'Ungültiger Projektname: {0}' 'Invalid project name: {0}') -f $Project) }
    $parts = $Rel -split '/'
    if ($Rel.StartsWith('/') -or $Rel.Contains('\') -or ($parts | Where-Object { $_ -eq '..' -or $_ -eq '.' -or $_ -eq '' })) { throw ((L 'Ungültiger Pfad: {0}' 'Invalid path: {0}') -f $Rel) }
    return Join-Path ($script:Config.projectsDrive + '\' + $Project) ($parts -join '\')
}

# Prüfsummen der Eingaben mit dem Stand bei der Freigabe vergleichen; liefert Fehlertext oder $null
function Test-JobInputs($Job) {
    if (-not $Job.checksums) { return $null }
    foreach ($p in $Job.checksums.PSObject.Properties) {
        $file = Resolve-ProjectFile $Job.project $p.Name
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { return ((L 'Eingabe fehlt auf dem PC: {0} (Laufwerk {1} verbunden?)' 'Input missing on this PC: {0} (is drive {1} connected?)') -f $file, $script:Config.projectsDrive) }
        $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($hash -ne [string]$p.Value) { return ((L 'Eingabe nach Freigabe geändert: {0}' 'Input changed after approval: {0}') -f $p.Name) }
    }
    return $null
}

function Complete-Job([string]$Id, [string]$Status, [string]$ErrorText, $Result, [string]$Log) {
    $body = @{ status = $Status }
    if ($ErrorText) { $body.error = $ErrorText }
    if ($Result) { $body.result = $Result }
    if ($Log) { $body.log = $Log }
    Invoke-Deck "/api/worker/jobs/$Id/finish" $body | Out-Null
}

function Invoke-Job($Job) {
    $script:CurrentJob = [string]$Job.id
    Write-WorkerLog ((L 'Auftrag {0} ({1}): {2}' 'Job {0} ({1}): {2}') -f $Job.id, $Job.kind, $Job.title)
    try {
        Send-Heartbeat | Out-Null
        $problem = Test-JobInputs $Job
        if ($problem) {
            Complete-Job $Job.id 'fehler' $problem $null "[Worker] $problem`n"
            return
        }
        switch ($Job.kind) {
            'ping' {
                $comfy = Get-ComfyStatus
                $drive = $script:Config.projectsDrive + '\'
                $result = @{
                    hostname       = $env:COMPUTERNAME
                    workerVersion  = $WorkerVersion
                    blenderVersion = (Get-BlenderVersion)
                    ffmpegVersion  = (Get-FfmpegVersion)
                    comfyReachable = $comfy.reachable
                    comfyInfo      = $comfy.info
                    projectsDrive  = $drive
                    driveConnected = (Test-Path -LiteralPath $drive)
                    powershell     = $PSVersionTable.PSVersion.ToString()
                }
                $log = (L "[Worker] Testauftrag auf {0}`n[Worker] Blender: {1}`n[Worker] ComfyUI: {2}`n[Worker] Laufwerk {3} verbunden: {4}`n" "[Worker] Test job on {0}`n[Worker] Blender: {1}`n[Worker] ComfyUI: {2}`n[Worker] Drive {3} connected: {4}`n") -f $env:COMPUTERNAME, $result.blenderVersion, $comfy.info, $drive, $result.driveConnected
                Complete-Job $Job.id 'fertig' $null $result $log
            }
            'blender' { Invoke-BlenderJob $Job }
            'comfy' { Invoke-ComfyJob $Job }
            'video' { Invoke-VideoJob $Job }
            default { Complete-Job $Job.id 'fehler' ((L 'Unbekannte Auftragsart: {0}' 'Unknown job type: {0}') -f $Job.kind) $null $null }
        }
    } catch {
        Write-WorkerLog ((L 'Auftrag {0} fehlgeschlagen: {1}' 'Job {0} failed: {1}') -f $Job.id, $_.Exception.Message)
        try { Complete-Job $Job.id 'fehler' ("Worker: " + $_.Exception.Message) $null $null } catch { }
    } finally {
        $script:CurrentJob = $null
    }
}

# ---------- Einrichten und Entfernen ----------
function Read-Value([string]$Prompt, [string]$Default) {
    $shown = if ($Default) { " [$Default]" } else { '' }
    $v = Read-Host "$Prompt$shown"
    if ([string]::IsNullOrWhiteSpace($v)) { return $Default }
    return $v.Trim()
}

function Confirm-Step([string]$Question) {
    $a = Read-Host ("$Question " + (L '(j/n)' '(y/n)'))
    return $a -match '^(j|ja|y|yes)$'
}

function Step([string]$Text) { Write-Host ''; Write-Host "== $Text" -ForegroundColor Cyan }

# Symbol von AgentDeck (web/public/icon.svg, 64×64) mit GDI+ nachgezeichnet: dunkles abgerundetes Quadrat,
# blaues Terminalfenster mit „>_“. Optional ein Zustandspunkt unten rechts (Farbe je Zustand des Workers).
function New-AgentDeckBitmap([int]$Size, $Dot) {
    Add-Type -AssemblyName System.Drawing
    $bmp = New-Object Drawing.Bitmap $Size, $Size
    $g = [Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.Clear([Drawing.Color]::Transparent)
    $k = $Size / 64.0
    $round = {
        param([double]$x, [double]$y, [double]$w, [double]$h, [double]$r)
        $p = New-Object Drawing.Drawing2D.GraphicsPath
        $d = [single](2 * $r * $k)
        $X = [single]($x * $k); $Y = [single]($y * $k); $W = [single]($w * $k); $H = [single]($h * $k)
        $p.AddArc($X, $Y, $d, $d, 180, 90)
        $p.AddArc($X + $W - $d, $Y, $d, $d, 270, 90)
        $p.AddArc($X + $W - $d, $Y + $H - $d, $d, $d, 0, 90)
        $p.AddArc($X, $Y + $H - $d, $d, $d, 90, 90)
        $p.CloseFigure()
        $p
    }
    $bg = & $round 0 0 64 64 14
    $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(20, 23, 28))), $bg)
    $blue = New-Object Drawing.Pen ([Drawing.Color]::FromArgb(90, 169, 255)), ([single](4 * $k))
    $blue.StartCap = 'Round'; $blue.EndCap = 'Round'; $blue.LineJoin = 'Round'
    $g.DrawPath($blue, (& $round 10 14 44 36 5))
    $g.DrawLines($blue, [Drawing.PointF[]]@(
            (New-Object Drawing.PointF ([single](19 * $k)), ([single](27 * $k))),
            (New-Object Drawing.PointF ([single](26 * $k)), ([single](32 * $k))),
            (New-Object Drawing.PointF ([single](19 * $k)), ([single](37 * $k)))))
    $white = New-Object Drawing.Pen ([Drawing.Color]::FromArgb(230, 233, 238)), ([single](4 * $k))
    $white.StartCap = 'Round'; $white.EndCap = 'Round'
    $g.DrawLine($white, [single](31 * $k), [single](38 * $k), [single](44 * $k), [single](38 * $k))
    if ($Dot) {
        $dd = [single]($Size * 0.42); $dx = [single]($Size - $dd - 0.5)
        $g.FillEllipse((New-Object Drawing.SolidBrush $Dot), $dx, $dx, $dd, $dd)
        $g.DrawEllipse((New-Object Drawing.Pen ([Drawing.Color]::FromArgb(20, 23, 28)), ([single][Math]::Max(1, $Size / 24.0))), $dx, $dx, $dd, $dd)
    }
    $g.Dispose()
    return $bmp
}

# Symboldatei für die Startmenü-Verknüpfung (PNG-komprimiertes ICO mit 256, 48, 32 und 16 Pixeln)
function Save-AgentDeckIco([string]$Path) {
    $sizes = @(256, 48, 32, 16)
    $pngs = foreach ($sz in $sizes) {
        $bmp = New-AgentDeckBitmap $sz $null
        $ms = New-Object IO.MemoryStream
        $bmp.Save($ms, [Drawing.Imaging.ImageFormat]::Png)
        $bmp.Dispose()
        , $ms.ToArray()
    }
    $out = New-Object IO.MemoryStream
    $w = New-Object IO.BinaryWriter $out
    $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$sizes.Count)
    $offset = 6 + 16 * $sizes.Count
    for ($i = 0; $i -lt $sizes.Count; $i++) {
        $sz = $sizes[$i]; $len = $pngs[$i].Length
        $w.Write([byte]($sz % 256)); $w.Write([byte]($sz % 256)); $w.Write([byte]0); $w.Write([byte]0)
        $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$len); $w.Write([uint32]$offset)
        $offset += $len
    }
    foreach ($png in $pngs) { $w.Write([byte[]]$png) }
    $w.Flush()
    [IO.File]::WriteAllBytes($Path, $out.ToArray())
}

function Install-Worker {
    Write-Host (L 'AgentDeck GPU-Worker einrichten' 'Set up AgentDeck GPU worker') -ForegroundColor Cyan
    if (Test-Elevated) {
        Write-Host (L 'Hinweis: Diese PowerShell läuft als Administrator. Das ist nicht nötig. Der Worker wird am Ende trotzdem ohne Adminrechte gestartet (über die geplante Aufgabe), weil ein erhöhter Prozess verbundene Netzlaufwerke wie P: nicht sieht.' 'Note: this PowerShell runs as administrator. That is not needed. The worker is still started without admin rights at the end (via the scheduled task), because an elevated process does not see mapped network drives such as P:.') -ForegroundColor Yellow
    }
    if ($script:Lang -eq 'en') {
        Write-Host @"
What happens:
  1. Ask for settings (nothing is changed)
  2. Create folder $ConfigDir with:
     - AgentDeck-Worker.ps1 (copy of this file)
     - config.json (address, drive, paths)
     - token.dat (worker token, readable only by $env:USERNAME via DPAPI)
     - Start menu shortcut "AgentDeck-Worker" (for your user only)
  3. Test the connection (one heartbeat)
  4. Scheduled task "$TaskName": at your sign-in, your user only, no admin rights
Blender, ComfyUI and ffmpeg are not modified.
"@
    } else {
        Write-Host @"
Was passiert:
  1. Werte abfragen (nichts wird verändert)
  2. Ordner $ConfigDir anlegen mit:
     - AgentDeck-Worker.ps1 (Kopie dieser Datei)
     - config.json (Adresse, Laufwerk, Pfade)
     - token.dat (Worker-Token, mit DPAPI nur für $env:USERNAME lesbar)
     - Startmenü-Verknüpfung "AgentDeck-Worker" (nur für Ihren Benutzer)
  3. Verbindung testen (ein Herzschlag)
  4. Geplante Aufgabe "$TaskName": bei Ihrer Anmeldung, nur Ihr Benutzer, keine Adminrechte
Blender, ComfyUI und ffmpeg werden nicht verändert.
"@
    }
    if ($DryRun) { Write-Host (L '(Probelauf: es wird nichts geschrieben)' '(Dry run: nothing will be written)') -ForegroundColor Yellow }

    $workerSrc = $PSCommandPath

    # ---------- 1. Werte ----------
    Step (L '1. Werte abfragen' '1. Settings')
    $old = $null
    $oldFile = Join-Path $ConfigDir 'config.json'
    if (Test-Path $oldFile) {
        try { $old = Get-Content -Raw -Encoding UTF8 $oldFile | ConvertFrom-Json; Write-Host (L 'Vorhandene Konfiguration gefunden, Werte als Vorschlag.' 'Existing configuration found, its values are suggested.') } catch { }
    }

    do {
        $url = Read-Value (L 'AgentDeck-Adresse' 'AgentDeck address') $(if ($Url) { $Url } elseif ($old) { $old.url } else { 'https://agentdeck.example.de' })
        $url = $url.TrimEnd('/')
        $ok = $url -match '^(https://[^/\s]+|http://(127\.0\.0\.1|localhost)(:\d+)?)$'
        if (-not $ok) { Write-Host (L 'Bitte https mit Hostname, z. B. https://agentdeck.example.de (das Token wird mitgeschickt)' 'Please use https with a host name, e.g. https://agentdeck.example.com (the token is sent along)') -ForegroundColor Yellow }
    } until ($ok)

    do {
        $drive = (Read-Value (L 'Laufwerk der Projekte' 'Projects drive') $(if ($old) { $old.projectsDrive } else { 'P:' })).ToUpper()
        if ($drive -match '^[A-Z]$') { $drive += ':' }
        $ok = $drive -match '^[A-Z]:$'
        if (-not $ok) { Write-Host (L 'Bitte ein Laufwerk wie P: angeben.' 'Please enter a drive like P:.') -ForegroundColor Yellow }
    } until ($ok)
    if (-not (Test-Path "$drive\")) { Write-Host ((L 'Hinweis: {0} ist gerade nicht verbunden. Der Worker braucht es, sobald Aufträge laufen.' 'Note: {0} is not connected right now. The worker needs it as soon as jobs run.') -f $drive) -ForegroundColor Yellow }

    # Blender: Vorschlag aus Desktop (portabel) oder Programme
    $blenderGuess = $null
    if ($old -and $old.blenderPath) { $blenderGuess = $old.blenderPath }
    if (-not $blenderGuess) {
        $cands = @()
        $cands += Get-ChildItem -Path ([Environment]::GetFolderPath('Desktop')) -Directory -Filter 'blender*' -ErrorAction SilentlyContinue | ForEach-Object { Join-Path $_.FullName 'blender.exe' }
        $cands += Get-ChildItem -Path "$env:ProgramFiles\Blender Foundation" -Directory -ErrorAction SilentlyContinue | ForEach-Object { Join-Path $_.FullName 'blender.exe' }
        $blenderGuess = $cands | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    }
    do {
        $blender = Read-Value (L 'Pfad zu blender.exe (leer = kein Blender)' 'Path to blender.exe (empty = no Blender)') $blenderGuess
        $ok = (-not $blender) -or (Test-Path -LiteralPath $blender -PathType Leaf)
        if (-not $ok) { Write-Host (L 'Datei nicht gefunden.' 'File not found.') -ForegroundColor Yellow }
    } until ($ok)

    # ffmpeg für Videoschnitt: Vorschlag aus der bisherigen Einrichtung oder dem Suchpfad
    $ffmpegGuess = if ($old -and $old.ffmpegPath) { [string]$old.ffmpegPath } else { [string](Get-Command ffmpeg.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source }
    do {
        $ffmpeg = Read-Value (L 'Pfad zu ffmpeg.exe für Videoschnitt (leer = kein Videoschnitt)' 'Path to ffmpeg.exe for video editing (empty = no video editing)') $ffmpegGuess
        $ok = (-not $ffmpeg) -or ((Test-Path -LiteralPath $ffmpeg -PathType Leaf) -and [IO.Path]::GetFileName($ffmpeg) -eq 'ffmpeg.exe')
        if (-not $ok) { Write-Host (L 'ffmpeg.exe nicht gefunden.' 'ffmpeg.exe not found.') -ForegroundColor Yellow }
    } until ($ok)

    do {
        $comfy = (Read-Value (L 'ComfyUI-Adresse (nur 127.0.0.1/localhost, leer = kein ComfyUI)' 'ComfyUI address (127.0.0.1/localhost only, empty = no ComfyUI)') $(if ($old) { $old.comfyUrl } else { 'http://127.0.0.1:8188' })).TrimEnd('/')
        $ok = (-not $comfy) -or ($comfy -match '^http://(127\.0\.0\.1|localhost)(:\d+)?$')
        if (-not $ok) { Write-Host (L 'ComfyUI bleibt lokal: bitte http://127.0.0.1:<port>.' 'ComfyUI stays local: please use http://127.0.0.1:<port>.') -ForegroundColor Yellow }
    } until ($ok)

    # Ausgabeordner: aus dem laufenden ComfyUI (Startargumente) oder Comfy-Desktop-Standard
    $outGuess = if ($old) { $old.comfyOutputDir } else { $null }
    if (-not $outGuess -and $comfy) {
        try {
            $argv = @((Invoke-RestMethod -Uri "$comfy/system_stats" -TimeoutSec 3).system.argv)
            $i = [Array]::IndexOf($argv, '--output-directory')
            if ($i -ge 0 -and $i + 1 -lt $argv.Count) { $outGuess = $argv[$i + 1]; Write-Host ((L 'Ausgabeordner aus dem laufenden ComfyUI: {0}' 'Output folder from the running ComfyUI: {0}') -f $outGuess) }
        } catch { Write-Host (L 'ComfyUI ist gerade nicht erreichbar; Vorschlag ist der Standard von Comfy Desktop.' 'ComfyUI is not reachable right now; suggesting the Comfy Desktop default.') }
    }
    if (-not $outGuess) { $outGuess = Join-Path $env:LOCALAPPDATA 'Comfy-Desktop\ComfyUI-Shared\output' }
    $comfyOut = if ($comfy) { Read-Value (L 'ComfyUI-Ausgabeordner' 'ComfyUI output folder') $outGuess } else { '' }

    # ComfyUI bei Bedarf selbst starten (ohne Comfy Desktop) und nach Leerlauf beenden
    $comfyAuto = $false; $comfyIdle = 10
    if ($comfy) {
        $inst = Get-ComfyDesktopInstall
        if ($inst) {
            Write-Host ((L 'Comfy-Desktop-Installation gefunden: {0} ({1})' 'Comfy Desktop installation found: {0} ({1})') -f $inst.name, $inst.installPath)
            $comfyAuto = Confirm-Step (L 'ComfyUI bei Bedarf selbst starten (ohne Oberfläche) und nach Leerlauf beenden?' 'Start ComfyUI on demand (without UI) and stop it when idle?')
            if ($comfyAuto) {
                do {
                    $comfyIdle = Read-Value (L 'Beenden nach wie vielen Minuten ohne Auftrag' 'Stop after how many minutes without a job') $(if ($old -and $old.comfyIdleMinutes) { [string]$old.comfyIdleMinutes } else { '10' })
                    $ok = $comfyIdle -match '^\d+$' -and [int]$comfyIdle -ge 1 -and [int]$comfyIdle -le 240
                    if (-not $ok) { Write-Host (L 'Bitte 1 bis 240.' 'Please enter 1 to 240.') -ForegroundColor Yellow }
                } until ($ok)
            }
        } else { Write-Host (L 'Keine Comfy-Desktop-Installation gefunden: ComfyUI muss vor Aufträgen von Hand laufen.' 'No Comfy Desktop installation found: ComfyUI must be started by hand before jobs.') }
    }

    do {
        $poll = Read-Value (L 'Abfrageintervall in Sekunden' 'Poll interval in seconds') $(if ($old) { [string]$old.pollSeconds } else { '10' })
        $ok = $poll -match '^\d+$' -and [int]$poll -ge 3 -and [int]$poll -le 300
        if (-not $ok) { Write-Host (L 'Bitte 3 bis 300.' 'Please enter 3 to 300.') -ForegroundColor Yellow }
    } until ($ok)

    $tokenFile = Join-Path $ConfigDir 'token.dat'
    $keepToken = $false
    if (Test-Path $tokenFile) { $keepToken = Confirm-Step (L 'Vorhandenes Token behalten?' 'Keep the existing token?') }
    $secure = $null
    if (-not $keepToken) {
        do {
            $secure = Read-Host (L 'Worker-Token (aus dem GPU-Panel, Eingabe unsichtbar)' 'Worker token (from the GPU panel, input hidden)') -AsSecureString
            $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
            try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
            $ok = $plain -match '^adw_[A-Za-z0-9_-]{20,100}$'
            $plain = $null
            if (-not $ok) { Write-Host (L 'Das sieht nicht wie ein Worker-Token aus (beginnt mit adw_).' 'That does not look like a worker token (starts with adw_).') -ForegroundColor Yellow }
        } until ($ok)
    }

    $config = [ordered]@{
        url            = $url
        projectsDrive  = $drive
        pollSeconds    = [int]$poll
        blenderPath    = $blender
        ffmpegPath     = $ffmpeg
        comfyUrl       = $comfy
        comfyOutputDir = $comfyOut
        comfyAutostart = [bool]$comfyAuto
        comfyIdleMinutes = [int]$comfyIdle
        lang           = $script:Lang
    }

    Step (L 'Zusammenfassung' 'Summary')
    $config.GetEnumerator() | ForEach-Object { Write-Host ('  {0,-16} {1}' -f $_.Key, $_.Value) }
    Write-Host ('  {0,-16} {1}' -f 'Token', $(if ($keepToken) { (L 'vorhandenes' 'existing') } else { (L 'neu (DPAPI)' 'new (DPAPI)') }))
    Write-Host ('  {0,-16} {1}' -f (L 'Ordner' 'Folder'), $ConfigDir)
    Write-Host ('  {0,-16} {1}' -f (L 'Aufgabe' 'Task'), $(if ($NoTask) { (L 'keine' 'none') } else { (L '{0} (bei Anmeldung)' '{0} (at sign-in)') -f $TaskName }))
    if ($DryRun) { Write-Host (L 'Probelauf beendet, nichts geschrieben.' 'Dry run finished, nothing written.') -ForegroundColor Yellow; return }
    if (-not (Confirm-Step (L 'So einrichten?' 'Set up like this?'))) { Write-Host (L 'Abgebrochen, nichts geschrieben.' 'Canceled, nothing written.'); return }

    # weitere Felder einer vorhandenen config.json (z. B. comfyStartSeconds) erhalten
    if ($old) {
        foreach ($prop in $old.PSObject.Properties) { if (-not $config.Contains($prop.Name)) { $config[$prop.Name] = $prop.Value } }
    }

    # ---------- 2. Dateien ----------
    Step (L '2. Dateien schreiben' '2. Writing files')
    # Läuft schon ein Worker (alte Fassung oder diese Konfiguration), vorher beenden
    $running = Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
        Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*AgentDeck-Worker.ps1*' -and $_.CommandLine -notlike '*-Install*' -and $_.CommandLine -notlike '*-Uninstall*' -and ($_.CommandLine -notlike '*-ConfigDir*' -or $_.CommandLine -like "*$ConfigDir*") }
    foreach ($p in $running) {
        try { Invoke-CimMethod -InputObject $p -MethodName Terminate | Out-Null; Write-Host ((L 'Laufenden Worker (Prozess {0}) beendet.' 'Stopped running worker (process {0}).') -f $p.ProcessId) } catch { }
    }
    New-Item -ItemType Directory -Force -Path $ConfigDir | Out-Null
    $workerDst = Join-Path $ConfigDir 'AgentDeck-Worker.ps1'
    # nicht auf sich selbst kopieren (erneutes -Install aus dem Worker-Ordner)
    if ((Resolve-Path -LiteralPath $workerSrc).Path -ne [IO.Path]::GetFullPath($workerDst)) { Copy-Item -Force $workerSrc $workerDst }
    $json = $config | ConvertTo-Json
    [IO.File]::WriteAllText((Join-Path $ConfigDir 'config.json'), $json, (New-Object Text.UTF8Encoding($false)))
    if ($secure) {
        # DPAPI (CurrentUser): nur dieser Windows-Benutzer auf diesem PC kann es entschlüsseln
        [IO.File]::WriteAllText($tokenFile, ($secure | ConvertFrom-SecureString), (New-Object Text.UTF8Encoding($false)))
    }
    Write-Host ((L 'Geschrieben: {0}, config.json, {1}' 'Written: {0}, config.json, {1}') -f $workerDst, $(if ($secure) { 'token.dat' } else { (L '(token.dat unverändert)' '(token.dat unchanged)') }))

    # ---------- 3. Test ----------
    Step (L '3. Verbindung testen' '3. Testing the connection')
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $workerDst -ConfigDir $ConfigDir -Once -NoClaim
    if ($LASTEXITCODE -ne 0) {
        Write-Host (L 'Der Test ist fehlgeschlagen (siehe Meldung oben). Häufige Gründe: falsches Token, Adresse nicht erreichbar, PC nicht im LAN/VPN.' 'The test failed (see message above). Common causes: wrong token, address not reachable, PC not on the LAN/VPN.') -ForegroundColor Yellow
        if (-not (Confirm-Step (L 'Trotzdem weitermachen?' 'Continue anyway?'))) { return }
    } else {
        Write-Host (L 'Verbindung in Ordnung. Im GPU-Panel sollte der Worker jetzt als online erscheinen.' 'Connection OK. The worker should now show as online in the GPU panel.') -ForegroundColor Green
    }

    # ---------- 4. Geplante Aufgabe ----------
    if ($NoTask) {
        Write-Host ''
        Write-Host ((L 'Ohne geplante Aufgabe. Start von Hand: {0}' 'No scheduled task. Start by hand: {0}') -f "powershell -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$workerDst`"")
        return
    }
    Step (L '4. Geplante Aufgabe anlegen' '4. Creating the scheduled task')
    $user = "$env:USERDOMAIN\$env:USERNAME"
    # über conhost --headless starten: ist Windows Terminal das Standard-Terminal, wirkt -WindowStyle Hidden
    # nicht, das Fenster bleibt offen und Schließen beendet den Worker (0xC000013A)
    $psArgs = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Minimized' -f $workerDst
    $conhost = Join-Path $env:WINDIR 'System32\conhost.exe'
    $action = if (Test-Path -LiteralPath $conhost) { New-ScheduledTaskAction -Execute $conhost -Argument ('--headless powershell.exe ' + $psArgs) }
              else { New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $psArgs }
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description (L 'AgentDeck GPU-Worker (fragt AgentDeck nach GPU-Aufträgen)' 'AgentDeck GPU worker (asks AgentDeck for GPU jobs)') -Force | Out-Null
    Write-Host ((L 'Aufgabe "{0}" angelegt (startet bei der Anmeldung mit Symbol im Infobereich).' 'Task "{0}" created (starts at sign-in with an icon in the notification area).') -f $TaskName)

    # Startmenü-Verknüpfung nur für diesen Benutzer (öffnet das Fenster bzw. holt es nach vorn)
    $lnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'AgentDeck-Worker.lnk'
    $sh = New-Object -ComObject WScript.Shell
    $sc = $sh.CreateShortcut($lnk)
    $sc.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $sc.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $workerDst
    $sc.WorkingDirectory = $ConfigDir
    $sc.Description = (L 'AgentDeck GPU-Worker' 'AgentDeck GPU worker')
    try {
        $ico = Join-Path $ConfigDir 'AgentDeck-Worker.ico'
        Save-AgentDeckIco $ico
        $sc.IconLocation = "$ico,0"
    } catch { }   # ohne Symbol bleibt das PowerShell-Symbol
    $sc.Save()
    Write-Host ((L 'Startmenü-Verknüpfung angelegt: {0}' 'Start menu shortcut created: {0}') -f $lnk)

    if (Confirm-Step (L 'Worker jetzt starten?' 'Start the worker now?')) {
        if (Test-Elevated) {
            # Aus einer Admin-PowerShell gestartet liefe der Worker erhöht und sähe P: nicht. Die geplante Aufgabe
            # startet ihn ohne Adminrechte in der Sitzung des Benutzers (nur mit Symbol im Infobereich).
            Start-ScheduledTask -TaskName $TaskName
            Write-Host (L 'Gestartet über die geplante Aufgabe (ohne Adminrechte): Das Symbol erscheint gleich unten rechts, Doppelklick öffnet das Fenster.' 'Started via the scheduled task (without admin rights): the icon appears in the bottom right shortly, double-click opens the window.')
        } else {
            Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$workerDst`"")
            Write-Host (L 'Gestartet: Das Fenster erscheint gleich; Schließen blendet es aus, das Symbol bleibt unten rechts.' 'Started: the window appears shortly; closing it only hides it, the icon stays in the bottom right.')
        }
    }
    Write-Host ''
    Write-Host ((L 'Fertig. Entfernen: {0}' 'Done. To remove: {0}') -f "powershell -ExecutionPolicy Bypass -File `"$workerDst`" -Uninstall") -ForegroundColor Green
}

function Uninstall-Worker {
    Write-Host (L 'AgentDeck GPU-Worker entfernen' 'Remove AgentDeck GPU worker') -ForegroundColor Cyan
    Write-Host (L '  - laufenden Worker beenden' '  - stop the running worker')
    Write-Host ((L '  - geplante Aufgabe "{0}" löschen' '  - delete scheduled task "{0}"') -f $TaskName)
    Write-Host ((L '  - Ordner {0} löschen (Konfiguration, Token, Log)' '  - delete folder {0} (configuration, token, log)') -f $ConfigDir)
    Write-Host (L '  - Startmenü-Verknüpfung löschen' '  - delete the Start menu shortcut')
    if (-not $Yes) {
        $a = Read-Host (L 'Fortfahren? (j/n)' 'Continue? (y/n)')
        if ($a -notmatch '^(j|ja|y|yes)$') { Write-Host (L 'Abgebrochen.' 'Canceled.'); exit 1 }
    }

    $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($task) {
        try { Stop-ScheduledTask -TaskName $TaskName } catch { }
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Host ((L 'Aufgabe "{0}" gelöscht.' 'Task "{0}" deleted.') -f $TaskName)
    } else {
        Write-Host (L 'Keine geplante Aufgabe gefunden.' 'No scheduled task found.')
    }

    # Worker-Prozesse dieses Benutzers (auch von Hand gestartete) beenden
    $procs = Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
        Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*AgentDeck-Worker.ps1*' -and $_.CommandLine -notlike '*-Uninstall*' }
    foreach ($p in $procs) {
        try {
            Invoke-CimMethod -InputObject $p -MethodName Terminate | Out-Null
            Write-Host ((L 'Worker-Prozess {0} beendet.' 'Worker process {0} stopped.') -f $p.ProcessId)
        } catch {
            Write-Host ((L 'Prozess {0} ließ sich nicht beenden: {1}' 'Could not stop process {0}: {1}') -f $p.ProcessId, $_.Exception.Message) -ForegroundColor Yellow
        }
    }

    # vom Worker gestartetes ComfyUI (ohne Oberfläche) beenden
    $pidFile = Join-Path $ConfigDir 'comfy-server.pid'
    if (Test-Path -LiteralPath $pidFile) {
        try {
            $cid = [int](Get-Content -LiteralPath $pidFile -Raw).Trim()
            $cp = Get-CimInstance Win32_Process -Filter "ProcessId=$cid"
            if ($cp -and $cp.CommandLine -match 'ComfyUI\\main\.py') { & taskkill.exe /PID $cid /T /F 2>&1 | Out-Null; Write-Host ((L 'Vom Worker gestartetes ComfyUI ({0}) beendet.' 'ComfyUI started by the worker ({0}) stopped.') -f $cid) }
        } catch { }
    }

    $lnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'AgentDeck-Worker.lnk'
    if (Test-Path $lnk) { Remove-Item -Force $lnk; Write-Host (L 'Startmenü-Verknüpfung gelöscht.' 'Start menu shortcut deleted.') }

    if (Test-Path $ConfigDir) {
        Remove-Item -Recurse -Force $ConfigDir
        Write-Host ((L 'Ordner {0} gelöscht.' 'Folder {0} deleted.') -f $ConfigDir)
    } else {
        Write-Host (L 'Kein Worker-Ordner gefunden.' 'No worker folder found.')
    }
    Write-Host ''
    Write-Host (L 'Fertig. Bitte das Token im GPU-Panel widerrufen.' 'Done. Please revoke the token in the GPU panel.') -ForegroundColor Green
}

# ---------- Ausführung: Blender und ComfyUI (Phase 11/12) ----------

# Ein Argument für die Windows-Befehlszeile quoten (Regeln von CommandLineToArgvW);
# PowerShell 5.1 kennt keine Argumentliste für Prozesse, daher selbst sauber zusammensetzen.
function ConvertTo-WinArg([string]$Arg) {
    if ($Arg -ne '' -and $Arg -notmatch '[\s"]') { return $Arg }
    $sb = New-Object Text.StringBuilder
    [void]$sb.Append('"')
    $bs = 0
    foreach ($c in $Arg.ToCharArray()) {
        if ($c -eq '\') { $bs++; continue }
        if ($c -eq '"') { [void]$sb.Append('\' * ($bs * 2 + 1)); [void]$sb.Append('"') }
        else { [void]$sb.Append('\' * $bs); [void]$sb.Append($c) }
        $bs = 0
    }
    [void]$sb.Append('\' * ($bs * 2))
    [void]$sb.Append('"')
    return $sb.ToString()
}

# Argument aus dem Plan des Servers: Text oder { path = relativ zum Projekt }
function Resolve-PlanArg($Job, $A) {
    if ($A -is [string]) { return $A }
    if ($A.path) { return (Resolve-ProjectFile $Job.project ([string]$A.path)) }
    throw (L 'Ungültiges Argument im Plan.' 'Invalid argument in the plan.')
}

# Windows-Pfad im Projekt → relativer Pfad mit / (für die Ergebnisliste)
function Get-ProjectRel([string]$Project, [string]$Path) {
    $base = ($script:Config.projectsDrive + '\' + $Project + '\')
    if ($Path.StartsWith($base, [StringComparison]::OrdinalIgnoreCase)) { return $Path.Substring($base.Length).Replace('\', '/') }
    return $null
}

function Send-JobLog([string]$Id, [string]$Text) {
    try { return Invoke-Deck "/api/worker/jobs/$Id/log" @{ text = $Text } } catch { Write-WorkerLog ((L 'Log senden: {0}' 'Sending log: {0}') -f $_.Exception.Message); return $null }
}

# Herzschlag während eines Auftrags (hält den Worker online); liefert $true bei Abbruchwunsch
function Test-JobCancel([string]$Id) {
    try {
        $hb = Send-Heartbeat
        return (@($hb.cancel) -contains $Id)
    } catch { return $false }
}

# Externes Programm mit mitgelesener Ausgabe: Log alle 2 s an AgentDeck, Herzschlag im Abfrageintervall,
# Abbruch beendet den Prozess. $OnLine bekommt jede Zeile (z. B. „Saved: …“ erkennen).
function Invoke-JobProcess([string]$Exe, [string[]]$ArgList, [string]$JobId, [scriptblock]$OnLine) {
    $psi = New-Object Diagnostics.ProcessStartInfo
    $psi.FileName = $Exe
    $psi.Arguments = (($ArgList | ForEach-Object { ConvertTo-WinArg $_ }) -join ' ')
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [Text.Encoding]::UTF8
    $p = [Diagnostics.Process]::Start($psi)
    $buf = New-Object Text.StringBuilder
    $tail = New-Object Collections.Generic.List[string]
    $outT = $p.StandardOutput.ReadLineAsync()
    $errT = $p.StandardError.ReadLineAsync()
    $outDone = $false; $errDone = $false; $canceled = $false; $killed = $false
    $lastSend = [DateTime]::UtcNow; $lastBeat = [DateTime]::UtcNow
    while (-not ($outDone -and $errDone)) {
        $any = $false
        foreach ($which in 'out', 'err') {
            $t = if ($which -eq 'out') { $outT } else { $errT }
            $done = if ($which -eq 'out') { $outDone } else { $errDone }
            if ($done -or -not $t.IsCompleted) { continue }
            $line = $t.Result
            if ($null -eq $line) {
                if ($which -eq 'out') { $outDone = $true } else { $errDone = $true }
                continue
            }
            $any = $true
            [void]$buf.AppendLine($line)
            $tail.Add($line); if ($tail.Count -gt 80) { $tail.RemoveAt(0) }
            if ($OnLine) { & $OnLine $line }
            if ($which -eq 'out') { $outT = $p.StandardOutput.ReadLineAsync() } else { $errT = $p.StandardError.ReadLineAsync() }
        }
        $now = [DateTime]::UtcNow
        if (($now - $lastSend).TotalSeconds -ge 2 -and $buf.Length -gt 0) {
            $r = Send-JobLog $JobId $buf.ToString()
            [void]$buf.Clear(); $lastSend = $now
            if ($r -and $r.cancel) { $canceled = $true }
        }
        if (($now - $lastBeat).TotalSeconds -ge $script:Poll) {
            if (Test-JobCancel $JobId) { $canceled = $true }
            $lastBeat = $now
        }
        if ($canceled -and -not $killed -and -not $p.HasExited) {
            try { $p.Kill() } catch { }
            $killed = $true
            [void]$buf.AppendLine((L '[Worker] Abbruch angefordert: Prozess beendet.' '[Worker] Cancel requested: process stopped.'))
        }
        if (-not $any) { Start-Sleep -Milliseconds 150 }
    }
    $p.WaitForExit()
    if ($buf.Length -gt 0) { [void](Send-JobLog $JobId $buf.ToString()) }
    return @{ exit = $p.ExitCode; canceled = $canceled; tail = $tail }
}

# ---------- ComfyUI über HTTP (nur 127.0.0.1/localhost) ----------
function Invoke-Comfy([string]$Method, [string]$Path, [string]$Json) {
    $base = if ($script:ComfyBase) { $script:ComfyBase } else { ([string]$script:Config.comfyUrl).TrimEnd('/') }
    $url = $base + $Path
    $p = @{ Uri = $url; Method = $Method; UseBasicParsing = $true; TimeoutSec = 60 }
    # [string]-Parameter machen aus $null einen Leerstring; GET darf keinen Body haben
    if (-not [string]::IsNullOrEmpty($Json)) { $p.Body = [Text.Encoding]::UTF8.GetBytes($Json); $p.ContentType = 'application/json; charset=utf-8' }
    try {
        $r = Invoke-WebRequest @p
        # Content als Text, auch wenn PowerShell 5.1 ihn als Bytes liefert
        if ($r.Content -is [byte[]]) { return [Text.Encoding]::UTF8.GetString($r.Content) }
        return [string]$r.Content
    } catch {
        $msg = $_.Exception.Message
        $resp = $_.Exception.Response
        if ($resp) { try { $msg = "HTTP $([int]$resp.StatusCode): " + (New-Object IO.StreamReader($resp.GetResponseStream())).ReadToEnd() } catch { } }
        throw "ComfyUI $Path : $msg"
    }
}

# JSON mit JavaScriptSerializer (ConvertFrom-Json in PS 5.1 scheitert an /object_info, doppelte Schlüssel)
function ConvertFrom-JsonLoose([string]$Text) {
    Add-Type -AssemblyName System.Web.Extensions
    $js = New-Object Web.Script.Serialization.JavaScriptSerializer
    $js.MaxJsonLength = [int]::MaxValue
    $js.RecursionLimit = 1000
    return $js.DeserializeObject($Text)
}

function Send-ComfyUpload([string]$File, [string]$Name) {
    Add-Type -AssemblyName System.Net.Http
    $client = New-Object Net.Http.HttpClient
    $client.Timeout = [TimeSpan]::FromMinutes(5)
    try {
        $form = New-Object Net.Http.MultipartFormDataContent
        $bytes = [IO.File]::ReadAllBytes($File)
        $fc = New-Object Net.Http.ByteArrayContent(, $bytes)
        $fc.Headers.ContentType = [Net.Http.Headers.MediaTypeHeaderValue]::Parse('application/octet-stream')
        $form.Add($fc, 'image', $Name)
        $form.Add((New-Object Net.Http.StringContent('true')), 'overwrite')
        $form.Add((New-Object Net.Http.StringContent('input')), 'type')
        $base = if ($script:ComfyBase) { $script:ComfyBase } else { ([string]$script:Config.comfyUrl).TrimEnd('/') }
        $resp = $client.PostAsync($base + '/upload/image', $form).Result
        $text = $resp.Content.ReadAsStringAsync().Result
        if (-not $resp.IsSuccessStatusCode) { throw ((L 'Hochladen von {0} fehlgeschlagen: HTTP {1} {2}' 'Uploading {0} failed: HTTP {1} {2}') -f $Name, [int]$resp.StatusCode, $text) }
        $o = ConvertFrom-JsonLoose $text
        $n = [string]$o['name']
        if ($o['subfolder']) { $n = [string]$o['subfolder'] + '/' + $n }
        return $n
    } finally { $client.Dispose() }
}

# Modelle, Sampler und Knotentypen an AgentDeck melden
function Send-ComfyModels {
    $folders = @{}
    foreach ($f in @(ConvertFrom-JsonLoose (Invoke-Comfy 'GET' '/models' $null))) {
        $name = [string]$f
        if ($name -notmatch '^[A-Za-z0-9_.-]+$') { continue }
        # Keine Modelle: Quellcode der Erweiterungen und Konfigurationsdateien
        if ($name -in @('custom_nodes', 'configs')) { continue }
        try {
            $files = @(ConvertFrom-JsonLoose (Invoke-Comfy 'GET' ("/models/" + $name) $null) | ForEach-Object { [string]$_ })
            if ($files.Count -gt 0) { $folders[$name] = $files }   # leere Ordner nicht melden
        } catch { }
    }
    $samplers = @(); $schedulers = @()
    try {
        $ks = ConvertFrom-JsonLoose (Invoke-Comfy 'GET' '/object_info/KSampler' $null)
        $req = $ks['KSampler']['input']['required']
        $samplers = @($req['sampler_name'][0] | ForEach-Object { [string]$_ })
        $schedulers = @($req['scheduler'][0] | ForEach-Object { [string]$_ })
    } catch { }
    $nodes = @()
    try { $nodes = @((ConvertFrom-JsonLoose (Invoke-Comfy 'GET' '/object_info' $null)).Keys | ForEach-Object { [string]$_ }) } catch { }
    Invoke-Deck '/api/worker/models' @{ folders = $folders; samplers = $samplers; schedulers = $schedulers; nodes = $nodes } | Out-Null
    $n = 0; foreach ($v in $folders.Values) { $n += @($v).Count }
    Write-WorkerLog ((L 'Modellliste gemeldet: {0} Dateien in {1} Ordnern, {2} Knotentypen.' 'Model list reported: {0} files in {1} folders, {2} node types.') -f $n, $folders.Count, $nodes.Count)
}

# ---------- Blender ----------
function Invoke-BlenderJob($Job) {
    $exe = [string]$script:Config.blenderPath
    if (-not $exe -or -not (Test-Path -LiteralPath $exe -PathType Leaf)) { Complete-Job $Job.id 'fehler' (L 'blender.exe ist im Worker nicht eingerichtet (mit -Install den Pfad setzen).' 'blender.exe is not set up in the worker (set the path with -Install).') $null $null; return }
    $plan = $Job.blender
    if (-not $plan) { Complete-Job $Job.id 'fehler' (L 'Der Server hat keinen Ablaufplan mitgeschickt (AgentDeck aktualisieren?).' 'The server sent no execution plan (update AgentDeck?).') $null $null; return }
    if ($plan.outputDir) { New-Item -ItemType Directory -Force -Path (Resolve-ProjectFile $Job.project ([string]$plan.outputDir)) | Out-Null }

    # Grafikspeicher von ComfyUI freigeben (ComfyUI arbeitet die Anfrage beim nächsten Durchlauf ab)
    if ($plan.freeComfy -and (Test-OwnComfy)) {
        Stop-ComfyServer (L 'Grafikspeicher für Blender' 'freeing GPU memory for Blender')
    } elseif ($plan.freeComfy -and $script:Config.comfyUrl -and $script:LastComfy.reachable -eq $true) {
        try {
            [void](Invoke-Comfy 'POST' '/free' '{"unload_models":true,"free_memory":true}')
            [void](Send-JobLog $Job.id (L "[Worker] ComfyUI gebeten, den Grafikspeicher freizugeben (/free).`n" "[Worker] Asked ComfyUI to free GPU memory (/free).`n"))
            Start-Sleep -Seconds 2
        } catch { }
    }

    $argList = @($plan.args | ForEach-Object { Resolve-PlanArg $Job $_ })
    [void](Send-JobLog $Job.id ("[Worker] " + (ConvertTo-WinArg $exe) + ' ' + (($argList | ForEach-Object { ConvertTo-WinArg $_ }) -join ' ') + "`n"))
    $script:Saved = New-Object Collections.Generic.List[string]
    $script:Frame = $null
    $start = Get-Date
    $r = Invoke-JobProcess $exe $argList $Job.id {
        param($l)
        if ($l -match "Saved: '(.+)'") { $script:Saved.Add($Matches[1]) }
        if ($l -match '\| Fra:\s*(\d+)\s*\|') {
            if ($script:Frame -ne $Matches[1]) { $script:Frame = $Matches[1]; if ($script:Sync) { $script:Sync.job = (L 'blender: {0} · Bild {1}' 'blender: {0} · frame {1}') -f $Job.title, $script:Frame } }
        }
    }
    $files = @($script:Saved | ForEach-Object { Get-ProjectRel $Job.project $_ } | Where-Object { $_ })
    $result = @{ files = $files; outputDir = [string]$plan.outputDir; seconds = [int]((Get-Date) - $start).TotalSeconds; exitCode = $r.exit; blenderVersion = $script:BlenderVersion }
    if ($r.canceled) { Complete-Job $Job.id 'abgebrochen' (L 'Abgebrochen.' 'Canceled.') $result $null; return }
    if ($r.exit -ne 0 -or $files.Count -eq 0) {
        $err = @($r.tail | Where-Object { $_ -match '(?i)error|traceback|exception|cannot|failed' } | Select-Object -Last 3) -join ' | '
        if (-not $err) { $err = (L 'Blender endete mit Code {0} und hat keine Bilder gespeichert.' 'Blender exited with code {0} and saved no images.') -f $r.exit }
        Complete-Job $Job.id 'fehler' $err $result $null
        return
    }
    Complete-Job $Job.id 'fertig' $null $result ((L "[Worker] {0} Bild(er) gespeichert in {1}.`n" "[Worker] {0} image(s) saved to {1}.`n") -f $files.Count, $plan.outputDir)
}

# ---------- Videoschnitt ----------
# Zweite Prüfung neben dem Server: nur Aufrufe, wie sie der Schnittplan ergibt. Liefert Fehlertext oder $null.
# Dateien kommen ausschließlich als Projektpfad ({ path }), Filter nur aus der Liste (keine, die Dateien öffnen).
function Test-VideoArgs($Step) {
    $bad = L 'Unerlaubter ffmpeg-Aufruf: {0}' 'ffmpeg call not allowed: {0}'
    $flags = @('-hide_banner', '-nostdin', '-y')
    $values = @{
        '-v' = '^error$'; '-threads' = '^\d{1,2}$'; '-f' = '^(image2|mov)$'; '-pattern_type' = '^none$'; '-loop' = '^1$'
        '-framerate' = '^[\d.]+$'; '-start_number' = '^\d+$'; '-t' = '^[\d.]+$'; '-map' = '^(\[v\]|0:v:0|0:a:0\?)$'
        '-frames:v' = '^\d+$'; '-c:v' = '^libx264$'; '-preset' = '^[a-z]+$'; '-crf' = '^\d{1,2}$'; '-maxrate' = '^\d+k$'
        '-bufsize' = '^\d+k$'; '-c:a' = '^aac$'; '-b:a' = '^\d+k$'; '-movflags' = '^\+faststart$'
    }
    $filters = @('scale', 'crop', 'zoompan', 'fps', 'tpad', 'trim', 'eq', 'setsar', 'format', 'fade', 'overlay', 'color', 'setpts')
    $a = @($Step.args)
    for ($i = 0; $i -lt $a.Count - 1; $i++) {
        $opt = $a[$i]
        if ($opt -isnot [string]) { return $bad -f (L 'Datei an falscher Stelle' 'file in the wrong place') }
        if ($flags -ccontains $opt) { continue }
        $i++
        $val = $a[$i]
        if ($opt -ceq '-i') {
            if ($i -ge $a.Count - 1 -or $val -is [string] -or [string]$val.path -notmatch '\.(png|jpe?g|mp4)$') { return $bad -f '-i' }
        } elseif ($opt -ceq '-vf' -or $opt -ceq '-filter_complex') {
            if ($val -isnot [string] -or $val -match '[\\\r\n]') { return $bad -f $opt }
            foreach ($part in ($val -split '[;,]')) {
                $name = (($part -replace '^(\[[a-z0-9:]+\])+', '') -replace '(\[[a-z0-9]+\])+$', '') -replace '=.*$', ''
                if ($filters -cnotcontains $name) { return $bad -f $name }
            }
        } else {
            $re = $null
            foreach ($key in $values.Keys) { if ($key -ceq $opt) { $re = $values[$key] } }
            if (-not $re -or $val -isnot [string] -or $val -cnotmatch $re) { return $bad -f "$opt $val" }
        }
    }
    $out = $a[$a.Count - 1]
    if ($a.Count -lt 2 -or $out -is [string] -or [string]$out.path -notmatch '\.mp4$' -or [string]$out.path -cne [string]$Step.output) { return $bad -f (L 'Ausgabe' 'output') }
    return $null
}

function Invoke-VideoJob($Job) {
    $exe = [string]$script:Config.ffmpegPath
    if (-not (Get-FfmpegVersion)) { Complete-Job $Job.id 'fehler' (L 'ffmpeg.exe ist im Worker nicht eingerichtet (mit -Install den Pfad setzen).' 'ffmpeg.exe is not set up in the worker (set the path with -Install).') $null $null; return }
    $steps = @(); if ($Job.video) { $steps = @($Job.video.steps) }
    if (-not $steps.Count) { Complete-Job $Job.id 'fehler' (L 'Der Server hat keinen Ablaufplan mitgeschickt (AgentDeck aktualisieren?).' 'The server sent no execution plan (update AgentDeck?).') $null $null; return }
    foreach ($s in $steps) {
        $problem = Test-VideoArgs $s
        if ($problem) { Complete-Job $Job.id 'fehler' $problem $null $null; return }
    }
    $parallel = [int]$script:Config.ffmpegParallel
    if ($parallel -lt 1) { $parallel = [Math]::Max(1, [Math]::Min(8, [int][Math]::Floor([Environment]::ProcessorCount / 2))) }
    $start = Get-Date
    $files = New-Object Collections.Generic.List[string]
    $script:VideoLog = New-Object Text.StringBuilder
    [void]$script:VideoLog.AppendLine(((L '[Worker] Videoschnitt: {0} Schritt(e), bis zu {1} gleichzeitig.' '[Worker] Video editing: {0} step(s), up to {1} at a time.') -f $steps.Count, $parallel))
    $failed = $null; $canceled = $false
    $lastSend = [DateTime]::MinValue; $lastBeat = [DateTime]::UtcNow
    $running = New-Object Collections.ArrayList
    try {
        foreach ($stage in @($steps | ForEach-Object { [int]$_.stage } | Sort-Object -Unique)) {
            $queue = New-Object Collections.Queue
            foreach ($s in $steps) { if ([int]$s.stage -eq $stage) { $queue.Enqueue($s) } }
            while (($queue.Count -or $running.Count) -and -not $failed -and -not $canceled) {
                while ($queue.Count -and $running.Count -lt $parallel) {
                    $s = $queue.Dequeue()
                    $target = Resolve-ProjectFile $Job.project ([string]$s.output)
                    New-Item -ItemType Directory -Force -Path ([IO.Path]::GetDirectoryName($target)) | Out-Null
                    # erst neben das Ziel schreiben: ein abgebrochener Schritt lässt kein halbes Video zurück
                    $temp = $target.Substring(0, $target.Length - 4) + ".teil-$($Job.id).mp4"
                    $argList = @($s.args | Select-Object -First (@($s.args).Count - 1) | ForEach-Object { Resolve-PlanArg $Job $_ }) + $temp
                    $psi = New-Object Diagnostics.ProcessStartInfo
                    $psi.FileName = $exe
                    $psi.Arguments = (($argList | ForEach-Object { ConvertTo-WinArg $_ }) -join ' ')
                    $psi.UseShellExecute = $false
                    $psi.CreateNoWindow = $true
                    $psi.RedirectStandardError = $true
                    $psi.StandardErrorEncoding = [Text.Encoding]::UTF8
                    $p = [Diagnostics.Process]::Start($psi)
                    # Der PC soll nebenher benutzbar bleiben
                    try { $p.PriorityClass = 'BelowNormal' } catch { }
                    [void]$running.Add(@{ process = $p; err = $p.StandardError.ReadToEndAsync(); step = $s; target = $target; temp = $temp; since = Get-Date })
                }
                foreach ($r in @($running | Where-Object { $_.process.HasExited })) {
                    $r.process.WaitForExit()
                    $running.Remove($r)
                    $text = ([string]$r.err.Result).Trim()
                    if ($text.Length -gt 2000) { $text = $text.Substring($text.Length - 2000) }
                    if ($r.process.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $r.temp -PathType Leaf)) {
                        Remove-Item -LiteralPath $r.temp -Force -ErrorAction SilentlyContinue
                        if (-not $failed) { $failed = (L 'ffmpeg endete bei {0} mit Code {1}: {2}' 'ffmpeg exited at {0} with code {1}: {2}') -f $r.step.output, $r.process.ExitCode, $text }
                        continue
                    }
                    Move-Item -LiteralPath $r.temp -Destination $r.target -Force
                    $files.Add([string]$r.step.output)
                    [void]$script:VideoLog.AppendLine(('[{0}/{1}] {2} ({3} s)' -f $files.Count, $steps.Count, $r.step.output, [int]((Get-Date) - $r.since).TotalSeconds))
                    if ($text) { [void]$script:VideoLog.AppendLine($text) }
                    if ($script:Sync) { $script:Sync.job = (L 'Videoschnitt: {0} · {1}/{2}' 'video editing: {0} · {1}/{2}') -f $Job.title, $files.Count, $steps.Count }
                }
                $now = [DateTime]::UtcNow
                if (($now - $lastSend).TotalSeconds -ge 2 -and $script:VideoLog.Length) {
                    $resp = Send-JobLog $Job.id $script:VideoLog.ToString()
                    [void]$script:VideoLog.Clear(); $lastSend = $now
                    if ($resp -and $resp.cancel) { $canceled = $true }
                }
                if (($now - $lastBeat).TotalSeconds -ge $script:Poll) {
                    if (Test-JobCancel $Job.id) { $canceled = $true }
                    $lastBeat = $now
                }
                Start-Sleep -Milliseconds 150
            }
            if ($failed -or $canceled) { break }
        }
    } finally {
        # Fehler, Abbruch oder Ausnahme: übrige ffmpeg beenden und angefangene Dateien entfernen
        foreach ($r in @($running)) {
            try { if (-not $r.process.HasExited) { $r.process.Kill() }; [void]$r.process.WaitForExit(5000) } catch { }
            Remove-Item -LiteralPath $r.temp -Force -ErrorAction SilentlyContinue
        }
    }
    $secs = [int]((Get-Date) - $start).TotalSeconds
    $result = @{ files = @($files); outputDir = [string]$Job.video.outputDir; seconds = $secs; ffmpegVersion = $script:FfmpegVersion }
    if ($canceled) { Complete-Job $Job.id 'abgebrochen' (L 'Abgebrochen.' 'Canceled.') $result $script:VideoLog.ToString(); return }
    if ($failed) { Complete-Job $Job.id 'fehler' $failed $result $script:VideoLog.ToString(); return }
    [void]$script:VideoLog.AppendLine(((L '[Worker] {0} Video(s) in {1} s gerechnet.' '[Worker] {0} video(s) computed in {1} s.') -f $files.Count, $secs))
    Complete-Job $Job.id 'fertig' $null $result $script:VideoLog.ToString()
}

# ---------- ComfyUI ----------
function Invoke-ComfyJob($Job) {
    $plan = $Job.comfy
    if (-not $plan) { Complete-Job $Job.id 'fehler' (L 'Der Server hat keinen Ablaufplan mitgeschickt (AgentDeck aktualisieren?).' 'The server sent no execution plan (update AgentDeck?).') $null $null; return }
    if (-not $script:Config.comfyUrl) { Complete-Job $Job.id 'fehler' (L 'ComfyUI ist im Worker nicht eingerichtet.' 'ComfyUI is not set up in the worker.') $null $null; return }
    $script:LastComfy = Get-ComfyStatus
    if ($script:LastComfy.reachable -ne $true) {
        if (-not (Get-ComfyAutostartEnabled)) { Complete-Job $Job.id 'fehler' ((L 'ComfyUI nicht erreichbar: {0}' 'ComfyUI not reachable: {0}') -f $script:LastComfy.info) $null $null; return }
        try { [void](Start-ComfyServer $Job.id) } catch {
            $m = $_.Exception.Message
            if ($_.Exception.Data['agentdeckCanceled'] -or $m -like 'Abgebrochen*') { Complete-Job $Job.id 'abgebrochen' $m $null $null } else { Complete-Job $Job.id 'fehler' ((L 'ComfyUI ließ sich nicht starten: {0}' 'ComfyUI could not be started: {0}') -f $m) $null $null }
            return
        }
    }
    $script:ComfyLastUse = Get-Date

    $start = Get-Date
    $prompt = [string]$plan.prompt
    # Eingabebilder hochladen und Platzhalter ersetzen
    $i = 0
    foreach ($rel in @($plan.images)) {
        $file = Resolve-ProjectFile $Job.project ([string]$rel)
        $safe = ([IO.Path]::GetFileName($file)) -replace '[^A-Za-z0-9._-]', '_'
        $name = Send-ComfyUpload $file ("agentdeck_$($Job.id)_$($i)_$safe")
        $prompt = $prompt.Replace("@@AGENTDECK_IMAGE_$($i)@@", $name)
        [void](Send-JobLog $Job.id ((L "[Worker] Eingabebild {0} hochgeladen als {1}`n" "[Worker] Input image {0} uploaded as {1}`n") -f $rel, $name))
        $i++
    }
    $resp = ConvertFrom-JsonLoose (Invoke-Comfy 'POST' '/prompt' ('{"prompt":' + $prompt + ',"client_id":"agentdeck-worker"}'))
    $pid2 = [string]$resp['prompt_id']
    if (-not $pid2) { Complete-Job $Job.id 'fehler' (L 'ComfyUI hat den Workflow nicht angenommen.' 'ComfyUI did not accept the workflow.') $null $null; return }
    [void](Send-JobLog $Job.id ((L "[Worker] An ComfyUI übergeben (prompt_id {0}).`n" "[Worker] Handed to ComfyUI (prompt_id {0}).`n") -f $pid2))
    if ($script:Sync) { $script:Sync.job = "comfy: $($Job.title)" }

    # Auf das Ergebnis warten: /history/<id>; Abbruch per /interrupt und /queue delete
    $entry = $null; $lastBeat = [DateTime]::UtcNow; $lastNote = [DateTime]::UtcNow
    while ($true) {
        Start-Sleep -Seconds 1
        try {
            $h = ConvertFrom-JsonLoose (Invoke-Comfy 'GET' ("/history/" + $pid2) $null)
            if ($h -and $h.ContainsKey($pid2)) {
                $st = $h[$pid2]['status']
                if ($st -and ($st['completed'] -or [string]$st['status_str'] -eq 'error')) { $entry = $h[$pid2]; break }
            }
        } catch { }
        $now = [DateTime]::UtcNow
        if (($now - $lastBeat).TotalSeconds -ge $script:Poll) {
            $lastBeat = $now
            if (Test-JobCancel $Job.id) {
                try { [void](Invoke-Comfy 'POST' '/interrupt' ('{"prompt_id":"' + $pid2 + '"}')) } catch { }
                try { [void](Invoke-Comfy 'POST' '/queue' ('{"delete":["' + $pid2 + '"]}')) } catch { }
                Complete-Job $Job.id 'abgebrochen' (L 'Abgebrochen (ComfyUI unterbrochen).' 'Canceled (ComfyUI interrupted).') $null (L "[Worker] /interrupt und aus der Warteschlange entfernt.`n" "[Worker] /interrupt sent and removed from the queue.`n")
                return
            }
        }
        if (($now - $lastNote).TotalSeconds -ge 15) {
            $lastNote = $now
            [void](Send-JobLog $Job.id ((L "[Worker] läuft seit {0} s`n" "[Worker] running for {0} s`n") -f [int]((Get-Date) - $start).TotalSeconds))
        }
    }

    $st = $entry['status']
    if ([string]$st['status_str'] -eq 'error') {
        $msg = (L 'ComfyUI meldet einen Fehler.' 'ComfyUI reports an error.')
        foreach ($m in @($st['messages'])) {
            if ($m[0] -eq 'execution_error') { $e = $m[1]; $msg = (L 'ComfyUI: {0} (Knoten {1}, {2})' 'ComfyUI: {0} (node {1}, {2})') -f $e['exception_message'], $e['node_id'], $e['node_type'] }
        }
        Complete-Job $Job.id 'fehler' $msg $null $null
        return
    }

    # Ergebnisse über /view in den Projektordner holen, Workflow und Überschreibungen daneben
    $outDir = Resolve-ProjectFile $Job.project ([string]$plan.outputDir)
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
    $files = New-Object Collections.Generic.List[string]
    foreach ($nodeOut in $entry['outputs'].Values) {
        foreach ($listName in @($nodeOut.Keys)) {
            foreach ($item in @($nodeOut[$listName])) {
                if (-not ($item -is [Collections.IDictionary]) -or -not $item['filename']) { continue }
                if ([string]$item['type'] -ne 'output') { continue }
                $fn = [string]$item['filename']
                $target = Join-Path $outDir (($fn) -replace '[\\/:*?"<>|]', '_')
                $n = 1
                while (Test-Path -LiteralPath $target) { $target = Join-Path $outDir ("{0}_{1}{2}" -f [IO.Path]::GetFileNameWithoutExtension($fn), $n, [IO.Path]::GetExtension($fn)); $n++ }
                $q = 'filename=' + [Uri]::EscapeDataString($fn) + '&subfolder=' + [Uri]::EscapeDataString([string]$item['subfolder']) + '&type=output'
                Invoke-WebRequest -UseBasicParsing -Uri ($script:ComfyBase + '/view?' + $q) -OutFile $target -TimeoutSec 120
                $rel = Get-ProjectRel $Job.project $target
                if ($rel) { $files.Add($rel) }
            }
        }
    }
    $utf8 = New-Object Text.UTF8Encoding($false)
    [IO.File]::WriteAllText((Join-Path $outDir 'workflow.json'), $prompt, $utf8)
    [IO.File]::WriteAllText((Join-Path $outDir 'ueberschreibungen.json'), ($plan.overrides | ConvertTo-Json -Depth 5), $utf8)
    $result = @{ files = @($files); outputDir = [string]$plan.outputDir; seconds = [int]((Get-Date) - $start).TotalSeconds; promptId = $pid2 }
    if ($files.Count -eq 0) { Complete-Job $Job.id 'fehler' (L 'ComfyUI hat keine Ausgabe gespeichert (fehlt ein „Save Image“-Knoten?).' 'ComfyUI saved no output (is a "Save Image" node missing?).') $result $null; return }
    $script:ComfyLastUse = Get-Date
    Complete-Job $Job.id 'fertig' $null $result ((L "[Worker] {0} Datei(en) gespeichert in {1}.`n" "[Worker] {0} file(s) saved to {1}.`n") -f $files.Count, $plan.outputDir)
}

# Welche Auftragsarten dieser Worker gerade annehmen kann
function Get-WorkerKinds {
    $k = @('ping')
    $exe = [string]$script:Config.blenderPath
    if ($exe -and (Test-Path -LiteralPath $exe -PathType Leaf)) { $k += 'blender' }
    if (Get-FfmpegVersion) { $k += 'video' }
    if ($script:LastComfy.reachable -eq $true -or $script:LastComfy.autostart -eq $true) { $k += 'comfy' }
    return , $k
}

# ---------- Worker-Schleife (Konsole und Fenster) ----------
# $Sync: gemeinsamer Zustand mit dem Fenster (nur im Fenster-Modus), sonst $null
function Invoke-WorkerLoop($Sync) {
    $script:Sync = $Sync
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]'Tls13'
    } catch {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    }
    try {
        $script:Config = Read-WorkerConfig
        $script:Token = Read-WorkerToken
    } catch {
        Write-WorkerLog ((L 'Fehler: ' 'Error: ') + $_.Exception.Message)
        if ($Sync) { $Sync.state = 'fehler'; $Sync.lastError = $_.Exception.Message; return }
        exit 1
    }
    $poll = [int]$script:Config.pollSeconds
    if ($poll -lt 3) { $poll = 10 }
    $script:Poll = $poll
    if ($Sync) { $Sync.url = [string]$script:Config.url; $Sync.drive = [string]$script:Config.projectsDrive }
    Write-WorkerLog ((L 'AgentDeck-Worker {0} startet ({1}, Laufwerk {2})' 'AgentDeck worker {0} starting ({1}, drive {2})') -f $WorkerVersion, $script:Config.url, $script:Config.projectsDrive)
    if ($script:Elevated -and -not (Test-Path -LiteralPath ($script:Config.projectsDrive + '\'))) {
        Write-WorkerLog ((L 'Achtung: Der Worker läuft als Administrator und sieht das Netzlaufwerk {0} deshalb nicht. Worker beenden und ohne Adminrechte starten (Startmenü „AgentDeck-Worker“ oder neu anmelden).' 'Warning: the worker runs as administrator and therefore cannot see the network drive {0}. Exit the worker and start it without admin rights (Start menu “AgentDeck-Worker” or sign in again).') -f $script:Config.projectsDrive)
    }
    Restore-OwnComfy
    while ($true) {
        if ($Sync -and $Sync.stop) { break }
        try {
            $hb = Send-Heartbeat
            if ($hb.pollSeconds -ge 3) { $poll = [int]$hb.pollSeconds; $script:Poll = $poll }
            if ($hb.power -and -not $NoClaim) { Invoke-PowerCommand $hb.power }
            # Modellliste von ComfyUI melden, wenn AgentDeck sie anfordert (beim Start, stündlich, auf Wunsch)
            if ($hb.models -and -not $NoClaim) { try { Send-ComfyModels } catch { Write-WorkerLog ((L 'Modellliste: ' 'Model list: ') + $_.Exception.Message) } }
            if ($Sync) {
                $Sync.connected = $true
                $Sync.lastContact = Get-Date
                $Sync.lastError = $null
                $Sync.blender = $script:BlenderVersion
                $Sync.ffmpeg = $script:FfmpegVersion
                $Sync.comfyReachable = $script:LastComfy.reachable
                $Sync.comfyInfo = [string]$script:LastComfy.info
                $Sync.comfyAuto = [bool]$script:LastComfy.autostart
                $Sync.driveOk = Test-Path -LiteralPath ($script:Config.projectsDrive + '\')
                $Sync.state = if ($Sync.paused) { 'pausiert' } else { 'verbunden' }
            }
            if (-not $NoClaim -and -not ($Sync -and $Sync.paused)) {
                $r = Invoke-Deck '/api/worker/claim' @{ kinds = (Get-WorkerKinds) }
                if ($r.job) {
                    if ($Sync) { $Sync.job = "$($r.job.kind): $($r.job.title)"; $Sync.state = 'arbeitet' }
                    Invoke-Job $r.job
                    if ($Sync) { $Sync.job = $null; $Sync.jobsDone = $Sync.jobsDone + 1; $Sync.state = 'verbunden' }
                }
            }
            if ($Once) { Write-WorkerLog (L 'Verbindung in Ordnung.' 'Connection OK.') }
            Test-ComfyIdle
        } catch {
            Write-WorkerLog ((L 'Fehler: ' 'Error: ') + $_.Exception.Message)
            if ($Sync) { $Sync.connected = $false; $Sync.lastError = $_.Exception.Message; $Sync.state = 'getrennt' }
            if ($Once) { exit 1 }
        }
        if ($Once) { break }
        # in Sekundenschritten warten, damit Beenden und „Jetzt prüfen“ sofort greifen
        for ($i = 0; $i -lt $poll; $i++) {
            if ($Sync -and ($Sync.stop -or $Sync.pollNow)) { break }
            Start-Sleep -Seconds 1
        }
        if ($Sync) { $Sync.pollNow = $false }
    }
    # Beim Beenden des Workers auch das selbst gestartete ComfyUI beenden
    if (Test-OwnComfy) { Stop-ComfyServer (L 'Worker beendet' 'worker stopped') }
}

# ---------- Fenster mit Symbol im Infobereich ----------
function Start-WorkerGui([switch]$Minimized) {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    # eigenes Konsolenfenster ausblenden (z. B. beim Start über die Verknüpfung)
    Add-Type -Namespace AgentDeck -Name Win -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
[DllImport("kernel32.dll")] public static extern uint GetConsoleProcessList(uint[] list, uint count);
'@
    $console = [AgentDeck.Win]::GetConsoleWindow()
    $owners = [AgentDeck.Win]::GetConsoleProcessList((New-Object 'uint32[]' 8), 8)
    if ($console -ne [IntPtr]::Zero -and $owners -le 1) { [AgentDeck.Win]::ShowWindow($console, 0) | Out-Null }
    [Windows.Forms.Application]::EnableVisualStyles()

    $sync = [hashtable]::Synchronized(@{
        state = 'startet'; url = ''; drive = ''; connected = $false; lastContact = $null; lastError = $null
        blender = $null; ffmpeg = $null; comfyReachable = $null; comfyInfo = ''; driveOk = $null; job = $null; jobsDone = 0
        paused = $false; stop = $false; pollNow = $false
        log = [Collections.ArrayList]::Synchronized((New-Object Collections.ArrayList))
    })

    # Worker in einem eigenen Runspace, damit das Fenster nie hängt
    $rs = [RunspaceFactory]::CreateRunspace()
    $rs.Open()
    $ps = [PowerShell]::Create()
    $ps.Runspace = $rs
    [void]$ps.AddScript({
        # Parameter nicht $Sync nennen: das Laden des Skripts setzt $script:Sync zurück
        # Sprache ausdrücklich mitgeben, damit Meldungen im Hintergrund dieselbe Sprache haben wie das Fenster
        param($Path, $Dir, $SharedState, $UiLang)
        . $Path -LoadOnly -ConfigDir $Dir -Lang $UiLang
        Invoke-WorkerLoop $SharedState
    }).AddArgument($PSCommandPath).AddArgument($ConfigDir).AddArgument($sync).AddArgument($script:Lang)
    $handle = $ps.BeginInvoke()

    # Symbole: AgentDeck-Symbol mit farbigem Zustandspunkt unten rechts (32 px, Windows verkleinert bei Bedarf)
    $makeIcon = {
        param([Drawing.Color]$Color)
        $bmp = New-AgentDeckBitmap 32 $Color
        [Drawing.Icon]::FromHandle($bmp.GetHicon())
    }
    $icons = @{
        verbunden = & $makeIcon ([Drawing.Color]::FromArgb(46, 160, 67))
        arbeitet  = & $makeIcon ([Drawing.Color]::FromArgb(56, 132, 244))
        pausiert  = & $makeIcon ([Drawing.Color]::FromArgb(230, 160, 20))
        getrennt  = & $makeIcon ([Drawing.Color]::FromArgb(210, 60, 50))
        fehler    = & $makeIcon ([Drawing.Color]::FromArgb(210, 60, 50))
        startet   = & $makeIcon ([Drawing.Color]::FromArgb(140, 140, 140))
    }
    # Schlüssel sind interne Zustände (nicht übersetzen), Werte die Anzeige
    $stateText = @{
        verbunden = (L 'Verbunden' 'Connected')
        arbeitet  = (L 'Arbeitet an einem Auftrag' 'Working on a job')
        pausiert  = (L 'Pausiert (holt keine Aufträge)' 'Paused (not taking jobs)')
        getrennt  = (L 'Keine Verbindung' 'Not connected')
        fehler    = (L 'Fehler' 'Error')
        startet   = (L 'Startet …' 'Starting …')
    }

    # ---- Fenster ----
    $form = New-Object Windows.Forms.Form
    $form.Text = 'AgentDeck-Worker'
    $form.Icon = $icons.startet
    $form.ClientSize = New-Object Drawing.Size 560, 470
    $form.MinimumSize = New-Object Drawing.Size 480, 400
    $form.StartPosition = 'CenterScreen'
    $form.Font = New-Object Drawing.Font 'Segoe UI', 9.5

    $head = New-Object Windows.Forms.Label
    $head.Font = New-Object Drawing.Font 'Segoe UI Semibold', 13
    $head.AutoSize = $false
    $head.Height = 34
    $head.Dock = 'Top'
    $head.Padding = New-Object Windows.Forms.Padding 10, 6, 0, 0

    $grid = New-Object Windows.Forms.TableLayoutPanel
    $grid.Dock = 'Top'
    $grid.AutoSize = $true
    $grid.ColumnCount = 2
    $grid.Padding = New-Object Windows.Forms.Padding 10, 4, 10, 4
    # erste Spalte passt sich der längsten Beschriftung an (Englisch/Deutsch), mindestens 140 px
    [void]$grid.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle 'AutoSize'))
    [void]$grid.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle 'Percent', 100))
    $rows = [ordered]@{}
    # Schlüssel bleiben intern (deutsch), angezeigt wird die Beschriftung in der gewählten Sprache
    $rowLabels = [ordered]@{
        'AgentDeck'       = 'AgentDeck'
        'Letzter Kontakt' = (L 'Letzter Kontakt' 'Last contact')
        'Blender'         = 'Blender'
        'ComfyUI'         = 'ComfyUI'
        'ffmpeg'          = 'ffmpeg'
        'Projektlaufwerk' = (L 'Projektlaufwerk' 'Projects drive')
        'Auftrag'         = (L 'Auftrag' 'Job')
        'Erledigt'        = (L 'Erledigt' 'Completed')
        'Letzter Fehler'  = (L 'Letzter Fehler' 'Last error')
    }
    foreach ($name in $rowLabels.Keys) {
        $k = New-Object Windows.Forms.Label
        $k.Text = $rowLabels[$name]
        $k.MinimumSize = New-Object Drawing.Size 140, 0
        $k.AutoSize = $true
        $k.ForeColor = [Drawing.Color]::DimGray
        $k.Margin = New-Object Windows.Forms.Padding 0, 3, 0, 3
        $v = New-Object Windows.Forms.Label
        $v.AutoSize = $true
        $v.MaximumSize = New-Object Drawing.Size 380, 0
        $v.Margin = New-Object Windows.Forms.Padding 0, 3, 0, 3
        $grid.Controls.Add($k)
        $grid.Controls.Add($v)
        $rows[$name] = $v
    }

    $buttons = New-Object Windows.Forms.FlowLayoutPanel
    $buttons.Dock = 'Bottom'
    $buttons.Height = 42
    $buttons.Padding = New-Object Windows.Forms.Padding 8, 6, 8, 4
    $newButton = {
        param([string]$Text, [scriptblock]$OnClick)
        $b = New-Object Windows.Forms.Button
        $b.Text = $Text
        $b.AutoSize = $true
        $b.Add_Click($OnClick)
        [void]$buttons.Controls.Add($b)
        $b
    }

    $logBox = New-Object Windows.Forms.TextBox
    $logBox.Multiline = $true
    $logBox.ReadOnly = $true
    $logBox.ScrollBars = 'Vertical'
    $logBox.Dock = 'Fill'
    $logBox.Font = New-Object Drawing.Font 'Consolas', 9
    $logBox.BackColor = [Drawing.Color]::White

    $form.Controls.Add($logBox)
    $form.Controls.Add($buttons)
    $form.Controls.Add($grid)
    $form.Controls.Add($head)

    # ---- Aktionen ----
    $script:Quitting = $false
    $showForm = {
        $form.Show()
        if ($form.WindowState -eq 'Minimized') { $form.WindowState = 'Normal' }
        $form.Activate()
    }
    $togglePause = { $sync.paused = -not $sync.paused; $sync.pollNow = $true }
    $openDeck = { if ($sync.url) { Start-Process $sync.url } }
    $openLogDir = { if (Test-Path $ConfigDir) { Start-Process explorer.exe $ConfigDir } }
    $quit = {
        $script:Quitting = $true
        $sync.stop = $true
        $form.Close()
        [Windows.Forms.Application]::ExitThread()
    }

    $txtPause = L 'Pausieren' 'Pause'
    $txtResume = L 'Fortsetzen' 'Resume'
    $pauseBtn = & $newButton $txtPause $togglePause
    [void](& $newButton (L 'Jetzt prüfen' 'Check now') { $sync.pollNow = $true })
    [void](& $newButton (L 'AgentDeck öffnen' 'Open AgentDeck') $openDeck)
    [void](& $newButton (L 'Log-Ordner' 'Log folder') $openLogDir)
    [void](& $newButton (L 'Beenden' 'Quit') $quit)

    # ---- Symbol im Infobereich ----
    $tray = New-Object Windows.Forms.NotifyIcon
    $tray.Icon = $icons.startet
    $tray.Text = 'AgentDeck-Worker'
    $tray.Visible = $true
    $menu = New-Object Windows.Forms.ContextMenuStrip
    $miOpen = $menu.Items.Add((L 'Öffnen' 'Open'))
    $miOpen.Font = New-Object Drawing.Font $miOpen.Font, ([Drawing.FontStyle]::Bold)
    $miOpen.Add_Click($showForm)
    $miPause = $menu.Items.Add($txtPause)
    $miPause.Add_Click($togglePause)
    [void]$menu.Items.Add((L 'AgentDeck öffnen' 'Open AgentDeck')).Add_Click($openDeck)
    [void]$menu.Items.Add((L 'Log-Ordner öffnen' 'Open log folder')).Add_Click($openLogDir)
    [void]$menu.Items.Add('-')
    [void]$menu.Items.Add((L 'Beenden' 'Quit')).Add_Click($quit)
    $tray.ContextMenuStrip = $menu
    $tray.Add_MouseDoubleClick($showForm)

    # Schließen (X) blendet nur aus; Beenden über Knopf oder Menü
    $script:HintShown = $false
    $form.Add_FormClosing({
        param($s, $e)
        if (-not $script:Quitting -and $e.CloseReason -eq 'UserClosing') {
            $e.Cancel = $true
            $form.Hide()
            if (-not $script:HintShown) {
                $tray.ShowBalloonTip(4000, 'AgentDeck-Worker', (L 'Läuft im Hintergrund weiter. Doppelklick auf das Symbol öffnet das Fenster wieder.' 'Keeps running in the background. Double-click the icon to open the window again.'), 'Info')
                $script:HintShown = $true
            }
        }
    })

    # zweiter Start (z. B. über die Verknüpfung) holt das Fenster nach vorn
    $showEvent = New-Object Threading.EventWaitHandle($false, 'AutoReset', "Local\AgentDeck-Worker-Show-$InstanceKey")

    # ---- Anzeige aktualisieren ----
    $fmtTime = { param($t) if ($t) { $s = [int]((Get-Date) - $t).TotalSeconds; if ($s -lt 60) { (L 'vor {0} s' '{0} s ago') -f $s } else { (L 'vor {0} min ({1})' '{0} min ago ({1})') -f [int]($s / 60), $t.ToString('HH:mm:ss') } } else { '–' } }
    $timer = New-Object Windows.Forms.Timer
    $timer.Interval = 1000
    $timer.Add_Tick({
      try {
        if ($showEvent.WaitOne(0)) { & $showForm }
        $st = [string]$sync.state
        if (-not $icons.ContainsKey($st)) { $st = 'startet' }
        $head.Text = $stateText[$st]
        $head.ForeColor = switch ($st) { 'verbunden' { [Drawing.Color]::FromArgb(30, 130, 50) } 'arbeitet' { [Drawing.Color]::FromArgb(40, 100, 200) } 'pausiert' { [Drawing.Color]::FromArgb(190, 120, 0) } 'startet' { [Drawing.Color]::DimGray } default { [Drawing.Color]::FromArgb(190, 40, 30) } }
        $form.Icon = $icons[$st]
        $tray.Icon = $icons[$st]
        $tip = "AgentDeck-Worker: $($stateText[$st])"
        $tray.Text = if ($tip.Length -gt 63) { $tip.Substring(0, 63) } else { $tip }
        $rows['AgentDeck'].Text = if ($sync.url) { $sync.url } else { '–' }
        $rows['Letzter Kontakt'].Text = & $fmtTime $sync.lastContact
        $rows['Blender'].Text = if ($sync.blender) { $sync.blender } else { (L 'nicht gefunden / nicht eingerichtet' 'not found / not set up') }
        $rows['ComfyUI'].Text = if ($sync.comfyReachable -eq $true) { (L 'erreichbar · {0}' 'reachable · {0}') -f $sync.comfyInfo } elseif ($sync.comfyReachable -eq $false -and $sync.comfyAuto) { (L 'aus · startet bei Bedarf' 'off · starts on demand') } elseif ($sync.comfyReachable -eq $false) { (L 'nicht erreichbar (ComfyUI gestartet?)' 'not reachable (is ComfyUI running?)') } else { [string]$sync.comfyInfo }
        $rows['ffmpeg'].Text = if ($sync.ffmpeg) { $sync.ffmpeg } else { (L 'nicht eingerichtet (kein Videoschnitt)' 'not set up (no video editing)') }
        $rows['Projektlaufwerk'].Text = if (-not $sync.drive) { '–' } elseif ($sync.driveOk) { (L '{0} verbunden' '{0} connected') -f $sync.drive } elseif ($script:Elevated) { (L '{0} nicht sichtbar: Worker läuft als Administrator (ohne Adminrechte starten)' '{0} not visible: worker runs as administrator (start it without admin rights)') -f $sync.drive } else { (L '{0} NICHT verbunden' '{0} NOT connected') -f $sync.drive }
        $rows['Auftrag'].Text = if ($sync.job) { $sync.job } else { (L 'keiner' 'none') }
        $rows['Erledigt'].Text = (L '{0} Auftrag/Aufträge seit dem Start' '{0} job(s) since start') -f $sync.jobsDone
        $rows['Letzter Fehler'].Text = if ($sync.lastError) { $sync.lastError } else { '–' }
        $pauseBtn.Text = if ($sync.paused) { $txtResume } else { $txtPause }
        $miPause.Text = $pauseBtn.Text
        # neue Log-Zeilen anhängen (höchstens 300 im Fenster)
        while ($sync.log.Count -gt 0) {
            $line = $sync.log[0]
            $sync.log.RemoveAt(0)
            $logBox.AppendText($line + [Environment]::NewLine)
        }
        if ($logBox.Lines.Count -gt 300) { $logBox.Lines = $logBox.Lines[-300..-1]; $logBox.SelectionStart = $logBox.TextLength; $logBox.ScrollToCaret() }
        # Worker-Runspace beendet (z. B. Konfigurationsfehler): Zustand stehen lassen
        if ($handle.IsCompleted -and $sync.state -notin 'fehler') { $sync.state = 'fehler'; if (-not $sync.lastError) { $sync.lastError = (L 'Worker wurde beendet.' 'Worker has stopped.') } }
      } catch {
        # Anzeigefehler nie den Worker stören lassen, aber festhalten
        try { Add-Content -Path (Join-Path $ConfigDir 'fenster-fehler.log') -Value ('{0} {1} (Zeile {2})' -f (Get-Date -Format 's'), $_.Exception.Message, $_.InvocationInfo.ScriptLineNumber) -Encoding UTF8 } catch { }
      }
    })
    $timer.Start()

    if (-not $Minimized) { $form.Show() }
    $form.Add_FormClosed({ [Windows.Forms.Application]::ExitThread() })
    [Windows.Forms.Application]::Run()

    # Aufräumen: Worker anhalten (höchstens 10 s warten), Symbol entfernen
    $timer.Stop()
    $sync.stop = $true
    $deadline = (Get-Date).AddSeconds(10)
    while (-not $handle.IsCompleted -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 200 }
    $tray.Visible = $false
    $tray.Dispose()
    $showEvent.Dispose()
}

# ---------- Start ----------
if ($LoadOnly) { return }   # nur Funktionen laden (Worker-Runspace im Fenster-Modus)
if ($Install -and $Uninstall) { throw (L '-Install und -Uninstall gehen nicht zusammen.' '-Install and -Uninstall cannot be combined.') }
# Ohne Schalter und ohne Einrichtung (z. B. Rechtsklick → „Mit PowerShell ausführen“ auf die heruntergeladene Datei):
# Einrichtung starten und das Konsolenfenster am Ende offen lassen
if (-not ($Install -or $Uninstall -or $Console -or $Once -or $NoClaim -or $Minimized) -and -not (Test-Path (Join-Path $ConfigDir 'config.json'))) {
    try { Install-Worker } catch { Write-Host ((L 'Fehler: ' 'Error: ') + $_.Exception.Message) -ForegroundColor Red }
    Read-Host (L 'Enter drücken zum Schließen' 'Press Enter to close') | Out-Null
    exit 0
}
if ($Install) { Install-Worker; exit 0 }
if ($Uninstall) { Uninstall-Worker; exit 0 }

# nur eine Instanz je Windows-Benutzer; ein zweiter Start holt das Fenster nach vorn
$mutex = New-Object Threading.Mutex($false, "Local\AgentDeck-Worker-$InstanceKey")
if (-not $mutex.WaitOne(0)) {
    try { ([Threading.EventWaitHandle]::OpenExisting("Local\AgentDeck-Worker-Show-$InstanceKey")).Set() | Out-Null } catch { }
    Write-Host (L 'Der AgentDeck-Worker läuft bereits.' 'The AgentDeck worker is already running.')
    exit 0
}

try {
    if ($Console -or $Once -or $NoClaim) { Invoke-WorkerLoop $null }
    else {
        Start-WorkerGui -Minimized:$Minimized
        # Fenster-Modus: Prozess sicher beenden, auch wenn der Hintergrund-Runspace noch in einer Anfrage hängt
        $mutex.ReleaseMutex(); $mutex.Dispose(); $mutex = $null
        [Environment]::Exit(0)
    }
} finally {
    if ($mutex) { $mutex.ReleaseMutex(); $mutex.Dispose() }
}
