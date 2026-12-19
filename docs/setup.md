# 설치와 프로젝트 관리

## 설치

1.49.0부터 설치와 재설치 전에 Git 2.31 이상, Bash 4 이상, Node.js 18 이상을 확인합니다. AI 엔진은 나중에 설치해도 됩니다. Windows에서는 누락된 도구를 선택해 설치할 수 있습니다. [설치 옵션과 복구 방법](releases.md)을 참고하세요.

설정 변경 없이 확인하려면 압축을 푼 폴더에서 Windows는 `.\install.ps1 -CheckOnly`, macOS와 Linux는 `bash install.sh --check-only`를 실행하세요. 설치 후에는 `ak doctor --prerequisites`를 사용합니다.

[최신 정식 릴리스](https://github.com/jgj0812/aigongbang/releases/latest)에서 `agent-kit-<버전>.zip`을 내려받아 압축을 푸세요. 1.47.0 이하에서는 설치 스크립트를 한 번 실행해야 새 업데이트 명령이 생깁니다. 1.48.0부터는 일반 터미널에서 `ak version`으로 설치 버전을 보고 `ak update --check`로 최신 버전을 확인한 뒤 `ak update`로 설치하세요. [다운로드 검증과 롤백](releases.md)

준비물: Git for Windows(Git Bash 포함), Claude Code CLI, Codex CLI, Antigravity CLI(`agy`), GitHub Copilot CLI(`copilot`) 중 쓸 엔진 — 각각 한 번씩 대화형으로 실행해 로그인 완료. 쓰지 않을 엔진은 없어도 됩니다 (`/team disable <엔진>`). GitHub Copilot CLI(`copilot`)도 지휘자(`ak copilot`)와 작업 엔진(`/team implementer copilot`) 모두 지원합니다 → [docs/engines.md](engines.md#github-copilotcopilot-을-지휘자일하는-엔진으로-쓰기).

```powershell
# 압축을 푼 폴더에서
powershell -ExecutionPolicy Bypass -File .\install.ps1
# Claude Code 에서 Codex 를 MCP 도구로도 쓰고 싶다면 (선택)
powershell -ExecutionPolicy Bypass -File .\install.ps1 -RegisterCodexMcp
```
macOS/Linux/Git Bash: `bash install.sh`

| 설치 위치 | 내용 |
|---|---|
| `%USERPROFILE%\.aigongbang\` | 공통 규칙(`WORKFLOW.md`, 위임 절차 `DELEGATE.md`, GitHub 절차 `GITHUB.md`), 역할 지침(`roles/`), 역할 배정(`agents.conf`), 스크립트(`bin/`, `ak` 명령), 키트 스킬(`skills/`, Claude Code 용 `claude-plugin/`, Antigravity 용 `agy-plugin/`, Copilot 용 `copilot-plugin/`), 프로젝트 템플릿(`templates/`), 참고 자료(`reference/`) |
| `%USERPROFILE%\.claude\agents\` | 서브에이전트: test-writer, implementer, reviewer, doc-writer, design-reviewer, spec-reader, simplifier, github |
| 사용자 PATH | `%USERPROFILE%\.aigongbang\bin` (`ak` 명령) |

- **키트 규칙·스킬은 전역에 넣지 않습니다.** `ak claude` 가 시작할 때 그 세션에만 싣습니다 (`--plugin-dir`, `--append-system-prompt-file`). 그래서 다른 일로 그냥 `claude` 를 열면 키트 없이 원래 Claude Code 입니다. 서브에이전트만 전역에 있고, 불릴 때만 쓰입니다.
- 1.23 이전 키트가 전역에 넣었던 것(`~/.claude/CLAUDE.md` 의 `@~/.agent-kit` 줄, `~/.claude/skills`·`~/.agents/skills` 의 키트 스킬, `~/.codex/AGENTS.md`·`~/.gemini/GEMINI.md` 의 키트 블록)은 설치가 지웁니다 (`.bak` 백업).
- 승인 잠금(프로젝트의 git 훅·승인 훅)과 안전 규칙은 `ak` 없이 연 세션에서도 그대로 동작합니다.

- 다시 설치하면 규칙·스킬이 최신으로 갱신되고, `agents.conf`·`agents.codex.conf`·`agents.agy.conf`·`agents.copilot.conf`·`LOCAL.md` 는 그대로 남습니다.
- 설치 중 "Codex 로도 지휘할 수 있게 설정할까요?" 를 묻습니다 → [Codex 를 지휘자로 쓰기](engines.md#codex-를-지휘자로-쓰기). agy·copilot 이 설치돼 있으면 Antigravity·Copilot 지휘자도 이어서 묻습니다 → [Antigravity(agy) 를 지휘자로 쓰기](engines.md#antigravityagy-를-지휘자로-쓰기), [GitHub Copilot(copilot) 을 지휘자·일하는 엔진으로 쓰기](engines.md#github-copilotcopilot-을-지휘자일하는-엔진으로-쓰기)
- 설치(또는 Codex·agy·copilot 재설치) 뒤에는 **`ak claude`**·**`ak agy`**·**`ak copilot`** 에서 **`/ak:doctor`** (`ak codex` 는 **`$ak:doctor`**) 로 한 번 점검하세요. `/ak:doctor` 는 켜진 키트 상태줄(`ak claude`·`ak codex`·`ak agy`·`ak copilot` 세션에서만 표시, `ak statusline` 으로 제어)에 예시 입력을 보내 출력도 확인합니다. 설치 중 지휘자 설정에 실패하면 해당 단계에서 중단됩니다 ([설정 백업과 복구](troubleshooting.md#설정-백업과-복구)).
- 규칙을 고치고 싶으면 이 폴더의 `kit/WORKFLOW.md` 를 고친 뒤 다시 설치하세요. 내 교훈만 더하려면 `~/.aigongbang/LOCAL.md` 에 쓰면 됩니다.

### 키트 버전과 기존 프로젝트 올리기 (`/upgrade-project`)
- 키트 버전은 `~/.aigongbang/VERSION`, 변경 이력은 `KIT_CHANGES.md` 에 있습니다. 프로젝트는 만들 때의 버전을 `.agents/kit-version` 에 기록하고, `/status` 가 둘이 다르면 알려 줍니다.
- 키트를 고쳐도 이미 만든 프로젝트의 훅·설정·템플릿은 그대로라서, `/upgrade-project` 로 올립니다:
  - 사용자가 안 고친 키트 파일 → 새 버전으로 교체
  - 사용자가 고친 키트 파일 → 사용자 수정과 키트 수정을 자동으로 합치고, 같은 곳을 둘 다 고쳤으면 합친 안을 보여 주고 물어봄
  - `.claude/settings.json` → 템플릿 규칙·훅을 **더하기만** (사용자 규칙은 지우지 않음), `.agents/project.conf` → 빠진 설정만 추가
  - `AGENTS.md`·`PRODUCT.md`·설계·매뉴얼 같은 사용자 문서는 건드리지 않고, 템플릿에 새로 생긴 절만 알려 줌 (키트가 썼던 줄이 그대로 남아 있으면 그 줄만 새 문구로)
- 기준점은 `.agents/kit-manifest` 와 `.agents/kit-base/`(마지막으로 적용한 템플릿 원본)에 저장되어 git 에 함께 올라갑니다.

## 새 프로젝트 시작

```powershell
mkdir D:\dev\my-new-app; cd D:\dev\my-new-app
ak            # 엔진 선택지 (↑↓·Enter). 바로 열기: ak claude
```
```
> /ak:new-project 가족 일정 공유하는 앱
```
1. 누구를 위해, 왜 만드는지와 플랫폼·배포 방식·데이터 저장·선호 언어 등을 묻습니다.
2. 스택 후보 2~3개를 비교표로 제안 → 고르면 진행.
3. 제품 개요(`specs/PRODUCT.md`)와 기능 목록 확인.
4. 공식 생성 도구로 스캐폴딩, 테스트 프레임워크 설정, 훅 설치, 첫 커밋.
5. "첫 기능 스펙을 작성할까요?" → 이후 파이프라인으로 이어집니다.

기존 저장소에서는 프로젝트 폴더에서 `ak`로 엔진을 열고 `/ak:adopt`를 입력하세요. Codex에서는 `$ak:adopt`를 사용합니다.

## 안전장치

- **승인 잠금**: 사용자가 직접 입력한 `/ak:approve <id>`(Codex는 `$ak:approve <id>`, 기존 단축 명령도 지원)만 승인 토큰을 만들고, 상태를 `approved`/`tests-approved` 로 바꾸는 커밋은 git 훅이 그 토큰을 확인합니다 → [자세히](workflow.md#승인-잠금-approve)
- **보호 훅**: `impl/*`, `quick/*` 브랜치에서 테스트 파일(`TEST_GLOBS`)이나 설계 문서·스펙(`DESIGN_GLOBS`)이 바뀐 커밋은 거부됩니다. 설계 변경 B등급처럼 테스트를 바꿔야 할 때는 `/approve <id>` 토큰이 있을 때만 허용됩니다. main 을 병합하는 커밋(설계 변경 동기화)은 통과합니다.
- **품질 바닥**: 검사 끄기 주석, 빈 구현, 테스트 건너뛰기, 설정 완화, 비밀값을 diff 에서 기계적으로 찾아 리뷰 전에 되돌립니다.
- **엔진 격리**: Codex 는 테스트 작성 시 `--sandbox workspace-write`(작업 폴더 안에서만 쓰기), 리뷰어로 쓸 땐 `read-only`. 어떤 엔진이든 리뷰 전후로 작업 폴더 상태를 비교해 수정 여부를 검사하고, 문서 작성자는 모드별 범위(dev 는 `docs/maintenance/`, 그 외는 `docs/manual/`·`CHANGELOG.md`) 밖을 고치면 거부됩니다.
- **Claude Code 권한 템플릿**(`.claude/settings.json`): 로컬 git 작업과 키트 스크립트만 자동 허용하고, `push` 는 매번 확인, GitHub 에 쓰는 `gh` 명령(`gh pr create`·`gh pr merge`·`gh api` 등)과 `push --force`·`reset --hard`·`clean`·`--no-verify` 커밋은 차단합니다. 빌드·테스트 명령은 스택을 정한 뒤 **그 명령만** 좁게 추가합니다. worktree 폴더는 `.claude/settings.local.json` 의 `additionalDirectories` 로 엽니다 (컴퓨터별 경로라 git 에 올리지 않음).
- **머지**: `--no-commit` 으로 먼저 합쳐 보고 main 기준 전체 테스트가 통과할 때만 확정합니다.
- `.gitattributes` 로 훅·셸 스크립트의 LF 줄바꿈을 고정해 Windows 에서도 훅이 깨지지 않게 합니다.

처음 쓸 때 문제가 생기면 → [docs/troubleshooting.md](troubleshooting.md)

## 기존 설치 이전

1.110.0부터 기본 폴더는 `~/.aigongbang`입니다. `AGENT_KIT_HOME`을 직접 지정한 경우에는 기존처럼 지정한 경로를 우선 사용합니다. 설치 스크립트는 사용자 홈의 기본 폴더만 이전합니다.

1. 진행 중인 작업을 마치고 키트 세션과 AI공방 서버를 닫으세요. 기존 폴더에는 기기 연결 정보와 개인 설정이 있으므로 백업은 본인만 접근할 수 있는 곳에 보관하세요.
2. 새 설치 스크립트를 실행하면 `~/.agent-kit` 폴더 전체를 `~/.aigongbang`으로 옮깁니다. 설정, `LOCAL.md`, 캐시, 세션 기록, 연결 정보도 함께 이동합니다. 이전 경로에는 Windows 정션 또는 심볼릭 링크를 만들어 기존 프로젝트와 자동 시작 등록이 계속 작동합니다. 두 경로에 별도 폴더가 있으면 자동으로 합치지 않고 중단합니다.
3. 이전 버전의 `ak update`로 올렸다면 실행 중인 폴더를 옮기지 않고 새 이름을 이전 폴더에 연결합니다. 실제 폴더도 옮기려면 새 설치 스크립트를 한 번 실행하세요. 두 경로가 같은 데이터를 가리키므로 어느 쪽도 백업으로 간주하거나 지우지 마세요.
4. 새 터미널에서 `ak which`와 `ak version`을 확인하세요. 기존 프로젝트마다 `/ak:upgrade-project`로 새 경로의 서버 접근 금지 규칙과 Git 훅을 반영하세요. Codex에서 변경된 훅의 신뢰 확인이 나오면 내용을 검토하세요.

## 제거

1. 설정한 지휘자마다 `node ~/.aigongbang/bin/conductor-setup.js <엔진> --remove`를 실행합니다. `<엔진>`에는 `codex`, `agy`, `copilot` 중 해당 이름을 넣습니다.
2. `~/.aigongbang`과 `~/.agent-kit` 중 실제 폴더와 연결 경로를 확인하세요. 필요한 설정과 기록을 백업하고 연결만 먼저 해제한 뒤 실제 설치 폴더를 제거하세요. 사용자 PATH에서 두 경로의 `bin` 항목을 제거하세요.
3. `%USERPROFILE%\.claude\agents\` 에서 `engines/claude/agents/` 에 있는 이름의 파일들을 지웁니다.
4. `-RegisterCodexMcp` 를 썼다면 `claude mcp remove codex --scope user`.

## 폴더 구조

```
aigongbang/
├─ install.ps1 / install.sh
├─ README.md, docs/              사용 설명서 (시작 안내와 상세 문서)
├─ tests/selftest.sh             키트 자체 시험 (가짜 엔진으로)
├─ kit/                          → %USERPROFILE%\.aigongbang
│  ├─ WORKFLOW.md                  작업 규칙 (Claude·Codex·Antigravity·Copilot 공통, ak 로 연 세션에 실림)
│  ├─ DELEGATE.md                  위임 세부 절차 (호출·진행 보고·종료코드, 맡길 때 읽음)
│  ├─ GITHUB.md                    GitHub 동기화·설계 확인·/push·/merge 절차
│  ├─ CONDUCTOR-codex.md           Codex 가 지휘할 때 스킬을 바꿔 읽는 법 (ak codex 가 함께 실음)
│  ├─ CONDUCTOR-agy.md             Antigravity 가 지휘할 때 스킬을 바꿔 읽는 법 (ak agy 가 함께 실음)
│  ├─ CONDUCTOR-copilot.md         GitHub Copilot 이 지휘할 때 스킬을 바꿔 읽는 법 (ak copilot 이 함께 실음)
│  ├─ LOCAL.template.md            회고로 쌓는 전역 규칙(LOCAL.md)의 첫 모양
│  ├─ VERSION, KIT_CHANGES.md      키트 버전과 변경 이력
│  ├─ agents.conf                  역할 배정 (나머지 설정은 reference/agents-conf.md)
│  ├─ presets/                     배정 프리셋
│  ├─ bin/                         delegate.sh(위임), team.sh(배정), doctor.sh(점검), state.sh(상태 진단), progress.sh·runs.sh(진행 보기),
│  │                               usage.sh·usage-bar.js·statusline-toggle.js(사용량·상태줄), autopilot.sh·autopilot-run.{ps1,sh}·autopilot-task.{ps1,sh}(자리 비움·예약), upgrade-project.sh, journal.sh, shots.sh, mcp.sh …
│  ├─ roles/                       역할 지침 (test-writer, implementer, reviewer, doc-writer, design-reviewer, spec-reader, simplifier, github, doctor)
│  ├─ packs/                       프로젝트 전문 팩 (배포본은 reference/packs/)
│  ├─ reference/                   설정 목록, 스택 선택 가이드, 와이어프레임 규칙, agent-skills 체크리스트
│  └─ templates/project/           새 프로젝트에 깔리는 파일
│     ├─ AGENTS.md, CLAUDE.md(@AGENTS.md), CONSTRAINTS.md, .gitattributes
│     ├─ .claude/settings.json     권한 템플릿 + 승인·서브에이전트 훅 등록
│     ├─ .agents/                  project.conf(테스트 경로 패턴·의존 서비스 등), hooks/(승인 토큰)
│     ├─ .githooks/                pre-commit, post-commit, pre-push (승인 잠금, 테스트·설계 보호, push 제한)
│     ├─ specs/                    PRODUCT.md, _template/(spec.md, bug.md, implementation-plan.md)
│     ├─ docs/design/, docs/manual/
│     └─ CHANGELOG.md
├─ skills/                       → %USERPROFILE%\.aigongbang\skills (ak claude 용 플러그인, ak codex 용 ~/.codex/skills, ak agy·ak copilot 세션용 플러그인)
└─ engines/
   └─ claude/
      └─ agents/                 → %USERPROFILE%\.claude\agents
```
