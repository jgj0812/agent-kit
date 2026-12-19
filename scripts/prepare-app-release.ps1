# Windows에서 두 릴리스 빌드를 마친 뒤 실행한다. 서명 키와 GitHub 인증 정보는 필요 없다.
param(
    [string]$BuildTools = "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.0.0"
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$tauri = Join-Path $root 'apps\aigongbang\src-tauri'
$config = Get-Content -Raw -Encoding UTF8 "$tauri\tauri.conf.json" | ConvertFrom-Json
$version = $config.version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw '앱 버전을 확인하세요.' }
$apk = "$tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release.apk"
$setup = "$tauri\target\release\bundle\nsis\AI공방_${version}_x64-setup.exe"
$info = (Get-Item -LiteralPath $setup).VersionInfo
if ($info.ProductName -ne $config.productName -or $info.ProductVersion -ne $version) {
    throw 'Windows 설치 파일의 제품 이름이나 버전이 다릅니다.'
}

# 기존 사용자가 덮어써서 업데이트할 수 있도록 릴리스 인증서의 공개 지문을 확인한다.
$fingerprint = '1009018c92b8379eeb94b0174f765b1d64dcb59b8bb6b311a76304abb72e98bf'
$certs = & "$BuildTools\apksigner.bat" verify --print-certs $apk
if ($LASTEXITCODE -ne 0 -or $certs -notcontains "Signer #1 certificate SHA-256 digest: $fingerprint") {
    throw 'APK 서명이 잘못됐거나 기존 릴리스 인증서와 다릅니다.'
}
$details = & "$BuildTools\aapt.exe" dump badging $apk
if ($LASTEXITCODE -ne 0 -or !$details[0].StartsWith("package: name='$($config.identifier)' ") -or
    !$details[0].Contains(" versionName='$version' ") -or $details -notcontains "native-code: 'arm64-v8a'" -or
    ($details -match '^application-debuggable')) {
    throw 'APK의 앱 ID, 버전, ARM64 또는 릴리스 설정을 확인하세요.'
}

$out = Join-Path $root "dist\aigongbang-$version"
if (Test-Path -LiteralPath $out) { throw "기존 배포 폴더를 확인하고 다른 곳으로 옮기세요. $out" }
$stage = "$out-$([guid]::NewGuid()).tmp"
New-Item -ItemType Directory -Path $stage | Out-Null
$files = [ordered]@{
    "aigongbang-$version-android-arm64.apk" = $apk
    "aigongbang-$version-windows-x64-setup.exe" = $setup
}
$lines = foreach ($name in $files.Keys) {
    Copy-Item -LiteralPath $files[$name] -Destination "$stage\$name"
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $digest = $sha.ComputeHash([IO.File]::ReadAllBytes("$stage\$name"))
        $hash = [BitConverter]::ToString($digest).Replace('-', '').ToLowerInvariant()
    } finally { $sha.Dispose() }
    "$hash  $name"
}
[IO.File]::WriteAllText("$stage\SHA256SUMS-app.txt", ($lines -join "`n") + "`n")
[IO.Directory]::Move($stage, $out)
Write-Output "배포 파일 3개를 준비했습니다. $out"
