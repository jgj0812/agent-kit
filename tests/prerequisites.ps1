param([Parameter(Mandatory=$true)][string]$Root)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\..\kit\bin\prerequisites.ps1"
$Root = [IO.Path]::GetFullPath($Root)
New-Item -ItemType Directory -Path $Root | Out-Null
$env:CI = '1'
$env:USERPROFILE = $Root
$env:APPDATA = $Root
$env:LOCALAPPDATA = $Root
$env:FNM_DIR = "$Root\fnm"
$env:Path = $Root
$env:AK_GIT_BASH = "$Root\bash.cmd"
$env:KIT_TEST = $Root
$manifest = "$PSScriptRoot\..\kit\reference\prerequisites.json"
# 실제 사용자·시스템 PATH를 불러오지 않는다.
function Update-KitPath {}
function Assert-KitTest($Ok,$Label) { if (!$Ok) { throw $Label } }
$newBin = "$Root\.aigongbang\bin"
$oldBin = "$Root\.agent-kit\bin"
$moved = Get-KitUpdatedPath 'a;%USERPROFILE%\.agent-kit\bin\;b' $newBin $oldBin
Assert-KitTest ($moved -eq "a;$newBin;b") '기존 PATH 순서 유지'
Assert-KitTest ((Get-KitUpdatedPath "$moved;$oldBin" $newBin $oldBin) -eq $moved) '이전 PATH 중복 제거'
Assert-KitTest ((Get-KitUpdatedPath '' $newBin $oldBin) -eq $newBin) '새 PATH 등록'
function Write-TestCommand($Name,$Line) {
  Set-Content -LiteralPath "$Root\$Name.cmd" -Value "@echo off`r`n$Line" -Encoding ASCII
}
function Expect-KitFailure($Block,$Pattern) {
  try { & $Block } catch {
    if ($_.Exception.Message -match $Pattern) { return }
    throw
  }
  throw "실패 예상: $Pattern"
}
$r = Get-KitReport install $manifest
Assert-KitTest (!$r.ok -and !$r.winget) '빈 환경'
Expect-KitFailure { Invoke-KitPrerequisites -InstallMissing -NodeMethod direct } 'WinGet'
Expect-KitFailure { Invoke-KitPrerequisites -Phase update } '필수'
Write-TestCommand git 'echo git version 2.30.9'
Write-TestCommand bash 'echo bash 3.2.0'
$old = Get-KitReport install $manifest
Assert-KitTest (!$old.tools[0].ok -and !$old.tools[1].ok) '구버전 Git·Bash 거부'
Write-TestCommand winget @'
echo %* >> "%KIT_TEST%\calls"
if "%4"=="Git.Git" (
  echo @echo git version 2.31.0 > "%KIT_TEST%\git.cmd"
  echo @echo bash 4.0.0 > "%KIT_TEST%\bash.cmd"
)
if "%4"=="OpenJS.NodeJS.LTS" echo @echo v22.1.0 > "%KIT_TEST%\node.cmd"
if "%4"=="GitHub.cli" echo @echo gh version 2.0.0 > "%KIT_TEST%\gh.cmd"
exit /b 0
'@
Invoke-KitPrerequisites -InstallMissing -NodeMethod direct -IncludeRecommended
Assert-KitTest (@(Get-Content "$Root\calls").Count -eq 3) '필수와 권장 설치'
foreach ($m in 'fnm','nvm','volta') { Write-TestCommand $m 'exit /b 1' }
Invoke-KitPrerequisites -InstallMissing -NodeMethod fnm -IncludeRecommended
$r = Get-KitReport install $manifest
Assert-KitTest ($r.ok -and $r.managers.Count -eq 3 -and @(Get-Content "$Root\calls").Count -eq 3) '관리자 충돌과 기존 Node 보존'
Write-TestCommand node 'echo v12.0.0'
Expect-KitFailure { Invoke-KitPrerequisites -InstallMissing } 'NodeMethod'
Write-TestCommand node 'exit /b 1'
Write-TestCommand fnm @'
if not "%1 %2"=="install --lts" exit /b 1
mkdir "%FNM_DIR%\aliases\default"
echo stub > "%FNM_DIR%\aliases\default\node.exe"
echo @echo v24.0.0 > "%KIT_TEST%\node.cmd"
exit /b 0
'@
Invoke-KitPrerequisites -InstallMissing -NodeMethod fnm
Assert-KitTest (@(Get-Content "$Root\calls").Count -eq 3) '기존 fnm 재사용'
Expect-KitFailure { Install-KitNode fnm $false } '기본값'
Write-TestCommand gh 'exit /b 1'
Assert-KitTest ((Get-KitReport check $manifest).ok -and (Get-KitReport update $manifest).ok -and (Get-KitReport rollback $manifest).ok) 'gh 없이 조회·업데이트·복구 기준 충족'
Invoke-KitPrerequisites -Phase update -InstallMissing
Assert-KitTest (@(Get-Content "$Root\calls").Count -eq 3) 'gh 없어도 업데이트 점검에서 외부 설치 없음'
Write-TestCommand winget 'exit /b 1'
Expect-KitFailure { Invoke-KitPrerequisites -InstallMissing -IncludeRecommended } '설치 실패'
$file = "$Root\profile.ps1"
Set-Content $file 'original' -Encoding UTF8
1..2 | ForEach-Object { Add-KitProfile $file 'fnm env --shell powershell' }
Assert-KitTest (@(Get-ChildItem $Root -Filter '*.bak').Count -eq 1 -and @(Select-String -Path $file -Pattern 'fnm env').Count -eq 1) '프로필 백업·중복 방지'
