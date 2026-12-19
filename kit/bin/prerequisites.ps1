# Windows PowerShell 5.1 / PowerShell 7
function Test-KitInteractive {
  return (!$env:CI -and [Environment]::UserInteractive -and ![Console]::IsInputRedirected -and
    [Environment]::GetCommandLineArgs() -notcontains '-NonInteractive')
}

function Find-KitProgram($Name) {
  (Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
}

function Get-FnmRoots {
  @($env:FNM_DIR,"$env:APPDATA\fnm","$env:LOCALAPPDATA\fnm") | Where-Object { $_ } | Select-Object -Unique
}

function Get-KitUpdatedPath($Raw, $Folder, $PreviousFolder) {
  $found = $false
  $parts = foreach ($entry in ($Raw -split ';')) {
    $expanded = [Environment]::ExpandEnvironmentVariables($entry).TrimEnd('\')
    if ($PreviousFolder -and $expanded -eq $PreviousFolder) {
      if (!$found) { $Folder }
      $found = $true
    } elseif ($expanded -eq $Folder.TrimEnd('\')) {
      if (!$found) { $entry }
      $found = $true
    } else { $entry }
  }
  if ($found) { return ($parts -join ';') }
  if (!$Raw) { return $Folder }
  return "$Raw;$Folder"
}

function Add-KitUserPath($Folder, $PreviousFolder = $null) {
  if (!$Folder -or $Folder -match '[\\/]fnm_multishells[\\/]') { return }
  $key = 'HKCU:\Environment'
  $raw = (Get-Item $key).GetValue('Path','','DoNotExpandEnvironmentNames')
  $next = Get-KitUpdatedPath $raw $Folder $PreviousFolder
  if ($next -ceq $raw) { return }
  Set-ItemProperty -Path $key -Name Path -Value $next -Type ExpandString
  [Environment]::SetEnvironmentVariable('AGENT_KIT_ENV_REFRESH','1','User')
  [Environment]::SetEnvironmentVariable('AGENT_KIT_ENV_REFRESH',$null,'User')
  Write-Host "사용자 PATH에 추가했습니다. 새 터미널에서 확인하세요. $Folder"
}

function Add-KitFnmPath {
  foreach ($root in Get-FnmRoots) {
    $folder = "$root\aliases\default"
    if (Test-Path -LiteralPath "$folder\node.exe" -PathType Leaf) {
      Add-KitUserPath $folder
      return
    }
  }
}

function Update-KitPath {
  $paths = @([Environment]::GetEnvironmentVariable('Path','Machine'),
    [Environment]::GetEnvironmentVariable('Path','User')) -join ';'
  $dirs = @([Environment]::ExpandEnvironmentVariables($paths) -split ';')
  $dirs += @("$env:ProgramFiles\Git\cmd","$env:LOCALAPPDATA\Programs\Git\cmd",
    "$env:ProgramFiles\GitHub CLI","$env:LOCALAPPDATA\Microsoft\WinGet\Links",
    "$env:LOCALAPPDATA\Microsoft\WindowsApps",$env:NVM_HOME,$env:NVM_SYMLINK,
    "$env:LOCALAPPDATA\Volta\bin","$env:LOCALAPPDATA\agy\bin","$env:LOCALAPPDATA\GitHubCopilotCLI")
  if ($env:VOLTA_HOME) { $dirs += "$env:VOLTA_HOME\bin" }
  foreach ($root in Get-FnmRoots) { $dirs += "$root\aliases\default" }
  $dirs += "$env:ProgramFiles\nodejs"
  foreach ($dir in $dirs) {
    if ($dir -and $env:Path.Split(';') -notcontains $dir -and (Test-Path -LiteralPath $dir -PathType Container)) {
      $env:Path += ";$dir"
    }
  }
  $git = Find-KitProgram git
  $candidates = @($env:AK_GIT_BASH)
  if ($git) {
    $folder = Split-Path $git
    $candidates += @("$folder\bash.exe","$folder\..\bin\bash.exe")
  }
  $candidates += @("$env:ProgramFiles\Git\bin\bash.exe","$([Environment]::GetEnvironmentVariable('ProgramFiles(x86)'))\Git\bin\bash.exe",
    "$env:LOCALAPPDATA\Programs\Git\bin\bash.exe")
  $env:AK_GIT_BASH = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) } |
    Select-Object -First 1
}

function Get-KitVersion($Name) {
  $ErrorActionPreference = 'SilentlyContinue'
  $exe = Find-KitProgram $Name
  $params = @('--version')
  if ($Name -eq 'bash') { $exe = $env:AK_GIT_BASH }
  if ($Name -eq 'unzip') { $exe = $env:AK_GIT_BASH; $params = @('-c','unzip -v') }
  if ($exe) {
    try {
      $lines = & $exe @params 2>$null
      if ($LASTEXITCODE -eq 0 -and "$lines" -match '\d+\.\d+(?:\.\d+)?') { return $Matches[0] }
    } catch {}
  }
}

function Get-KitReport($Phase,$Manifest) {
  $spec = Get-Content -Raw -LiteralPath $Manifest -Encoding UTF8 | ConvertFrom-Json
  $required = $spec.$Phase
  if ($spec.schema -ne 1 -or $required -isnot [array] -or $required -cnotcontains 'node') {
    throw '요구사항 형식을 확인하세요. 최신 ZIP으로 다시 설치하세요.'
  }
  $names = @($required)
  if ($Phase -eq 'install') { $names += $spec.optional }
  $tools = foreach ($name in $names) {
    if ($name -isnot [string] -or $name -cnotin 'git','bash','node','npm','gh','unzip') {
      throw "지원하지 않는 프로그램: $name"
    }
    $min = $spec.minimum.$name
    if (($min -or $name -in 'git','bash','node') -and $min -notmatch '^\d+\.\d+\.\d+$') {
      throw "최소 버전 형식 오류: $name"
    }
    $v = Get-KitVersion $name
    $ok = [bool]$v -and (!$min -or [version]($v + '.0') -ge [version]$min)
    [pscustomobject]@{name=$name; required=$required -contains $name; version=$v; minimum=$min; ok=$ok}
  }
  $engines = [ordered]@{}
  if ($Phase -eq 'install') {
    foreach ($engine in $spec.engines) {
      if ($engine -notin 'codex','claude','agy','copilot') { throw '엔진 목록 오류' }
      $engines[$engine] = [bool](Find-KitProgram $engine)
    }
  }
  $managers = @('fnm','nvm','volta' | Where-Object { Find-KitProgram $_ })
  $active = Find-KitProgram node
  $method = switch -Regex ($active) {
    'fnm_multishells|[\\/]fnm[\\/]|[\\/]aliases[\\/]default' { 'fnm'; break }
    '[\\/]volta[\\/]' { 'Volta'; break }
    default {
      if ($active -and $env:NVM_SYMLINK -and (Split-Path $active) -eq $env:NVM_SYMLINK) { 'nvm-windows' }
      elseif ($active) { '일반 설치' }
    }
  }
  [pscustomobject]@{
    ok = !($tools | Where-Object { $_.required -and !$_.ok })
    platform = 'win32'; powershell = "$($PSVersionTable.PSVersion)"; winget = [bool](Find-KitProgram winget)
    tools = @($tools); engines = $engines; managers = $managers; nodePath = $active; nodeMethod = $method
  }
}

function Show-KitReport($Report) {
  Write-Host "[실행 환경 확인] Windows / PowerShell $($Report.powershell) / WinGet $($Report.winget)"
  foreach ($tool in $Report.tools) {
    $mark = if ($tool.ok) { '✅' } else { '❌' }
    $label = if ($tool.required) { '필수' } else { '선택' }
    $need = if (!$tool.ok -and $tool.minimum) { "최소 $($tool.minimum)" }
    Write-Host "  $mark $($tool.name) $($tool.version) $label $need"
  }
  foreach ($entry in $Report.engines.GetEnumerator()) {
    $mark = if ($entry.Value) { '✅' } else { '❌' }
    Write-Host "  $mark $($entry.Key)"
  }
  Write-Host "Node.js ($($Report.nodeMethod)) 경로 $($Report.nodePath) / 관리자 $($Report.managers -join ', ')"
  if ($Report.managers.Count -gt 1) { Write-Host '버전 관리자가 여러 개입니다. PATH 우선순위를 확인하세요.' }
  $help = @{
    git='Git for Windows (git-scm.com)'; bash='Git Bash (Git for Windows) 또는 AK_GIT_BASH 경로'
    node='Node.js LTS (nodejs.org) 또는 버전 관리자에서 호환 버전 선택'
    gh='GitHub CLI (cli.github.com)'; npm='Node.js에 포함된 npm'; unzip='Git Bash에서 unzip -v 확인'
  }
  foreach ($tool in $Report.tools) {
    if (!$tool.ok) { Write-Host "  $($help[$tool.name])" }
  }
  if (!$Report.ok) {
    if (!$Report.winget) { Write-Host 'WinGet은 Microsoft Store에서 앱 설치 관리자를 설치하세요.' }
  }
}

function Install-KitPackage($Id) {
  if (!(Find-KitProgram winget)) { throw "WinGet이 없습니다. $Id 패키지를 직접 설치하세요." }
  Write-Host "$Id 설치 중 시스템 폴더에 쓰기 위해 관리자 권한을 요청할 수 있습니다."
  & winget install --exact --id $Id --source winget --disable-interactivity
  if ($LASTEXITCODE -ne 0) { throw "$Id 설치 실패. 직접 설치한 뒤 다시 점검하세요." }
  Update-KitPath
}

function Add-KitProfile($File,$Line) {
  $encoding = New-Object Text.UTF8Encoding($false)
  if (Test-Path -LiteralPath $File) {
    $reader = [IO.File]::OpenText($File)
    try {
      $existing = $reader.ReadToEnd()
      $encoding = $reader.CurrentEncoding
    } finally { $reader.Dispose() }
    if ($existing -match '(?m)^[^#\r\n]*\bfnm\s+env\b') { return }
    Copy-Item -LiteralPath $File -Destination "$File.ak-$([guid]::NewGuid()).bak"
  } else { New-Item -ItemType Directory -Force -Path (Split-Path $File) | Out-Null }
  [IO.File]::AppendAllText($File,"`n$Line`n",$encoding)
}

function Install-KitNode($Method,$Interactive) {
  if (!$Method) {
    if (!$Interactive) { throw 'Node.js 설치 방법을 -NodeMethod fnm 또는 direct로 지정하세요.' }
    $choice = Read-Host 'Node.js 설치 방식 [1] fnm 사용(기존 fnm 우선) [2] LTS 직접 설치 [3] 직접 설치 후 재점검 [4] 취소'
    switch ($choice) {
      '1' { $Method = 'fnm' }
      '2' { $Method = 'direct' }
      '3' { Read-Host '설치 후 Enter' | Out-Null; return }
      default { throw '설치를 취소했습니다.' }
    }
  }
  if ($Method -eq 'direct') { Install-KitPackage 'OpenJS.NodeJS.LTS'; return }
  if (!(Find-KitProgram fnm)) { Install-KitPackage 'Schniz.fnm' }
  $root = Get-FnmRoots | Where-Object { Test-Path "$_\node-versions" } | Select-Object -First 1
  if (!$root) { $root = Get-FnmRoots | Select-Object -First 1 }
  if (Test-Path -LiteralPath "$root\aliases\default") {
    throw '기존 fnm 기본값을 유지합니다. fnm list로 호환 버전을 확인하고 선택하세요.'
  }
  $versions = @(Get-ChildItem -LiteralPath "$root\node-versions" -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^v\d+\.\d+\.\d+$' -and (Test-Path "$($_.FullName)\installation\node.exe") })
  if ($versions.Count) {
    Write-Host "설치된 버전 $($versions.Name -join ', ')"
    if (!$Interactive) { throw 'fnm default <버전>으로 기본값을 선택하세요.' }
    $selected = Read-Host '기본 버전(v 포함)'
    if ($selected -notin $versions.Name) { throw '기본 버전을 변경하지 않았습니다.' }
    & fnm default $selected
  } else {
    & fnm install --lts
  }
  if ($LASTEXITCODE -ne 0) { throw 'fnm 설정 실패' }
  Update-KitPath
  if (!(Test-Path -LiteralPath "$root\aliases\default\node.exe")) {
    throw 'fnm list를 확인하고 fnm default <버전>으로 기본값을 선택하세요.'
  }
  if ($Interactive -and (Get-KitVersion node)) {
    if ((Read-Host "현재 PowerShell 프로필($($PROFILE.CurrentUserCurrentHost))에 fnm 설정 추가? [y/N]") -match '^y(es)?$') {
      Add-KitProfile $PROFILE.CurrentUserCurrentHost 'fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression'
    }
    if ((Read-Host 'Git Bash ~/.bashrc에 fnm 설정 추가? [y/N]') -match '^y(es)?$') {
      Add-KitProfile "$env:USERPROFILE\.bashrc" 'eval "$(fnm env --use-on-cd --shell bash)"'
    }
  }
}

function Invoke-KitPrerequisites {
  param($Phase='install',$Manifest="$PSScriptRoot\..\reference\prerequisites.json",
    [switch]$CheckOnly,[switch]$Json,[switch]$InstallMissing,[switch]$IncludeRecommended,$NodeMethod)
  $interactive = Test-KitInteractive
  $attempted = $false
  $repairNode = $false
  while ($true) {
    Update-KitPath
    $report = Get-KitReport $Phase $Manifest
    if ($Json) { $report | ConvertTo-Json -Depth 6 -Compress } else { Show-KitReport $report }
    if ($CheckOnly) { if (!$report.ok) { exit 1 }; return }
    $missing = @($report.tools | Where-Object { !$_.ok -and $_.required } | ForEach-Object { $_.name })
    $wantGh = $Phase -eq 'install' -and ($report.tools | Where-Object { $_.name -eq 'gh' -and !$_.ok })
    $offerGh = $wantGh -and ($IncludeRecommended -or ($interactive -and !$InstallMissing -and !$attempted))
    if (!$missing.Count -and !$offerGh) {
      if ($repairNode -and $Phase -eq 'update' -and $report.nodeMethod -eq 'fnm') { Add-KitFnmPath }
      return
    }
    if ($attempted) { throw '재점검 실패. 필요한 프로그램을 직접 설치하거나 활성 버전을 확인하세요.' }
    if (!$InstallMissing) {
      if (!$interactive) { throw '필수 프로그램을 먼저 설치하세요.' }
      if ($Phase -eq 'install') {
        $answer = Read-Host '[1] 필수만 설치·계속 [2] 필수 + 권장 설치 [3] 직접 설치 후 재점검 [4] 취소'
        if ($answer -eq '2') { $IncludeRecommended = $true }
        elseif ($answer -eq '3') { continue }
        elseif ($answer -ne '1') { throw '설치를 취소했습니다.' }
      } else {
        $answer = Read-Host '[1] 자동 설치 [2] 직접 설치 후 재점검 [3] 업데이트 취소'
        if ($answer -eq '2') { continue }
        if ($answer -ne '1') { throw '업데이트를 취소했습니다.' }
      }
    }
    $attempted = $true
    if ('git' -in $missing -or 'bash' -in $missing) { Install-KitPackage 'Git.Git' }
    if ('node' -in $missing) { $repairNode = $true; Install-KitNode $NodeMethod $interactive }
    if ('gh' -in $missing -or ($wantGh -and $IncludeRecommended)) { Install-KitPackage 'GitHub.cli' }
  }
}
