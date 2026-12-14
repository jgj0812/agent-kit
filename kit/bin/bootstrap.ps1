$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
. "$PSScriptRoot\prerequisites.ps1"
$command = $args[0]
$options = @($args | Select-Object -Skip 1)
switch ($command) {
  'doctor' {
    if (($options -join ' ') -notin '--prerequisites','--prerequisites --json') { exit 2 }
    Invoke-KitPrerequisites -CheckOnly -Json:($options -contains '--json')
  }
  'update' {
    $mode = @($options | Where-Object { $_ -ne '--yes' })
    if ($mode.Count -gt 1 -or ($mode.Count -and $mode[0] -notin '--check','--rollback')) {
      throw '사용법: ak update [--check|--rollback] [--yes]'
    }
    if ($mode.Count) { Invoke-KitPrerequisites -Phase $mode[0].Substring(2) -CheckOnly }
    else { Invoke-KitPrerequisites -Phase update }
    & node "$PSScriptRoot\update.js" @options
    exit $LASTEXITCODE
  }
  'release' { Invoke-KitPrerequisites -Phase update -Manifest $options[0] }
  default { exit 2 }
}
