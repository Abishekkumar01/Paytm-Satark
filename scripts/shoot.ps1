# Visual QA: headless Chrome screenshots of every screen at phone (390x844) and desktop (1440x900).
# Usage: powershell -File scripts\shoot.ps1 [-Routes "/,/app"] [-Out <dir>]
param([string]$Routes = '/,/app,/app/money,/app/payments,/app/payments/TXN-24081,/app/shield,/app/shield/golden-hour,/app/cases,/app/grow,/app/grow?tab=credit,/app/grow?tab=insurance,/app/me,/app/saathi,/console,/console/cases,/console/audit',
      [string]$Out = (Join-Path (Split-Path -Parent $PSScriptRoot) 'qa'), [string]$Base = 'http://localhost:3100')
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
New-Item -ItemType Directory -Force $Out | Out-Null
$prof = Join-Path $env:TEMP ('sajag-shoot-' + [guid]::NewGuid())
foreach ($r in $Routes.Split(',')) {
  $name = ($r.Trim('/') -replace '[/?=&]', '_'); if (-not $name) { $name = 'landing' }
  foreach ($v in @(@{n='phone'; s='390,844'}, @{n='desk'; s='1440,900'})) {
    $file = Join-Path $Out "$name.$($v.n).png"
    $a = @('--headless=new', '--disable-gpu', '--hide-scrollbars', "--user-data-dir=$prof", "--window-size=$($v.s)", '--virtual-time-budget=9000', "--screenshot=$file", "$Base$r")
    $p = Start-Process -FilePath $chrome -ArgumentList $a -WindowStyle Hidden -PassThru
    if (-not $p.WaitForExit(40000)) { try { $p.Kill() } catch {} ; "TIMEOUT $r $($v.n)" } else { "ok $file" }
  }
}
Remove-Item -Recurse -Force $prof -ErrorAction SilentlyContinue
