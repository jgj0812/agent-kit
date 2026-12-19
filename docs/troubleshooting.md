# 처음 써볼 때 확인할 것과 문제 해결

엔진을 시작할 수 없으면 `ak doctor --prerequisites`를 실행하세요. Windows에서 Git Bash나 Node.js를 찾지 못해도 PowerShell에서 이 명령과 `ak update`를 실행할 수 있습니다. 버전 관리자가 여러 개면 표시된 Node.js 경로부터 확인하세요. WinGet이 없으면 Microsoft Store에서 앱 설치 관리자를 받거나 Git for Windows와 Node.js LTS를 직접 설치하세요. GitHub CLI는 `ak update`에 필요하지 않습니다. unzip은 Git Bash에서 `unzip -v`로 확인하세요.

`ak` 실행기까지 없으면 [최신 ZIP을 검증한 뒤 재설치](releases.md)하세요. 기존 역할 설정과 LOCAL.md는 유지됩니다.

가장 빠른 확인은 **`ak claude`** 로 연 Claude Code 에서 **`/doctor`** 입니다. 엔진마다 실제로 작은 일(파일 쓰기·한글·git 명령)을 맡겨 보고, 문제가 있으면 고치는 방법을 알려 줍니다.

## 기본 확인
- Git Bash 의 `bash` 가 PATH 에 있어야 합니다 (`bash --version`). Claude Code 도 Windows 에서 Git Bash 를 씁니다.
- git 은 2.31 이상이어야 합니다 (`git --version`). 훅이 `--path-format` 옵션을 씁니다.
- 수동 확인: `agy -p "say hi"` 와 `codex exec "say hi"` 가 각각 동작하는지.
- 프로젝트를 만든 뒤 **`ak claude` 로 한 번 다시 시작**하고 `/ak:approve _check` 로 승인 훅을 확인하세요. 1.24 이전에 만든 프로젝트는 먼저 `/ak:upgrade-project` (1.37.0부터 `ak claude` 플러그인 자체에도 `ak:approve` 훅이 포함되며, 프로젝트 설정도 `^(ak:|agent-kit:)?(approve|push|merge)$` 로 갱신됨).
- 긴 경로 오류가 나면 `git config --global core.longpaths true`.
- worktree 마다 의존성·빌드 폴더가 따로 생깁니다. 디스크가 부족하면 동시 구현 개수를 줄이세요.

## `/spec` 같은 키트 스킬이 안 보여요
키트 규칙·스킬은 **`ak claude`**·`ak codex`·`ak agy` 로 연 세션에만 실립니다. 그냥 `claude`·`codex`·`agy` 로 열면 키트 없이 원래 동작입니다. 프로젝트 폴더에서 `ak`(엔진 고르기) 또는 `ak claude` 로 다시 여세요. `ak` 가 없다고 나오면 새 터미널을 열거나(설치가 PATH 에 추가함) `install.ps1` 을 다시 실행하세요. 준비가 덜 됐으면 `ak` 가 무엇을 실행할지(`conductor-setup.js …`) 알려 줍니다.

## agy 에서 `/ak:doctor` 같은 키트 스킬이 안 보여요
- `ak agy` 로 연 세션에서는 키트 스킬 플러그인(`~/.aigongbang/agy-plugin`)이 함께 실려 **`/ak:doctor`**, `/ak:spec 003 검색`, `/ak:approve 003` 처럼 `/` 자동완성(`Tab` 완성 포함)으로 부를 수 있습니다 (`agy` 내장 `/plan`·`/resume`·`/status` 와 충돌하지 않게 `ak:` 접두사 사용, 기존 `$doctor`·`$approve` 도 호환).
- 그냥 `agy` 로 열면 키트 플러그인이 실리지 않으므로 `Unknown command` 가 납니다 → 프로젝트 폴더에서 **`ak agy`** 로 다시 여세요.
- `ak agy` 로 열었는데도 `/ak:` 가 안 보이면 `node ~/.aigongbang/bin/conductor-setup.js agy` 또는 `ak doctor --fix` 로 플러그인을 다시 만들고 새 창을 여세요.

## Codex 샌드박스
Codex 의 Windows 샌드박스 동작은 버전에 따라 다를 수 있습니다. `/write-tests` 첫 실행에서 샌드박스 관련 오류가 나면 Codex 설정 문서를 확인하고 `agents.conf` 의 `CODEX_EXTRA_ARGS` 로 조정하세요. 해결 전까지는 `/team test-writer claude` 로 바꿔 써도 됩니다.

## Antigravity Auto 문제 해결

`ak agy`의 기본 시작 모드는 `accept-edits`입니다. 설정이나 세션 중 전환에 따라 달라질 수 있으니 먼저 화면의 모드 표시를 확인하세요.

**작업 폴더가 `agy-plugin`이거나 `not a git repository`가 표시될 때**

1. PowerShell에서 `Get-Location`으로 현재 위치를 확인합니다. `agy-plugin`은 키트 스킬을 불러오는 폴더입니다. 여기서 Git 저장소를 초기화하지 마세요.
2. 아래 예시의 `C:/dev/app`을 프로젝트 메인 체크아웃의 절대 경로로 바꿉니다. 첫 명령의 결과가 의도한 저장소와 일치하는지 확인하세요.

```powershell
git -C "C:/dev/app" rev-parse --show-toplevel
node "$HOME/.aigongbang/agy-plugin/tools/agy-query.js" "C:/dev/app" stats --json
node "$HOME/.aigongbang/agy-plugin/tools/agy-query.js" "C:/dev/app" checkpoint list
```

**`ak.cmd`에서 액세스가 거부되거나 `.git/index.lock: Permission denied`가 표시될 때**

Auto의 터미널 샌드박스가 명령 실행이나 Git 쓰기를 제한할 수 있습니다. 조회만 필요하면 위 도구를 사용하세요. Node나 프로젝트 경로에도 접근할 수 없다면 중단하고 권한을 확인하세요. Git 쓰기가 필요하고 권한 범위를 바꿔도 된다면 직접 Shift+Tab으로 `accept-edits`를 선택하거나 프로젝트 폴더에서 `ak agy --mode accept-edits`로 다시 여세요. 권한 오류만 보고 잠금 파일을 삭제하지 마세요.

**`/ak:push` 승인 기록이 없을 때**

서로 다른 키트 저장소가 여러 개 열려 있으면 승인 훅이 대상을 선택하지 않습니다. 대상 프로젝트 하나만 열고 사용자가 직접 `/ak:push` 또는 팀 모드의 `/ak:push <id>`를 다시 입력하세요. 기존 PR 초안은 재사용할 수 있습니다. 모드 전환만으로 승인 기록이 생성되지는 않습니다.

[실행 모드별 용도와 검증 범위](engines.md#실행-모드-선택)

## fnm·nvm 으로 Node 를 설치한 경우
버전 관리자가 창마다 임시 PATH 를 만들기 때문에, Herdr 칸이나 Claude Code 의 Git Bash 에서 `node`·`npm`·`codex` 가 안 보일 수 있습니다. 두 겹으로 대응합니다.
- `install.ps1` 이 fnm 의 기본 버전 폴더(`<FNM_DIR>\aliases\default`)를 **사용자 PATH 끝에** 등록합니다. fnm 이 켜진 창에서는 여전히 fnm 이 고른 버전이 우선합니다. 원치 않으면 `-NoNodePath`.
- 호출 스크립트(`bin/env.sh`)도 node 를 못 찾으면 같은 경로를 찾아 PATH 에 붙입니다. 진단: `bash ~/.aigongbang/bin/env.sh --check`
- Codex 는 **독립 설치를 권장**합니다 (`powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"`). npm 으로 설치했다면 codex 가 fnm 기본 버전에 설치돼 있어야 하고, 기본 버전을 바꾸면 다시 설치해야 합니다. 경로를 직접 지정하려면 `CODEX_BIN` (fnm 임시 경로 말고 `aliases\default` 아래).
- 설치 후 Herdr 와 Claude Code 를 **다시 시작**해야 새 PATH 가 적용됩니다.

## 한국어 Windows 에서 Codex 가 한글을 깨뜨려 읽는 문제
Codex 는 Windows 에서 PowerShell 5.1 로 파일을 읽는데, 5.1 은 UTF-8 파일을 시스템 코드 페이지(CP949)로 읽습니다. 호출 스크립트가 외부 에이전트에게 `-Encoding utf8` 로 읽도록 지시를 붙이지만, 확실히 해결하려면 Windows 설정 → 시간 및 언어 → 언어 및 지역 → 관리 언어 설정 → 시스템 로캘 변경 → **"Beta: 세계 언어 지원을 위해 Unicode UTF-8 사용"** 을 켜고 재부팅하세요 (일부 오래된 한글 프로그램은 글자가 깨질 수 있어요).

## `ak codex` 안에서 Codex 업데이트가 "tar: Cannot connect to C:" 로 실패해요

1.80.1 에서 고쳤습니다. Git Bash 에서 뜬 엔진이 PowerShell 로 `tar` 를 부르면 Git 의 tar 가 잡혀 `C:\` 경로를 원격 주소로 읽었습니다. 이제 키트가 엔진을 띄울 때 Windows `tar` 를 먼저 쓰게 합니다 (`~/.aigongbang/bin/winshim`). 예전 버전이면 일반 PowerShell 창에서 `codex` 를 실행해 업데이트하세요.

## 작업이 중간에 끊겼어요

PC 가 꺼지거나 세션이 끊겼으면 같은 프로젝트에서 `ak resume` (또는 세션 안에서 `/ak:resume`) 을 실행하세요. 기능 단계뿐 아니라 기능 밖 작업도 찾아서 무엇을 다시 입력하면 되는지 알려 줍니다. 남은 브랜치와 써 둔 파일은 지우지 않습니다.

| 끊긴 작업 | 알려 주는 것 | 다시 입력할 것 |
|---|---|---|
| 개발자 매뉴얼 | `docs/maintenance-…` 브랜치·남은 문서 | `/ak:docs dev` |
| 매뉴얼 전체 점검 | `docs/sync-…` 브랜치·남은 문서 | `/ak:docs all` |
| 매뉴얼 그림 찍기 | `docs/shots-…` 브랜치·남은 그림 | `/ak:shots` |
| 빠른 수정 | 남은 `quick/…` 브랜치 | `/ak:quick` 확인 단계 |
| 설계 문서·프로젝트 도입·키트 업그레이드 등 | main 의 커밋 안 된 변경, 시작만 하고 끝나지 않은 단계 | 안내된 명령 (`/ak:design`, `/ak:adopt`, `/ak:upgrade-project` …) |
| 외부 에이전트에 맡긴 일 | 끝나지 않은 채 멈춘 위임(GitHub 정리 포함) | 같은 내용으로 다시 맡길지 물어봄 |

다시 맡기기·병합·삭제처럼 되돌리기 어렵거나 사용량이 드는 일은 진행 전에 한 번 묻습니다. `ak resume --engine codex` 처럼 엔진을 붙이면 이어 하는 새 세션을 엽니다. 다른 PC 에서 쓰던 브랜치는 올려(push) 두지 않았다면 이 PC 에서 이어 쓸 수 없습니다.

## 키트 자동 복구

터미널에서 아래 명령을 실행하세요. 키트에 설치된 원본으로 복구하며 외부 엔진을 실행하거나 사용량을 조회하지 않습니다.

```bash
ak doctor --fix --dry-run
ak doctor --fix
```

첫 명령은 변경할 경로와 작업을 보여 줍니다. 두 번째 명령은 기존 파일을 백업하고, 복구한 내용을 다시 읽어 확인합니다. 여러 번 실행해도 정상 파일은 다시 쓰지 않습니다.

- Claude 플러그인 정보·기록 훅·스킬 파일을 복원하고 전역 `CLAUDE.md`에 남은 이전 키트 참조 줄을 정리합니다.
- 이미 설정한 Codex와 agy의 누락된 승인 훅을 복구합니다. Codex의 세션 전용 스킬 설정과 스킬 파일, agy 키트 에이전트도 원본을 확인할 수 있으면 복원합니다.
- 사용자 스킬, 수정된 설정과 꺼 둔 훅은 유지합니다. 권한 규칙, PATH, 프로젝트의 Git 훅과 역할 배정은 자동으로 변경하지 않습니다. 키트 원본이 없으면 다시 설치하세요.

종료코드 0은 복구 범위 내 정상, 10은 직접 확인할 항목 있음, 1은 실패, 2는 잘못된 옵션입니다. 사전 검사에서 오류가 발견되면 파일을 쓰지 않습니다. 쓰는 도중 실패한 경우 이미 적용된 변경은 남습니다. 설치와 설정은 `ak doctor --quick`으로, 엔진 실제 실행까지 포함한 전체 진단은 `ak doctor`로 확인하세요.

## 설정 백업과 복구

설치 프로그램은 공통 스킬과 엔진별 플러그인의 변경 파일을 같은 폴더의 임시 파일로 작성한 뒤 교체합니다. 이전 설치 목록(`.agent-kit-files.json`)에 있고 내용이 그대로인 파일만 정리합니다. 재설치 중 오류가 발생하면 임시 백업에서 기존 키트 파일을 복구합니다. 표시된 경로의 쓰기 권한과 파일 잠금을 확인한 뒤 다시 설치하세요. Node.js가 실행되지 않으면 파일을 복사하기 전에 중단합니다.
지휘자 설정 도구는 파일을 변경하기 전에 같은 폴더에 `.bak` 사본을 남깁니다. 이미 백업이 있으면 새 사본에 날짜·시각(UTC)과 번호를 붙입니다. 설치 중 여러 단계에서 설정이 바뀌면 백업이 여러 개 생길 수 있습니다. 설치 직전 상태로 복구하려면 이번 설치에서 처음 생성된 사본과 현재 파일을 비교하고, 현재 파일을 따로 보관한 뒤 필요한 내용을 복원하세요. 설치 중 오류가 나면 앞서 적용된 변경은 유지됩니다.

Windows에서 사용자 PATH를 변경하지 않고 설치하려면 `pwsh .\install.ps1 -NoUserPath`를 사용하세요.

## 상태줄
`claude`나 `codex`를 직접 실행해도 키트 사용량이 보이면 최신 키트를 다시 설치하고 CLI를 새로 여세요. 설치 프로그램이 이전 키트의 전역 상태줄 설정을 백업하고 정리합니다. 사용자 상태줄은 그대로 유지됩니다.

Codex의 기존 키트 서버에 옵션을 추가했거나 설정을 안전하게 구분할 수 없으면 자동 정리를 건너뜁니다. 이때는 `config.toml`의 `[mcp_servers.agent-kit-statusline]`과 `status_line_provider`를 함께 확인하세요.

`/doctor`는 켜진 상태줄의 로컬 실행과 출력 형식을 확인합니다. 이 검사는 외부 사용량을 조회하지 않으며 실제 CLI 화면에 표시되는지는 별도로 확인해야 합니다.
