# Install the LPI document map on 192.168.1.242 (run once, in an elevated PowerShell, from LPI_Document_Map\deploy\).
# - Scheduled task "LPI Document Map" starts the service at boot and restarts it if it stops.
# - Scheduled task "LPI Document Map refresh" rebuilds the index every Sunday 02:00 (change -At / -DaysOfWeek as needed).
# - Firewall: port 8742 open for the office LAN (192.168.1.0/24) only.
# The account below must be able to READ \\fileserver (for filling formats and bid packs). A read-only account is enough.
param(
  [string]$ScanFolder = ""                                  # folder with all_files.csv + "Content Scan\" for refresh
)
$cred = Get-Credential -Message "Windows account for the service (read-only on \\fileserver), e.g. DOMAIN\svc-docmap"
$RunAsUser = $cred.UserName
$RunAsPassword = $cred.GetNetworkCredential().Password
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$run = Join-Path $here "run_service.bat"
$ref = Join-Path $here "refresh.bat"

$a1 = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$run`""
$t1 = New-ScheduledTaskTrigger -AtStartup
$s1 = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries
Register-ScheduledTask -TaskName "LPI Document Map" -Action $a1 -Trigger $t1 -Settings $s1 -User $RunAsUser -Password $RunAsPassword -RunLevel Limited -Force

$a2 = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$ref`" `"$ScanFolder`""
$t2 = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 2am
Register-ScheduledTask -TaskName "LPI Document Map refresh" -Action $a2 -Trigger $t2 -User $RunAsUser -Password $RunAsPassword -RunLevel Limited -Force

New-NetFirewallRule -DisplayName "LPI Document Map 8742 (LAN only)" -Direction Inbound -Protocol TCP -LocalPort 8742 `
  -RemoteAddress 192.168.1.0/24 -Action Allow -Profile Domain,Private -ErrorAction SilentlyContinue | Out-Null

Start-ScheduledTask -TaskName "LPI Document Map"
Write-Host "Installed. Open http://192.168.1.242:8742/ from an office PC; health check: http://192.168.1.242:8742/health"
