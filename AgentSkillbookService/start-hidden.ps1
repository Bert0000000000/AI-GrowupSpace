$ErrorActionPreference = 'SilentlyContinue'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $Here
$Server = Join-Path $RepoRoot 'src\server.mjs'
if (-not (Test-Path $Server)) { exit 1 }

try {
  $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8799/api/health' -TimeoutSec 2
  if ($health -and $health.ok) { exit 0 }
} catch { }

$Node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $Node) {
  $Node = @('C:\Program Files\nodejs\node.exe') | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $Node) { exit 1 }

Start-Process -FilePath $Node -ArgumentList @($Server, '--no-open') -WorkingDirectory $RepoRoot -WindowStyle Hidden
exit 0
