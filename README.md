# Agent Kit — 스펙 주도 + TDD + 교차 리뷰 + worktree 병렬 개발 세트

Claude Code(또는 Codex·Antigravity·GitHub Copilot)를 지휘자로 두고, Codex·Antigravity(agy)·Claude·Copilot 에게 테스트·구현·리뷰·문서를 나눠 맡기는 개발 환경 세트입니다. 여러 회사의 모델이 서로의 작업을 검증합니다 (기본: 테스트·리뷰 Codex, 구현·문서 agy — `/team` 으로 변경).
키트는 터미널에 **`ak`** 를 입력해 엔진(Claude Code·Codex·Antigravity·GitHub Copilot)을 골라 연 세션에서만 동작합니다 (바로 열기: `ak claude`·`ak codex`·`ak agy`·`ak copilot`). 그냥 `claude`·`codex`·`agy`·`copilot` 으로 열면 키트 없이 원래 동작 그대로입니다.

`ak codex`는 독립 모드로 실행하며 프로젝트 지침을 합쳐 최대 64 KiB까지 읽습니다. [긴 지침 관리](docs/engines.md#프로젝트-지침-관리)

재설치 때 공통 스킬과 엔진별 스킬·플러그인에서 달라진 파일만 교체합니다. [재설치와 복구](docs/troubleshooting.md#설정-백업과-복구)
선택형 질문에는 동기식 또는 비동기식 선택지 창을 사용합니다. 두 도구가 모두 없을 때만 번호 목록으로 묻습니다.
특정 플랫폼이나 언어에 묶이지 않습니다. 웹, 모바일, 데스크톱, CLI, 서버, 게임, 확장 프로그램, 스크립트 등 어떤 프로젝트든 같은 흐름으로 진행합니다.

```
/new-project ─▶ /spec + /design ─[승인]─▶ /write-tests ─[승인]─▶ /implement ─▶ /review ─▶ /docs ─▶ /finish ─▶ /retro
 (인터뷰·스택·초기설계)  (수용 기준+아키텍처·화면설계)    (Red 테스트)        (worktree 병렬)    (교차 리뷰)  (매뉴얼·변경이력)  (main 머지)
```

사람이 승인하는 곳은 **스펙+설계**와 **테스트** 두 군데입니다. 승인은 입력창에 **`/approve <id>` 를 직접 입력**해야만 됩니다 (에이전트가 스스로 승인할 수 없도록 잠겨 있음). 나머지는 지휘자가 진행하고 단계마다 "다음 단계로 진행할까요?" 라고 물으니, 보통은 "응 진행해" 로 이어 가면 됩니다.
네 지휘자 모두 키트 스킬 이름은 **`ak:<스킬>`** 로 통일되어 있습니다. Claude Code(`ak claude`)·Antigravity(`ak agy`)·GitHub Copilot(`ak copilot`)에서는 **`/ak:<스킬>`** (`/ak:doctor`, `/ak:spec 003 검색`, `/ak:approve 003`), Codex(`ak codex`)에서는 **`$ak:<스킬>`** (`$ak:doctor`, `$ak:spec 003 검색`, `$ak:approve 003`) 로 입력하며 자동완성이 지원됩니다 (기존 `/명령`·`$명령` 도 호환).

| 하려는 일 | 명령 |
|---|---|
| 새 프로젝트 / 기존 프로젝트에 키트 적용 | `/new-project <설명>` / `/adopt` |
| 새 기능, 동작 변경 | `/spec <설명>` |
| 버그 수정 | `/bugfix <현상, 오류 메시지>` |
| 오타·문구·설정값 같은 사소한 변경 | `/quick <내용>` |
| 진행 중인 기능의 설계·요구 변경 | `/design-change <id> <내용>` |
| 만들기 전에 "정말 이게 맞는지" 따져 보기 | `/interview` (또는 "인터뷰해 줘") |
| 승인 | `/approve <id>` |
| [실행 전 계획](docs/workflow.md#실행-전-계획) | `/plan` · 터미널에서 `ak plan` (특정 기능은 `ak plan '003-search'`) |
| 진행 상황 / 중단된 작업 이어 하기 | 세션에서 `/status` / `/resume` · 터미널에서 [`ak resume`](docs/autopilot.md#터미널에서-이어-하기) |
| 자리를 비우는 동안 맡기기 / 돌아와서 확인 | `/autopilot [기간]` / `/endpilot` |
| 자리 비움 실행 예약 (작업 스케줄러) | `/autopilot schedule 01:00 6h` |
| 역할·모델 배정 보기와 바꾸기 | `/team` |
| [변경에 맞는 설계 점검](docs/workflow.md#변경에-맞는-설계-점검) | `ak design-check '003-search'`로 선택한 설계 항목의 누락 확인. `--guide`로 해당 지침만 조회 |
| [웹 UI 동작 검증](docs/workflow.md#웹-ui-동작-검증) | `ak browser-test`로 시연 환경에서 사용자 흐름과 화면 상태, 브라우저·네트워크 오류 확인 |
| [작업 단위 구현과 재개](docs/workflow.md#작업-단위-구현과-재개) | `ak steps '003-search'`로 승인된 계획과 완료 커밋·남은 작업 확인. `ak stats`로 키트 버전별 시간·토큰·재시도 비교 |
| [직접 구현과 병렬 작업](docs/workflow.md#구현-방식과-병렬-작업) | `ak workflow implementation auto` · `ak workflow parallel auto` · `ak steps '003-search'` |
| [설계 반론](docs/workflow.md#설계-반론) | `ak workflow challenge auto`로 고위험 설계에만 독립 검토를 추가합니다. |
| [전문 팩](docs/workflow.md#전문-팩) | `ak pack list` · `ak pack enable frontend browser` · `ak:pack` |
| [진행 방식·팀·팩 추천](docs/workflow.md#추천과-승인) | `ak recommend`로 변경 전후와 근거를 확인합니다. 승인해야 적용합니다. |
| [검토와 문서 작성 방식](docs/workflow.md#프로젝트별-진행-방식) | `ak workflow` · `/ak:workflow` (Codex `$ak:workflow`). 프리셋은 사용자가 선택할 때만 적용합니다. |
| [설치 환경에 맞는 팀 추천](docs/engines.md#설치-환경에-맞는-팀-추천) | `/ak:team auto` (Codex `$ak:team auto`) 또는 터미널에서 `ak team auto codex` |
| 남은 AI 사용량 | `/quota` |
| [예산·추천·현황·복구 지점](docs/watching.md#예산과-작업-현황) | `ak budget` · `ak recommend` · `ak dashboard` · `ak checkpoint` |
| [스킬·프리셋 평가와 리뷰 품질](docs/evaluation.md) | `ak eval workflow` · `ak eval skill review` · `ak eval compare full balanced`로 평가 범위 미리보기. `ak stats`로 리뷰 분류와 수정 회차 확인 |
| [프로젝트 사용량·성과 통계](docs/watching.md#위임-통계) | `/stats` · 터미널에서 `ak stats` (최근 7일 저장은 `ak stats --days '7' --export 'week.csv'`) |
| 품질 기준 정하기·바꾸기·예외 | `/constraints` |
| 리뷰 통과 후 동작은 그대로 두고 정리 | `/simplify <id>` |
| 매뉴얼 스크린샷 / MCP 연결 | `/shots` / `/mcp-setup` |
| 개발자 유지보수 매뉴얼 전체 생성·갱신 | `/ak:docs dev` (Codex `$ak:docs dev`) → [사용법](docs/workflow.md#개발자-유지보수-매뉴얼) |
| 닫힌 Herdr 칸 내용 다시 보기 | `/runs [기능id] [역할]` |
| 키트 점검 (설치·엔진·권한·실제 실행) | `/doctor` |
| 누락된 스킬·플러그인·승인 훅 [복구](docs/troubleshooting.md#키트-자동-복구) | 터미널에서 `ak doctor --fix --dry-run`으로 미리 보고 `ak doctor --fix` 실행 |
| 기존 프로젝트를 새 키트로 올리기 | `/upgrade-project` |
| GitHub 연동 켜기·끄기, 원격 동기화, CI 만들기·CI 없이 쓰기 | `/github` / `/github mode solo` / `/github ci-setup` |
| GitHub 에 올리기(PR)·머지 (solo) | `/push` → `/merge` (사용자가 직접 입력할 때만) |
| GitHub 기능별 PR·머지 (team) | `/ak:push 003-search` → `/ak:merge 003-search` (두 명령 모두 기능 ID 필수) |
| 회고 (보통 자동) | `/retro <id>` / `/retro all` |

**자세한 문서**

| 문서 | 내용 |
|---|---|
| [docs/workflow.md](docs/workflow.md) | 승인 잠금, 의도 확인·되읽기 검사, 설계 문서, 설계 변경, 품질 기준, 문서화·스크린샷, 버그, 사소한 변경, GitHub 연동, 회고 |
| [docs/engines.md](docs/engines.md) | `/team` 과 프리셋, 못 쓰는 엔진, 설정 파일, 사용량, Codex·Antigravity·Copilot 지휘자, agy 주의, 의존 서비스(DB), MCP |
| [docs/autopilot.md](docs/autopilot.md) | 자리 비움 실행과 예약, 중단했다가 이어 하기 |
| [docs/watching.md](docs/watching.md) | 진행 화면 보기: 로그, Herdr 칸과 배치, `/runs`, 서브에이전트 |
| [docs/troubleshooting.md](docs/troubleshooting.md) | 처음 써볼 때 확인할 것, fnm·nvm, 한글 깨짐 |
| [kit/reference/agents-conf.md](kit/reference/agents-conf.md) | `agents.conf` 의 모든 설정과 기본값 |

---

### 예산과 작업 현황 빠르게 확인하기

Claude Code·Antigravity·Copilot에서는 **/ak:dashboard**, Codex에서는 **$ak:dashboard**로 시작하세요. 나머지 세 스킬도 같은 접두어를 씁니다.

| 목적 | 세션에서 입력 | 터미널에서 실행 |
|---|---|---|
| 전체 현황 | `/ak:dashboard` | `ak dashboard --watch 30` |
| 기능별 예산 확인 | `/ak:budget 003-search` | `ak budget 003-search --engine codex --check` |
| 구현 엔진 비교 | `/ak:recommend implementer` | `ak recommend implementer --days 30` |
| 변경 목록 비교 | `/ak:checkpoint diff 003-search` | `ak checkpoint diff 003-search` |

아래는 가상 프로젝트의 출력 예시입니다. 대시보드는 최근 7일 성과와 30일 추천을 구분합니다.

```text
$ ak dashboard
Agent Kit 1.44.0 · sample
003-search [4/20] · implementing · 구현
7일 · 시도 28 · 실패 2 · 성공률 92.9%

$ ak budget 003-search --engine codex
codex 86% 차단
기능별 일일 한도(UTC) 20 사용 4 재시도 1

$ ak recommend implementer
유지 · 표본 부족 또는 새 추천 없음

$ ak checkpoint list 003-search
복구 지점 003-search 2026-12-13T02:15:00.000Z impl/003-search 12abc345de implementing after implementer 0
```

처음에는 자주 쓰는 엔진 하나에 기준을 적용하고, 실제 사용량을 보며 조정하세요. 예를 들어 `<홈>/.agent-kit/agents.conf`에 다음 값을 추가하면 Codex 사용률 85%부터 위임을 막고 각 기능에 UTC 하루 20회, 위임 한 건에 자동 재시도 1회를 허용합니다.

```sh
BUDGET_CODEX=85
BUDGET_DAILY=20
BUDGET_RETRIES=1
```

추천은 배정을 자동 변경하지 않습니다. 복구 지점에는 파일 내용이 저장되지 않습니다. [판정 기준과 기록 범위](docs/watching.md#예산과-작업-현황)를 확인하세요.

Antigravity를 Auto로 시작하려면 `ak agy --mode auto`를 사용하세요. 기본값은 `accept-edits`입니다. [모드 전환과 Windows 제약](docs/engines.md)을 확인하세요.

## 1. 설치 (한 번만)

1.49.0부터 설치와 재설치 전에 Git 2.31 이상, Bash 4 이상, Node.js 18 이상을 확인합니다. AI 엔진은 나중에 설치해도 됩니다. Windows에서는 누락된 도구를 선택해 설치할 수 있습니다. [설치 옵션과 복구 방법](docs/releases.md)을 참고하세요.

설정 변경 없이 확인하려면 압축을 푼 폴더에서 Windows는 `.\install.ps1 -CheckOnly`, macOS와 Linux는 `bash install.sh --check-only`를 실행하세요. 설치 후에는 `ak doctor --prerequisites`를 사용합니다.

[최신 정식 릴리스](https://github.com/jgj0812/agent-kit/releases/latest)에서 `agent-kit-<버전>.zip`을 내려받아 압축을 푸세요. 1.47.0 이하에서는 설치 스크립트를 한 번 실행해야 새 업데이트 명령이 생깁니다. 1.48.0부터는 일반 터미널에서 `ak version`으로 설치 버전을 보고 `ak update --check`로 최신 버전을 확인한 뒤 `ak update`로 설치하세요. [다운로드 검증과 롤백](docs/releases.md)

준비물: Git for Windows(Git Bash 포함), Claude Code CLI, Codex CLI, Antigravity CLI(`agy`), GitHub Copilot CLI(`copilot`) 중 쓸 엔진 — 각각 한 번씩 대화형으로 실행해 로그인 완료. 쓰지 않을 엔진은 없어도 됩니다 (`/team disable <엔진>`). GitHub Copilot CLI(`copilot`)도 지휘자(`ak copilot`)와 작업 엔진(`/team implementer copilot`) 모두 지원합니다 → [docs/engines.md](docs/engines.md#github-copilotcopilot-을-지휘자일하는-엔진으로-쓰기).

```powershell
# 압축을 푼 폴더에서
powershell -ExecutionPolicy Bypass -File .\install.ps1
# Claude Code 에서 Codex 를 MCP 도구로도 쓰고 싶다면 (선택)
powershell -ExecutionPolicy Bypass -File .\install.ps1 -RegisterCodexMcp
```
macOS/Linux/Git Bash: `bash install.sh`

| 설치 위치 | 내용 |
|---|---|
| `%USERPROFILE%\.agent-kit\` | 공통 규칙(`WORKFLOW.md`, 위임 절차 `DELEGATE.md`, GitHub 절차 `GITHUB.md`), 역할 지침(`roles/`), 역할 배정(`agents.conf`), 스크립트(`bin/`, `ak` 명령), 키트 스킬 38개(`skills/`, Claude Code 용 `claude-plugin/`, Antigravity 용 `agy-plugin/`, Copilot 용 `copilot-plugin/`), 프로젝트 템플릿(`templates/`), 참고 자료(`reference/`) |
| `%USERPROFILE%\.claude\agents\` | 서브에이전트: test-writer, implementer, reviewer, doc-writer, design-reviewer, spec-reader, simplifier, github |
| 사용자 PATH | `%USERPROFILE%\.agent-kit\bin` (`ak` 명령) |

- **키트 규칙·스킬은 전역에 넣지 않습니다.** `ak claude` 가 시작할 때 그 세션에만 싣습니다 (`--plugin-dir`, `--append-system-prompt-file`). 그래서 다른 일로 그냥 `claude` 를 열면 키트 없이 원래 Claude Code 입니다. 서브에이전트만 전역에 있고, 불릴 때만 쓰입니다.
- 1.23 이전 키트가 전역에 넣었던 것(`~/.claude/CLAUDE.md` 의 `@~/.agent-kit` 줄, `~/.claude/skills`·`~/.agents/skills` 의 키트 스킬, `~/.codex/AGENTS.md`·`~/.gemini/GEMINI.md` 의 키트 블록)은 설치가 지웁니다 (`.bak` 백업).
- 승인 잠금(프로젝트의 git 훅·승인 훅)과 안전 규칙은 `ak` 없이 연 세션에서도 그대로 동작합니다.

- 다시 설치하면 규칙·스킬이 최신으로 갱신되고, `agents.conf`·`agents.codex.conf`·`agents.agy.conf`·`agents.copilot.conf`·`LOCAL.md` 는 그대로 남습니다.
- 설치 중 "Codex 로도 지휘할 수 있게 설정할까요?" 를 묻습니다 → [Codex 를 지휘자로 쓰기](docs/engines.md#codex-를-지휘자로-쓰기). agy·copilot 이 설치돼 있으면 Antigravity·Copilot 지휘자도 이어서 묻습니다 → [Antigravity(agy) 를 지휘자로 쓰기](docs/engines.md#antigravityagy-를-지휘자로-쓰기), [GitHub Copilot(copilot) 을 지휘자·일하는 엔진으로 쓰기](docs/engines.md#github-copilotcopilot-을-지휘자일하는-엔진으로-쓰기)
- 설치(또는 Codex·agy·copilot 재설치) 뒤에는 **`ak claude`**·**`ak agy`**·**`ak copilot`** 에서 **`/ak:doctor`** (`ak codex` 는 **`$ak:doctor`**) 로 한 번 점검하세요. `/ak:doctor` 는 켜진 키트 상태줄(`ak claude`·`ak codex`·`ak agy`·`ak copilot` 세션에서만 표시, `ak statusline` 으로 제어)에 예시 입력을 보내 출력도 확인합니다. 설치 중 지휘자 설정에 실패하면 해당 단계에서 중단됩니다 ([설정 백업과 복구](docs/troubleshooting.md#설정-백업과-복구)).
- 규칙을 고치고 싶으면 이 폴더의 `kit/WORKFLOW.md` 를 고친 뒤 다시 설치하세요. 내 교훈만 더하려면 `~/.agent-kit/LOCAL.md` 에 쓰면 됩니다.

### 키트 버전과 기존 프로젝트 올리기 (`/upgrade-project`)
- 키트 버전은 `~/.agent-kit/VERSION`, 변경 이력은 `KIT_CHANGES.md` 에 있습니다. 프로젝트는 만들 때의 버전을 `.agents/kit-version` 에 기록하고, `/status` 가 둘이 다르면 알려 줍니다.
- 키트를 고쳐도 이미 만든 프로젝트의 훅·설정·템플릿은 그대로라서, `/upgrade-project` 로 올립니다:
  - 사용자가 안 고친 키트 파일 → 새 버전으로 교체
  - 사용자가 고친 키트 파일 → 사용자 수정과 키트 수정을 자동으로 합치고, 같은 곳을 둘 다 고쳤으면 합친 안을 보여 주고 물어봄
  - `.claude/settings.json` → 템플릿 규칙·훅을 **더하기만** (사용자 규칙은 지우지 않음), `.agents/project.conf` → 빠진 설정만 추가
  - `AGENTS.md`·`PRODUCT.md`·설계·매뉴얼 같은 사용자 문서는 건드리지 않고, 템플릿에 새로 생긴 절만 알려 줌 (키트가 썼던 줄이 그대로 남아 있으면 그 줄만 새 문구로)
- 기준점은 `.agents/kit-manifest` 와 `.agents/kit-base/`(마지막으로 적용한 템플릿 원본)에 저장되어 git 에 함께 올라갑니다.

## 2. 새 프로젝트 시작

```powershell
mkdir D:\dev\my-new-app; cd D:\dev\my-new-app
ak            # 엔진 선택지 (↑↓·Enter). 바로 열기: ak claude
```
```
> /new-project 가족 일정 공유하는 앱
```
1. 누구를 위해, 왜 만드는지와 플랫폼·배포 방식·데이터 저장·선호 언어 등을 묻습니다.
2. 스택 후보 2~3개를 비교표로 제안 → 고르면 진행.
3. 제품 개요(`specs/PRODUCT.md`)와 기능 목록 확인.
4. 공식 생성 도구로 스캐폴딩, 테스트 프레임워크 설정, 훅 설치, 첫 커밋.
5. "첫 기능 스펙을 작성할까요?" → 이후 파이프라인으로 이어집니다.

기존 프로젝트는 그 폴더에서 `ak claude` → `/adopt`. 이미 키트를 쓰는 프로젝트도 이제 **`ak claude`** 로 엽니다 (그냥 `claude` 로 열면 `/spec` 같은 키트 스킬이 없습니다).

## 3. 기능 하나가 흐르는 방식

| 단계 | 누가 | 결과 |
|---|---|---|
| `/spec 002-알림` | 지휘자 ↔ 나 (필요하면 인터뷰) | `specs/002-알림/spec.md` (의도, 수용 기준 AC-1, AC-2…) |
| (자동) design | 지휘자 ↔ 나, 검토는 DESIGN_REVIEWER (기본 Codex) | `docs/design/` 아키텍처·화면설계서·와이어프레임·ADR 갱신 |
| (기본) 되읽기 검사 | SPEC_READER (대화를 모르는 새 에이전트) | 파일만 읽고 이해한 내용을 되돌려 보여 줌 → 스펙+설계 **내가 승인** |
| `/write-tests 002-알림` | TEST_WRITER (기본 Codex) | worktree `../my-new-app.worktrees/002-알림` 에 실패하는 테스트 → **내가 승인** |
| `/implement 002-알림 003-검색` | IMPLEMENTER (기본 agy), 기능마다 병렬 | `impl/<id>` 브랜치에서 테스트 통과 |
| (자동) review | REVIEWER (기본 Codex, 구현자와 다른 엔진) | `review.md` 판정. 수정 필요시 구현자에게 되돌림(최대 2회) |
| (자동) docs | DOC_WRITER (기본 agy) | 같은 worktree 에서 `docs/manual/` 과 `CHANGELOG.md` 갱신 |
| `/finish 002-알림` | 지휘자 | main 에서 시험 머지 → 전체 테스트 통과 시 커밋, worktree 정리, 회고 |

외부 엔진이 일하는 화면은 Herdr 옆 칸이나 로그로 볼 수 있습니다 → [docs/watching.md](docs/watching.md)

## 4. 안전장치

- **승인 잠금**: 사용자가 직접 입력한 `/approve <id>` 만 승인 토큰을 만들고, 상태를 `approved`/`tests-approved` 로 바꾸는 커밋은 git 훅이 그 토큰을 확인합니다 → [자세히](docs/workflow.md#승인-잠금-approve)
- **보호 훅**: `impl/*`, `quick/*` 브랜치에서 테스트 파일(`TEST_GLOBS`)이나 설계 문서·스펙(`DESIGN_GLOBS`)이 바뀐 커밋은 거부됩니다. 설계 변경 B등급처럼 테스트를 바꿔야 할 때는 `/approve <id>` 토큰이 있을 때만 허용됩니다. main 을 병합하는 커밋(설계 변경 동기화)은 통과합니다.
- **품질 바닥**: 검사 끄기 주석, 빈 구현, 테스트 건너뛰기, 설정 완화, 비밀값을 diff 에서 기계적으로 찾아 리뷰 전에 되돌립니다.
- **엔진 격리**: Codex 는 테스트 작성 시 `--sandbox workspace-write`(작업 폴더 안에서만 쓰기), 리뷰어로 쓸 땐 `read-only`. 어떤 엔진이든 리뷰 전후로 작업 폴더 상태를 비교해 수정 여부를 검사하고, 문서 작성자는 모드별 범위(dev 는 `docs/maintenance/`, 그 외는 `docs/manual/`·`CHANGELOG.md`) 밖을 고치면 거부됩니다.
- **Claude Code 권한 템플릿**(`.claude/settings.json`): 로컬 git 작업과 키트 스크립트만 자동 허용하고, `push` 는 매번 확인, GitHub 에 쓰는 `gh` 명령(`gh pr create`·`gh pr merge`·`gh api` 등)과 `push --force`·`reset --hard`·`clean`·`--no-verify` 커밋은 차단합니다. 빌드·테스트 명령은 스택을 정한 뒤 **그 명령만** 좁게 추가합니다. worktree 폴더는 `.claude/settings.local.json` 의 `additionalDirectories` 로 엽니다 (컴퓨터별 경로라 git 에 올리지 않음).
- **머지**: `--no-commit` 으로 먼저 합쳐 보고 main 기준 전체 테스트가 통과할 때만 확정합니다.
- `.gitattributes` 로 훅·셸 스크립트의 LF 줄바꿈을 고정해 Windows 에서도 훅이 깨지지 않게 합니다.

처음 쓸 때 문제가 생기면 → [docs/troubleshooting.md](docs/troubleshooting.md)

## 5. 제거

1. Codex·Antigravity 지휘자를 설정했다면 먼저 `node ~/.agent-kit/bin/conductor-setup.js codex --remove`, `node ~/.agent-kit/bin/conductor-setup.js agy --remove` (Codex 용 스킬·`config.toml` 의 키트 스킬 블록·훅·규칙, agy 키트 에이전트·훅·권한 규칙을 지움).
2. `%USERPROFILE%\.agent-kit` 폴더를 지웁니다. 사용자 PATH 에서 `%USERPROFILE%\.agent-kit\bin` 을 뺍니다.
3. `%USERPROFILE%\.claude\agents\` 에서 `claude/agents/` 에 있는 이름의 파일들을 지웁니다.
4. `-RegisterCodexMcp` 를 썼다면 `claude mcp remove codex --scope user`.

## 폴더 구조

```
agent-kit/
├─ install.ps1 / install.sh
├─ README.md, docs/              사용 설명서 (이 파일과 자세한 문서)
├─ tests/selftest.sh             키트 자체 시험 (가짜 엔진으로)
├─ kit/                          → %USERPROFILE%\.agent-kit
│  ├─ WORKFLOW.md                  작업 규칙 (Claude·Codex·Antigravity 공통, ak 로 연 세션에 실림)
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
│  ├─ reference/                   설정 목록, 스택 선택 가이드, 와이어프레임 규칙, agent-skills 체크리스트
│  └─ templates/project/           새 프로젝트에 깔리는 파일
│     ├─ AGENTS.md, CLAUDE.md(@AGENTS.md), CONSTRAINTS.md, .gitattributes
│     ├─ .claude/settings.json     권한 템플릿 + 승인·서브에이전트 훅 등록
│     ├─ .agents/                  project.conf(테스트 경로 패턴·의존 서비스 등), hooks/(승인 토큰)
│     ├─ .githooks/                pre-commit, post-commit, pre-push (승인 잠금, 테스트·설계 보호, push 제한)
│     ├─ specs/                    PRODUCT.md, _template/(spec.md, bug.md)
│     ├─ docs/design/, docs/manual/
│     └─ CHANGELOG.md
└─ claude/
   ├─ skills/                    → %USERPROFILE%\.agent-kit\skills (ak claude 용 플러그인, ak codex 용 ~/.codex/skills, ak agy 키트 에이전트가 읽음)
   └─ agents/                    → %USERPROFILE%\.claude\agents
```
