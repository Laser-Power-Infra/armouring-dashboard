# Businessflow Dashboard – hourly Business Flow sync (npm run flow:sync), for Windows Task Scheduler.
# Node only (no Python needed). Runs from the repo root and appends every source's result line to logs\<runner>.log,
# so the Windows-run and the Claude-run can be matched for 3 days (compare-runs.mjs) before the Claude-run is stopped.
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\flow-sync-task\run-flow-sync.ps1 [-Runner windows|claude]
param([ValidateSet("windows", "claude")][string]$Runner = "windows")

$ErrorActionPreference = "Continue"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$logDir = Join-Path $PSScriptRoot "logs"
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir "$Runner.log"

# One run at a time: a run still going when the next hour starts is not doubled.
$lock = Join-Path $logDir "running.lock"
if ((Test-Path $lock) -and ((Get-Item $lock).LastWriteTime -gt (Get-Date).AddMinutes(-50))) {
  Add-Content -Encoding utf8 $log "=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $Runner SKIP previous run still going"
  exit 0
}
Set-Content -Encoding utf8 $lock $Runner
try {
  Set-Location $repo
  $start = Get-Date
  Add-Content -Encoding utf8 $log "=== $($start.ToString('yyyy-MM-dd HH:mm:ss')) $Runner START"
  $out = & node scripts/flow-sync.ts 2>&1 | ForEach-Object { "$_" }
  $code = $LASTEXITCODE
  Add-Content -Encoding utf8 $log $out
  Add-Content -Encoding utf8 $log "=== $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss')) $Runner END exit=$code"
  exit $code
} finally {
  Remove-Item $lock -Force -ErrorAction SilentlyContinue
}
