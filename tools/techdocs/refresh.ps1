# Refresh the TECH-DOCS master (GTP / CSD / drum drawing + comparative) on this PC.
# Read-only on every Google Sheet, the ERP API and the file server; writes only under $env:LPI_TECH_MASTER.
# Nothing is uploaded anywhere. Code lives here; data and outputs never enter the repo.
#
#   powershell -ExecutionPolicy Bypass -File tools\techdocs\refresh.ps1 [-Utility "TPCODL,PGCIL"] [-SkipFetch] [-SkipParse]
param(
    [string]$Utility = "",
    [switch]$SkipFetch,
    [switch]$SkipParse,
    [switch]$NoPdf
)
$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..\..")
if (-not $env:LPI_TECH_MASTER) { $env:LPI_TECH_MASTER = Join-Path $env:USERPROFILE "Desktop\server_242\LPI_Tech_Master" }
$out = $env:LPI_TECH_MASTER
New-Item -ItemType Directory -Force (Join-Path $out "_work") | Out-Null

Push-Location $repo
try {
    if (-not $SkipFetch) {
        # 1. Sheets + ERP item master -> _work/sheets (read-only service account; .env.local holds the key path)
        npx tsx --env-file=.env.local tools/techdocs/fetch_inputs.ts "$out"
        if ($LASTEXITCODE -ne 0) { throw "fetch_inputs failed" }
        npx tsx --env-file=.env.local tools/techdocs/fetch_inputs.ts "$out" erp
    }
} finally { Pop-Location }

Push-Location (Join-Path $repo "tools\techdocs")
try {
    if (-not $SkipParse) {
        # 2. Index of past GTP / CSD / DD files (from the server scan) and parse of past GTPs into the cache
        python -m techmaster.pastdocs
        python -m techmaster.parse_all
    }
    # 3. Build (newest quotations first, utility by utility) + index + comparative report + README
    $args2 = @()
    if ($Utility) { $args2 += @("--utility", $Utility) }
    if ($NoPdf) { $args2 += "--no-pdf" }
    python -m techmaster.build @args2
    if ($LASTEXITCODE -ne 0) { throw "build failed" }
} finally { Pop-Location }
Write-Host "Done. Outputs in $out (tech_master.csv / tech_master.sqlite / COMPARATIVE_REPORT.xlsx / README.txt)"
