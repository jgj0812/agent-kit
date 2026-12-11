# Agent Kit installer for Windows (PowerShell 5.1+ / 7+)
# Usage:  powershell -ExecutionPolicy Bypass -File .\install.ps1 [-RegisterCodexMcp] [-NoNodePath]
param(
  [switch]$RegisterCodexMcp,
  [switch]$NoStatusLine,   # don't register the agent-kit status line (usage display) in Claude Code
  [switch]$NoNodePath,     # skip adding the fnm default Node folder to the user PATH
  [switch]$NoMcp,          # don't offer to connect the Context7 MCP
  [switch]$NoCodexConductor, # don't offer to set up Codex as a conductor
  [switch]$NoAgyConductor    # don't offer to set up Antigravity (agy) as a conductor
)
$ErrorActionPreference = 'Stop'

$Src     = $PSScriptRoot
$Home_   = $env:USERPROFILE
$KitDir  = Join-Path $Home_ '.agent-kit'
$Claude  = Join-Path $Home_ '.claude'
$Codex   = Join-Path $Home_ '.codex'
$Utf8    = New-Object System.Text.UTF8Encoding($false)   # UTF-8 without BOM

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
$keepConf = Test-Path $confPath
if ($keepConf) { $savedConf = [IO.File]::ReadAllText($confPath) }

Copy-Item -Path (Join-Path $Src 'kit\*') -Destination $KitDir -Recurse -Force

if ($keepConf) {
  [IO.File]::WriteAllText($confPath, $savedConf, $Utf8)
  Info "Kept your existing agents.conf"
}
Info "Installed kit to $KitDir"

# user-owned global lessons file: create once, never overwrite
$localMd = Join-Path $KitDir 'LOCAL.md'
if (-not (Test-Path $localMd)) {
  Copy-Item (Join-Path $KitDir 'LOCAL.template.md') $localMd
  Info "Created $localMd (global lessons, kept across reinstalls)"
}

# --- 3. Claude Code: skills + subagents -------------------------------------
$skillsDst = Join-Path $Claude 'skills'
$agentsDst = Join-Path $Claude 'agents'
New-Item -ItemType Directory -Force -Path $skillsDst, $agentsDst | Out-Null
Copy-Item -Path (Join-Path $Src 'claude\skills\*') -Destination $skillsDst -Recurse -Force
Copy-Item -Path (Join-Path $Src 'claude\agents\*') -Destination $agentsDst -Force
Info "Installed skills to $skillsDst and subagents to $agentsDst"
# skill sources kept in the kit too: conductor-setup.js installs them for other conductors (Codex, Antigravity)
$kitSkills = Join-Path $KitDir 'skills'
if (Test-Path $kitSkills) { Remove-Item -Recurse -Force $kitSkills }
New-Item -ItemType Directory -Force -Path $kitSkills | Out-Null
Copy-Item -Path (Join-Path $Src 'claude\skills\*') -Destination $kitSkills -Recurse -Force

# --- 4. Claude Code: import WORKFLOW.md from user CLAUDE.md -----------------
$claudeMd   = Join-Path $Claude 'CLAUDE.md'
$current = if (Test-Path $claudeMd) { [IO.File]::ReadAllText($claudeMd) } else { '' }
foreach ($importLine in @('@~/.agent-kit/WORKFLOW.md', '@~/.agent-kit/LOCAL.md')) {
  if ($current -notmatch [regex]::Escape($importLine)) {
    $nl = if ($current -and -not $current.EndsWith("`n")) { "`n" } else { '' }
    $current = $current + "$nl$importLine`n"
    Info "Added $importLine to $claudeMd"
  }
}
if ($current -notmatch '# Agent Kit') { $current = $current -replace '(?m)^@~/.agent-kit/WORKFLOW.md', "# Agent Kit workflow`n@~/.agent-kit/WORKFLOW.md" }
[IO.File]::WriteAllText($claudeMd, $current, $Utf8)

# --- 4-1. Claude Code status line: shows usage and records Claude's rate limits for usage.sh --------
if (-not $NoStatusLine) {
  $userSettings = Join-Path $Claude 'settings.json'
  $cmd = 'bash "' + ((Join-Path $KitDir 'bin\statusline.sh') -replace '\\','/') + '"'
  $obj = if (Test-Path $userSettings) { Get-Content $userSettings -Raw -Encoding UTF8 | ConvertFrom-Json } else { [pscustomobject]@{} }
  if (-not $obj.PSObject.Properties['statusLine']) {
    $obj | Add-Member -NotePropertyName statusLine -NotePropertyValue ([pscustomobject]@{ type = 'command'; command = $cmd })
    [IO.File]::WriteAllText($userSettings, ($obj | ConvertTo-Json -Depth 32), $Utf8)
    Info "Registered status line (usage display) in $userSettings"
  } elseif ($obj.statusLine.command -like '*agent-kit*') {
    Info "agent-kit status line already registered"
  } else {
    Warn "You already have a Claude Code status line. To record Claude usage, call this from it (pipe the same JSON): $cmd"
  }
}

# --- 5. Codex: write workflow block into ~/.codex/AGENTS.md -----------------
New-Item -ItemType Directory -Force -Path $Codex | Out-Null
$codexMd  = Join-Path $Codex 'AGENTS.md'
$workflow = [IO.File]::ReadAllText((Join-Path $KitDir 'WORKFLOW.md'))
$start = '<!-- agent-kit:start -->'
$end   = '<!-- agent-kit:end -->'
$block = "$start`n$workflow`n$end"
$existing = if (Test-Path $codexMd) { [IO.File]::ReadAllText($codexMd) } else { '' }
$pattern = [regex]::Escape($start) + '[\s\S]*?' + [regex]::Escape($end)
if ($existing -match $pattern) {
  $new = [regex]::Replace($existing, $pattern, { param($m) $block })
} else {
  $sep = if ($existing) { "`n`n" } else { '' }
  $new = $existing + $sep + $block + "`n"
}
[IO.File]::WriteAllText($codexMd, $new, $Utf8)
Info "Updated agent-kit block in $codexMd"

# --- 5-1. Node.js on a stable PATH (fnm / nvm-windows) ----------------------
# fnm adds node to PATH per shell session (fnm_multishells\...), so tools started outside your
# PowerShell profile (Claude Code's Git Bash, Herdr panes, git hooks) may not see node/npm/codex.
# Add the fnm "default" alias folder to the *user* PATH, at the end, so fnm sessions still take priority.
if (-not $NoNodePath) {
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
$envKey = 'HKCU:\Environment'
$rawPath = (Get-Item $envKey).GetValue('Path', '', 'DoNotExpandEnvironmentNames')
$pathParts = @($rawPath -split ';' | Where-Object { $_ -ne '' })
if ($pathParts -notcontains $akDir) {
  Set-ItemProperty -Path $envKey -Name 'Path' -Value ((@($pathParts) + @($akDir)) -join ';') -Type ExpandString
  [Environment]::SetEnvironmentVariable('AGENT_KIT_ENV_REFRESH', '1', 'User')
  [Environment]::SetEnvironmentVariable('AGENT_KIT_ENV_REFRESH', $null, 'User')
  Info "Added $akDir to user PATH (ak command; open new terminals to use it)"
}
$env:Path = "$env:Path;$akDir"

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
if (-not $NoCodexConductor -and (Get-Command codex -ErrorAction SilentlyContinue)) {
  $setup = Join-Path $KitDir 'bin\conductor-setup.js'
  $already = (Test-Path (Join-Path $HOME '.agents\skills\spec\.agent-kit-skill'))
  $ans = 'y'
  if (-not $already -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected) {
    $ans = Read-Host "Also set up Codex as a conductor (kit skills for Codex, approval hook, safety rules)? [Y/n]"
  }
  if ($ans -notmatch '^[nN]') {
    $prevEnc = [Console]::OutputEncoding; [Console]::OutputEncoding = [Text.Encoding]::UTF8
    node $setup codex
    $cxCfg = Join-Path $HOME '.codex\config.toml'
    $hasSl = (Test-Path $cxCfg) -and (Select-String -Path $cxCfg -SimpleMatch '[mcp_servers.agent-kit-statusline]' -Quiet)
    if (-not $hasSl -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected) {
      $ans2 = Read-Host "Show kit usage (Claude/Codex/Agy) in the Codex status line? (experimental Codex feature) [y/N]"
      if ($ans2 -match '^[yY]') { node $setup codex --statusline }
    } elseif ($hasSl) { node $setup codex --statusline | Out-Null }   # refresh path after reinstall
    $hasCh = (Test-Path $cxCfg) -and (Select-String -Path $cxCfg -Pattern 'default_mode_request_user_input\s*=\s*true' -Quiet)
    if (-not $hasCh -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected) {
      $ans3 = Read-Host "Let Codex ask with clickable choices (request_user_input in default mode; Codex in-development feature)? [y/N]"
      if ($ans3 -match '^[yY]') { node $setup codex --choices }
    }
    [Console]::OutputEncoding = $prevEnc
  } else { Info "Skipped. Later: node ~/.agent-kit/bin/conductor-setup.js codex" }
}

# --- 6-2. Antigravity (agy) as a conductor (approval hook, permission rules, ~/.gemini/GEMINI.md) ---
$agyExe = Join-Path $env:LOCALAPPDATA 'agy\bin\agy.exe'
if (-not $NoAgyConductor -and ((Get-Command agy -ErrorAction SilentlyContinue) -or (Test-Path $agyExe))) {
  $setup = Join-Path $KitDir 'bin\conductor-setup.js'
  $agyHooks = Join-Path $HOME '.gemini\config\hooks.json'
  $already = (Test-Path $agyHooks) -and (Select-String -Path $agyHooks -SimpleMatch 'agy-approve-hook.js' -Quiet)
  $ans = 'y'
  if (-not $already -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected) {
    $ans = Read-Host "Also set up Antigravity (agy) as a conductor (approval hook, safety rules, kit workflow in ~/.gemini/GEMINI.md; start it with: ak agy)? [Y/n]"
  }
  if ($ans -notmatch '^[nN]') {
    $prevEnc = [Console]::OutputEncoding; [Console]::OutputEncoding = [Text.Encoding]::UTF8
    node $setup agy
    [Console]::OutputEncoding = $prevEnc
  } else { Info "Skipped. Later: node ~/.agent-kit/bin/conductor-setup.js agy" }
}

# --- 7. Context7 MCP (library docs) for Claude Code / Codex / agy ---------
if (-not $NoMcp) {
  $bashExe = @("$env:ProgramFiles\Git\bin\bash.exe", "${env:ProgramFiles(x86)}\Git\bin\bash.exe") | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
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
Info "  Check everything:     open Claude Code and type /doctor"
Info "  Existing projects:    /upgrade-project inside each project"
Info "  New project:          new terminal -> empty folder -> claude -> /new-project"
Info "Edit $confPath to change which agent handles each role."
