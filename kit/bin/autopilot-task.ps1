# 자리 비움 실행(/autopilot)을 Windows 작업 스케줄러에 등록·해제·조회한다. /autopilot schedule 이 부른다.
#   등록:  autopilot-task.ps1 -Project <경로> -At 01:00 -Duration 6h [-Daily|-Weekdays|-Once] [-Conductor claude|codex|agy|copilot]
#   해제:  autopilot-task.ps1 -Project <경로> -Remove
#   조회:  autopilot-task.ps1 -List
param(
  [string]$Project, [string]$At, [string]$Duration = "6h", [ValidateSet('claude','codex','agy','copilot')][string]$Conductor = 'claude',
  [switch]$Daily, [switch]$Weekdays, [switch]$Once, [switch]$Remove, [switch]$List
)
$ErrorActionPreference = 'Stop'
$folder = '\agent-kit\'
if ($List) {
  Get-ScheduledTask -TaskPath $folder -ErrorAction SilentlyContinue | ForEach-Object {
    $i = $_ | Get-ScheduledTaskInfo
    [pscustomobject]@{ 이름 = $_.TaskName; 다음실행 = $i.NextRunTime; 마지막실행 = $i.LastRunTime; 결과 = $i.LastTaskResult; 실행 = ($_.Actions | Select-Object -First 1).Arguments }
  } | Format-List
  exit 0
}
if (-not $Project) { throw "-Project 가 필요합니다" }
$Project = (Resolve-Path -LiteralPath $Project).Path
$sha = [Security.Cryptography.SHA256]::Create()
try {
  $bytes = [Text.Encoding]::UTF8.GetBytes($Project.TrimEnd('\').ToLowerInvariant())
  $key = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '').Substring(0, 16)
} finally { $sha.Dispose() }
$legacy = 'autopilot-' + ((Split-Path $Project -Leaf) -replace '[^A-Za-z0-9_-]', '_')
$name = $legacy + '-' + $key
$old = Get-ScheduledTask -TaskPath $folder -TaskName $legacy -ErrorAction SilentlyContinue
if ($old -and $old.Actions.Count -eq 1 -and $old.Actions[0].WorkingDirectory -eq $Project) {
  if (-not $Remove) { throw "기존 예약을 먼저 -Remove 로 해제하세요: $legacy" }
  $name = $legacy
}
if ($Remove) { Unregister-ScheduledTask -TaskPath $folder -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue; "해제: $name"; exit 0 }
if (-not $At) { throw "-At (예: 01:00) 이 필요합니다" }

$kitHome = if ($env:AGENT_KIT_HOME) { $env:AGENT_KIT_HOME } else { Join-Path $env:USERPROFILE '.aigongbang' }
$runner = Join-Path $kitHome 'bin\autopilot-run.ps1'
$psExe = (Get-Command powershell.exe).Source
$arg = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runner`" -Project `"$Project`" -Duration $Duration -Conductor $Conductor"
$action = New-ScheduledTaskAction -Execute $psExe -Argument $arg -WorkingDirectory $Project
$time = [datetime]::ParseExact($At, 'HH:mm', $null)
$trigger = if ($Once) { $t = (Get-Date).Date.Add($time.TimeOfDay); if ($t -le (Get-Date)) { $t = $t.AddDays(1) }; New-ScheduledTaskTrigger -Once -At $t }
           elseif ($Weekdays) { New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At $time }
           else { New-ScheduledTaskTrigger -Daily -At $time }
# 절전 중이면 깨워서 실행, 전원 어댑터가 빠져도 계속, 같은 작업이 돌고 있으면 새로 시작하지 않음
$settings = New-ScheduledTaskSettingsSet -WakeToRun -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 23)
# 로그인한 사용자 권한으로 (Claude·Codex·agy 로그인 정보를 그대로 씀). 로그인돼 있지 않으면 실행되지 않는다
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskPath $folder -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
$next = (Get-ScheduledTask -TaskPath $folder -TaskName $name | Get-ScheduledTaskInfo).NextRunTime
"등록: $name — 다음 실행 $next, 기간 $Duration, 지휘자 $Conductor"
"주의: PC 가 켜져 있거나 절전 상태여야 하고(꺼져 있으면 안 됨), 이 사용자로 로그인돼 있어야 합니다."
"      Windows 설정 > 전원 > '절전 해제 타이머 허용' 이 켜져 있어야 절전에서 깨어납니다."
