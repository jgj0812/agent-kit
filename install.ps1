# Agent Kit installer for Windows (PowerShell 5.1+ / 7+)
# Usage:  powershell -ExecutionPolicy Bypass -File .\install.ps1 [-RegisterCodexMcp] [-NoStatusLine] [-NoNodePath] [-NoUserPath] [-NoMcp] [-NoCodexConductor] [-NoAgyConductor] [-NoCopilotConductor]
param(
  [switch]$RegisterCodexMcp,
  [switch]$NoStatusLine,   # disable the usage display in ak claude / ak codex / ak agy
  [switch]$NoNodePath,     # skip adding the fnm default Node folder to the user PATH
  [switch]$NoUserPath,     # leave the user PATH unchanged
  [switch]$NoMcp,          # don't offer to connect the Context7 MCP
  [switch]$NoCodexConductor,   # don't offer to set up Codex as a conductor
  [switch]$NoAgyConductor,     # don't offer to set up Antigravity (agy) as a conductor
  [switch]$NoCopilotConductor  # don't offer to set up GitHub Copilot as a conductor
)
$ErrorActionPreference = 'Stop'

$Src     = $PSScriptRoot
$Home_   = $env:USERPROFILE
$KitDir  = Join-Path $Home_ '.agent-kit'
$Claude  = Join-Path $Home_ '.claude'
$Codex   = Join-Path $Home_ '.codex'

function Info($m) { Write-Host "[agent-kit] $m" -ForegroundColor Cyan }
function Warn($m) { Write-Host "[agent-kit] $m" -ForegroundColor Yellow }

# --- 1. Prerequisites -------------------------------------------------------
foreach ($cmd in 'git','bash','claude','codex') {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
    Warn "'$cmd' not found in PATH. (bash = Git for Windows' Git Bash)"
  }
}

# --- 2. Kit files -> ~/.agent-kit -------------------------------------------
New-Item -ItemType Directory -Force -Path $KitDir | Out-Null
$confPath = Join-Path $KitDir 'agents.conf'
Get-ChildItem -LiteralPath (Join-Path $Src 'kit') -Force | Where-Object {
  $_.Name -ne 'agents.conf' -or -not (Test-Path -LiteralPath $confPath)
} | Copy-Item -Destination $KitDir -Recurse -Force
Info "Installed kit to $KitDir"

# user-owned global lessons file: create once, never overwrite
$localMd = Join-Path $KitDir 'LOCAL.md'
if (-not (Test-Path $localMd)) {
  Copy-Item (Join-Path $KitDir 'LOCAL.template.md') $localMd
  Info "Created $localMd (global lessons, kept across reinstalls)"
}

# --- 3. Claude Code: subagents (global) + kit skill sources ------------------
# Kit rules and skills are loaded only in sessions started with "ak claude" / "ak codex" / "ak agy"
# (conductor-launch.js). Plain claude / codex / agy keep their original behavior.
$agentsDst = Join-Path $Claude 'agents'
New-Item -ItemType Directory -Force -Path $agentsDst | Out-Null
Copy-Item -Path (Join-Path $Src 'claude\agents\*') -Destination $agentsDst -Force
Info "Installed subagents to $agentsDst"
$kitSkills = Join-Path $KitDir 'skills'
if (Get-Command node -ErrorAction SilentlyContinue) {
  node (Join-Path $KitDir 'bin\skill-sync.js') (Join-Path $Src 'claude\skills') $kitSkills
  if ($LASTEXITCODE -ne 0) { throw "Skill sync failed. Check file permissions and retry." }
} else {
  Warn "Node.js missing: copying skills without cleanup."
  New-Item -ItemType Directory -Force -Path $kitSkills | Out-Null
  Copy-Item -Path (Join-Path $Src 'claude\skills\*') -Destination $kitSkills -Recurse -Force
}
Info "Kit skills: $kitSkills (loaded by ak sessions only)"

# --- 5-1. Node.js on a stable PATH (fnm / nvm-windows) ----------------------
# fnm adds node to PATH per shell session (fnm_multishells\...), so tools started outside your
# PowerShell profile (Claude Code's Git Bash, Herdr panes, git hooks) may not see node/npm/codex.
# Add the fnm "default" alias folder to the *user* PATH, at the end, so fnm sessions still take priority.
if (-not $NoNodePath -and -not $NoUserPath) {
  $aliasDir = $null
  foreach ($d in @($env:FNM_DIR, (Join-Path $env:APPDATA 'fnm'), (Join-Path $env:LOCALAPPDATA 'fnm'))) {
    if (-not $d) { continue }
    $cand = Join-Path $d 'aliases\default'
    if (Test-Path (Join-Path $cand 'node.exe')) { $aliasDir = $cand; break }
  }
  if ($aliasDir) {
    $key = 'HKCU:\Environment'
    $raw = (Get-Item $key).GetValue('Path', '', 'DoNotExpandEnvironmentNames')
    $parts = @($raw -split ';' | Where-Object { $_ -ne '' })
    if ($parts -notcontains $aliasDir) {
      $new = ((@($parts) + @($aliasDir)) -join ';')
      Set-ItemProperty -Path $key -Name 'Path' -Value $new -Type ExpandString
      # notify running programs that the environment changed
      [Environment]::SetEnvironmentVariable('AGENT_KIT_ENV_REFRESH', '1', 'User')
      [Environment]::SetEnvironmentVariable('AGENT_KIT_ENV_REFRESH', $null, 'User')
      Info "Added fnm default Node folder to user PATH: $aliasDir"
      Info "  (open new terminals / restart Herdr and Claude Code to pick it up)"
    } else {
      Info "fnm default Node folder already on user PATH"
    }
  } elseif (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Warn "node not found. If you use fnm, set a default version first:  fnm default <version>"
  }
}

# --- 5-2. ak (kit tool runner) on the user PATH: lets Codex / PowerShell call kit tools -------
$akDir = Join-Path $KitDir 'bin'
if (-not $NoUserPath) {
  $envKey = 'HKCU:\Environment'
  $rawPath = (Get-Item $envKey).GetValue('Path', '', 'DoNotExpandEnvironmentNames')
  $pathParts = @($rawPath -split ';' | Where-Object { $_ -ne '' })
  if ($pathParts -notcontains $akDir) {
    Set-ItemProperty -Path $envKey -Name 'Path' -Value ((@($pathParts) + @($akDir)) -join ';') -Type ExpandString
    [Environment]::SetEnvironmentVariable('AGENT_KIT_ENV_REFRESH', '1', 'User')
    [Environment]::SetEnvironmentVariable('AGENT_KIT_ENV_REFRESH', $null, 'User')
    Info "Added $akDir to user PATH (ak command; open new terminals to use it)"
  }
}
$env:Path = "$env:Path;$akDir"

function Invoke-KitSetup {
  $prevEnc = [Console]::OutputEncoding
  try {
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    node $setup @args
    if ($LASTEXITCODE -ne 0) { throw "conductor-setup.js $args failed (exit $LASTEXITCODE)" }
  } finally { [Console]::OutputEncoding = $prevEnc }
}

# --- 5-3. Claude Code kit session (ak claude) + remove the old global install (<= 1.23) ---------
if (Get-Command node -ErrorAction SilentlyContinue) {
  $setup = Join-Path $KitDir 'bin\conductor-setup.js'
  Invoke-KitSetup claude
  if ($NoStatusLine) { Invoke-KitSetup legacy --no-statusline } else { Invoke-KitSetup legacy --statusline }
} else { Warn "node not found: run later  node ~/.agent-kit/bin/conductor-setup.js claude  and  ... legacy" }

# --- 5-1. Where is codex? (standalone installer, npm, or not found) --------
# PATH as new terminals will see it (this window may predate a fresh install)
$freshPath = @([Environment]::GetEnvironmentVariable('Path','Machine'), [Environment]::GetEnvironmentVariable('Path','User')) -join ';'   # same order Windows uses
$codexHits = @()
foreach ($d in ($freshPath -split ';' | Where-Object { $_ } | ForEach-Object { [Environment]::ExpandEnvironmentVariables($_) } | Select-Object -Unique)) {
  foreach ($n in 'codex.exe','codex.cmd') { try { $f = Join-Path $d $n; if (Test-Path -LiteralPath $f) { $codexHits += $f } } catch {} }
}
$codexHits = @($codexHits | Select-Object -Unique)
if ($codexHits.Count -eq 0) {
  Warn 'codex not found on PATH. Install:  powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"  (or set CODEX_BIN in agents.conf)'
} else {
  Info "codex: $($codexHits[0])"
  if ($codexHits.Count -gt 1) {
    Warn "more than one codex found (the first one is used):"
    $codexHits | ForEach-Object { Write-Host "    $_" }
    if ($codexHits | Where-Object { $_ -like '*.cmd' }) { Warn "  remove the old npm copy if you moved to the standalone installer:  npm uninstall -g @openai/codex" }
  }
}

# --- 6. Optional: Codex as MCP server for Claude Code ----------------------
if ($RegisterCodexMcp) {
  if (Get-Command claude -ErrorAction SilentlyContinue) {
    # '--' is quoted so PowerShell passes it through to the native command
    & claude mcp add --scope user codex '--' codex mcp-server
    Info "Registered Codex MCP server (user scope)"
  } else { Warn "claude CLI not found; skipped MCP registration" }
}

# --- 6-1. Codex as a conductor (skills, approval hook, rules) ---------------
if (-not $NoCodexConductor -and (Get-Command codex -ErrorAction SilentlyContinue) -and (Get-Command node -ErrorAction SilentlyContinue)) {
  $setup = Join-Path $KitDir 'bin\conductor-setup.js'
  $codexHome = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $Home_ '.codex' }
  $already = (Test-Path (Join-Path $codexHome 'skills\spec\.agent-kit-skill'))
  $ans = 'y'
  if (-not $already -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected) {
    $ans = Read-Host "Also set up Codex as a conductor (kit skills for ak codex sessions, approval hook, safety rules)? [Y/n]"
  }
  if ($ans -notmatch '^[nN]') {
    Invoke-KitSetup codex
    $cxCfg = Join-Path $codexHome 'config.toml'
    $hasCh = (Test-Path $cxCfg) -and (Select-String -Path $cxCfg -Pattern 'default_mode_request_user_input\s*=\s*true' -Quiet)
    if (-not $hasCh -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected) {
      $ans3 = Read-Host "Let Codex ask with clickable choices (request_user_input in default mode; Codex in-development feature)? [y/N]"
      if ($ans3 -match '^[yY]') { Invoke-KitSetup codex --choices }
    }
  } else { Info "Skipped. Later: node ~/.agent-kit/bin/conductor-setup.js codex" }
}

# --- 6-2. Antigravity (agy) as a conductor (kit agent for ak agy, approval hook, permission rules) ---
$agyExe = Join-Path $env:LOCALAPPDATA 'agy\bin\agy.exe'
if (-not $NoAgyConductor -and (Get-Command node -ErrorAction SilentlyContinue) -and ((Get-Command agy -ErrorAction SilentlyContinue) -or (Test-Path $agyExe))) {
  $setup = Join-Path $KitDir 'bin\conductor-setup.js'
  $agyCfg = if ($env:AGY_CONFIG_HOME) { $env:AGY_CONFIG_HOME } else { Join-Path $Home_ '.gemini\config' }
  $agyHooks = Join-Path $agyCfg 'hooks.json'
  $already = (Test-Path $agyHooks) -and (Select-String -Path $agyHooks -SimpleMatch 'agy-approve-hook.js' -Quiet)
  $ans = 'y'
  if (-not $already -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected) {
    $ans = Read-Host "Also set up Antigravity (agy) as a conductor (kit agent for ak agy sessions, approval hook, safety rules)? [Y/n]"
  }
  if ($ans -notmatch '^[nN]') {
    Invoke-KitSetup agy
  } else { Info "Skipped. Later: node ~/.agent-kit/bin/conductor-setup.js agy" }
}

# --- 6-3. GitHub Copilot as a conductor (session-only plugin: /ak:* skills, ak:agent-kit, hooks) ---
$copilotExe = Join-Path $env:LOCALAPPDATA 'GitHubCopilotCLI\copilot.exe'
if (-not $NoCopilotConductor -and (Get-Command node -ErrorAction SilentlyContinue) -and ((Get-Command copilot -ErrorAction SilentlyContinue) -or (Test-Path $copilotExe))) {
  $setup = Join-Path $KitDir 'bin\conductor-setup.js'
  $already = Test-Path (Join-Path $KitDir 'copilot-plugin\plugin.json')
  $ans = 'y'
  if (-not $already -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected) {
    $ans = Read-Host "Also set up GitHub Copilot as a conductor (session-only plugin for ak copilot)? [Y/n]"
  }
  if ($ans -notmatch '^[nN]') {
    Invoke-KitSetup copilot
  } else { Info "Skipped. Later: node ~/.agent-kit/bin/conductor-setup.js copilot" }
}

# --- 7. Context7 MCP (library docs) for Claude Code / Codex / agy ---------
if (-not $NoMcp) {
  $bashExe = @($env:AK_GIT_BASH, "$env:ProgramFiles\Git\bin\bash.exe", "${env:ProgramFiles(x86)}\Git\bin\bash.exe", "$env:LOCALAPPDATA\Programs\Git\bin\bash.exe") | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
  if ($bashExe) {
    $missing = @(& $bashExe -lc 'bash ~/.agent-kit/bin/mcp.sh missing' 2>$null | Where-Object { $_ -match '^[a-z]+$' })
    if ($missing.Count -gt 0) {
      Write-Host ""
      $ans = 'y'
      if ([Environment]::UserInteractive -and -not [Console]::IsInputRedirected) { $ans = Read-Host "Connect Context7 (up-to-date library docs MCP) to: $($missing -join ', ')? [Y/n]" }
      if ($ans -notmatch '^[nN]') {
        $prevEnc = [Console]::OutputEncoding; [Console]::OutputEncoding = [Text.Encoding]::UTF8
        & $bashExe -lc "bash ~/.agent-kit/bin/mcp.sh setup context7 --engines $($missing -join ',')"
        [Console]::OutputEncoding = $prevEnc
      } else { Info "Skipped. Later: /mcp-setup in Claude Code" }
    } else { Info "Context7 MCP: already connected" }
  }
}

Write-Host ""
Info "Done (agent-kit $((Get-Content (Join-Path $KitDir 'VERSION') -ErrorAction SilentlyContinue | Select-Object -First 1)))."
Info "  Check everything:     run  ak claude / ak agy / ak copilot -> /ak:doctor  (ak codex -> `$ak:doctor)"
Info "  Existing projects:    /ak:upgrade-project inside each project"
Info "  Kit sessions:         type  ak  in a project folder and pick an engine (or: ak claude / ak codex / ak agy / ak copilot)"
Info "                        plain claude / codex / agy / copilot work as before, without the kit"
Info "  New project:          new terminal -> empty folder -> ak -> /new-project"
Info "Edit $confPath to change which agent handles each role."
