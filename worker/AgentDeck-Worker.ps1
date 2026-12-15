<#
.SYNOPSIS
  AgentDeck GPU-Worker für den Windows-PC: Worker, Einrichtung und Entfernen in einer Datei
  (Pull-Prinzip, nur PowerShell-5.1-Bordmittel, keine Adminrechte).

.DESCRIPTION
  Ohne Schalter läuft der Worker mit einem kleinen Fenster (Verbindung, Blender, ComfyUI, Laufwerk,
  aktueller Auftrag, Log). Schließen blendet es aus; der Worker läuft weiter, sein Symbol sitzt im
  Infobereich der Taskleiste (unten rechts, Doppelklick öffnet, Rechtsklick: Pausieren, Beenden …).
  Er fragt AgentDeck regelmäßig nach freigegebenen GPU-Aufträgen,
  meldet einen Herzschlag (Blender-Version, ComfyUI erreichbar, aktueller Auftrag) und schickt
  Status, Log und Ergebnis zurück. Der PC öffnet dafür keinen Port; alle Verbindungen gehen von hier aus.

  -Install richtet den Worker ein (vorher wird alles angezeigt und bestätigt):
   1. Werte abfragen: AgentDeck-Adresse, Laufwerk der Projekte (P:), blender.exe, ComfyUI-Adresse
      und -Ausgabeordner, Abfrageintervall, Worker-Token (aus dem GPU-Panel).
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

  Der Worker startet ausschließlich blender.exe und den ComfyUI-Server (python.exe aus der Comfy-Desktop-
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
    [switch]$LoadOnly   # intern: nur Funktionen laden (Worker im Hintergrund des Fensters)
)

$ErrorActionPreference = 'Stop'
$TaskName = 'AgentDeck-Worker'

# Ein Worker je Konfigurationsordner (Sperre und „Fenster nach vorn“ hängen daran)
function Get-InstanceKey([string]$Dir) {
    $full = [IO.Path]::GetFullPath($Dir).TrimEnd([char]92).ToLowerInvariant()
    $sha = [Security.Cryptography.SHA1]::Create()
    return (-join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($full))[0..5] | ForEach-Object { $_.ToString('x2') }))
}
$InstanceKey = Get-InstanceKey $ConfigDir

$WorkerVersion = '0.13.2'
$script:CurrentJob = $null
$script:Sync = $null
$script:LastComfy = @{ reachable = $null; info = ''; autostart = $false; byWorker = $false }
$script:ComfyBase = $null        # Adresse des gerade genutzten ComfyUI (eigene oder die von Comfy Desktop)
$script:ComfyProc = $null        # vom Worker gestarteter ComfyUI-Server (Process)
$script:ComfyLastUse = $null     # Zeitpunkt der letzten Nutzung (für das Beenden nach Leerlauf)
$script:BlenderVersion = $null
$script:BlenderChecked = $null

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
    if (-not (Test-Path $file)) { throw "Konfiguration fehlt: $file (zuerst mit -Install einrichten)" }
    $c = Get-Content -Raw -Encoding UTF8 $file | ConvertFrom-Json
    if (-not $c.url) { throw 'config.json: "url" fehlt.' }
    # Das Token geht als Kopfzeile mit: nur https (http nur zum Testen auf diesem PC)
    if ($c.url -notmatch '^(https://[^/\s]+|http://(127\.0\.0\.1|localhost)(:\d+)?)/?$') { throw 'config.json: "url" muss wie https://agentdeck.example.de aussehen (ohne Pfad, nur https).' }
    $comfy = [string]$c.comfyUrl
    if ($comfy -and $comfy -notmatch '^http://(127\.0\.0\.1|localhost)(:\d+)?/?$') { throw 'config.json: "comfyUrl" muss auf 127.0.0.1 oder localhost zeigen.' }
    if (-not $c.projectsDrive -or $c.projectsDrive -notmatch '^[A-Za-z]:$') { throw 'config.json: "projectsDrive" muss ein Laufwerk wie P: sein.' }
    return $c
}

function Read-WorkerToken {
    if ($env:AGENTDECK_WORKER_TOKEN) { return $env:AGENTDECK_WORKER_TOKEN }   # nur für Tests
    $file = Join-Path $ConfigDir 'token.dat'
    if (-not (Test-Path $file)) { throw "Token fehlt: $file (mit -Install einrichten)" }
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
    if (-not $url) { return @{ reachable = $null; info = 'nicht eingerichtet'; autostart = $false; byWorker = $false } }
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
            if ($s.devices -and $s.devices[0].vram_free) { $info += (', VRAM frei {0:N1} GB' -f ($s.devices[0].vram_free / 1GB)) }
            if ($own) { $info += ', vom Worker gestartet' } elseif ($base -ne $candidates[0]) { $info += ", Comfy Desktop auf Port $deskPort" }
            return @{ reachable = $true; info = $info; autostart = $auto; byWorker = $own }
        } catch { $err = $_.Exception.Message }
    }
    $script:ComfyBase = $url.TrimEnd('/')
    $info = if ($auto) { 'aus, startet bei Bedarf' } else { $err }
    return @{ reachable = $false; info = $info; autostart = $auto; byWorker = $false }
}

# ComfyUI-Server der Desktop-Installation ohne Oberfläche starten und warten, bis er antwortet
function Start-ComfyServer([string]$JobId) {
    if (Test-OwnComfy) { return $true }
    $inst = Get-ComfyDesktopInstall
    if (-not $inst) { throw 'Keine Comfy-Desktop-Installation gefunden (installations.json).' }
    if (Get-DesktopComfyPort) { throw 'Comfy Desktop startet gerade sein eigenes ComfyUI.' }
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
    $line = '[Worker] Starte ComfyUI (' + $inst.name + ') ohne Oberfläche auf Port ' + $port + ' …'
    Write-WorkerLog $line
    if ($JobId) { [void](Send-JobLog $JobId ($line + "`n")) }
    if ($script:Sync) { $script:Sync.comfyInfo = 'wird gestartet …' }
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
            throw "ComfyUI hat sich beim Start beendet (Code $($p.ExitCode)). $tail"
        }
        try { [void](Invoke-RestMethod -Uri ($base + '/system_stats') -TimeoutSec 3); $script:ComfyBase = $base; break } catch { }
        if ($JobId -and (Test-JobCancel $JobId)) { Stop-ComfyServer 'Auftrag abgebrochen'; throw 'Abgebrochen, während ComfyUI startete.' }
    }
    if ((Get-Date) -ge $deadline) { Stop-ComfyServer 'Start dauerte zu lange'; throw "ComfyUI hat nach $limit s noch nicht geantwortet (Log: $logErr)." }
    $script:ComfyLastUse = Get-Date
    $secs = [int]($limit - ($deadline - (Get-Date)).TotalSeconds)
    $msg = "[Worker] ComfyUI läuft (nach $secs s)."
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
    Write-WorkerLog "ComfyUI (vom Worker gestartet) beendet: $Reason."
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
            Write-WorkerLog "Vom Worker gestartetes ComfyUI (PID $id) läuft noch und wird weiter verwaltet."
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
    if ($script:ComfyLastUse -and ((Get-Date) - $script:ComfyLastUse).TotalMinutes -ge $idle) { Stop-ComfyServer ("{0} min ohne Auftrag" -f $idle); return }
    try {
        if (@(Get-CimInstance Win32_Process -Filter "Name='Comfy Desktop.exe'" -ErrorAction Stop).Count) { Stop-ComfyServer 'Comfy Desktop wurde gestartet' }
    } catch { }
}

function Send-Heartbeat {
    $comfy = Get-ComfyStatus
    $script:LastComfy = $comfy
    $body = @{
        workerVersion  = $WorkerVersion
        hostname       = $env:COMPUTERNAME
        blenderVersion = (Get-BlenderVersion)
        comfyReachable = $comfy.reachable
        comfyInfo      = $comfy.info
        comfyAutostart = [bool]$comfy.autostart
        comfyByWorker  = [bool]$comfy.byWorker
        currentJob     = $script:CurrentJob
    }
    return Invoke-Deck '/api/worker/heartbeat' $body
}

# Projektpfad auf dem PC (z. B. P:\Projekt\szenen\a.blend); nur gültige, relative Pfade
function Resolve-ProjectFile([string]$Project, [string]$Rel) {
    if (-not $Project -or $Project -match '[\\/:*?"<>|]' -or $Project.StartsWith('.')) { throw "Ungültiger Projektname: $Project" }
    $parts = $Rel -split '/'
    if ($Rel.StartsWith('/') -or $Rel.Contains('\') -or ($parts | Where-Object { $_ -eq '..' -or $_ -eq '.' -or $_ -eq '' })) { throw "Ungültiger Pfad: $Rel" }
    return Join-Path ($script:Config.projectsDrive + '\' + $Project) ($parts -join '\')
}

# Prüfsummen der Eingaben mit dem Stand bei der Freigabe vergleichen; liefert Fehlertext oder $null
function Test-JobInputs($Job) {
    if (-not $Job.checksums) { return $null }
    foreach ($p in $Job.checksums.PSObject.Properties) {
        $file = Resolve-ProjectFile $Job.project $p.Name
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { return "Eingabe fehlt auf dem PC: $file (Laufwerk $($script:Config.projectsDrive) verbunden?)" }
        $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($hash -ne [string]$p.Value) { return "Eingabe nach Freigabe geändert: $($p.Name)" }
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
    Write-WorkerLog "Auftrag $($Job.id) ($($Job.kind)): $($Job.title)"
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
                    comfyReachable = $comfy.reachable
                    comfyInfo      = $comfy.info
                    projectsDrive  = $drive
                    driveConnected = (Test-Path -LiteralPath $drive)
                    powershell     = $PSVersionTable.PSVersion.ToString()
                }
                $log = "[Worker] Testauftrag auf $env:COMPUTERNAME`n[Worker] Blender: $($result.blenderVersion)`n[Worker] ComfyUI: $($comfy.info)`n[Worker] Laufwerk $drive verbunden: $($result.driveConnected)`n"
                Complete-Job $Job.id 'fertig' $null $result $log
            }
            'blender' { Invoke-BlenderJob $Job }
            'comfy' { Invoke-ComfyJob $Job }
            default { Complete-Job $Job.id 'fehler' "Unbekannte Auftragsart: $($Job.kind)" $null $null }
        }
    } catch {
        Write-WorkerLog "Auftrag $($Job.id) fehlgeschlagen: $($_.Exception.Message)"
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
    $a = Read-Host "$Question (j/n)"
    return $a -match '^(j|ja|y|yes)$'
}

function Step([string]$Text) { Write-Host ''; Write-Host "== $Text" -ForegroundColor Cyan }

function Install-Worker {
    Write-Host 'AgentDeck GPU-Worker einrichten' -ForegroundColor Cyan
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
Blender und ComfyUI werden nicht verändert.
"@
    if ($DryRun) { Write-Host '(Probelauf: es wird nichts geschrieben)' -ForegroundColor Yellow }

    $workerSrc = $PSCommandPath

    # ---------- 1. Werte ----------
    Step '1. Werte abfragen'
    $old = $null
    $oldFile = Join-Path $ConfigDir 'config.json'
    if (Test-Path $oldFile) {
        try { $old = Get-Content -Raw -Encoding UTF8 $oldFile | ConvertFrom-Json; Write-Host 'Vorhandene Konfiguration gefunden, Werte als Vorschlag.' } catch { }
    }

    do {
        $url = Read-Value 'AgentDeck-Adresse' $(if ($Url) { $Url } elseif ($old) { $old.url } else { 'https://agentdeck.example.de' })
        $url = $url.TrimEnd('/')
        $ok = $url -match '^(https://[^/\s]+|http://(127\.0\.0\.1|localhost)(:\d+)?)$'
        if (-not $ok) { Write-Host 'Bitte https mit Hostname, z. B. https://agentdeck.example.de (das Token wird mitgeschickt)' -ForegroundColor Yellow }
    } until ($ok)

    do {
        $drive = (Read-Value 'Laufwerk der Projekte' $(if ($old) { $old.projectsDrive } else { 'P:' })).ToUpper()
        if ($drive -match '^[A-Z]$') { $drive += ':' }
        $ok = $drive -match '^[A-Z]:$'
        if (-not $ok) { Write-Host 'Bitte ein Laufwerk wie P: angeben.' -ForegroundColor Yellow }
    } until ($ok)
    if (-not (Test-Path "$drive\")) { Write-Host "Hinweis: $drive ist gerade nicht verbunden. Der Worker braucht es, sobald Aufträge laufen." -ForegroundColor Yellow }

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
        $blender = Read-Value 'Pfad zu blender.exe (leer = kein Blender)' $blenderGuess
        $ok = (-not $blender) -or (Test-Path -LiteralPath $blender -PathType Leaf)
        if (-not $ok) { Write-Host 'Datei nicht gefunden.' -ForegroundColor Yellow }
    } until ($ok)

    do {
        $comfy = (Read-Value 'ComfyUI-Adresse (nur 127.0.0.1/localhost, leer = kein ComfyUI)' $(if ($old) { $old.comfyUrl } else { 'http://127.0.0.1:8188' })).TrimEnd('/')
        $ok = (-not $comfy) -or ($comfy -match '^http://(127\.0\.0\.1|localhost)(:\d+)?$')
        if (-not $ok) { Write-Host 'ComfyUI bleibt lokal: bitte http://127.0.0.1:<port>.' -ForegroundColor Yellow }
    } until ($ok)

    # Ausgabeordner: aus dem laufenden ComfyUI (Startargumente) oder Comfy-Desktop-Standard
    $outGuess = if ($old) { $old.comfyOutputDir } else { $null }
    if (-not $outGuess -and $comfy) {
        try {
            $argv = @((Invoke-RestMethod -Uri "$comfy/system_stats" -TimeoutSec 3).system.argv)
            $i = [Array]::IndexOf($argv, '--output-directory')
            if ($i -ge 0 -and $i + 1 -lt $argv.Count) { $outGuess = $argv[$i + 1]; Write-Host "Ausgabeordner aus dem laufenden ComfyUI: $outGuess" }
        } catch { Write-Host 'ComfyUI ist gerade nicht erreichbar; Vorschlag ist der Standard von Comfy Desktop.' }
    }
    if (-not $outGuess) { $outGuess = Join-Path $env:LOCALAPPDATA 'Comfy-Desktop\ComfyUI-Shared\output' }
    $comfyOut = if ($comfy) { Read-Value 'ComfyUI-Ausgabeordner' $outGuess } else { '' }

    # ComfyUI bei Bedarf selbst starten (ohne Comfy Desktop) und nach Leerlauf beenden
    $comfyAuto = $false; $comfyIdle = 10
    if ($comfy) {
        $inst = Get-ComfyDesktopInstall
        if ($inst) {
            Write-Host "Comfy-Desktop-Installation gefunden: $($inst.name) ($($inst.installPath))"
            $comfyAuto = Confirm-Step 'ComfyUI bei Bedarf selbst starten (ohne Oberfläche) und nach Leerlauf beenden?'
            if ($comfyAuto) {
                do {
                    $comfyIdle = Read-Value 'Beenden nach wie vielen Minuten ohne Auftrag' $(if ($old -and $old.comfyIdleMinutes) { [string]$old.comfyIdleMinutes } else { '10' })
                    $ok = $comfyIdle -match '^\d+$' -and [int]$comfyIdle -ge 1 -and [int]$comfyIdle -le 240
                    if (-not $ok) { Write-Host 'Bitte 1 bis 240.' -ForegroundColor Yellow }
                } until ($ok)
            }
        } else { Write-Host 'Keine Comfy-Desktop-Installation gefunden: ComfyUI muss vor Aufträgen von Hand laufen.' }
    }

    do {
        $poll = Read-Value 'Abfrageintervall in Sekunden' $(if ($old) { [string]$old.pollSeconds } else { '10' })
        $ok = $poll -match '^\d+$' -and [int]$poll -ge 3 -and [int]$poll -le 300
        if (-not $ok) { Write-Host 'Bitte 3 bis 300.' -ForegroundColor Yellow }
    } until ($ok)

    $tokenFile = Join-Path $ConfigDir 'token.dat'
    $keepToken = $false
    if (Test-Path $tokenFile) { $keepToken = Confirm-Step 'Vorhandenes Token behalten?' }
    $secure = $null
    if (-not $keepToken) {
        do {
            $secure = Read-Host 'Worker-Token (aus dem GPU-Panel, Eingabe unsichtbar)' -AsSecureString
            $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
            try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
            $ok = $plain -match '^adw_[A-Za-z0-9_-]{20,100}$'
            $plain = $null
            if (-not $ok) { Write-Host 'Das sieht nicht wie ein Worker-Token aus (beginnt mit adw_).' -ForegroundColor Yellow }
        } until ($ok)
    }

    $config = [ordered]@{
        url            = $url
        projectsDrive  = $drive
        pollSeconds    = [int]$poll
        blenderPath    = $blender
        comfyUrl       = $comfy
        comfyOutputDir = $comfyOut
        comfyAutostart = [bool]$comfyAuto
        comfyIdleMinutes = [int]$comfyIdle
    }

    Step 'Zusammenfassung'
    $config.GetEnumerator() | ForEach-Object { Write-Host ('  {0,-15} {1}' -f $_.Key, $_.Value) }
    Write-Host ('  {0,-15} {1}' -f 'Token', $(if ($keepToken) { 'vorhandenes' } else { 'neu (DPAPI)' }))
    Write-Host ('  {0,-15} {1}' -f 'Ordner', $ConfigDir)
    Write-Host ('  {0,-15} {1}' -f 'Aufgabe', $(if ($NoTask) { 'keine' } else { "$TaskName (bei Anmeldung)" }))
    if ($DryRun) { Write-Host 'Probelauf beendet, nichts geschrieben.' -ForegroundColor Yellow; return }
    if (-not (Confirm-Step 'So einrichten?')) { Write-Host 'Abgebrochen, nichts geschrieben.'; return }

    # ---------- 2. Dateien ----------
    Step '2. Dateien schreiben'
    # Läuft schon ein Worker (alte Fassung oder diese Konfiguration), vorher beenden
    $running = Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
        Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*AgentDeck-Worker.ps1*' -and $_.CommandLine -notlike '*-Install*' -and $_.CommandLine -notlike '*-Uninstall*' -and ($_.CommandLine -notlike '*-ConfigDir*' -or $_.CommandLine -like "*$ConfigDir*") }
    foreach ($p in $running) {
        try { Invoke-CimMethod -InputObject $p -MethodName Terminate | Out-Null; Write-Host "Laufenden Worker (Prozess $($p.ProcessId)) beendet." } catch { }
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
    Write-Host "Geschrieben: $workerDst, config.json, $(if ($secure) { 'token.dat' } else { '(token.dat unverändert)' })"

    # ---------- 3. Test ----------
    Step '3. Verbindung testen'
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $workerDst -ConfigDir $ConfigDir -Once -NoClaim
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'Der Test ist fehlgeschlagen (siehe Meldung oben). Häufige Gründe: falsches Token, Adresse nicht erreichbar, PC nicht im LAN/VPN.' -ForegroundColor Yellow
        if (-not (Confirm-Step 'Trotzdem weitermachen?')) { return }
    } else {
        Write-Host 'Verbindung in Ordnung. Im GPU-Panel sollte der Worker jetzt als online erscheinen.' -ForegroundColor Green
    }

    # ---------- 4. Geplante Aufgabe ----------
    if ($NoTask) {
        Write-Host ''
        Write-Host "Ohne geplante Aufgabe. Start von Hand: powershell -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$workerDst`""
        return
    }
    Step '4. Geplante Aufgabe anlegen'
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
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'AgentDeck GPU-Worker (fragt AgentDeck nach GPU-Aufträgen)' -Force | Out-Null
    Write-Host "Aufgabe `"$TaskName`" angelegt (startet bei der Anmeldung mit Symbol im Infobereich)."

    # Startmenü-Verknüpfung nur für diesen Benutzer (öffnet das Fenster bzw. holt es nach vorn)
    $lnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'AgentDeck-Worker.lnk'
    $sh = New-Object -ComObject WScript.Shell
    $sc = $sh.CreateShortcut($lnk)
    $sc.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $sc.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $workerDst
    $sc.WorkingDirectory = $ConfigDir
    $sc.Description = 'AgentDeck GPU-Worker'
    $sc.Save()
    Write-Host "Startmenü-Verknüpfung angelegt: $lnk"

    if (Confirm-Step 'Worker jetzt starten?') {
        Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$workerDst`"")
        Write-Host 'Gestartet: Das Fenster erscheint gleich; Schließen blendet es aus, das Symbol bleibt unten rechts.'
    }
    Write-Host ''
    Write-Host "Fertig. Entfernen: powershell -ExecutionPolicy Bypass -File `"$workerDst`" -Uninstall" -ForegroundColor Green
}

function Uninstall-Worker {
    Write-Host 'AgentDeck GPU-Worker entfernen' -ForegroundColor Cyan
    Write-Host "  - laufenden Worker beenden"
    Write-Host "  - geplante Aufgabe `"$TaskName`" löschen"
    Write-Host "  - Ordner $ConfigDir löschen (Konfiguration, Token, Log)"
    Write-Host "  - Startmenü-Verknüpfung löschen"
    if (-not $Yes) {
        $a = Read-Host 'Fortfahren? (j/n)'
        if ($a -notmatch '^(j|ja|y|yes)$') { Write-Host 'Abgebrochen.'; exit 1 }
    }

    $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($task) {
        try { Stop-ScheduledTask -TaskName $TaskName } catch { }
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Host "Aufgabe `"$TaskName`" gelöscht."
    } else {
        Write-Host 'Keine geplante Aufgabe gefunden.'
    }

    # Worker-Prozesse dieses Benutzers (auch von Hand gestartete) beenden
    $procs = Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
        Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*AgentDeck-Worker.ps1*' -and $_.CommandLine -notlike '*-Uninstall*' }
    foreach ($p in $procs) {
        try {
            Invoke-CimMethod -InputObject $p -MethodName Terminate | Out-Null
            Write-Host "Worker-Prozess $($p.ProcessId) beendet."
        } catch {
            Write-Host "Prozess $($p.ProcessId) ließ sich nicht beenden: $($_.Exception.Message)" -ForegroundColor Yellow
        }
    }

    # vom Worker gestartetes ComfyUI (ohne Oberfläche) beenden
    $pidFile = Join-Path $ConfigDir 'comfy-server.pid'
    if (Test-Path -LiteralPath $pidFile) {
        try {
            $cid = [int](Get-Content -LiteralPath $pidFile -Raw).Trim()
            $cp = Get-CimInstance Win32_Process -Filter "ProcessId=$cid"
            if ($cp -and $cp.CommandLine -match 'ComfyUI\\main\.py') { & taskkill.exe /PID $cid /T /F 2>&1 | Out-Null; Write-Host "Vom Worker gestartetes ComfyUI ($cid) beendet." }
        } catch { }
    }

    $lnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'AgentDeck-Worker.lnk'
    if (Test-Path $lnk) { Remove-Item -Force $lnk; Write-Host 'Startmenü-Verknüpfung gelöscht.' }

    if (Test-Path $ConfigDir) {
        Remove-Item -Recurse -Force $ConfigDir
        Write-Host "Ordner $ConfigDir gelöscht."
    } else {
        Write-Host 'Kein Worker-Ordner gefunden.'
    }
    Write-Host ''
    Write-Host 'Fertig. Bitte das Token im GPU-Panel widerrufen.' -ForegroundColor Green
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
    throw 'Ungültiges Argument im Plan.'
}

# Windows-Pfad im Projekt → relativer Pfad mit / (für die Ergebnisliste)
function Get-ProjectRel([string]$Project, [string]$Path) {
    $base = ($script:Config.projectsDrive + '\' + $Project + '\')
    if ($Path.StartsWith($base, [StringComparison]::OrdinalIgnoreCase)) { return $Path.Substring($base.Length).Replace('\', '/') }
    return $null
}

function Send-JobLog([string]$Id, [string]$Text) {
    try { return Invoke-Deck "/api/worker/jobs/$Id/log" @{ text = $Text } } catch { Write-WorkerLog "Log senden: $($_.Exception.Message)"; return $null }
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
            [void]$buf.AppendLine('[Worker] Abbruch angefordert: Prozess beendet.')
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
        if (-not $resp.IsSuccessStatusCode) { throw "Hochladen von $Name fehlgeschlagen: HTTP $([int]$resp.StatusCode) $text" }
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
    Write-WorkerLog "Modellliste gemeldet: $n Dateien in $($folders.Count) Ordnern, $($nodes.Count) Knotentypen."
}

# ---------- Blender ----------
function Invoke-BlenderJob($Job) {
    $exe = [string]$script:Config.blenderPath
    if (-not $exe -or -not (Test-Path -LiteralPath $exe -PathType Leaf)) { Complete-Job $Job.id 'fehler' 'blender.exe ist im Worker nicht eingerichtet (mit -Install den Pfad setzen).' $null $null; return }
    $plan = $Job.blender
    if (-not $plan) { Complete-Job $Job.id 'fehler' 'Der Server hat keinen Ablaufplan mitgeschickt (AgentDeck aktualisieren?).' $null $null; return }
    if ($plan.outputDir) { New-Item -ItemType Directory -Force -Path (Resolve-ProjectFile $Job.project ([string]$plan.outputDir)) | Out-Null }

    # Grafikspeicher von ComfyUI freigeben (ComfyUI arbeitet die Anfrage beim nächsten Durchlauf ab)
    if ($plan.freeComfy -and (Test-OwnComfy)) {
        Stop-ComfyServer 'Grafikspeicher für Blender'
    } elseif ($plan.freeComfy -and $script:Config.comfyUrl -and $script:LastComfy.reachable -eq $true) {
        try {
            [void](Invoke-Comfy 'POST' '/free' '{"unload_models":true,"free_memory":true}')
            [void](Send-JobLog $Job.id "[Worker] ComfyUI gebeten, den Grafikspeicher freizugeben (/free).`n")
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
            if ($script:Frame -ne $Matches[1]) { $script:Frame = $Matches[1]; if ($script:Sync) { $script:Sync.job = "blender: $($Job.title) · Bild $($script:Frame)" } }
        }
    }
    $files = @($script:Saved | ForEach-Object { Get-ProjectRel $Job.project $_ } | Where-Object { $_ })
    $result = @{ files = $files; outputDir = [string]$plan.outputDir; seconds = [int]((Get-Date) - $start).TotalSeconds; exitCode = $r.exit; blenderVersion = $script:BlenderVersion }
    if ($r.canceled) { Complete-Job $Job.id 'abgebrochen' 'Abgebrochen.' $result $null; return }
    if ($r.exit -ne 0 -or $files.Count -eq 0) {
        $err = @($r.tail | Where-Object { $_ -match '(?i)error|traceback|exception|cannot|failed' } | Select-Object -Last 3) -join ' | '
        if (-not $err) { $err = "Blender endete mit Code $($r.exit) und hat keine Bilder gespeichert." }
        Complete-Job $Job.id 'fehler' $err $result $null
        return
    }
    Complete-Job $Job.id 'fertig' $null $result "[Worker] $($files.Count) Bild(er) gespeichert in $($plan.outputDir).`n"
}

# ---------- ComfyUI ----------
function Invoke-ComfyJob($Job) {
    $plan = $Job.comfy
    if (-not $plan) { Complete-Job $Job.id 'fehler' 'Der Server hat keinen Ablaufplan mitgeschickt (AgentDeck aktualisieren?).' $null $null; return }
    if (-not $script:Config.comfyUrl) { Complete-Job $Job.id 'fehler' 'ComfyUI ist im Worker nicht eingerichtet.' $null $null; return }
    $script:LastComfy = Get-ComfyStatus
    if ($script:LastComfy.reachable -ne $true) {
        if (-not (Get-ComfyAutostartEnabled)) { Complete-Job $Job.id 'fehler' "ComfyUI nicht erreichbar: $($script:LastComfy.info)" $null $null; return }
        try { [void](Start-ComfyServer $Job.id) } catch {
            $m = $_.Exception.Message
            if ($m -like 'Abgebrochen*') { Complete-Job $Job.id 'abgebrochen' $m $null $null } else { Complete-Job $Job.id 'fehler' "ComfyUI ließ sich nicht starten: $m" $null $null }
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
        [void](Send-JobLog $Job.id "[Worker] Eingabebild $rel hochgeladen als $name`n")
        $i++
    }
    $resp = ConvertFrom-JsonLoose (Invoke-Comfy 'POST' '/prompt' ('{"prompt":' + $prompt + ',"client_id":"agentdeck-worker"}'))
    $pid2 = [string]$resp['prompt_id']
    if (-not $pid2) { Complete-Job $Job.id 'fehler' "ComfyUI hat den Workflow nicht angenommen." $null $null; return }
    [void](Send-JobLog $Job.id "[Worker] An ComfyUI übergeben (prompt_id $pid2).`n")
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
                Complete-Job $Job.id 'abgebrochen' 'Abgebrochen (ComfyUI unterbrochen).' $null "[Worker] /interrupt und aus der Warteschlange entfernt.`n"
                return
            }
        }
        if (($now - $lastNote).TotalSeconds -ge 15) {
            $lastNote = $now
            [void](Send-JobLog $Job.id ("[Worker] läuft seit {0} s`n" -f [int]((Get-Date) - $start).TotalSeconds))
        }
    }

    $st = $entry['status']
    if ([string]$st['status_str'] -eq 'error') {
        $msg = 'ComfyUI meldet einen Fehler.'
        foreach ($m in @($st['messages'])) {
            if ($m[0] -eq 'execution_error') { $e = $m[1]; $msg = "ComfyUI: $($e['exception_message']) (Knoten $($e['node_id']), $($e['node_type']))" }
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
    if ($files.Count -eq 0) { Complete-Job $Job.id 'fehler' 'ComfyUI hat keine Ausgabe gespeichert (fehlt ein „Save Image“-Knoten?).' $result $null; return }
    $script:ComfyLastUse = Get-Date
    Complete-Job $Job.id 'fertig' $null $result "[Worker] $($files.Count) Datei(en) gespeichert in $($plan.outputDir).`n"
}

# Welche Auftragsarten dieser Worker gerade annehmen kann
function Get-WorkerKinds {
    $k = @('ping')
    $exe = [string]$script:Config.blenderPath
    if ($exe -and (Test-Path -LiteralPath $exe -PathType Leaf)) { $k += 'blender' }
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
        Write-WorkerLog ('Fehler: ' + $_.Exception.Message)
        if ($Sync) { $Sync.state = 'fehler'; $Sync.lastError = $_.Exception.Message; return }
        exit 1
    }
    $poll = [int]$script:Config.pollSeconds
    if ($poll -lt 3) { $poll = 10 }
    $script:Poll = $poll
    if ($Sync) { $Sync.url = [string]$script:Config.url; $Sync.drive = [string]$script:Config.projectsDrive }
    Write-WorkerLog "AgentDeck-Worker $WorkerVersion startet ($($script:Config.url), Laufwerk $($script:Config.projectsDrive))"
    Restore-OwnComfy
    while ($true) {
        if ($Sync -and $Sync.stop) { break }
        try {
            $hb = Send-Heartbeat
            if ($hb.pollSeconds -ge 3) { $poll = [int]$hb.pollSeconds; $script:Poll = $poll }
            # Modellliste von ComfyUI melden, wenn AgentDeck sie anfordert (beim Start, stündlich, auf Wunsch)
            if ($hb.models -and -not $NoClaim) { try { Send-ComfyModels } catch { Write-WorkerLog ('Modellliste: ' + $_.Exception.Message) } }
            if ($Sync) {
                $Sync.connected = $true
                $Sync.lastContact = Get-Date
                $Sync.lastError = $null
                $Sync.blender = $script:BlenderVersion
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
            if ($Once) { Write-WorkerLog 'Verbindung in Ordnung.' }
            Test-ComfyIdle
        } catch {
            Write-WorkerLog ('Fehler: ' + $_.Exception.Message)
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
    if (Test-OwnComfy) { Stop-ComfyServer 'Worker beendet' }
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
        blender = $null; comfyReachable = $null; comfyInfo = ''; driveOk = $null; job = $null; jobsDone = 0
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
        param($Path, $Dir, $SharedState)
        . $Path -LoadOnly -ConfigDir $Dir
        Invoke-WorkerLoop $SharedState
    }).AddArgument($PSCommandPath).AddArgument($ConfigDir).AddArgument($sync)
    $handle = $ps.BeginInvoke()

    # Symbole: farbiger Punkt je Zustand
    $makeIcon = {
        param([Drawing.Color]$Color)
        $bmp = New-Object Drawing.Bitmap 16, 16
        $g = [Drawing.Graphics]::FromImage($bmp)
        $g.SmoothingMode = 'AntiAlias'
        $g.Clear([Drawing.Color]::Transparent)
        $g.FillEllipse((New-Object Drawing.SolidBrush $Color), 1, 1, 14, 14)
        $g.DrawEllipse((New-Object Drawing.Pen ([Drawing.Color]::FromArgb(90, 0, 0, 0))), 1, 1, 14, 14)
        $g.Dispose()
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
    $stateText = @{ verbunden = 'Verbunden'; arbeitet = 'Arbeitet an einem Auftrag'; pausiert = 'Pausiert (holt keine Aufträge)'; getrennt = 'Keine Verbindung'; fehler = 'Fehler'; startet = 'Startet …' }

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
    [void]$grid.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle 'Absolute', 140))
    [void]$grid.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle 'Percent', 100))
    $rows = [ordered]@{}
    foreach ($name in 'AgentDeck', 'Letzter Kontakt', 'Blender', 'ComfyUI', 'Projektlaufwerk', 'Auftrag', 'Erledigt', 'Letzter Fehler') {
        $k = New-Object Windows.Forms.Label
        $k.Text = $name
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

    $pauseBtn = & $newButton 'Pausieren' $togglePause
    [void](& $newButton 'Jetzt prüfen' { $sync.pollNow = $true })
    [void](& $newButton 'AgentDeck öffnen' $openDeck)
    [void](& $newButton 'Log-Ordner' $openLogDir)
    [void](& $newButton 'Beenden' $quit)

    # ---- Symbol im Infobereich ----
    $tray = New-Object Windows.Forms.NotifyIcon
    $tray.Icon = $icons.startet
    $tray.Text = 'AgentDeck-Worker'
    $tray.Visible = $true
    $menu = New-Object Windows.Forms.ContextMenuStrip
    $miOpen = $menu.Items.Add('Öffnen')
    $miOpen.Font = New-Object Drawing.Font $miOpen.Font, ([Drawing.FontStyle]::Bold)
    $miOpen.Add_Click($showForm)
    $miPause = $menu.Items.Add('Pausieren')
    $miPause.Add_Click($togglePause)
    [void]$menu.Items.Add('AgentDeck öffnen').Add_Click($openDeck)
    [void]$menu.Items.Add('Log-Ordner öffnen').Add_Click($openLogDir)
    [void]$menu.Items.Add('-')
    [void]$menu.Items.Add('Beenden').Add_Click($quit)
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
                $tray.ShowBalloonTip(4000, 'AgentDeck-Worker', 'Läuft im Hintergrund weiter. Doppelklick auf das Symbol öffnet das Fenster wieder.', 'Info')
                $script:HintShown = $true
            }
        }
    })

    # zweiter Start (z. B. über die Verknüpfung) holt das Fenster nach vorn
    $showEvent = New-Object Threading.EventWaitHandle($false, 'AutoReset', "Local\AgentDeck-Worker-Show-$InstanceKey")

    # ---- Anzeige aktualisieren ----
    $fmtTime = { param($t) if ($t) { $s = [int]((Get-Date) - $t).TotalSeconds; if ($s -lt 60) { "vor $s s" } else { "vor $([int]($s / 60)) min ($($t.ToString('HH:mm:ss')))" } } else { '–' } }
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
        $rows['Blender'].Text = if ($sync.blender) { $sync.blender } else { 'nicht gefunden / nicht eingerichtet' }
        $rows['ComfyUI'].Text = if ($sync.comfyReachable -eq $true) { "erreichbar · $($sync.comfyInfo)" } elseif ($sync.comfyReachable -eq $false -and $sync.comfyAuto) { 'aus · startet bei Bedarf' } elseif ($sync.comfyReachable -eq $false) { 'nicht erreichbar (ComfyUI gestartet?)' } else { [string]$sync.comfyInfo }
        $rows['Projektlaufwerk'].Text = if (-not $sync.drive) { '–' } elseif ($sync.driveOk) { "$($sync.drive) verbunden" } else { "$($sync.drive) NICHT verbunden" }
        $rows['Auftrag'].Text = if ($sync.job) { $sync.job } else { 'keiner' }
        $rows['Erledigt'].Text = "$($sync.jobsDone) Auftrag/Aufträge seit dem Start"
        $rows['Letzter Fehler'].Text = if ($sync.lastError) { $sync.lastError } else { '–' }
        $pauseBtn.Text = if ($sync.paused) { 'Fortsetzen' } else { 'Pausieren' }
        $miPause.Text = $pauseBtn.Text
        # neue Log-Zeilen anhängen (höchstens 300 im Fenster)
        while ($sync.log.Count -gt 0) {
            $line = $sync.log[0]
            $sync.log.RemoveAt(0)
            $logBox.AppendText($line + [Environment]::NewLine)
        }
        if ($logBox.Lines.Count -gt 300) { $logBox.Lines = $logBox.Lines[-300..-1]; $logBox.SelectionStart = $logBox.TextLength; $logBox.ScrollToCaret() }
        # Worker-Runspace beendet (z. B. Konfigurationsfehler): Zustand stehen lassen
        if ($handle.IsCompleted -and $sync.state -notin 'fehler') { $sync.state = 'fehler'; if (-not $sync.lastError) { $sync.lastError = 'Worker wurde beendet.' } }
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
if ($Install -and $Uninstall) { throw '-Install und -Uninstall gehen nicht zusammen.' }
# Ohne Schalter und ohne Einrichtung (z. B. Rechtsklick → „Mit PowerShell ausführen“ auf die heruntergeladene Datei):
# Einrichtung starten und das Konsolenfenster am Ende offen lassen
if (-not ($Install -or $Uninstall -or $Console -or $Once -or $NoClaim -or $Minimized) -and -not (Test-Path (Join-Path $ConfigDir 'config.json'))) {
    try { Install-Worker } catch { Write-Host ('Fehler: ' + $_.Exception.Message) -ForegroundColor Red }
    Read-Host 'Enter drücken zum Schließen' | Out-Null
    exit 0
}
if ($Install) { Install-Worker; exit 0 }
if ($Uninstall) { Uninstall-Worker; exit 0 }

# nur eine Instanz je Windows-Benutzer; ein zweiter Start holt das Fenster nach vorn
$mutex = New-Object Threading.Mutex($false, "Local\AgentDeck-Worker-$InstanceKey")
if (-not $mutex.WaitOne(0)) {
    try { ([Threading.EventWaitHandle]::OpenExisting("Local\AgentDeck-Worker-Show-$InstanceKey")).Set() | Out-Null } catch { }
    Write-Host 'Der AgentDeck-Worker läuft bereits.'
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
