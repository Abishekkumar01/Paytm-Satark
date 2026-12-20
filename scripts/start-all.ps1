# Paytm Satark: starts everything, hidden, each with a log in bharosa\logs\:
#   Satark API (FastAPI) :8020  ->  full-duplex voice stack :8244/:8270/:8200 (brain = our API)  ->  web :3100
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\start-all.ps1 [-Share] [-Rebuild] [-Dev] [-NoVoice] [-NoBrowser]
#   -Share    also open public links (Cloudflare quick tunnels) for web, API and voice, and print the link to send
#   -Rebuild  rebuild the web app before starting it (needed after code changes)
#   -Dev      run the web app with `next dev` (hot reload) instead of the production build
#   -NoVoice  skip the voice stack (chat still works; voice needs the office VPN)
param([switch]$Share, [switch]$Rebuild, [switch]$Dev, [switch]$NoVoice, [switch]$NoBrowser)
$ErrorActionPreference = 'Continue'

$Root = Split-Path -Parent $PSScriptRoot                       # ...\bharosa
$Fdx = Join-Path (Split-Path -Parent $Root) 'Full Duplex Architecture Framework Plug and Play'
$Logs = Join-Path $Root 'logs'
New-Item -ItemType Directory -Force $Logs | Out-Null
$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
Add-Content (Join-Path $Logs 'launcher.log') "$stamp start-all Dev=$Dev NoVoice=$NoVoice"

function Listening($port) { [bool](Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) }
function Wait-Http($url, $seconds) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) {
    try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 $url; if ($r.StatusCode -lt 500) { return $true } } catch { }
    Start-Sleep -Milliseconds 500
  }
  return $false
}

# 1. the Satark API ------------------------------------------------------------------------------------------------
$py = Join-Path $Root 'backend\.venv\Scripts\python.exe'
if (-not (Test-Path $py)) { 'backend venv missing: run scripts\setup-all.ps1 first'; exit 1 }
if (Listening 8020) { 'api            8020  already running' } else {
  Start-Process -FilePath $py -ArgumentList @('-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8020') `
    -WorkingDirectory (Join-Path $Root 'backend') -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $Logs 'api.log') -RedirectStandardError (Join-Path $Logs 'api.err.log')
  'api            8020  ' + $(if (Wait-Http 'http://127.0.0.1:8020/api/health' 40) { 'up' } else { 'NOT UP (see logs\api.err.log)' })
}

# 1b. public links (optional) -------------------------------------------------------------------------------------
$WebPublic = ''
if ($Share) {
  $cf = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
  if (-not $cf) { $cf = 'C:\Program Files (x86)\cloudflared\cloudflared.exe' }
  if (-not (Test-Path $cf)) { 'share          cloudflared not found: winget install Cloudflare.cloudflared'; exit 1 }
  $pidFile = Join-Path $Logs 'tunnels.pids'
  if (Test-Path $pidFile) {   # our own tunnels from a previous run
    Get-Content $pidFile | ForEach-Object { try { Stop-Process -Id ([int]$_) -Force -ErrorAction Stop } catch { } }
    Remove-Item $pidFile -Force
  }
  $urls = @{}
  foreach ($t in @(@{n = 'web'; p = 3100 }, @{n = 'api'; p = 8020 }, @{n = 'voice'; p = 8200 })) {
    $log = Join-Path $Logs ("cf-" + $t.n + ".log")
    if (Test-Path $log) { Remove-Item $log -Force }
    $proc = Start-Process -FilePath $cf -ArgumentList @('tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', ('http://localhost:' + $t.p)) `
      -WindowStyle Hidden -PassThru -RedirectStandardError $log -RedirectStandardOutput (Join-Path $Logs ("cf-" + $t.n + ".out.log"))
    Add-Content $pidFile $proc.Id
    $end = (Get-Date).AddSeconds(45); $u = ''
    while (-not $u -and (Get-Date) -lt $end) {
      Start-Sleep -Milliseconds 700
      if (Test-Path $log) { $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1; if ($m) { $u = $m.Matches[0].Value } }
    }
    $urls[$t.n] = $u
    'tunnel ' + $t.n.PadRight(7) + ' ' + $(if ($u) { $u } else { 'FAILED (see ' + $log + ')' })
  }
  $WebPublic = $urls['web']
  @{ web = $urls['web']; api = $urls['api']; voice = $urls['voice'] } | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $Logs 'public-urls.json')
  # the voice bridge only accepts pages from known origins: restart it so it allows the new public web link
  if (-not $NoVoice -and (Listening 8200) -and (Test-Path (Join-Path $Fdx 'run\stop.ps1'))) {
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Fdx 'run\stop.ps1') | Out-Null
  }
}

# 2. the full-duplex voice stack (framework used in place, unchanged; our brain + domain pack via environment) -------
if (-not $NoVoice) {
  if (-not (Test-Path (Join-Path $Fdx '.venv\Scripts\python.exe'))) { 'voice          framework venv missing: run scripts\setup-all.ps1' }
  else {
    $env:FDX_BRAIN = 'http'
    $env:FDX_BRAIN_URL = 'http://127.0.0.1:8020/api/voice_turn'
    $env:FDX_BRAIN_TIMEOUT = '30'
    $env:FDX_DOMAIN_PACK = (Join-Path $Root 'voice\pack.json')
    $env:FDX_PRONOUNCE = (Join-Path $Root 'voice\pronounce.json')
    $env:FDX_ALLOWED_ORIGINS = 'http://localhost:3100,http://127.0.0.1:3100,http://localhost:8200' + $(if ($WebPublic) { ',' + $WebPublic } else { '' })
    # Meera's voice: warm Bengaluru woman, Indian English, Indian pronunciation of Indian words
    $env:FDX_TTS_STYLE = 'A young woman from Bengaluru talking naturally in Indian English, warm and friendly, the way a helpful Paytm executive chats with a shopkeeper she knows. A natural Indian accent, never British or American. Relaxed, flowing and conversational, like a real person talking, not reading aloud and never robotic. A brisk, lively pace with short pauses. Indian names, places and rupee amounts said the Indian way.'
    $env:FDX_SV_GAP_MS = '110'        # shorter pauses between her phrases (stock 240)
    $env:FDX_SV_SENT_GAP_MS = '220'   # a clear breath at each full stop (stock 320)
    $env:FDX_SV_LIST_GAP_MS = '130'   # and between items of a list
    $env:FDX_SV_SPEED = '1.12'        # a touch quicker, pitch kept (voice\voice_run.py)
    $env:FDX_SV_MAX_PAUSE_MS = '320'  # no long silences inside a line, but full stops still breathe
    # our voice service: the side voice with the delivery upgrades (voice\voice_run.py)
    $fpy0 = Join-Path $Fdx '.venv\Scripts\python.exe'
    $vp0 = 8244
    foreach ($ln in Get-Content (Join-Path $Fdx 'env\fdx.env')) { if ($ln -match '^\s*FDX_VOICE_PORT\s*=\s*(\d+)\s*$') { $vp0 = [int]$Matches[1] } }
    if (-not (Listening $vp0)) {
      $env:PYTHONIOENCODING = 'utf-8'
      $env:PYTHONPATH = (Join-Path $Fdx 'core')
      Start-Process -FilePath $fpy0 -ArgumentList @(('"' + (Join-Path $Root 'voice\voice_run.py') + '"'), ('"' + (Join-Path $Fdx 'core\sidevoice\server.py') + '"'), "$vp0") `
        -WorkingDirectory $Fdx -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $Logs 'voice.log') -RedirectStandardError (Join-Path $Logs 'voice.err.log')
      'voice service  ' + $vp0 + '  started with Satark delivery'
      Start-Sleep 2
    }
    # our engine launcher: the framework engine, unchanged, with patient turn-taking (voice\engine_run.py)
    $fpy = Join-Path $Fdx '.venv\Scripts\python.exe'
    $ep = 8270
    foreach ($ln in Get-Content (Join-Path $Fdx 'env\fdx.env')) { if ($ln -match '^\s*FDX_ENGINE_PORT\s*=\s*(\d+)\s*$') { $ep = [int]$Matches[1] } }
    if (-not (Listening $ep)) {
      $vp = 8244
      foreach ($ln in Get-Content (Join-Path $Fdx 'env\fdx.env')) { if ($ln -match '^\s*FDX_VOICE_PORT\s*=\s*(\d+)\s*$') { $vp = [int]$Matches[1] } }
      $env:PYTHONIOENCODING = 'utf-8'
      $env:PYTHONPATH = (Join-Path $Fdx 'core')
      $env:FDX_VOICE_URL = "ws://127.0.0.1:$vp/api/chat"
      Start-Process -FilePath $fpy -ArgumentList @(('"' + (Join-Path $Root 'voice\engine_run.py') + '"'), 'core\engine\engine.py', "$ep") `
        -WorkingDirectory $Fdx -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $Logs 'engine.log') -RedirectStandardError (Join-Path $Logs 'engine.err.log')
      'engine         ' + $ep + '  started with Satark turn-taking'
    }
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Fdx 'run\start.ps1') -NoBrowser
  }
}

# 3. the web app ---------------------------------------------------------------------------------------------------
$web = Join-Path $Root 'web'
if (Listening 3100) { 'web            3100  already running' } else {
  $npm = (Get-Command npm.cmd).Source
  if ($Dev) { $args3 = @('run', 'dev', '--', '-p', '3100') }
  else {
    if ($Rebuild -or -not (Test-Path (Join-Path $web '.next\BUILD_ID'))) {
      'web            building (~1 min)...'
      & $npm --prefix $web run build *> (Join-Path $Logs 'web.build.log')
    }
    $args3 = @('run', 'start', '--', '-p', '3100')
  }
  Start-Process -FilePath $npm -ArgumentList $args3 -WorkingDirectory $web -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $Logs 'web.log') -RedirectStandardError (Join-Path $Logs 'web.err.log')
  'web            3100  ' + $(if (Wait-Http 'http://127.0.0.1:3100/' 90) { 'up' } else { 'NOT UP (see logs\web.err.log)' })
}

''
'Customer app   http://localhost:3100/app'
'Support desk   http://localhost:3100/console'
'Voice health   http://localhost:8200/health   (needs FortiClient VPN for the models)'
if ($WebPublic) {
  # a brand-new public link takes ~30-60 s before the internet can find it: wait until all three answer
  ''; 'public link    warming up (up to 2 min)...'
  $j = Get-Content (Join-Path $Logs 'public-urls.json') -Raw | ConvertFrom-Json
  $checks = @(($j.web + '/app'), ($j.api + '/api/health'))
  if (-not $NoVoice -and $j.voice) { $checks += ($j.voice + '/health') }
  $end = (Get-Date).AddSeconds(120); $pending = $checks
  while ($pending.Count -and (Get-Date) -lt $end) {
    $pending = @($pending | Where-Object { -not (Wait-Http $_ 1) })
    if ($pending.Count) { Start-Sleep -Seconds 3 }
  }
  'public link    ' + $(if (-not $pending.Count) { 'reachable from the internet' } else { 'still warming up - give it another minute' })
}
if ($WebPublic) { ''; 'PUBLIC LINK    ' + $WebPublic + '/app      <- send this (works while this laptop + VPN stay on)' }
if (-not $NoBrowser) { Start-Process $(if ($WebPublic) { $WebPublic + '/app' } else { 'http://localhost:3100/app' }) }
