# 자리 비움 실행 동안 Windows 가 절전 모드로 들어가지 않게 붙잡는다 (화면은 꺼져도 됨).
# FlagFile 이 있는 동안, 최대 MaxMinutes 분까지. autopilot.sh 가 켜고 끈다.
param([Parameter(Mandatory=$true)][string]$FlagFile, [int]$MaxMinutes = 600)
Add-Type -Namespace AgentKit -Name Power -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("kernel32.dll")]
public static extern uint SetThreadExecutionState(uint esFlags);
'@
$ES_CONTINUOUS = [uint32]"0x80000000"; $ES_SYSTEM_REQUIRED = [uint32]"0x00000001"
$end = (Get-Date).AddMinutes($MaxMinutes)
try {
  [AgentKit.Power]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED) | Out-Null
  while ((Test-Path -LiteralPath $FlagFile) -and ((Get-Date) -lt $end)) { Start-Sleep -Seconds 60 }
} finally {
  [AgentKit.Power]::SetThreadExecutionState($ES_CONTINUOUS) | Out-Null
}
