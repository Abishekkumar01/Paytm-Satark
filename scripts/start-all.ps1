# Paytm Satark: starts everything, hidden, each with a log in bharosa\logs\:
#   Satark API (FastAPI) :8020  ->  full-duplex voice stack :8244/:8270/:8200 (brain = our API)  ->  web :3100
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\start-all.ps1 [-Dev] [-NoVoice] [-NoBrowser]
#   -Dev      run the web app with `next dev` (hot reload) instead of the production build
#   -NoVoice  skip the voice stack (chat still works; voice needs the office VPN)
param([switch]$Dev, [switch]$NoVoice, [switch]$NoBrowser)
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

# 2. the full-duplex voice stack (framework used in place, unchanged; our brain + domain pack via environment) -------
if (-not $NoVoice) {
  if (-not (Test-Path (Join-Path $Fdx '.venv\Scripts\python.exe'))) { 'voice          framework venv missing: run scripts\setup-all.ps1' }
  else {
    $env:FDX_BRAIN = 'http'
    $env:FDX_BRAIN_URL = 'http://127.0.0.1:8020/api/voice_turn'
    $env:FDX_BRAIN_TIMEOUT = '30'
    $env:FDX_DOMAIN_PACK = (Join-Path $Root 'voice\pack.json')
    $env:FDX_PRONOUNCE = (Join-Path $Root 'voice\pronounce.json')
    $env:FDX_ALLOWED_ORIGINS = 'http://localhost:3100,http://127.0.0.1:3100,http://localhost:8200'
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Fdx 'run\start.ps1') -NoBrowser
  }
}

# 3. the web app ---------------------------------------------------------------------------------------------------
$web = Join-Path $Root 'web'
if (Listening 3100) { 'web            3100  already running' } else {
  $npm = (Get-Command npm.cmd).Source
  if ($Dev) { $args3 = @('run', 'dev', '--', '-p', '3100') }
  else {
    if (-not (Test-Path (Join-Path $web '.next\BUILD_ID'))) {
      'web            building (first run, ~1 min)...'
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
if (-not $NoBrowser) { Start-Process 'http://localhost:3100' }
