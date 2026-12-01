<#
.SYNOPSIS
  Registers DevOpsHub as a permanent Windows Scheduled Task that starts on system boot.
.DESCRIPTION
  This ensures the site runs 24/7 live in the background even if nobody logs into Windows.
#>

param(
    [switch]$Unregister
)

$TaskName = "DevOpsHub-LiveService"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$BatchFile = Join-Path $ScriptDir "start_service_pm2.bat"

if ($Unregister) {
    Write-Host "Unregistering scheduled task: $TaskName..." -ForegroundColor Yellow
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "Task $TaskName removed." -ForegroundColor Green
    return
}

# Check Admin rights
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Warning "Please run PowerShell as Administrator to register this startup service."
    Start-Process powershell.exe "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`"" -Verb RunAs
    return
}

Write-Host "Registering $TaskName to start on system boot..." -ForegroundColor Cyan

$Action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$BatchFile`"" -WorkingDirectory $ScriptDir
$Trigger = New-ScheduledTaskTrigger -AtStartup
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit 0

Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Description "Runs DevOpsHub Monitoring and Live Site automatically on boot" -Force | Out-Null

Write-Host "Successfully registered $TaskName!" -ForegroundColor Green
Write-Host "DevOpsHub will now automatically start and stay live whenever the server/PC turns on." -ForegroundColor Green
