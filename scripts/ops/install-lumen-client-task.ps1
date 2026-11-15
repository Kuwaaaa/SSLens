param([string]$InstallDirectory = "$env:LOCALAPPDATA\lumen\ops")
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $InstallDirectory | Out-Null
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls.exe $InstallDirectory /inheritance:r /grant:r "${identity}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Cannot protect task script directory' }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'pull-lumen-backup.ps1') -Destination $InstallDirectory -Force
$script = Join-Path $InstallDirectory 'pull-lumen-backup.ps1'
$action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 30)
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 3) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'lumen VPS backup and public health' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Pull private hourly recovery archives; verify external HTTPS, WebSocket entry and certificate expiry. Runs while this Windows user is logged in.' -Force | Select-Object TaskName, State
Start-ScheduledTask -TaskName 'lumen VPS backup and public health'
