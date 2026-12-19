# AI공방(AIgongbang) 소스 저장소 — 개발 안내 (Claude Code·Codex 공통)

이 저장소는 **키트 자체의 소스**다. 여기서 하는 일은 키트를 고치는 것이다.

## 이 저장소에서는 키트 파이프라인을 쓰지 않는다
- 전역 규칙(`~/.aigongbang/WORKFLOW.md`)의 스펙·승인·worktree·위임 파이프라인은 **키트로 만드는 프로젝트**용이다. 이 저장소에는 적용하지 않는다: `/spec`, `/approve`, `/implement`, `delegate.sh` 위임을 쓰지 않고 직접 고친다.
- 대신 아래 "바꿀 때마다"를 지킨다.

## 이어서 할 작업
- 다음 작업·지금 상태·사용자와 맞춘 작업 방식(설치·커밋·푸시는 사용자가 말할 때만 등)은 [`docs/plans/next.md`](docs/plans/next.md) 에 있다. 작업을 시작하기 전에 읽고, 한 버전을 마치면 그 문서의 "지금 어디까지"·"다음 작업 후보" 를 고쳐 둔다.

## 구조
| 경로 | 설치 위치 | 내용 |
|---|---|---|
| `kit/` | `~/.aigongbang/` | 스크립트(`bin/`), 역할 지침(`roles/`), 프리셋, 프로젝트 템플릿(`templates/project/`), `WORKFLOW.md`(ak 로 연 지휘자 세션마다 실림 — 짧게 유지), `DELEGATE.md`(위임 세부), `GITHUB.md`(작업 전 동기화·설계 확인), `CONDUCTOR-codex.md`, `CONDUCTOR-agy.md`, `CONDUCTOR-copilot.md`, `VERSION`, `KIT_CHANGES.md` |
| `skills/` | `~/.aigongbang/skills/` → `ak claude` 용 플러그인(`~/.aigongbang/claude-plugin`), Codex 용 `~/.codex/skills/`, `ak agy` 용 플러그인(`~/.aigongbang/agy-plugin`), `ak copilot` 용 플러그인(`~/.aigongbang/copilot-plugin`) | 스킬 (`ak` 로 연 세션에만 실림, 이름은 `ak:<스킬>` 로 통일) |
| `engines/claude/agents/` | `~/.claude/agents/` | Claude 서브에이전트 |
| `install.ps1`, `install.sh` | — | 설치. `agents.conf`·`agents.codex.conf`·`agents.agy.conf`·`agents.copilot.conf`·`LOCAL.md` 는 사용자 것이라 보존 |

설치된 곳(`~/.aigongbang`, `~/.claude/agents`)을 직접 고치지 않는다 — 다음 설치 때 덮어써진다. **이 저장소를 고치고 `pwsh .\install.ps1` 로 설치해서 시험**한다.

## 바꿀 때마다
1. `kit/VERSION` 을 올린다 (기능 추가 = 둘째 자리, 고침 = 셋째 자리).
2. `kit/KIT_CHANGES.md` 맨 위에 항목을 쓴다. **프로젝트 파일**(`kit/templates/project/` 아래)을 바꿨으면 `[프로젝트]` 를 붙여 무엇이 바뀌는지 적는다 — `/upgrade-project` 가 사용자에게 보여 준다.
3. 사용자에게 보이는 동작이 바뀌면 `README.md`·`docs/`(설정은 `kit/reference/agents-conf.md`) 와 해당 스킬·`WORKFLOW.md`·`CONDUCTOR-codex.md`·`CONDUCTOR-agy.md`·`CONDUCTOR-copilot.md` 를 같이 고친다.
4. 문법 검사: `for f in kit/bin/*.sh kit/bin/ak kit/bin/agb; do bash -n "$f"; done; for f in kit/bin/*.js; do node --check "$f"; done`
5. 자체 시험: `bash tests/selftest.sh` (묶음만: `bash tests/selftest.sh roles upgrade`, 실패 조사: `--keep`, 동시 실행 수: `-j N` — 기본은 CPU 수만큼 묶음을 동시에, `-j 1` 은 차례로). 가짜 `codex`·`agy`·`copilot`·`claude`·`herdr` 를 `PATH` 앞에 두고 `AGENT_KIT_HOME=<임시 복사본>`, `HOME=<임시 폴더>` 로 실제 설정을 건드리지 않고 역할 배정·위임·엔진 대체·승인 잠금·커밋 훅·업그레이드·Herdr 칸과 위 "꼭 지킬 규칙" 일부를 확인한다. 동작을 바꾸면 그 동작을 확인하는 항목도 `tests/selftest.sh` 에 더한다. 키트 폴더(`kit/`) 안에 `state/`·`cache/` 가 생기면 지운다.

## 꼭 지킬 규칙 (깨지면 사용자 PC 에서만 드러나는 것들)
- **모든 `bin/*.sh` 첫 줄 아래에 PATH 보충 줄**: Git 의 `usr\bin\bash.exe` 로 바로 실행되면 `/usr/bin` 이 PATH 에 없다. 새 스크립트도 기존 스크립트의 2~3번째 줄을 그대로 복사.
- **Git Bash `PATH` 에 Windows 경로(`C:\...`)를 직접 앞붙이지 않는다**: 반드시 `cygpath -u` 로 POSIX 경로 변환 뒤 추가한다 (`1.36.2` MSYS2 메모리 폭주·멈춤 방지).
- **Windows `agy`·`claude` 의 `--settings` 는 파일 경로로 전달하고, Windows `agy` `statusLine.command` 에는 큰따옴표(`"`)를 쓰지 않는다**: PowerShell 5.1 이 인라인 JSON 따옴표를 벗기고, `agy` 의 Go `cmd /c` 실행기가 내부 `"` 를 이스케이프해 경로가 깨진다 (`conductor-launch.js`).
- **Windows 에서 node 가 bash 를 부를 때**는 `require('./gitbash')()` — 그냥 `'bash'` 는 WSL bash 나 못 찾음이 된다.
- **node 에서 다른 프로그램을 부를 때는 옵션에 `windowsHide: true`** (`execFileSync`·`spawn` 등 모두). 상태줄 백그라운드·훅처럼 콘솔 없이 뜬 프로세스가 부르면 Windows 가 터미널 창을 띄운다. 자체 시험(`tests/no-window-check.js`)이 확인한다.
- **PowerShell 스크립트(.ps1)에 한글이 있으면 UTF-8 BOM** 으로 저장 (Windows PowerShell 5.1). 한글이 없으면 BOM 없이 ASCII 로. `install.ps1` 은 ASCII 만.
- **`.cmd` 파일은 CRLF** 줄 끝.
- **pipefail + `grep -q`** 조합은 SIGPIPE 로 거짓 실패가 난다 → here-string(`<<<`)으로 넘긴다.
- **함수 마지막 줄이 `[[ … ]] && …`** 이면 조건이 거짓일 때 함수가 1 로 끝난다 → `if … fi` 로 쓴다 (`team.sh show` 가 이걸로 1 을 냈었다).
- **Codex 지휘자용 `ak` 명령 예시**는 Codex 의 PowerShell 해석기가 받아들이는 모양이어야 한다: 영문 단어·`--옵션` 외 인자는 작은따옴표로 (`'003-search'`, `'6h'`, `'a,b'`). 숫자로 시작·쉼표·`-` 하나가 따옴표 없이 있으면 Codex 가 매번 허락을 묻는다.
- **Codex 에 넘어가는 환경변수**: 이름에 `KEY`·`SECRET`·`TOKEN` 이 든 변수는 Codex 가 지운다. 키트가 그런 이름의 변수에 기대면 Codex 지휘 때 깨진다.
- **스킬 `SKILL.md` frontmatter `description:` 에 콜론(`: `)이 들어가면 큰따옴표(`"..."`)로 감싼다**: Copilot CLI 의 엄격한 YAML 파서(`serde_yaml`)가 따옴표 없는 `: ` 에서 `! Failed to load 1 skill` 로 스킬을 탈락시킨다.
- **키트 규칙·스킬은 `ak <엔진>` 세션에만 싣는다** (`conductor-launch.js`). 전역 규칙 파일(`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.gemini/GEMINI.md`)이나 엔진이 늘 읽는 스킬·에이전트 폴더(`~/.claude/skills`, `~/.agents/skills`, `~/.copilot/skills`, `~/.copilot/agents`)에 키트 것을 넣지 않는다. 승인 훅·안전 규칙(금지 명령)과 `ak copilot` 전용으로 분기하는 `statusLine`(`AK_CONDUCTOR=copilot` 가드)만 예외로 전역에 둔다.
- **Herdr `HERDR_PANE_ID`** 는 바뀔 수 있다 (`delegate.sh` 의 `herdr_fix_pane`). Herdr 관련 코드는 이 함수를 거친다.
- **승인 잠금은 사용자가 직접 입력한 `/ak:approve`·`$ak:approve` (기존 `/approve`·`$approve` 호환) 로만.** 에이전트가 승인 토큰을 만들 수 있게 하는 변경, `--no-verify`, 테스트 수정 허용은 넣지 않는다. push·PR·머지도 사용자가 직접 입력한 `/ak:push`·`/ak:merge` (Codex 는 `$ak:push`·`$ak:merge`, 토큰) 뒤에만 — 묻지 않고 올리거나 머지하는 변경은 넣지 않는다. gitleaks 는 항상 `--redact`.
- 사용자에게 보이는 메시지·문서는 **한국어**, 쉬운 말로.

## 참고: 외부 도구 형식을 확인할 때
- Codex 동작(규칙·훅·상태줄·질문 도구·PowerShell 해석기)은 추측하지 말고 `openai/codex` 소스(`codex-rs/`)에서 확인한다. 예전에 확인한 곳: `core/src/exec_policy.rs`, `shell-command/src/command_safety/powershell_tree_sitter.rs`, `skills/src/assets/samples/create-statusline/`, `features/src/lib.rs`.
- Claude Code 동작은 https://code.claude.com/docs 에서 확인한다.
