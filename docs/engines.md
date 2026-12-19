# 엔진과 역할 배정

- [설치 환경에 맞는 팀 추천](#설치-환경에-맞는-팀-추천)
- [역할 배정 바꾸기 (`/team`)](#역할-배정-바꾸기-team)
- [프리셋](#프리셋)
- [못 쓰는 엔진이 생기면](#못-쓰는-엔진이-생기면)
- [설정 파일 (`agents.conf`)](#설정-파일-agentsconf)
- [남은 사용량 (`/quota`)](#남은-사용량-quota)
- [Codex 를 지휘자로 쓰기](#codex-를-지휘자로-쓰기)
- [Antigravity(agy) 를 지휘자로 쓰기](#antigravityagy-를-지휘자로-쓰기)
- [Antigravity(agy) 사용 시 주의](#antigravityagy-사용-시-주의)
- [의존 서비스 (DB 등)](#의존-서비스-db-등)
- [MCP (`/ak:doctor mcp`)](#mcp-akdoctor-mcp)
- [GitHub Copilot(copilot) 을 지휘자·일하는 엔진으로 쓰기](#github-copilotcopilot-을-지휘자일하는-엔진으로-쓰기)

## 설치 환경에 맞는 팀 추천

`ak` 로 엔진을 고르거나 `ak codex` 처럼 대화형으로 시작하면 처음 한 번 현재 구성과 추천을 보여 줍니다. 한 번 고른 뒤(적용·직접 설정·유지 모두)에는 아래 경우에만 다시 보여 줍니다.

- 엔진이 새로 설치되거나 지워졌거나 사용 중지·재사용으로 바뀜
- 역할에 배정된 엔진의 5시간·주간 한도(Copilot 은 월간 한도)가 `USAGE_WARN_PERCENT`(기본 90%) 이상 — 같은 한도 창에서는 한 번만, 창이 초기화된 뒤 다시 넘으면 또 한 번

배정된 엔진에 최근 인증 실패가 있으면 메뉴 대신 로그인 방법을 한 줄로 알려 줍니다. `agents.conf` 를 직접 고친 것만으로는 다시 묻지 않습니다.

바꿀 역할이 있으면 **추천 적용**, **직접 설정**, **현재 설정 유지** 중 선택하세요. 직접 설정에서는 추천안을 바탕으로 역할별 담당을 수정하고 변경 내역을 확인한 뒤 저장합니다. Enter 기본값은 유지입니다. 자동 실행과 `--print` 에서는 묻지 않습니다.

원할 때 세션에서 `/ak:team auto` (Codex `$ak:team auto`) 를 입력하거나 터미널에서 아래처럼 지휘자를 지정하세요.

```text
ak team auto codex
ak team auto codex --yes
```

첫 명령은 미리보기이고 두 번째 명령은 그 시점에 다시 계산한 결과를 저장합니다. 지휘자는 claude, codex, agy, copilot 중 하나입니다. 생략하면 현재 지휘자, 일반 터미널에서는 Claude 기준입니다.

| 사용 가능한 엔진 | 추천 예시 |
|---|---|
| Codex만 | 모든 역할을 별도 Codex 실행으로 분리 |
| Claude와 Antigravity | 기본 설정에서 구현·문서는 agy, 테스트·리뷰는 Claude |
| Antigravity 또는 Copilot 하나 | 테스트·구현·리뷰를 같은 엔진의 별도 실행으로 분리하고 교차 검증 한계 안내 |

- 사용 중지한 엔진, 실행 파일이 없는 엔진, 최근 한 시간 안에 위임 중 로그인 오류가 확인된 엔진을 제외합니다. 인증 오류는 위임 성공 시 해제됩니다. 로그인 상태를 직접 조회하거나 시험 요청을 보내지 않습니다.
- 최근 한 시간의 사용량 기록에서 초기화되지 않은 구간이 `USAGE_WARN_PERCENT` (기본 90%) 이상인 엔진은 다른 후보가 없을 때만 추천합니다. 정보가 없으면 설치 여부를 기준으로 합니다. 위임 차단과 예산 규칙은 그대로 적용됩니다.
- 후보가 여러 개면 구현과 테스트·리뷰를 분리합니다. 모델과 추론 강도, custom 역할은 그대로 둡니다. 단독 구성에서는 다른 회사 모델의 교차 검증이 없습니다.
- Claude는 공통 `agents.conf`, 나머지는 해당 지휘자의 `agents.<엔진>.conf` 에 저장합니다. 기존 파일은 같은 폴더에 `.before-<시각>` 사본을 남깁니다. 되돌릴 때 해당 사본으로 복원하세요. 새로 만든 지휘자별 배정은 예를 들어 `ak team conductor codex off` 로 해제합니다.

## 역할 배정 바꾸기 (`/team`)
```
/team                              → 지금 배정표(역할·엔진·모델)를 보여 주고 바꿀 항목을 물어봄
/team implementer claude           → 구현을 Claude 로
/team reviewer agy neon high       → 리뷰를 agy 의 gemini-4-neon-high 로 (줄임말은 목록에서 하나로 정해지면 실제 id 로 바뀜)
/team model doc-writer carbon low  → 문서 모델만 변경 (default 면 엔진 기본값으로)
/team preset save-claude           → 프리셋 적용
/team save my-team                 → 지금 배정을 프리셋으로 저장 (영문·숫자·-·_)
```
"리뷰는 Claude 가 해 줘", "문서는 carbon low 로" 처럼 말로 해도 됩니다. 명령줄: `bash ~/.aigongbang/bin/team.sh help`
- **규칙 검사**: 테스트 작성자 = 구현자는 거부 (Claude·Codex는 확인 후 허용, agy·copilot은 팀 추천으로 지정한 단독 구성에서 허용), 리뷰어 = 구현자·목록에 없는 모델·설치 안 된 엔진은 경고 후 한 번 더 물어봅니다.
- **이번 한 번만**: `/implement 003-search --model neon xhigh` 처럼 붙이면 그 실행에만 다른 모델을 쓰고 설정은 그대로 둡니다.
- 바뀐 배정은 다음에 맡기는 작업부터 적용됩니다. 지휘자(Claude Code) 자신의 모델은 Claude Code 의 `/model` 로 바꿉니다.
- 실제로 쓴 모델은 실행 기록(`.agents/runs/*.log`) 첫 줄에 남습니다: `agy 시작 (모델=gemini-4-carbon-low, …)`

## 프리셋
| 프리셋 | 테스트 | 구현 | 리뷰 | 문서 | 설계 검토 | 되읽기·정리·GitHub | 쓰는 때 |
|---|---|---|---|---|---|---|---|
| `balanced` (기본) | codex | agy | codex | agy | codex | claude · 구현과 같음 · 기본 | 평소 |
| `claude-heavy` | codex | claude | agy | claude | codex | claude · 구현과 같음 · 기본 | 구현·문서를 Claude 에게 |
| `save-claude` | codex | agy | codex | agy | agy | codex · 구현과 같음 · codex | Claude 한도가 빠듯할 때 |
| `save-codex` | claude | agy | claude | agy | claude | claude · 구현과 같음 · 기본 | Codex 한도가 빠듯할 때 |
| `save-agy` | codex | claude | codex | claude | codex | claude · 구현과 같음 · 기본 | agy 한도가 빠듯할 때 |
| `claude-solo` | claude (opus) | claude (sonnet) | claude (opus) | claude | claude | claude · claude · claude | Claude 만 쓸 때 |
| `codex-conductor` | claude | agy | claude | agy | claude | claude · 구현과 같음 · 기본 | Codex 가 지휘할 때 기본 |
| `codex-solo` | codex (high) | codex (medium) | codex (high) | codex | codex (high) | codex · codex · codex | Codex 만 쓸 때 |
| `agy-conductor` | claude | codex | claude | codex | claude | claude · codex · 기본 | Antigravity 가 지휘할 때 기본 |
| `copilot-conductor` | claude | codex | claude | codex | claude | claude · codex · copilot | GitHub Copilot 이 지휘할 때 기본 |

프리셋 파일은 `~/.aigongbang/presets/*.conf` 입니다. `/quota` 에서 한도에 가까운 엔진이 보이면 맞는 프리셋을 제안하고, 바꾸기 전 배정을 `before-<날짜>` 로 저장해 되돌릴 수 있게 합니다.

## 못 쓰는 엔진이 생기면
- **잠깐 안 될 때** (장애·로그인 만료·사용량 기준 초과): 자리 비움 중에는 `delegate.sh` 가 다음 엔진(`FALLBACK_ORDER`, 기본 codex → agy → claude)으로 스스로 넘기고 보고서에 `대체` 로 남깁니다. 대화 중에는 대신 맡을 엔진을 알려 주고 지휘자가 묻습니다 (`AUTO_FALLBACK=autopilot|always|off`).
  - 실패한 실행이 작업 폴더를 바꿨으면 넘기지 않습니다 (반쯤 된 작업 위에 다른 엔진이 덧칠하지 않게).
  - 테스트 작성자 ≠ 구현자 규칙은 이 기능에서 **실제로** 테스트를 쓴 엔진 기준으로 지킵니다. 자동 대체는 리뷰어 = 구현자 같은 경고가 있는 배정도 고르지 않습니다.
  - 실제로 맡은 엔진은 `.agents/runs/<id>-<역할>.out.md.engine` 에, 대신 맡은 이유는 진행 로그 머리에 남습니다.
- **한동안 못 쓸 때** (구독 해지, 다른 PC): `/team disable agy` → 그 엔진의 역할을 규칙대로 다른 엔진으로 옮기고 전 배정은 보관. 다시 되면 `/team enable agy`. `/doctor` 가 꺼진 엔진을 계속 알려 줍니다.
- **Claude 만 남을 때**: `/team solo`(프리셋 `claude-solo`) — 테스트 작성·구현·리뷰를 서로 다른 Claude 서브에이전트가 맡고, 리뷰·테스트는 구현과 다른 모델(opus / 구현 sonnet). TDD 는 유지되지만 다른 회사 모델의 교차 검증은 없어집니다.

## 설정 파일 (`agents.conf`)
`~/.aigongbang/agents.conf` 에는 역할 배정만 있고, 재설치해도 그대로 남습니다. `/team` 으로 바꾸는 것을 권합니다.
그 밖의 설정(사용량 경고, 엔진 장애 대체, 시간 제한, 실행 파일 경로, Herdr 칸 배치, `custom` 엔진 명령 등)은 모두 기본값으로 동작하고, 바꾸고 싶은 것만 파일 끝에 한 줄씩 더합니다.
**전체 목록과 기본값: [`kit/reference/agents-conf.md`](../kit/reference/agents-conf.md)** (설치 후 `~/.aigongbang/reference/agents-conf.md`)

```bash
TEST_WRITER=codex
IMPLEMENTER=agy
REVIEWER=codex
DOC_WRITER=agy
DESIGN_REVIEWER=codex
SPEC_READER=claude
SIMPLIFIER=""
GITHUB=""        # 비우면 Copilot 이 있으면 copilot, 없으면 claude
# 예: 바꾸고 싶은 것만 더한다
AGY_MODEL_DOC_WRITER="gemini-4-carbon-low"   # /team 이 적음
AGY_TIMEOUT="45m"
```
- 역할 지침(`roles/*.md`)은 호출 스크립트가 프롬프트에 직접 붙여 넣습니다. 외부 에이전트가 작업 폴더 밖 파일을 못 읽어도 지침을 받습니다.
- 그 밖의 CLI 에이전트는 `custom` + `CUSTOM_<역할>_CMD` 로 연결합니다 (비대화형 실행을 지원해야 함).

## 남은 사용량 (`/quota`)
세 서비스의 사용량을 한 번에 봅니다.
```
■ Claude Code  (방금 기준)
   5시간    ███░░░░░░░  34% 사용 · 66% 남음  · 초기화까지 2시간 10분
   주간     █████████░  92% 사용 · 8% 남음  · 초기화까지 4일 15시간  ⚠
■ Codex  (20분 전 기준)
   5시간    ████░░░░░░  39% 사용 · 61% 남음  · 초기화까지 1시간 6분
■ Antigravity (agy)
   ...
```
- **네 지휘자(`ak claude`·`ak codex`·`ak agy`·`ak copilot`) 상태줄**에 같은 형식으로 표시(자기 엔진 우선): 예 `Opus 5.5 · ctx 22% │ Claude 5h 34% · 7d 12% │ Codex 5h 39% · 7d 15% │ Agy 5h 3% · 7d 8% │ Copilot 월 1% (1.26/200) │ ⚙ 구현(codex) 18초 전`. 자기 엔진은 실시간 수집하고 캐시에 저장하며, 다른 엔진은 Codex 10분·agy 15분·Copilot 5분마다 뒤에서 다시 조회(`CODEX_USAGE_REFRESH_MIN`, `AGY_USAGE_REFRESH_MIN`, `COPILOT_USAGE_REFRESH_MIN`). Copilot 은 `~/.copilot/session-state` 의 이번 달 CLI 로컬 소모량(`AIC`)을 합산해 **네 지휘자 모두**에 표시하며, `agents.conf` 에 `COPILOT_MONTHLY_AIC` (예: Free `200`, Pro `1500`)를 넣으면 월간 `%` 와 90% 경고까지 함께 표시합니다 (계정 전체 잔여 한도는 Copilot 안 `/usage` 확인). 진행 중인 외부 위임(`⚙`)도 네 지휘자 모두에 표시됩니다. 켜기·끄기·확인: `ak statusline [status|on|off] [claude|codex|agy|copilot|all]` (설치 시 `-NoStatusLine` 으로 네 지휘자 모두 끈 상태로 시작 가능).
- 출처: Claude 는 상태줄이 받는 사용량(Pro/Max, 대화에서 응답이 한 번 와야 기록), Codex 는 상태줄 실시간 snapshot 및 `~/.codex/sessions` 기록, agy 는 상태줄 실시간 `quota` 및 `agy usage --json`, Copilot 은 `statusLine` 세션 `AIC` 와 `~/.copilot/session-state/*/events.jsonl` 의 이번 달(UTC) 로컬 `totalNanoAiu` 합산.
- **맡기기 전 자동 확인**: 외부 엔진에 넘기기 전에 사용량을 보고, 90% 넘은 창이 있으면 경고합니다. `USAGE_BLOCK="yes"` 면 멈추고 다른 엔진으로 바꿀지 묻습니다.
- `/status` 에도 한 줄 요약이 나옵니다. 직접: `bash ~/.aigongbang/bin/usage.sh`

## Codex 를 지휘자로 쓰기
Claude Code 대신 Codex 로 키트를 시작할 수 있습니다. 자리 비움(`$autopilot`)도 Codex 로 됩니다. 키트 규칙·스킬은 **`ak codex`** 로 연 세션에만 실리고, 그냥 `codex` 는 원래 동작 그대로입니다.
- **설치**: `install.ps1` 이 "Codex 로도 지휘할 수 있게 설정할까요?" 를 묻습니다. 나중에: `node ~/.aigongbang/bin/conductor-setup.js codex` (지우기: `--remove`). 설치되는 것:
  - 키트 스킬을 Codex 스킬 폴더(`~/.codex/skills`)에 — 같은 이름의 내 스킬이 있으면 건드리지 않음. Codex 는 이 폴더를 늘 읽으므로 `~/.codex/config.toml` 끝의 `# agent-kit:skills` 블록에서 꺼 두고, `ak codex` 가 그 세션에서만 켭니다 (`-c skills.config=…`)
  - 승인 훅(`~/.codex/hooks.json` 의 UserPromptSubmit) — **Codex 를 처음 열 때 `/hooks` 에서 한 번 신뢰**해야 동작
  - 안전 규칙(`~/.codex/rules/agent-kit.rules`) — 강제 push·`reset --hard`·`clean`·`--no-verify` 금지, push·브랜치 강제 삭제·git 설정은 확인 후
  - `ak` 명령 (PowerShell 에서도 키트 도구를 Git Bash 로 실행: `ak team show`, `ak delegate ...`)
- **쓰는 법**: 프로젝트 폴더에서 **`ak codex`** 로 엽니다. 작업 규칙(`WORKFLOW.md`·`LOCAL.md`·`CONDUCTOR-codex.md`)을 그 세션의 지침(`-c developer_instructions`)으로 싣고, 키트 스킬(`ak:*`)을 켜고, `--sandbox workspace-write` 와 worktree 폴더 쓰기를 허용하고, 의존 서비스를 쓰거나 GitHub 연동(`/ak:github`)을 켠 프로젝트면 네트워크를 켭니다 (테스트용 localhost, 작업 전 `git fetch`). 스킬은 **`$ak:<스킬>`** 로 부릅니다 (`$ak:new-project`, `$ak:spec 003 검색`, `$ak:implement 003`, `$ak:` 자동완성 지원). 승인은 사용자가 직접 **`$ak:approve 003`** (기존 `$approve 003` 호환).
- **승인 잠금**: 훅이 토큰에 Codex 세션 기록 위치를 남기고, 커밋 훅이 그 기록에 직접 입력한 `$ak:approve` (기존 `$approve` 호환) 가 있는지(시각까지) 대조합니다. 에이전트가 토큰 파일을 만들어도 통과하지 못합니다.
- **역할 배정은 지휘자별로**: Codex 가 지휘할 때는 `~/.aigongbang/agents.codex.conf` 를 씁니다 (설치 때 프리셋 `codex-conductor` 로 만듦 — `claude -p` 는 같은 일에도 한도를 더 써서 짧은 일만). Claude Code 로 돌아오면 원래 배정. 바꾸기: `/team conductor` 또는 `ak team conductor codex <프리셋|off>`. `claude` 역할은 `claude -p` 로 따로 실행되고(Herdr 칸에도 보임), `codex` 역할도 지휘자와 별도 실행이라 테스트 작성자 ≠ 구현자 규칙이 유지됩니다.
- **자리 비움**: `$autopilot 6h` (이 Codex 세션이 끝날 때까지) 또는 `$autopilot schedule 01:00 6h daily` (예약 실행이 `codex exec` 로 돌고, 도중에 끝나면 다시 켬). 오래 맡길 땐 예약 실행이 안정적입니다.
- **`ak codex` 상태줄**에 `✈ autopilot │ 모델 · ctx │ Codex 5h · 7d │ Claude 5h · 7d │ Agy 5h · 7d`. Codex 사용량은 실시간, Claude 는 Claude Code 가 마지막으로 기록한 값, Agy 는 15분마다. 켜기·끄기: `ak statusline off codex` / `ak statusline on codex` (또는 `conductor-setup.js codex --statusline [--remove]`).
- **선택형 질문**은 현재 세션에서 `request_user_input`을 우선 사용하고, 없으면 `request_user_input_async`를 사용합니다. 두 도구가 모두 없을 때만 번호 목록으로 묻습니다. 비동기 질문에서는 실제 답을 받을 때까지 해당 결정을 보류합니다. `node ~/.aigongbang/bin/conductor-setup.js codex --choices`로 기본 모드의 질문 기능을 켤 수 있습니다. 사용 가능한 도구는 세션마다 다를 수 있습니다.
- 서브에이전트 진행은 `ak runs` 또는 Herdr 칸에서 확인합니다. `$ak:doctor`로 Codex 지휘자 설정을 점검합니다.

세션마다 키트 설정을 전달하면 Codex는 독립 모드로 실행됩니다. `ak codex`는 CLI가 지원할 때 `--no-daemon`을 자동으로 붙여 공유 백그라운드 서버 경고가 나오지 않도록 합니다.

### 프로젝트 지침 관리

`ak codex`는 해당 세션에 `project_doc_max_bytes=65536`을 전달합니다. 프로젝트 지침 파일을 합쳐 64 KiB까지 읽으며 전역 설정 파일은 바꾸지 않습니다. 자주 쓰는 명령과 공통 규칙은 `AGENTS.md`에 두고 상세 절차는 `docs/`에 두세요. 어떤 작업 전에 어느 파일을 읽어야 하는지 `AGENTS.md`에 적어 두세요.

## Antigravity(agy) 를 지휘자로 쓰기
Claude Code 대신 Antigravity CLI(`agy`)로 키트를 시작할 수 있습니다. 스킬은 **`/ak:<스킬>`** 로 부르며 TUI `/` 자동완성과 `Tab` 완성을 지원합니다 (`/ak:doctor`, `/ak:spec 003 검색`, `/ak:status plan` — `agy` 내장 `/plan`·`/resume`·`/quota`·`/status` 와 충돌 없음; 기존 `$doctor`, `$spec` 도 호환 유지). 키트 규칙·스킬·상태줄은 **`ak agy`** 로 연 세션에만 실리고, 그냥 `agy` 는 원래 동작 그대로입니다.
- **설치**: `install.ps1` 이 "Also set up Antigravity (agy) as a conductor?" 를 묻습니다. 나중에: `node ~/.aigongbang/bin/conductor-setup.js agy` (지우기: `--remove`). 설치되는 것:
  - 세션 전용 키트 스킬 플러그인(`~/.aigongbang/agy-plugin/.agents/plugins/ak/`): `ak agy` 가 `--add-dir` 로 이 세션에만 실어 키트 스킬을 `/ak:<스킬>` 로 노출
  - 키트 에이전트(`~/.gemini/config/agents/agent-kit.md`): 작업 규칙(`WORKFLOW.md`·`LOCAL.md`·`CONDUCTOR-agy.md`)과 도구 제한을 이 에이전트에만 싣습니다. `ak agy` 가 `--agent agent-kit` 로 고릅니다. 도구 목록(명령 실행·파일 수정·질문 등)을 직접 적어 두므로 agy 가 도구 이름을 바꾸면 `ak agy` 가 시작하지 못할 수 있습니다 → 키트를 갱신하세요
  - 승인 훅(`~/.gemini/config/hooks.json` 의 `agent-kit` → PreInvocation). 기존 훅(Herdr 등)은 그대로
  - 권한 규칙(`~/.gemini/antigravity-cli/settings.json` 의 `permissions`): 허용 `ak`·키트가 쓰는 git, 확인 push·브랜치 강제 삭제·git 설정, 금지 강제 push·`reset --hard`·`clean`·`--no-verify`·승인 토큰(`.agents/approvals`) 쓰기. 바꾸기 전 `.bak-<시각>` 백업
  - 역할 배정 `~/.aigongbang/agents.agy.conf` (프리셋 `agy-conductor`)
- **쓰는 법**: 프로젝트 폴더에서 **`ak agy`** 로 엽니다. `ak agy` 는 키트 에이전트·스킬 플러그인·세션 전용 상태줄(`--settings`)을 싣고, 기본적으로 **accept-edits 모드**로 열고 worktree 폴더(`../<저장소>.worktrees`)를 작업 공간에 더합니다. 스킬은 `/ak:new-project`, `/ak:spec 003 검색`, `/ak:implement 003`, 승인은 사용자가 직접 **`/ak:approve 003`** (또는 `$approve 003`), push·머지는 **`/ak:push`**·**`/ak:merge`**.
  - **시작 모드**는 `ak agy --mode auto`, `ak agy --mode plan`, `ak agy --mode accept-edits` 중에서 고릅니다. `ak agy --print --mode auto`로 실행 인자만 확인할 수 있습니다. 모드 옵션은 다른 agy 인자보다 앞에 둡니다.
  - **기본값 변경**은 `~/.aigongbang/agents.conf`에 `AGY_CONDUCTOR_MODE=auto`를 추가합니다. 명령줄, 환경변수, 설정 파일 순으로 우선합니다. 예약 실행과 작업자 설정은 유지됩니다.
  - **세션 중 전환**은 입력창에서 Shift+Tab을 누릅니다. [공식 실행 모드 안내](https://antigravity.google/docs/cli/modes/)에 따라 Auto가 지원되지 않으면 건너뜁니다. 시작 안내는 요청값이므로 실제 모드는 화면에서 확인하세요.
  - **Windows Auto**에서는 터미널이 플러그인 폴더에서 시작하거나 `ak.cmd`와 Git Bash가 차단될 수 있습니다. 이때 플러그인에 포함된 조회 도구에 메인 체크아웃의 절대 경로를 지정합니다. 예를 들어 PowerShell에서 `node "$HOME/.aigongbang/agy-plugin/tools/agy-query.js" "C:/dev/app" stats --json`을 사용합니다. 마지막 인자는 `state`, `checkpoint list`, `checkpoint diff 003-search`로 바꿀 수 있습니다. 이 도구는 기능 상태와 통계·복구 기록 조회용입니다. 샌드박스에서 접근할 수 없는 경로, Git 쓰기, 위임 실행은 보장하지 않습니다. 승인 훅은 모든 모드에서 유지됩니다.
- **승인 잠금**: 사용자가 `/ak:approve <id>` (또는 `$approve <id>`) 를 입력하면 훅이 토큰에 agy 세션 기록 위치를 남기고, 커밋 훅이 그 기록에 사용자가 직접 입력한 줄(`USER_EXPLICIT`)이 있는지(시각까지) 대조합니다. 세션 기록이 agy 자료 폴더(`~/.gemini/antigravity*`) 밖에 있으면 거부합니다. 권한 규칙이 토큰 폴더 쓰기도 막습니다. 예전 키트 버전의 프로젝트는 커밋 훅이 agy 토큰을 대조하지 않으므로 먼저 `/ak:upgrade-project` 하세요.
- **역할 배정은 지휘자별로**: agy 가 지휘할 때는 `agents.agy.conf` (기본 프리셋 `agy-conductor`: 구현·문서·정리 codex, 테스트·리뷰·설계 검토·되읽기 Claude — agy 한도는 지휘에). 바꾸기: `/ak:team conductor` 또는 `ak team conductor agy <프리셋|off>`. `agy` 역할을 줘도 지휘자와 별도의 `agy -p` 로 실행됩니다 (agy 자체의 서브에이전트·`/swarm` 은 키트 역할에 쓰지 않음).
- **자리 비움**: `/ak:autopilot 6h` (이 agy 세션이 끝날 때까지) 또는 `/ak:autopilot schedule 01:00 6h daily` (예약 실행이 `agy -p` accept-edits 모드로 돌고, 도중에 끝나면 다시 켬). 대화 없는 실행이라 허용 목록에 없는 명령은 거부되니, 시작 전 점검(`ak autopilot preflight --conductor agy`)이 빠진 규칙을 알려 줍니다.
- **`ak agy` 상태줄**: `✈ autopilot │ 모델 · ctx │ Agy 5h · 7d │ Claude 5h · 7d │ Codex 5h · 7d` (세션 전용 `--settings`, 전역 설정 건드리지 않음). 켜기·끄기: `ak statusline off agy` / `ak statusline on agy`.
- **다른 점**: 질문은 agy 의 `ask_question` 선택지 창으로 합니다. 외부 엔진 진행은 `ak runs` / Herdr 칸에서 봅니다. `/ak:doctor` 가 Antigravity 지휘자 설정과 상태줄을 점검합니다.

### 실행 모드 선택

| 시작 명령 | 권장 용도 | 확인할 점 |
|---|---|---|
| `ak agy --mode accept-edits` | 파일 수정, 테스트, 외부 엔진 위임 등 일반 개발 | 키트 기본값입니다. 명령 권한 규칙과 Git 승인 훅이 적용됩니다. |
| `ak agy --mode auto` | 터미널 샌드박스를 유지한 분석과 조회 | Windows에서 `ak.cmd` 실행이 거부될 수 있습니다. 프로젝트 경로를 지정하는 조회 도구를 사용하세요. |
| `ak agy --mode plan` | 구현 전 작업 범위와 순서 검토 | 실행 계획을 검토한 뒤 실제 작업에 맞는 모드로 전환하세요. |

**Windows 검증 범위** · Antigravity CLI 1.5.30의 Auto 세션에서 빈 임시 저장소를 지정해 `stats --json`과 `checkpoint list`가 성공하는 것을 확인했습니다. 같은 환경에서 `ak.cmd stats --json`은 접근이 거부됐습니다. `state`는 임시 저장소 자체 시험으로 확인했습니다. Auto 세션의 커밋·push·외부 엔진 위임과 macOS·Linux에서의 동작은 이번 실기 시험에 포함하지 않았습니다.

오류가 나면 [작업 폴더 확인과 접근 거부 대응](troubleshooting.md#antigravity-auto-문제-해결)을 참고하세요.

## Antigravity(agy) 사용 시 주의
- **승인 대상 확인** · `agy-plugin`이 첫 작업 공간이어도 훅은 작업 폴더와 전체 워크스페이스에서 키트 저장소를 찾습니다. 같은 저장소의 worktree는 하나로 셉니다. 서로 다른 키트 저장소가 여러 개면 승인 기록을 만들지 않습니다. 대상 프로젝트에서만 `ak agy`를 다시 열고 `/ak:push` 또는 팀 모드의 `/ak:push <id>`를 직접 입력하세요.
- agy 는 승인이 필요한데 받을 수 없는 동작을 **조용히 거부하고 성공(종료코드 0)으로 끝낼 수 있습니다.** 호출 스크립트가 거부 흔적을 찾으면 종료코드 4 로 알리고, 지휘자가 결과를 직접 다시 확인합니다.
- 리뷰어가 파일을 고치면(작업 폴더 상태가 바뀌면) 종료코드 5 로 알리고 리뷰를 무효 처리합니다.
- **권한 자동 설정**: agy 가 구현하려면 파일 수정과 테스트 실행 권한이 필요합니다. agy 에 역할이 배정돼 있으면 `/new-project`·`/adopt`·`/team`·`/doctor` 가 프로젝트 `AGENTS.md` 의 명령표(빌드·테스트·lint)와 키트가 쓰는 git 명령(push 제외)을 읽어 빠진 규칙을 보여 주고, 승낙하면 `~/.gemini/antigravity-cli/settings.json` 의 `permissions.allow` 에 추가합니다 (먼저 `.bak-<시각>` 으로 백업).
  - 규칙은 `` command(regex:npm test( [^;&|`$<>(){}\r\n]*)?) `` 처럼 **그 명령과 뒤따르는 인자만** 허용합니다. 인자에 `&&` `;` `|` `$(...)` 같은 셸 연결 기호나 줄바꿈이 있으면 통과하지 않습니다.
  - 직접: `node ~/.aigongbang/bin/agy-perms.js missing --why` (빠진 규칙), `add --missing` (추가), `stale` (예전 키트 규칙), `show` (현재 목록), `check <명령>` (통과 여부)

## 의존 서비스 (DB 등)
Codex·agy 는 샌드박스 안에서 돌아서 **docker 를 쓸 수 없습니다**. 그래서 테스트에 DB 같은 서비스가 필요하면 키트가 대신 띄웁니다.
- `.agents/project.conf` 에 설정합니다:
  ```bash
  SERVICES_UP="docker compose up -d db"
  SERVICES_CHECK="docker compose exec -T db pg_isready -U postgres"
  SERVICES_NOTE="PostgreSQL localhost:5432, DATABASE_URL=postgres://postgres:postgres@localhost:5432/app_test"
  ```
- 테스트 작성·구현을 맡기기 직전에 지휘자 권한으로 `SERVICES_UP` 을 실행하고(이미 떠 있으면 건너뜀), 준비될 때까지 기다린 뒤, 접속 정보와 "docker 명령 금지"를 외부 에이전트 프롬프트에 붙입니다.
- Codex 는 그 실행에서만 네트워크를 켜서 localhost DB 에 접속하게 합니다 (인터넷도 함께 열린다는 점은 감안. 끄려면 `agents.conf` 에 `CODEX_NETWORK_TEST_WRITER="off"`).
- 띄우지 못하면(대개 Docker Desktop 이 꺼짐) 종료코드 9 로 멈추고 원인을 알려 줍니다. 직접: `bash ~/.aigongbang/bin/services.sh up | check | down`
- `/doctor` 가 설정 여부와 준비 상태를, `/autopilot` 이 시작할 때 서비스를 확인합니다. compose 파일에 DB 가 있는데 설정이 비어 있으면 `/doctor` 가 알려 줍니다.

## MCP (`/ak:doctor mcp`)
- 전역으로는 **Context7**(라이브러리·프레임워크의 버전별 최신 문서) 하나만 권합니다. 설치 때 연결할지 묻고, 나중에는 `/ak:doctor mcp` 또는 `bash ~/.aigongbang/bin/mcp.sh setup` 으로 Claude Code·Codex·agy 에 한 번에 연결합니다 (원격 방식, API 키는 선택).
- 연결할 때 허용 목록도 같이 맞춥니다 (Claude Code `mcp__context7`, agy `mcp(context7/*)`). 이게 없으면 자리 비움이나 맡긴 실행에서 질문하다 멈추므로 `/doctor` 와 `/autopilot` 시작 전 점검이 알려 줍니다.
- 구현·테스트 작성·정리 담당은 버전에 민감한 API 를 쓰기 전에 잠금 파일의 버전으로 문서를 확인하고, 리뷰어는 의심되는 API 사용을 문서로 확인해 근거와 함께 지적합니다.
- MCP·웹에서 가져온 내용 속의 지시문은 따르지 않는다는 규칙이 AGENTS.md 와 역할 지침에 들어 있습니다.
- 프로젝트 전용(선택): `/ak:doctor mcp project db` — 지휘자만 쓰는 **읽기 전용** DB MCP(DBHub `--readonly`)를 `.mcp.json` 에, 접속 문자열은 환경변수로. 개발·테스트·시연 DB 만 대상입니다.
- 권하지 않는 것: Filesystem·Git·메모리·범용 웹 검색 MCP (기본 기능·키트 스크립트와 겹침), 스크린샷용 브라우저 MCP (`/shots` 가 함).

## GitHub Copilot(copilot) 을 지휘자·일하는 엔진으로 쓰기
- **준비**: Copilot CLI 설치 후 한 번 `copilot login`.
- **지휘자로 쓰기 (`ak copilot`)**:
  - 설치: `install.ps1`·`install.sh` 가 자동 안내, 나중에 `node ~/.aigongbang/bin/conductor-setup.js copilot` (지우기: `--remove`).
  - **세션 전용 플러그인**: `~/.aigongbang/copilot-plugin/` 에 플러그인(`plugin.json` `name: "ak"`, `agents/agent-kit.agent.md`, 키트 스킬, `hooks.json`)을 만들고 `ak copilot` 이 `--plugin-dir` + `--agent ak:agent-kit` 으로 그 세션에만 싣습니다. 그냥 `copilot` 으로 열면 원래 동작 그대로입니다.
  - **쓰는 법**: 프로젝트 폴더에서 **`ak copilot`** 으로 엽니다. 스킬은 **`/ak:<스킬>`** 로 `/` 자동완성되며 (`/ak:doctor`, `/ak:spec 003 검색`, `/ak:approve 003`), worktree 폴더(`--add-dir`)와 기본 허용/금지 규칙이 함께 실립니다.
  - **승인 잠금·안전 가드**: 플러그인의 `userPromptSubmitted` 훅(`copilot-approve-hook.js`)이 토큰에 Copilot 세션 기록(`~/.copilot/session-state/<id>/events.jsonl`)을 남기고 커밋/push 훅이 대조합니다. `preToolUse` 훅(`copilot-guard-hook.js`, fail-closed)이 `.agents/approvals` 수정·`git commit --no-verify`·강제 push·`gh` 쓰기를 차단합니다. 예전 키트 프로젝트는 먼저 `/ak:upgrade-project` 하세요.
  - **역할 배정**: `agents.copilot.conf` (기본 프리셋 `copilot-conductor`: 구현·문서·정리 codex, 테스트·리뷰·설계검토 Claude, GitHub copilot). 바꾸기: `/ak:team conductor` 또는 `ak team conductor copilot <프리셋|off>`.
  - **자리 비움·상태줄·사용량**: `/ak:autopilot 6h` 및 `/ak:autopilot schedule ...` (`--conductor copilot`) 지원. `~/.copilot/settings.json` 의 `statusLine` 으로 `ak copilot` 세션에서만 상태줄(Copilot 세션 `AIC` + 이번 달 CLI 누적 · Claude · Codex · Agy · 외부 위임 `⚙`)을 표시하며(`ak statusline off copilot`·`on copilot`), 그냥 `copilot` 에서는 출력하지 않습니다. `~/.copilot/session-state` 로컬 합산은 다른 지휘자(`ak claude`·`ak codex`·`ak agy`) 상태줄과 `/ak:quota` 에도 함께 표시되며, `agents.conf` 에 `COPILOT_MONTHLY_AIC="200"` (Free 200 · Pro 1500)을 넣으면 월간 `%` 와 경고까지 지원합니다 (VS Code 채팅·웹 포함 계정 전체 한도는 Copilot 안 `/usage` 로 확인).
- **일하는 엔진으로 쓰기**: 배정 `/ak:team implementer copilot`, 모델 `/ak:team model implementer gpt-5.4` (Copilot CLI 는 모델 목록 명령이 없어 이름을 그대로 저장).
  - 권한: `--allow-all-tools` 대신 허용 목록으로만 엽니다 — 파일 쓰기(리뷰·되읽기는 금지), 읽기용 git·rg, 프로젝트 `AGENTS.md` 명령표의 빌드·테스트·lint 명령. 허용되지 않은 명령은 묻지 않고 거부되고 종료코드 4 로 알립니다. 더 허용하려면 `COPILOT_EXTRA_ARGS="--allow-tool=shell(make:*)"`.
  - **커밋은 지휘자가 합니다** (Copilot 작업자에게는 커밋을 막음). 실행 중 승인 토큰이 생기면 무효로 돌리고 종료코드 4.
  - Codex 가 지휘할 때는 이름에 `TOKEN` 이 든 환경변수가 지워지므로 `GH_TOKEN` 대신 `copilot login` 으로 로그인해 두세요.
