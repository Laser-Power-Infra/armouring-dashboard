# Registers the hourly "Businessflow Sync (Hourly)" task, the same way "Downloads Tidy (Office PC)" is set up.
# Run once in PowerShell on the machine that will run it (office server 192.168.1.242 first; else Puja's office PC):
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\flow-sync-task\install-task.ps1
# Remove:  Unregister-ScheduledTask -TaskName "Businessflow Sync (Hourly)" -Confirm:$false
$name = "Businessflow Sync (Hourly)"
$script = Join-Path $PSScriptRoot "run-flow-sync.ps1"
$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`" -Runner windows" `
  -WorkingDirectory (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
# Every hour, all day, every day (the 1-hour "last synced" limit holds day and night). First run at the next full hour.
$first = (Get-Date).Date.AddHours((Get-Date).Hour + 1)
$trigger = New-ScheduledTaskTrigger -Once -At $first -RepetitionInterval (New-TimeSpan -Hours 1)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 45) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
  -Description "Businessflow Dashboard: npm run flow:sync every hour (tools/flow-sync-task)" -Force | Out-Null
Get-ScheduledTask -TaskName $name | Select-Object TaskName, State
"First run: $first"
