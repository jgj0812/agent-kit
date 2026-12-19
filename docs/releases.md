# AI공방 설치와 업데이트

GitHub 저장소는 [jgj0812/aigongbang](https://github.com/jgj0812/aigongbang)입니다. 이전 버전의 `ak update`와 호환되도록 ZIP 파일 이름과 압축 안의 `agent-kit/` 폴더 이름은 유지합니다. [기존 설치 이전 안내](setup.md#기존-설치-이전)에서 실제 설치 위치와 호환 링크를 확인하세요.

## 처음 설치하거나 1.47.0 이하에서 올릴 때

1. [정식 릴리스](https://github.com/jgj0812/aigongbang/releases/latest)에서 `agent-kit-<버전>.zip`과 `SHA256SUMS.txt`를 같은 폴더에 받습니다. 로그인 없이 받을 수 있습니다.
2. Windows에서는 `Get-FileHash .\agent-kit-1.49.0.zip -Algorithm SHA256` 결과를 체크섬 파일과 비교하세요. 파일명은 받은 버전에 맞춥니다. macOS에서는 `shasum -a 256 -c SHA256SUMS.txt`, Linux에서는 `sha256sum -c SHA256SUMS.txt`를 사용합니다. 값이 다르면 설치하지 마세요.
3. 압축을 풀고 `agent-kit` 폴더에서 Windows는 `powershell -ExecutionPolicy Bypass -File .\install.ps1`, macOS/Linux는 `bash install.sh`를 실행합니다. 새 터미널에서 `ak version`을 확인합니다.

## 설치 전에 환경 확인하기

1.49.0부터 새 설치와 재설치 모두 Git 2.31 이상, Bash 4 이상, Node.js 18 이상을 확인합니다. npm, GitHub CLI, unzip, AI 엔진이 없어도 설치할 수 있습니다. 필수 항목을 사용할 수 없으면 점검 명령은 종료 코드 1을 반환합니다.

| Windows 설치 옵션 | 동작 |
|---|---|
| `.\install.ps1 -CheckOnly` | 설치 없이 점검. `-Json`을 붙이면 JSON만 출력 |
| `.\install.ps1 -InstallMissing` | 빠진 필수 프로그램의 WinGet 설치 허용 |
| `.\install.ps1 -InstallMissing -NodeMethod fnm` | 기존 fnm을 우선 사용해 LTS 설치 |
| `.\install.ps1 -InstallMissing -NodeMethod direct` | Node.js LTS 직접 설치 |
| `.\install.ps1 -InstallMissing -IncludeRecommended` | GitHub CLI도 설치 |

기존 Node.js가 호환되면 설치 방식을 묻지 않습니다. fnm에 버전만 있고 기본값이 없으면 `fnm list`에서 고른 버전을 `fnm default <버전>`으로 지정하세요. 새 fnm 설정 때 현재 PowerShell 버전의 프로필과 Git Bash의 `~/.bashrc`는 각각 동의한 경우에만 수정합니다. 기존 파일은 같은 폴더의 `.ak-*.bak`으로 백업합니다. 사용자 PATH 변경을 생략하려면 `-NoUserPath`를 붙이세요.

macOS와 Linux에서는 `bash install.sh --check-only`로 확인하고 패키지 관리자로 누락된 도구를 설치하세요. macOS의 기본 Bash가 오래됐으면 `brew install bash` 후 새 Bash로 설치 스크립트를 실행하세요. 설치 후에는 모든 OS에서 `ak doctor --prerequisites` 또는 `ak doctor --prerequisites --json`을 사용합니다. `ak team auto`로 감지한 엔진에 맞는 팀 구성을 미리 볼 수 있습니다.

## 1.48.0부터

1.48.0에서 1.49.0으로 올릴 때는 기존 업데이트 프로그램이 실행됩니다. 실행이 안 되면 1.49.0 ZIP으로 재설치하세요. 1.49.0부터는 내려받은 ZIP에서 요구사항 JSON만 읽어 파일을 교체하기 전에 다시 점검합니다. 호환되지 않거나 설치를 취소하면 기존 키트를 유지합니다.

`--check`와 `--rollback`은 Node.js만 확인합니다. 두 모드에서는 외부 프로그램 설치를 제안하지 않습니다. 일반 업데이트는 Git, Bash, Node.js와 unzip이 필요합니다. GitHub CLI(`gh`)는 없어도 됩니다. `--yes`는 키트 적용 확인만 생략합니다. CI에서는 미리 도구를 준비하세요. 복구해도 별도로 설치한 프로그램은 유지됩니다.

1.62.0부터 `ak update`는 GitHub 공개 주소(`api.github.com`, `github.com`)에서 바로 받습니다. 회사 프록시나 요청 한도(시간당 60회) 때문에 막히면, `gh`가 설치·로그인돼 있을 때 `gh`로 대신 받습니다. 둘 다 안 되면 두 이유를 함께 알려 줍니다. 이때는 `gh auth status`로 로그인 상태를 확인하고 필요하면 직접 `gh auth login`을 실행하세요.

1.61.x 이하에 설치된 업데이트 프로그램은 아직 `gh`로만 받습니다. 1.62.0으로 올리는 이번 한 번은 `gh`를 설치·로그인해 `ak update`를 실행하거나, 위 "처음 설치" 절차대로 ZIP으로 재설치하세요.

| 명령 | 동작 |
|---|---|
| `ak version` | 설치된 버전을 로컬에서 확인 |
| `ak update --check` | 최신 정식 버전과 비교. 다운로드나 설정 변경 없음 |
| `ak update` | 최신 버전이 더 높으면 확인을 받고 ZIP과 체크섬을 내려받아 검증 후 적용 |
| `ak update --rollback` | 네트워크 연결 없이 마지막 업데이트가 교체한 파일을 한 번 복구 |

다른 키트 세션과 위임 작업을 종료하고 일반 터미널에서 실행하세요. 자동 실행에서 확인을 생략하려면 업데이트 또는 복구 명령에 `--yes`를 붙입니다. 새 세션에서 `/ak:doctor` (Codex `$ak:doctor`)로 점검하세요.

- 사용자 역할 설정, LOCAL.md, 로그인과 프로젝트 파일은 유지됩니다. 기존 프로젝트의 템플릿은 별도로 `/ak:upgrade-project`를 사용하세요.
- 업데이트가 파일 교체나 설치 검사 중 실패하면 이전 내용을 복원합니다. 마지막 성공 기록은 `~/.aigongbang/state/update/last.json`에 저장합니다. 업데이트 뒤 변경한 대상 파일이 있으면 복구를 중단합니다. 해당 변경을 따로 보관한 뒤 확인하세요.
- 설치 스크립트를 통한 재설치는 롤백 기록을 만들지 않습니다. 새 Codex 스킬 등록이 필요하거나 강제 종료로 설치가 중단됐으면 정식 ZIP으로 재설치하세요. 실행 중인 업데이트가 없을 때만 남아 있는 빈 `~/.aigongbang/state/update/lock` 폴더를 정리하세요.

## 자동 시험

GitHub Actions의 **CI and Release**는 PR, `master` 푸시, 수동 실행(Run workflow), 버전 태그 푸시 때 Ubuntu에서 `bash tests/selftest.sh`를 실행하고 Windows에서 PowerShell 5.1과 7 설치 환경을 점검합니다. 서버 준비물이 없는 환경에서는 실제 터미널 왕복 등 선택 시험이 빠집니다. 수동 실행에서 태그를 골라도 초안은 만들지 않습니다.

## 유지보수자가 릴리스를 만들 때

1. `kit/VERSION`과 `kit/KIT_CHANGES.md` 첫 항목을 맞추고 변경을 커밋합니다. 배포할 버전의 커밋에 `v1.49.0` 형식의 태그를 붙입니다.
2. 태그와 master를 푸시하면 Release 워크플로가 자체 시험, 패키징, 체크섬 검증과 임시 설치를 거쳐 초안을 생성합니다. 태그와 버전이 다르면 배포를 중단합니다.
3. [릴리스 목록](https://github.com/jgj0812/aigongbang/releases)에서 변경 이력과 키트 ZIP, 체크섬을 검토합니다. 앱도 배포한다면 아래 절차를 마친 뒤 정식 게시합니다. 이미 게시한 태그의 파일을 교체할 때는 새 패치 버전을 사용하세요.
4. 로컬에서 같은 ZIP을 만들려면 태그가 가리키는 커밋에서 `node scripts/release.js v1.49.0`을 실행합니다. 출력은 `dist/v1.49.0/`에 생깁니다. 설치용 ZIP은 Git에 기록한 키트, 에이전트와 스킬, 문서, 설치 스크립트만 포함합니다.

## AI공방 앱을 함께 배포할 때

1. 태그와 같은 소스에서 `apps/aigongbang/README.md`를 따라 Windows x64 설치 파일과 서명된 Android ARM64 APK를 새로 빌드합니다. 앱 버전은 키트와 별도로 관리합니다. 서명 키와 비밀번호는 빌드 PC에만 둡니다.
2. 저장소 루트에서 `pwsh -NoProfile -File scripts/prepare-app-release.ps1`을 실행합니다. Android SDK 위치나 버전이 다르면 `-BuildTools 'D:\Android\Sdk\build-tools\36.0.0'`처럼 지정합니다. Windows 제품명·버전과 APK 서명·기존 인증서 지문·앱 ID·버전·ARM64·디버그 여부를 검사합니다. Windows 코드 서명이나 빌드의 출처는 확인하지 않습니다.
3. `dist/aigongbang-<앱 버전>/`의 APK와 설치 파일을 실제 기기에서 시험합니다. 재실행하려면 기존 출력 폴더를 먼저 옮깁니다.
4. 같은 키트 릴리스 초안에 APK, 설치 파일, `SHA256SUMS-app.txt` 세 개를 직접 첨부하고 앱 버전과 지원 기종을 적습니다. 키트용 `SHA256SUMS.txt`는 그대로 둡니다. 앱만 따로 최신 릴리스로 올리면 `ak update`가 키트 ZIP을 찾지 못할 수 있습니다.

앱을 받는 사람은 파일의 SHA-256을 `SHA256SUMS-app.txt`에서 같은 파일명 옆의 값과 대조하세요. Windows에서는 `certutil -hashfile 파일명 SHA256`으로 확인할 수 있습니다. 값이 다르면 설치하지 마세요.
