# 작업 스케줄러가 부르는 자리 비움 실행기. 지휘자(Claude Code·Codex·Antigravity)를 대화 없는 모드로 켜고 자리 비움 스킬을 실행한다.
# Claude 가 한도·오류로 도중에 끝나면, 마감 전이고 할 일이 남았으면 잠시 기다렸다가 다시 켠다 (상태는 파일에 있어서 이어 감).
param(
  [Parameter(Mandatory=$true)][string]$Project,
  [string]$Duration = "6h",
  [int]$MaxRestarts = 6,
  [int]$RetryWaitMinutes = 30,
  [ValidateSet('claude','codex','agy','copilot')][string]$Conductor = 'claude'
)
$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath $Project
$dir = Join-Path $Project '.agents\autopilot'; New-Item -ItemType Directory -Force -Path $dir | Out-Null
$log = Join-Path $dir ("runner-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmm'))
function Log($m) { "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m | Tee-Object -FilePath $log -Append }
$PID | Set-Content (Join-Path $dir 'runner.pid')

# 작업 스케줄러는 사용자 PATH 를 다 물려받지 않을 수 있다 → 사용자·시스템 PATH 와 흔한 위치를 보충
$env:Path = @([Environment]::GetEnvironmentVariable('Path','Machine'), [Environment]::GetEnvironmentVariable('Path','User'),
  "$env:APPDATA\npm", "$env:APPDATA\fnm\aliases\default", "$env:USERPROFILE\.local\bin", "$env:LOCALAPPDATA\agy\bin", "$env:LOCALAPPDATA\GitHubCopilotCLI") -join ';'
$claude = (Get-Command claude -ErrorAction SilentlyContinue).Source
$codex = (Get-Command codex -ErrorAction SilentlyContinue).Source
$agy = (Get-Command agy -ErrorAction SilentlyContinue).Source
$copilot = (Get-Command copilot -ErrorAction SilentlyContinue).Source
if (-not $copilot -and (Test-Path "$env:LOCALAPPDATA\GitHubCopilotCLI\copilot.exe")) { $copilot = "$env:LOCALAPPDATA\GitHubCopilotCLI\copilot.exe" }
if ($Conductor -eq 'claude' -and -not $claude) { Log "claude 를 찾지 못했습니다 (PATH)"; exit 2 }
if ($Conductor -eq 'codex' -and -not $codex) { Log "codex 를 찾지 못했습니다 (PATH)"; exit 2 }
if ($Conductor -eq 'agy' -and -not $agy) { Log "agy 를 찾지 못했습니다 (PATH)"; exit 2 }
if ($Conductor -eq 'copilot' -and -not $copilot) { Log "copilot 를 찾지 못했습니다 (PATH)"; exit 2 }
$env:AK_CONDUCTOR = $Conductor
# 키트 규칙·스킬을 이 실행에만 싣는다 (ak claude·ak codex·ak agy 와 같은 인자). 지침 문자열에 따옴표가 있어
# Windows PowerShell 5.1 로는 그대로 넘길 수 없다 → conductor-launch.js --run 이 엔진을 실행한다 (@KIT@ 자리에 키트 인자)
$kitHome = if ($env:AGENT_KIT_HOME) { $env:AGENT_KIT_HOME } else { Join-Path $env:USERPROFILE '.aigongbang' }
$launch = Join-Path $kitHome 'bin\conductor-launch.js'
& node $launch $Conductor *> $null
if ($LASTEXITCODE -ne 0) { Log "키트 지휘자 준비가 안 됨 (conductor-launch.js $Conductor 종료코드 $LASTEXITCODE) — node ~/.aigongbang/bin/conductor-setup.js $Conductor"; exit 2 }
if ($Conductor -eq 'codex') {
  # Codex 샌드박스: 프로젝트 폴더 + worktree 폴더(../<저장소>.worktrees)에 쓰기, 의존 서비스를 쓰면 localhost 네트워크
  $wtd = Join-Path (Split-Path $Project -Parent) ((Split-Path $Project -Leaf) + '.worktrees')
  New-Item -ItemType Directory -Force -Path $wtd | Out-Null
  $env:AK_CODEX_ADDDIR = '1'
  $codexArgs = @('exec', '@KIT@', '--json', '--sandbox', 'workspace-write', '--add-dir', $wtd, '-C', $Project, '-c', 'approval_policy=never')
  $cxConf = Join-Path $(if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $env:USERPROFILE '.codex' }) 'config.toml'
  if ((Test-Path $cxConf) -and (Select-String -Path $cxConf -SimpleMatch '[mcp_servers.agent-kit-statusline]' -Quiet)) { $codexArgs += @('-c', 'mcp_servers.agent-kit-statusline.enabled=false') }
  $conf = Join-Path $Project '.agents\project.conf'
  if ((Test-Path $conf) -and (Select-String -Path $conf -Pattern '^(SERVICES_UP="[^"]+"|GITHUB_FLOW="?(solo|team)"?)' -Quiet)) { $codexArgs += @('-c', 'sandbox_workspace_write.network_access=true') }
}
if ($Conductor -eq 'agy') {
  # Antigravity: accept-edits 모드(터미널 샌드박스 없음 — 샌드박스에서는 Git Bash 인 ak 와 커밋이 막힌다). 대화 없는 실행이라
  # 허용 목록(conductor-setup.js agy·agy-perms.js)에 없는 명령은 거부된다. worktree 폴더를 작업 공간에 더한다
  $wtd = Join-Path (Split-Path $Project -Parent) ((Split-Path $Project -Leaf) + '.worktrees')
  New-Item -ItemType Directory -Force -Path $wtd | Out-Null
  $agyArgs = @('@KIT@', '--mode', 'accept-edits', '--add-dir', $wtd, '--output-format', 'stream-json')
}
if ($Conductor -eq 'copilot') {
  $wtd = Join-Path (Split-Path $Project -Parent) ((Split-Path $Project -Leaf) + '.worktrees')
  New-Item -ItemType Directory -Force -Path $wtd | Out-Null
  $copilotArgs = @('@KIT@', '--add-dir', $wtd, '--no-ask-user', '--output-format', 'json')
}
$bash = @($env:AK_GIT_BASH, "$env:ProgramFiles\Git\bin\bash.exe", "${env:ProgramFiles(x86)}\Git\bin\bash.exe", "$env:LOCALAPPDATA\Programs\Git\bin\bash.exe") | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if (-not $bash) { Log "Git Bash(bash.exe) 를 찾지 못했습니다 (AK_GIT_BASH 또는 Git for Windows 설치 확인)"; exit 2 }
$env:CHERE_INVOKING = "1"                      # Git Bash 가 홈 폴더로 이동하지 않게
$env:BASH_DEFAULT_TIMEOUT_MS = '600000'           # 명령 하나 최대 10분 (외부 엔진 위임은 백그라운드로 돈다)
$env:CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS = '0'    # 백그라운드 위임이 끝날 때까지 기다림
$apSh = (Join-Path $kitHome 'bin\autopilot.sh') -replace '\\', '/'
$apQ = $apSh -replace "'", "'\''"
$durQ = $Duration -replace "'", "'\''"

# 잠자기 방지 (이 프로세스가 살아 있는 동안)
Add-Type -Namespace AgentKit -Name Power -MemberDefinition '[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
[AgentKit.Power]::SetThreadExecutionState([uint32]"0x80000001") | Out-Null

$deadline = (Get-Date).AddMinutes([int]((& $bash -c "bash '$apQ' start '$durQ' --scheduled --conductor '$Conductor' >/dev/null; bash '$apQ' time-left") | Select-Object -Last 1))
Log "시작: $Project, 마감 $deadline, 지휘자=$Conductor ($(switch ($Conductor) { 'codex' { $codex } 'agy' { $agy } 'copilot' { $copilot } default { $claude } }))"
try {
  for ($i = 0; $i -le $MaxRestarts; $i++) {
    $argsTxt = if ($i -eq 0) { "$Duration --scheduled" } else { "--scheduled --resume" }
    $out = Join-Path $dir ("{0}-{1}.jsonl" -f $Conductor, (Get-Date -Format 'yyyyMMdd-HHmmss'))
    if ($Conductor -eq 'codex') {
      $prompt = "`$ak:autopilot $argsTxt`n`n(사용자는 자리에 없다.)"
      Log "Codex 실행 ($($i+1)회째): `$ak:autopilot $argsTxt"
      & node $launch codex --run $codex @codexArgs $prompt *> $out
      $runRc = $LASTEXITCODE
      Log "Codex 종료 (코드 $runRc)"
    } elseif ($Conductor -eq 'agy') {
      $prompt = "/ak:autopilot $argsTxt`n`n(사용자는 자리에 없다.)"
      Log "Antigravity 실행 ($($i+1)회째): /ak:autopilot $argsTxt"
      & node $launch agy --run $agy @agyArgs -p $prompt *> $out
      $runRc = $LASTEXITCODE
      Log "Antigravity 종료 (코드 $runRc)"
    } elseif ($Conductor -eq 'copilot') {
      $prompt = "/ak:autopilot $argsTxt`n`n(사용자는 자리에 없다.)"
      Log "Copilot 실행 ($($i+1)회째): /ak:autopilot $argsTxt"
      & node $launch copilot --run $copilot @copilotArgs -p $prompt *> $out
      $runRc = $LASTEXITCODE
      Log "Copilot 종료 (코드 $runRc)"
    } else {
      $prompt = "/ak:autopilot $argsTxt"
      Log "Claude Code 실행 ($($i+1)회째): $prompt"
      & node $launch claude --run $claude -p $prompt '@KIT@' --permission-mode acceptEdits --permission-prompts none --output-format stream-json --verbose *> $out
      $runRc = $LASTEXITCODE
      Log "Claude Code 종료 (코드 $runRc)"
    }
    $state = (& $bash -c "bash '$apQ' status --json") | Select-Object -Last 1
    if ($state -notmatch '"active":true') { Log "자리 비움 실행이 정상 종료됨"; break }
    if ($state -match '"stop":true') { Log "멈춤 요청 → 마무리"; & $bash -c "bash '$apQ' finish '멈춤 요청'" | Out-Null; break }
    $left = [int]((& $bash -c "bash '$apQ' time-left") | Select-Object -Last 1)
    if ($left -le ($RetryWaitMinutes + 20)) { & $bash -c "bash '$apQ' finish '지휘자가 도중에 끝났고 다시 켤 시간이 없음'" | Out-Null; break }
    & $bash -c "bash '$apQ' note - 진행 '지휘자($Conductor)가 도중에 끝남(코드 $runRc, 한도 또는 오류) → ${RetryWaitMinutes}분 뒤 다시 시작'" | Out-Null
    Log "$RetryWaitMinutes 분 뒤 다시 시작"; Start-Sleep -Seconds ($RetryWaitMinutes * 60)
  }
} finally {
  [AgentKit.Power]::SetThreadExecutionState([uint32]"0x80000000") | Out-Null
  Remove-Item (Join-Path $dir 'runner.pid') -ErrorAction SilentlyContinue
  $st = (& $bash -c "bash '$apQ' status --json") | Select-Object -Last 1
  if ($st -match '"active":true') { & $bash -c "bash '$apQ' finish '실행기 종료 (재시작 횟수 소진)'" | Out-Null }
  Log "실행기 끝"
}
