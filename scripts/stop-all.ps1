# Paytm Satark: stops what start-all started (only the processes listening on OUR ports; nothing else is touched).
$Root = Split-Path -Parent $PSScriptRoot
$Fdx = Join-Path (Split-Path -Parent $Root) 'Full Duplex Architecture Framework Plug and Play'
foreach ($port in 3100, 8020) {
  $owners = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
  if (-not $owners) { "$port  not running"; continue }
  foreach ($procId in $owners) {
    # next start runs under node launched by npm.cmd: stop the listener and its parent chain only
    try { Stop-Process -Id $procId -Force -ErrorAction Stop; "$port  stopped (pid $procId)" } catch { "$port  could not stop pid $procId" }
  }
}
if (Test-Path (Join-Path $Fdx 'run\stop.ps1')) { & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Fdx 'run\stop.ps1') }
$pidFile = Join-Path $Root 'logs\tunnels.pids'
if (Test-Path $pidFile) {
  Get-Content $pidFile | ForEach-Object { try { Stop-Process -Id ([int]$_) -Force -ErrorAction Stop; "tunnel stopped (pid $_)" } catch { } }
  Remove-Item $pidFile -Force
}
Add-Content (Join-Path $Root 'logs\launcher.log') ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' stop-all')
