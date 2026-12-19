# Paytm Satark: one-click demo runner (used by "Paytm Satark - START.bat").
#  1. starts everything (API, voice, web) with a fresh public link
#  2. copies the link to the clipboard and opens it in the browser
#  3. keeps the laptop awake and restarts the API / web if they ever stop
#  Press Q in this window to stop everything. Closing the window leaves the app running.
param([switch]$NoWait)
$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $PSScriptRoot
$Logs = Join-Path $Root 'logs'
try { Start-Transcript -Path (Join-Path $Logs 'demo.log') -Force | Out-Null } catch { }
try { $Host.UI.RawUI.WindowTitle = 'Paytm Satark - running (press Q to stop)' } catch { }

function Line($t, $c = 'Gray') { Write-Host $t -ForegroundColor $c }
function Up($url) { try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 4 $url).StatusCode -lt 500 } catch { $false } }

Line ''
Line '  ==============================================' Cyan
Line '     PAYTM SATARK  -  starting your demo...' Cyan
Line '  ==============================================' Cyan
Line ''
if (-not (Test-Connection -ComputerName 10.48.242.4 -Count 1 -Quiet -ErrorAction SilentlyContinue)) {
  Line '  !! VPN is NOT connected. Connect FortiClient now, or Meera will not hear/speak (chat still works).' Yellow
  Line ''
}

& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root 'scripts\start-all.ps1') -Share -NoBrowser

$link = 'http://localhost:3100/app'
try {
  $j = Get-Content (Join-Path $Logs 'public-urls.json') -Raw | ConvertFrom-Json
  if ($j.web) { $link = $j.web + '/app' }
} catch { }
try { Set-Clipboard -Value $link } catch { }

Line ''
Line '  ==============================================================' Green
Line '   READY.  Your demo link (already copied - just paste it):' Green
Line ''
Line ('     ' + $link) White
Line ''
Line '   On this laptop:  http://localhost:3100/app' Green
Line '   Support desk:    http://localhost:3100/console' Green
Line '  ==============================================================' Green
Line ''
if ($link -like 'http://localhost*') { Line '  (Public link could not be created - check the internet. Local demo works.)' Yellow }
Start-Process $link
if ($NoWait) { try { Stop-Transcript | Out-Null } catch { }; return }

# keep the laptop awake while this window is open, and heal the API / web if they stop
Add-Type -Namespace Satark -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
Line '  Keep this window open during the demo. Press Q to stop everything.' DarkGray
$last = Get-Date
while ($true) {
  [void][Satark.Power]::SetThreadExecutionState([uint32]'0x80000003')   # continuous | system | display awake
  if ([Console]::KeyAvailable) {
    $k = [Console]::ReadKey($true)
    if ($k.Key -eq 'Q') {
      Line ''; Line '  Stopping everything...' Yellow
      & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root 'scripts\stop-all.ps1')
      Line '  Stopped. You can close this window.' Yellow
      break
    }
  }
  if (((Get-Date) - $last).TotalSeconds -ge 20) {
    $last = Get-Date
    if (-not (Up 'http://127.0.0.1:8020/api/health') -or -not (Up 'http://127.0.0.1:3100/')) {
      Line ((Get-Date -Format 'HH:mm:ss') + '  something stopped - restarting it (link stays the same)...') Yellow
      # its own hidden process (a pipe here would be inherited by the servers and never close)
      $p = Start-Process powershell -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $Root 'scripts\start-all.ps1'), '-NoVoice', '-NoBrowser') -WindowStyle Hidden -PassThru
      [void]$p.WaitForExit(180000)
      Line ((Get-Date -Format 'HH:mm:ss') + '  back up.') Green
    }
  }
  Start-Sleep -Milliseconds 400
}
[void][Satark.Power]::SetThreadExecutionState([uint32]'0x80000000')
