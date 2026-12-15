<#
.SYNOPSIS
  Register (or remove) a Windows Task Scheduler job that runs the research
  daemon for The Rotten Potato every 30 minutes.

.DESCRIPTION
  The hosting plan has no cron, so scheduling lives on the owner's machine.
  This script creates one user-level task. It does not need administrator
  rights and it does not start the task by itself.

  The task runs:
    bun run scripts/research-daemon.ts --live --cycles 1 --steps newsroom,discovery,drafts,reviews,scores,catalog,health,summary

  That is one bounded cycle: fetch a few feeds, check source health, write a
  summary, exit. The daemon never publishes an article and never sends mail.

  Registering a task changes a system setting. Run this yourself, and read
  docs/AUTOMATION_SCHEDULING.md first. Use -Unregister to remove it.

.PARAMETER TaskName
  Task name. Default: RottenPotatoResearch.

.PARAMETER Minutes
  Interval in minutes. Default: 30.

.PARAMETER BunPath
  Full path to bun.exe. Default: whichever `Get-Command bun` finds, then
  $env:FREEBUFF_BUN, then common per-user install paths (including the
  desktop app's bundled bun.exe).

.PARAMETER Unregister
  Remove the task instead of creating it.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-task.ps1

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-task.ps1 -Unregister
#>

param(
  [string]$TaskName = 'RottenPotatoResearch',
  [int]$Minutes = 30,
  [string]$BunPath = '',
  [switch]$Unregister
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

if ($Unregister) {
  if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "Removed scheduled task '$TaskName'."
  } else {
    Write-Host "No scheduled task named '$TaskName'."
  }
  exit 0
}

# -Unregister only removes the named task; it does not change anything else.

if (-not $BunPath) {
  $bun = Get-Command bun -ErrorAction SilentlyContinue
  if ($bun) {
    $BunPath = $bun.Source
  } elseif ($env:FREEBUFF_BUN -and (Test-Path $env:FREEBUFF_BUN)) {
    $BunPath = $env:FREEBUFF_BUN
  } else {
    # Common install locations. PowerShell's PATH often does not include the
    # folder a desktop app uses for its bundled bun.exe.
    $candidates = @(
      (Join-Path $env:LOCALAPPDATA 'Programs\@codebufffreebuff-desktop\resources\bun\bun.exe'),
      (Join-Path $env:USERPROFILE '.bun\bin\bun.exe')
    )
    foreach ($candidate in $candidates) {
      if ($candidate -and (Test-Path $candidate)) {
        $BunPath = $candidate
        break
      }
    }
  }
}

if (-not $BunPath -or -not (Test-Path $BunPath)) {
  throw 'bun.exe was not found. Pass -BunPath "C:\path\to\bun.exe".'
}

if (-not (Test-Path (Join-Path $repo 'scripts/research-daemon.ts'))) {
  throw "Run this from the project checkout: $repo does not look like The Rotten Potato."
}

# The task redirects output to .data\logs\task.log; make sure the folder exists
# before Task Scheduler runs cmd.exe for the first time.
New-Item -ItemType Directory -Force -Path (Join-Path $repo '.data\logs') | Out-Null

# cmd.exe keeps the working directory and lets bun's own argument parsing work.
$arguments = '/c ""{0}" run scripts/research-daemon.ts --live --cycles 1 --steps newsroom,discovery,drafts,reviews,scores,catalog,health,summary --log ".data\logs" >> ".data\logs\task.log" 2>&1"' -f $BunPath
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument $arguments -WorkingDirectory $repo
$trigger = New-ScheduledTaskTrigger -Once -At ((Get-Date).AddMinutes(2)) -RepetitionInterval (New-TimeSpan -Minutes $Minutes) -RepetitionDuration ([TimeSpan]::MaxValue)
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 20)

$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description 'The Rotten Potato: one bounded research cycle every N minutes. Never publishes.' | Out-Null

Write-Host "Registered '$TaskName': every $Minutes minutes, as $env:USERNAME, no admin rights."
Write-Host "First run: $((Get-Date).AddMinutes(2).ToString('HH:mm')) (about two minutes from now)."
Write-Host "Check it with:  Get-ScheduledTaskInfo -TaskName $TaskName"
Write-Host "Run it now:     Start-ScheduledTask -TaskName $TaskName"
Write-Host "Remove it with: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-task.ps1 -Unregister"
