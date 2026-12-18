# Paytm Satark: one-time setup. Needs uv (https://docs.astral.sh/uv), Node 20+, and nothing else.
# The framework pins numpy 1.26.4, which needs Python <= 3.12, so both venvs use a uv-managed Python 3.11.
$Root = Split-Path -Parent $PSScriptRoot
$Fdx = Join-Path (Split-Path -Parent $Root) 'Full Duplex Architecture Framework Plug and Play'

Push-Location (Join-Path $Root 'backend')
if (-not (Test-Path '.venv\Scripts\python.exe')) { uv venv --python 3.11 .venv }
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
Pop-Location

Push-Location $Fdx
if (-not (Test-Path '.venv\Scripts\python.exe')) { uv venv --python 3.11 .venv }
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
if (-not (Test-Path 'env\fdx.env')) { Copy-Item 'env\fdx.env.example' 'env\fdx.env' }
Pop-Location

Push-Location (Join-Path $Root 'web')
npm install
npm run build
Pop-Location
'Setup done. Next: scripts\start-all.ps1'
